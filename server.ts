import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_WORKERS_FOR_MATCH = 25;
const MAX_IMAGE_BASE64_LENGTH = 8 * 1024 * 1024; // ~6MB binary

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function parseDataUrl(input: unknown): { mimeType: string; data: string } | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(trimmed);
  if (!match) return null;
  const mimeType = match[1];
  const data = match[2];
  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) return null;
  if (data.length === 0 || data.length > MAX_IMAGE_BASE64_LENGTH) return null;
  return { mimeType, data };
}

function sanitizeShortText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '25mb' }));

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'beauty-bridge' });
});

// Facial recognition matching via Gemini Vision (Interactions API)
app.post('/api/attendance/recognize-face', async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      capturedImage?: unknown;
      workers?: unknown;
    };

    const captured = parseDataUrl(body?.capturedImage);
    if (!captured) {
      res.status(400).json({ error: 'Please provide a valid captured image (JPEG, PNG, or WebP).' });
      return;
    }

    if (!Array.isArray(body?.workers) || body.workers.length === 0) {
      res.status(400).json({ error: 'No registered worker photos were provided for comparison.' });
      return;
    }

    const validWorkers: Array<{
      id: string;
      name: string;
      mimeType: string;
      data: string;
    }> = [];

    for (const raw of body.workers.slice(0, MAX_WORKERS_FOR_MATCH)) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as { id?: unknown; name?: unknown; photo?: unknown };
      const id = sanitizeShortText(item.id, 100);
      const name = sanitizeShortText(item.name, 120);
      const parsed = parseDataUrl(item.photo);
      if (id && name && parsed) {
        validWorkers.push({ id, name, mimeType: parsed.mimeType, data: parsed.data });
      }
    }

    if (validWorkers.length === 0) {
      res.status(400).json({
        error: 'None of the registered workers have a valid gallery photo. Please add worker photos first.',
      });
      return;
    }

    const ai = getGeminiClient();

    const inputBlocks: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string }
    > = [
      {
        type: 'text',
        text:
          'You are an attendance facial recognition verifier for a beauty salon named BEAUTY BRIDGE. ' +
          'First image below is the LIVE CAPTURED PHOTO taken right now. ' +
          'Following images are REGISTERED WORKER REFERENCE PHOTOS, each preceded by its exact worker ID and name. ' +
          'Carefully compare facial geometry (eyes, brows, nose bridge, jawline, smile, facial proportions, skin tone, hairline) ' +
          'ignoring temporary lighting, makeup differences, or hairstyles. ' +
          'Return a strict JSON object with:\n' +
          '- faceDetected: boolean (true if a clear human face is visible in the live photo)\n' +
          '- multipleFaces: boolean (true if more than one prominent face appears in the live photo)\n' +
          '- matchedWorkerId: string (exact ID of the best matching registered worker if confidence >= 60, otherwise empty string "")\n' +
          '- matchedWorkerName: string (name of that matched worker, or "")\n' +
          '- confidence: number (0 to 100 integer estimate of identity match certainty)\n' +
          '- reasoning: string (brief, friendly 1-sentence explanation of visual match or why unclear)\n' +
          '- candidates: array of up to 3 top candidates [{ workerId, workerName, score }] ordered by score descending.',
      },
      {
        type: 'text',
        text: '--- LIVE CAPTURED PHOTO ---',
      },
      {
        type: 'image',
        mime_type: captured.mimeType,
        data: captured.data,
      },
      {
        type: 'text',
        text: '--- REGISTERED WORKER REFERENCE PHOTOS ---',
      },
    ];

    for (const worker of validWorkers) {
      inputBlocks.push({
        type: 'text',
        text: `Worker ID: "${worker.id}" | Name: "${worker.name}"`,
      });
      inputBlocks.push({
        type: 'image',
        mime_type: worker.mimeType,
        data: worker.data,
      });
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: inputBlocks,
      store: false,
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            faceDetected: { type: 'boolean' },
            multipleFaces: { type: 'boolean' },
            matchedWorkerId: { type: 'string' },
            matchedWorkerName: { type: 'string' },
            confidence: { type: 'number' },
            reasoning: { type: 'string' },
            candidates: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  workerId: { type: 'string' },
                  workerName: { type: 'string' },
                  score: { type: 'number' },
                },
                required: ['workerId', 'workerName', 'score'],
              },
            },
          },
          required: [
            'faceDetected',
            'multipleFaces',
            'matchedWorkerId',
            'matchedWorkerName',
            'confidence',
            'reasoning',
            'candidates',
          ],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Face recognition service returned an empty response.' });
      return;
    }

    const parsedResult = JSON.parse(rawText) as {
      faceDetected: boolean;
      multipleFaces: boolean;
      matchedWorkerId: string;
      matchedWorkerName: string;
      confidence: number;
      reasoning: string;
      candidates: Array<{ workerId: string; workerName: string; score: number }>;
    };

    const allowedIds = new Map(validWorkers.map((w) => [w.id, w.name]));
    const verifiedMatchId = allowedIds.has(parsedResult.matchedWorkerId)
      ? parsedResult.matchedWorkerId
      : '';
    const verifiedMatchName = verifiedMatchId ? allowedIds.get(verifiedMatchId) || '' : '';

    const safeCandidates = Array.isArray(parsedResult.candidates)
      ? parsedResult.candidates
          .filter((c) => allowedIds.has(c.workerId))
          .slice(0, 3)
          .map((c) => ({
            workerId: c.workerId,
            workerName: allowedIds.get(c.workerId) || c.workerName,
            score: Math.max(0, Math.min(100, Math.round(Number(c.score) || 0))),
          }))
      : [];

    res.json({
      faceDetected: Boolean(parsedResult.faceDetected),
      multipleFaces: Boolean(parsedResult.multipleFaces),
      matchedWorkerId: verifiedMatchId,
      matchedWorkerName: verifiedMatchName,
      confidence: Math.max(0, Math.min(100, Math.round(Number(parsedResult.confidence) || 0))),
      reasoning: sanitizeShortText(parsedResult.reasoning, 300),
      candidates: safeCandidates,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected face recognition error.';
    console.error('[recognize-face]', message);
    res.status(500).json({ error: message });
  }
});

// Work record book page extraction (customizable layout + 20% / 25% commission entries)
app.post('/api/workbook/extract', async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      pageImage?: unknown;
      workerNames?: unknown;
      defaultDate?: unknown;
      layoutMode?: unknown;
      defaultRate?: unknown;
      skipHandwrittenTotals?: unknown;
      customInstructions?: unknown;
    };

    const image = parseDataUrl(body?.pageImage);
    if (!image) {
      res.status(400).json({ error: 'Please upload a clear work record book image (JPEG, PNG, or WebP).' });
      return;
    }

    const workerList = Array.isArray(body?.workerNames)
      ? body.workerNames
          .map((n) => sanitizeShortText(n, 80))
          .filter(Boolean)
          .slice(0, 50)
      : [];

    const defaultDate = sanitizeShortText(body?.defaultDate, 20) || new Date().toISOString().slice(0, 10);
    const allowedModes = new Set(['auto', 'two-column-20-25', 'inline-rate', 'all-20', 'all-25']);
    const layoutMode =
      typeof body?.layoutMode === 'string' && allowedModes.has(body.layoutMode)
        ? body.layoutMode
        : 'auto';
    const defaultRate: 20 | 25 = Number(body?.defaultRate) === 25 ? 25 : 20;
    const skipHandwrittenTotals = body?.skipHandwrittenTotals !== false;
    const customInstructions = sanitizeShortText(body?.customInstructions, 600);

    let layoutGuidance = '';
    switch (layoutMode) {
      case 'two-column-20-25':
        layoutGuidance =
          'LAYOUT RULE: This book page uses TWO separate columns/sections — one for 20% commission jobs and one for 25% commission jobs. Look closely at column headers or left/right placement to assign commissionRate strictly as 20 or 25.';
        break;
      case 'inline-rate':
        layoutGuidance =
          `LAYOUT RULE: Each line item has its commission percentage written beside it (e.g. "20%", "25%", "(20)", "(25)"). Use the exact written rate; if a line omits the rate, use ${defaultRate}%.`;
        break;
      case 'all-20':
        layoutGuidance =
          'LAYOUT RULE: The salon owner specified that ALL entries on this page belong to the 20% commission column. Set commissionRate to 20 for every row unless an individual line explicitly states 25%.';
        break;
      case 'all-25':
        layoutGuidance =
          'LAYOUT RULE: The salon owner specified that ALL entries on this page belong to the 25% commission column. Set commissionRate to 25 for every row unless an individual line explicitly states 20%.';
        break;
      default:
        layoutGuidance =
          `LAYOUT RULE: Auto-detect whether this page uses two columns (20% and 25%) or inline percentage marks. If a line has no rate indicator, default to ${defaultRate}% and note "Default rate applied".`;
        break;
    }

    const ai = getGeminiClient();

    const prompt =
      'You are an expert bookkeeper digitizing handwritten or printed salon work record book pages for BEAUTY BRIDGE salon. ' +
      'Extract EVERY service/job line item visible on this page accurately.\n' +
      `${layoutGuidance}\n` +
      'RULES:\n' +
      '1. Read the service description (supports English, Sinhala, Tamil, or mixed shorthand — preserve clear English labels when readable).\n' +
      '2. Read the gross service amount in Rupees (numeric value only; remove "Rs.", "/=", commas, dots at end). Convert shorthand like "5k" -> 5000 if clearly intended. Ignore struck-through/cancelled lines unless clearly rewritten.\n' +
      '3. Set commissionRate strictly to 20 or 25.\n' +
      `4. ${skipHandwrittenTotals ? 'DO NOT include subtotal/total/sum/carried-forward lines as job entries. However, if a handwritten page total is visible at the bottom or top, capture that numeric value in pageTotalPrinted so the owner can cross-check accuracy.' : 'Include all numeric line items and also report any visible page total in pageTotalPrinted.'}\n` +
      `5. Use date in YYYY-MM-DD format if clearly written on the page or line; otherwise use "${defaultDate}".\n` +
      (workerList.length > 0
        ? `6. Registered salon workers: ${workerList.join(', ')}. If a worker name is written on the page or line item, match the closest name.\n`
        : '6. If a worker name is written on the page, capture it in detectedWorkerName / workerName.\n') +
      '7. Watch handwritten digits carefully (1 vs 7, 3 vs 8, 5 vs 6, missing trailing zeros like 1500 vs 15000).' +
      (customInstructions
        ? `\n8. SALON OWNER CUSTOM BOOK NOTES (FOLLOW STRICTLY): ${customInstructions}`
        : '');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: [
        { type: 'image', mime_type: image.mimeType, data: image.data },
        { type: 'text', text: prompt },
      ],
      store: false,
      generation_config: {
        thinking_level: 'medium',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            pageDate: { type: 'string' },
            detectedWorkerName: { type: 'string' },
            pageTotalPrinted: { type: 'number' },
            summaryNotes: { type: 'string' },
            entries: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  date: { type: 'string' },
                  service: { type: 'string' },
                  amount: { type: 'number' },
                  commissionRate: { type: 'number' },
                  workerName: { type: 'string' },
                  notes: { type: 'string' },
                  confidence: { type: 'number' },
                },
                required: ['date', 'service', 'amount', 'commissionRate', 'workerName', 'notes', 'confidence'],
              },
            },
          },
          required: ['pageDate', 'detectedWorkerName', 'pageTotalPrinted', 'summaryNotes', 'entries'],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Work record scanner returned an empty response.' });
      return;
    }

    const parsed = JSON.parse(rawText) as {
      pageDate?: string;
      detectedWorkerName?: string;
      pageTotalPrinted?: number;
      summaryNotes?: string;
      entries?: Array<{
        date?: string;
        service?: string;
        amount?: number;
        commissionRate?: number;
        workerName?: string;
        notes?: string;
        confidence?: number;
      }>;
    };

    const entries = Array.isArray(parsed.entries)
      ? parsed.entries
          .map((item) => {
            const amount = Math.max(0, Number(item.amount) || 0);
            let commissionRate: 20 | 25;
            if (layoutMode === 'all-20' && Number(item.commissionRate) !== 25) {
              commissionRate = 20;
            } else if (layoutMode === 'all-25' && Number(item.commissionRate) !== 20) {
              commissionRate = 25;
            } else {
              const rawRate = Number(item.commissionRate);
              commissionRate = rawRate >= 23 ? 25 : rawRate > 0 ? 20 : defaultRate;
            }
            const dateStr = sanitizeShortText(item.date, 20);
            const validDate = /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : defaultDate;
            return {
              date: validDate,
              service: sanitizeShortText(item.service, 120) || 'Salon Service',
              amount: Math.round(amount * 100) / 100,
              commissionRate,
              workerName: sanitizeShortText(item.workerName, 80),
              notes: sanitizeShortText(item.notes, 200),
              confidence: Math.max(0, Math.min(100, Math.round(Number(item.confidence) || 80))),
            };
          })
          .filter((e) => e.amount > 0)
      : [];

    const printedTotal = Number(parsed.pageTotalPrinted);

    res.json({
      pageDate: sanitizeShortText(parsed.pageDate, 20) || defaultDate,
      detectedWorkerName: sanitizeShortText(parsed.detectedWorkerName, 80),
      pageTotalPrinted: Number.isFinite(printedTotal) && printedTotal > 0 ? Math.round(printedTotal * 100) / 100 : 0,
      summaryNotes: sanitizeShortText(parsed.summaryNotes, 300),
      entries,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected work book scanning error.';
    console.error('[workbook-extract]', message);
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (req: Request, res: Response) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'API route not found' });
          return;
        }
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BEAUTY BRIDGE server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
