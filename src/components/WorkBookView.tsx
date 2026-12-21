import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  Plus,
  Trash2,
  CheckCircle2,
  RefreshCw,
  X,
  SlidersHorizontal,
  ZoomIn,
  AlertTriangle,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import type {
  AttendanceRecord,
  BookLayoutMode,
  BookScanConfig,
  CommissionRate,
  SalonSettings,
  WorkBookEntry,
  WorkBookScan,
  Worker,
} from '../types';
import { compressImageFile } from '../lib/imageUtils';
import {
  calculateWorkerMonthlyPayroll,
  DEFAULT_BOOK_SCAN_CONFIG,
  formatDateShort,
  formatDurationMinutes,
  formatLKR,
  formatMonthLabel,
  getCurrentMonthKey,
  getTodayKey,
} from '../lib/payroll';

interface WorkBookViewProps {
  workers: Worker[];
  attendance: AttendanceRecord[];
  workEntries: WorkBookEntry[];
  workScans: WorkBookScan[];
  settings: SalonSettings;
  onSaveSettings: (settings: SalonSettings) => void;
  onSaveEntries: (entries: WorkBookEntry[], scans?: WorkBookScan[]) => void;
  onDeleteEntry: (entryId: string) => void;
  onNavigateWorkers: () => void;
  onNavigatePayroll: () => void;
}

interface ImportedPage {
  id: string;
  fileName: string;
  imageDataUrl: string;
  status: 'queued' | 'scanning' | 'done' | 'error';
  entryCount: number;
  printedTotal: number;
  summaryNotes: string;
  error?: string;
}

interface DraftRow {
  tempId: string;
  pageId: string;
  date: string;
  workerId: string;
  service: string;
  amount: string;
  commissionRate: CommissionRate;
  notes: string;
}

const LAYOUT_OPTIONS: Array<{ id: BookLayoutMode; label: string; description: string }> = [
  { id: 'auto', label: 'Auto-detect layout', description: 'Detects columns or written rates automatically' },
  { id: 'two-column-20-25', label: 'Two columns (20% & 25%)', description: 'Reads left/right columns separately' },
  { id: 'inline-rate', label: 'Rate beside each line', description: 'Reads 20% or 25% written next to jobs' },
  { id: 'all-20', label: 'Entire page is 20%', description: 'Assigns every row to 20% commission' },
  { id: 'all-25', label: 'Entire page is 25%', description: 'Assigns every row to 25% commission' },
];

export const WorkBookView: React.FC<WorkBookViewProps> = ({
  workers,
  attendance,
  workEntries,
  workScans,
  settings,
  onSaveSettings,
  onSaveEntries,
  onDeleteEntry,
  onNavigateWorkers,
  onNavigatePayroll,
}) => {
  const activeWorkers = useMemo(() => workers.filter((w) => w.active), [workers]);
  const workerMap = useMemo(() => new Map(workers.map((w) => [w.id, w])), [workers]);

  const bookConfig: BookScanConfig = settings.bookScanConfig || DEFAULT_BOOK_SCAN_CONFIG;

  const [showCustomize, setShowCustomize] = useState(false);
  const [monthFilter, setMonthFilter] = useState(getCurrentMonthKey());
  const [workerFilter, setWorkerFilter] = useState<string>('all');
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>(activeWorkers[0]?.id || '');
  const [targetDate, setTargetDate] = useState<string>(getTodayKey());

  const [importedPages, setImportedPages] = useState<ImportedPage[]>([]);
  const [activePageId, setActivePageId] = useState<string>('');
  const [draftRows, setDraftRows] = useState<DraftRow[]>([]);
  const [filterByActivePage, setFilterByActivePage] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [batchError, setBatchError] = useState('');
  const [isBatchScanning, setIsBatchScanning] = useState(false);

  const [zoomImageUrl, setZoomImageUrl] = useState<string>('');
  const [zoomLabel, setZoomLabel] = useState<string>('');

  // Manual entry form
  const [manualDate, setManualDate] = useState(getTodayKey());
  const [manualWorkerId, setManualWorkerId] = useState(activeWorkers[0]?.id || '');
  const [manualService, setManualService] = useState('');
  const [manualAmount, setManualAmount] = useState('');
  const [manualRate, setManualRate] = useState<CommissionRate>(20);

  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const effectiveWorkerId = selectedWorkerId || activeWorkers[0]?.id || '';

  const updateBookConfig = (patch: Partial<BookScanConfig>) => {
    const nextConfig: BookScanConfig = { ...bookConfig, ...patch };
    onSaveSettings({ ...settings, bookScanConfig: nextConfig });
  };

  const findBestWorkerId = (detectedName?: string): string => {
    if (detectedName) {
      const lower = detectedName.toLowerCase();
      const match = workers.find(
        (w) =>
          w.name.toLowerCase().includes(lower) ||
          lower.includes(w.name.toLowerCase().split(' ')[0])
      );
      if (match) return match.id;
    }
    return effectiveWorkerId;
  };

  const scanSinglePage = async (page: ImportedPage, configOverride?: BookScanConfig) => {
    const cfg = configOverride || bookConfig;
    setImportedPages((prev) =>
      prev.map((p) => (p.id === page.id ? { ...p, status: 'scanning', error: undefined } : p))
    );

    try {
      const response = await fetch('/api/workbook/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pageImage: page.imageDataUrl,
          workerNames: workers.map((w) => w.name),
          defaultDate: targetDate || getTodayKey(),
          layoutMode: cfg.layoutMode,
          defaultRate: cfg.defaultRate,
          skipHandwrittenTotals: cfg.skipHandwrittenTotals,
          customInstructions: cfg.customInstructions,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'Could not scan work record book page.');
      }

      const defaultWId = findBestWorkerId(data.detectedWorkerName);
      const rawEntries = Array.isArray(data.entries) ? data.entries : [];

      const rows: DraftRow[] = rawEntries.map(
        (
          item: {
            date: string;
            service: string;
            amount: number;
            commissionRate: 20 | 25;
            workerName: string;
            notes: string;
          },
          idx: number
        ) => ({
          tempId: `draft-${page.id}-${Date.now()}-${idx}`,
          pageId: page.id,
          date: item.date || targetDate || getTodayKey(),
          workerId: findBestWorkerId(item.workerName || data.detectedWorkerName) || defaultWId,
          service: item.service || 'Salon Service',
          amount: String(item.amount || ''),
          commissionRate: item.commissionRate === 25 ? 25 : 20,
          notes: item.notes || '',
        })
      );

      // Replace previous rows for this page if re-scanning
      setDraftRows((prev) => [...prev.filter((r) => r.pageId !== page.id), ...rows]);
      setImportedPages((prev) =>
        prev.map((p) =>
          p.id === page.id
            ? {
                ...p,
                status: 'done',
                entryCount: rows.length,
                printedTotal: Number(data.pageTotalPrinted) || 0,
                summaryNotes:
                  data.summaryNotes ||
                  (rows.length > 0
                    ? `Extracted ${rows.length} job line${rows.length === 1 ? '' : 's'}.`
                    : 'No job entries detected — add rows manually or adjust book format.'),
              }
            : p
        )
      );
    } catch (err) {
      setImportedPages((prev) =>
        prev.map((p) =>
          p.id === page.id
            ? {
                ...p,
                status: 'error',
                error: err instanceof Error ? err.message : 'Failed to read image.',
              }
            : p
        )
      );
    }
  };

  const ingestFiles = async (fileList: FileList | File[]) => {
    const imageFiles = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      setBatchError('Please select one or more image files (JPG, PNG, or WebP).');
      return;
    }
    setBatchError('');
    setIsBatchScanning(true);

    const newPages: ImportedPage[] = [];
    for (let i = 0; i < imageFiles.length; i++) {
      const file = imageFiles[i];
      try {
        const compressed = await compressImageFile(file, 1400, 0.85);
        newPages.push({
          id: `pg-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
          fileName: file.name || `Book Page ${importedPages.length + i + 1}`,
          imageDataUrl: compressed,
          status: 'queued',
          entryCount: 0,
          printedTotal: 0,
          summaryNotes: '',
        });
      } catch {
        setBatchError(`Could not read "${file.name}". Skipping invalid image.`);
      }
    }

    if (newPages.length > 0) {
      setImportedPages((prev) => [...prev, ...newPages]);
      setActivePageId((prev) => prev || newPages[0].id);
      for (const page of newPages) {
        await scanSinglePage(page);
      }
    }
    setIsBatchScanning(false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      await ingestFiles(files);
    }
    e.target.value = '';
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await ingestFiles(e.dataTransfer.files);
    }
  };

  const handleRemovePage = (pageId: string) => {
    setImportedPages((prev) => {
      const next = prev.filter((p) => p.id !== pageId);
      if (activePageId === pageId) {
        setActivePageId(next[0]?.id || '');
      }
      return next;
    });
    setDraftRows((prev) => prev.filter((r) => r.pageId !== pageId));
  };

  const addEmptyDraftRow = () => {
    const pid = activePageId || 'manual-batch';
    setDraftRows((prev) => [
      ...prev,
      {
        tempId: `draft-${Date.now()}-${prev.length}`,
        pageId: pid,
        date: targetDate || getTodayKey(),
        workerId: effectiveWorkerId,
        service: '',
        amount: '',
        commissionRate: bookConfig.defaultRate,
        notes: '',
      },
    ]);
  };

  const updateDraftRow = (tempId: string, patch: Partial<DraftRow>) => {
    setDraftRows((prev) => prev.map((r) => (r.tempId === tempId ? { ...r, ...patch } : r)));
  };

  const removeDraftRow = (tempId: string) => {
    setDraftRows((prev) => prev.filter((r) => r.tempId !== tempId));
  };

  const applyBulkToVisible = (patch: Partial<Pick<DraftRow, 'workerId' | 'commissionRate' | 'date'>>) => {
    const visibleIds = new Set(displayedDraftRows.map((r) => r.tempId));
    setDraftRows((prev) =>
      prev.map((r) => (visibleIds.has(r.tempId) ? { ...r, ...patch } : r))
    );
  };

  const activePage = importedPages.find((p) => p.id === activePageId) || importedPages[0];

  const displayedDraftRows = useMemo(() => {
    if (filterByActivePage && activePage) {
      return draftRows.filter((r) => r.pageId === activePage.id);
    }
    return draftRows;
  }, [draftRows, filterByActivePage, activePage]);

  const activePageExtractedTotal = useMemo(() => {
    if (!activePage) return 0;
    return Math.round(
      draftRows
        .filter((r) => r.pageId === activePage.id)
        .reduce((sum, r) => sum + (Number(r.amount) || 0), 0) * 100
    ) / 100;
  }, [draftRows, activePage]);

  // Live Salary Calculation Preview for the selected worker & month (BEFORE saving!)
  const liveSalaryPreview = useMemo(() => {
    const worker = workerMap.get(effectiveWorkerId);
    if (!worker) return null;
    const targetMonth = (targetDate || getTodayKey()).slice(0, 7);

    const previewNewEntries: WorkBookEntry[] = draftRows
      .filter((r) => r.workerId === worker.id && (Number(r.amount) || 0) > 0)
      .map((r) => {
        const amount = Number(r.amount) || 0;
        return {
          id: r.tempId,
          workerId: worker.id,
          date: r.date || targetDate || getTodayKey(),
          service: r.service || 'Salon Service',
          amount,
          commissionRate: r.commissionRate,
          commissionAmount: amount * (r.commissionRate / 100),
          createdAt: '',
        };
      });

    const before = calculateWorkerMonthlyPayroll(worker, targetMonth, attendance, workEntries, settings);
    const after = calculateWorkerMonthlyPayroll(
      worker,
      targetMonth,
      attendance,
      [...workEntries, ...previewNewEntries],
      settings
    );

    const addedGross20 = after.gross20 - before.gross20;
    const addedComm20 = after.commission20 - before.commission20;
    const addedGross25 = after.gross25 - before.gross25;
    const addedComm25 = after.commission25 - before.commission25;

    return {
      worker,
      targetMonth,
      newEntryCount: previewNewEntries.filter((e) => e.date.startsWith(targetMonth)).length,
      before,
      after,
      addedGross20,
      addedComm20,
      addedGross25,
      addedComm25,
    };
  }, [workerMap, effectiveWorkerId, targetDate, draftRows, attendance, workEntries, settings]);

  const handleSaveBatch = (goToPayroll = false) => {
    const valid = draftRows.filter((r) => r.workerId && Number(r.amount) > 0);
    if (valid.length === 0) {
      setBatchError('Assign a worker and enter a valid amount for at least one row.');
      return;
    }

    const nowIso = new Date().toISOString();
    const scanIdByPage = new Map<string, string>();
    const scansToSave: WorkBookScan[] = [];

    for (const page of importedPages) {
      const pageRows = valid.filter((r) => r.pageId === page.id);
      if (pageRows.length === 0) continue;
      const scanId = `scan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      scanIdByPage.set(page.id, scanId);
      scansToSave.push({
        id: scanId,
        date: pageRows[0]?.date || targetDate || getTodayKey(),
        imageDataUrl: page.imageDataUrl,
        entryCount: pageRows.length,
        totalAmount: Math.round(pageRows.reduce((s, r) => s + (Number(r.amount) || 0), 0) * 100) / 100,
        detectedWorkerName: workerMap.get(pageRows[0]?.workerId)?.name,
        createdAt: nowIso,
      });
    }

    const savedEntries: WorkBookEntry[] = valid.map((r, i) => {
      const amount = Math.round(Number(r.amount) * 100) / 100;
      const comm = Math.round(amount * (r.commissionRate / 100) * 100) / 100;
      return {
        id: `entry-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        workerId: r.workerId,
        date: r.date || targetDate || getTodayKey(),
        service: r.service.trim() || 'Salon Service',
        amount,
        commissionRate: r.commissionRate,
        commissionAmount: comm,
        scanId: scanIdByPage.get(r.pageId),
        notes: r.notes.trim() || undefined,
        createdAt: nowIso,
      };
    });

    onSaveEntries(savedEntries, scansToSave.length > 0 ? scansToSave : undefined);
    setDraftRows([]);
    setImportedPages([]);
    setActivePageId('');
    setBatchError('');
    setFilterByActivePage(false);
    if (goToPayroll) {
      onNavigatePayroll();
    }
  };

  const handleManualAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(manualAmount);
    const targetWId = manualWorkerId || activeWorkers[0]?.id;
    if (!targetWId || !Number.isFinite(amount) || amount <= 0) return;
    const entry: WorkBookEntry = {
      id: `entry-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      workerId: targetWId,
      date: manualDate || getTodayKey(),
      service: manualService.trim() || 'Salon Service',
      amount: Math.round(amount * 100) / 100,
      commissionRate: manualRate,
      commissionAmount: Math.round(amount * (manualRate / 100) * 100) / 100,
      createdAt: new Date().toISOString(),
    };
    onSaveEntries([entry]);
    setManualService('');
    setManualAmount('');
  };

  const filteredEntries = useMemo(() => {
    return workEntries
      .filter((e) => e.date.startsWith(monthFilter))
      .filter((e) => workerFilter === 'all' || e.workerId === workerFilter)
      .sort((a, b) => (a.date === b.date ? (a.createdAt < b.createdAt ? 1 : -1) : a.date < b.date ? 1 : -1));
  }, [workEntries, monthFilter, workerFilter]);

  const totals = useMemo(() => {
    let gross20 = 0;
    let comm20 = 0;
    let gross25 = 0;
    let comm25 = 0;
    for (const e of filteredEntries) {
      if (e.commissionRate === 25) {
        gross25 += e.amount;
        comm25 += e.commissionAmount;
      } else {
        gross20 += e.amount;
        comm20 += e.commissionAmount;
      }
    }
    return { gross20, comm20, gross25, comm25, totalComm: comm20 + comm25 };
  }, [filteredEntries]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#1D1A18] tracking-tight">
            Work Record Book
          </h1>
          <p className="text-sm text-[#665E59] mt-1">
            Import one or multiple photos of your book pages to extract 20%/25% jobs and calculate worker salaries instantly.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCustomize((s) => !s)}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            showCustomize
              ? 'bg-[#F6ECEF] border-[#8E3B56] text-[#8E3B56]'
              : 'bg-white border-[#E5DFDC] text-[#1D1A18] hover:bg-[#F1EEEC]'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>Customize Book Format</span>
        </button>
      </div>

      {workers.length === 0 ? (
        <div className="bg-white border border-[#E5DFDC] rounded-xl px-6 py-14 text-center">
          <p className="text-base font-medium text-[#1D1A18]">Add workers before importing book images</p>
          <p className="text-sm text-[#665E59] mt-1.5">
            Each imported work book page assigns commissions to a worker to calculate their monthly salary.
          </p>
          <button
            type="button"
            onClick={onNavigateWorkers}
            className="mt-5 px-5 py-2.5 rounded-lg bg-[#8E3B56] hover:bg-[#6F2B42] text-white text-sm font-medium cursor-pointer"
          >
            Register Workers
          </button>
        </div>
      ) : (
        <>
          {/* Customizable Book Format Panel */}
          {showCustomize && (
            <section className="bg-white border border-[#E5DFDC] rounded-2xl p-6 space-y-5">
              <div>
                <h2 className="font-display text-lg font-semibold text-[#1D1A18]">
                  How is your physical work book formatted?
                </h2>
                <p className="text-xs text-[#665E59] mt-0.5">
                  Both 20% and 25% commission rates are available to all workers — choose per row, column, or page. These rules are saved for every future image import.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {LAYOUT_OPTIONS.map((opt) => {
                  const active = bookConfig.layoutMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateBookConfig({ layoutMode: opt.id })}
                      className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#F6ECEF] border-[#8E3B56] text-[#1D1A18]'
                          : 'bg-[#F8F7F6] border-[#E5DFDC] text-[#665E59] hover:border-[#8E3B56]/50'
                      }`}
                    >
                      <p className={`text-xs font-semibold ${active ? 'text-[#8E3B56]' : 'text-[#1D1A18]'}`}>
                        {opt.label}
                      </p>
                      <p className="text-[11px] mt-1 leading-snug">{opt.description}</p>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-[#E5DFDC]">
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-[#1D1A18] mb-1.5">
                      Default rate if a line has no % written
                    </label>
                    <div className="inline-flex p-1 bg-[#F1EEEC] rounded-lg">
                      {([20, 25] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => updateBookConfig({ defaultRate: r })}
                          className={`px-4 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                            bookConfig.defaultRate === r
                              ? 'bg-white text-[#8E3B56] shadow-xs'
                              : 'text-[#665E59]'
                          }`}
                        >
                          {r}% Default
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-[#1D1A18] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bookConfig.skipHandwrittenTotals}
                      onChange={(e) => updateBookConfig({ skipHandwrittenTotals: e.target.checked })}
                      className="w-4 h-4 mt-0.5 accent-[#8E3B56]"
                    />
                    <span>
                      Ignore subtotal/total rows when adding entries (and compare the extracted sum against your written page total for accuracy)
                    </span>
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1D1A18] mb-1.5">
                    Custom reading notes for your book
                  </label>
                  <textarea
                    rows={3}
                    value={bookConfig.customInstructions}
                    onChange={(e) => updateBookConfig({ customInstructions: e.target.value })}
                    placeholder='e.g. "Left column is 20%, right column is 25%. Ignore red pen notes. Bridal always 25%. Numbers like 3.5 mean Rs. 3,500."'
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E5DFDC] text-xs text-[#1D1A18] placeholder:text-[#665E59]/70 resize-none"
                  />
                </div>
              </div>
            </section>
          )}

          {/* Multi-Image Dropzone & Importer */}
          <section className="bg-white border border-[#E5DFDC] rounded-2xl p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#1D1A18]">
                  Import Book Page Images
                </h2>
                <p className="text-xs text-[#665E59] mt-0.5">
                  Format: <strong className="text-[#1D1A18]">{LAYOUT_OPTIONS.find((o) => o.id === bookConfig.layoutMode)?.label}</strong> · Default {bookConfig.defaultRate}%
                  {bookConfig.customInstructions ? ' · Custom rules active' : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={effectiveWorkerId}
                  onChange={(e) => setSelectedWorkerId(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-[#E5DFDC] bg-white text-xs text-[#1D1A18]"
                  aria-label="Worker for imported book pages"
                >
                  {activeWorkers.map((w) => (
                    <option key={w.id} value={w.id}>
                      Worker: {w.name}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-[#E5DFDC] bg-white text-xs font-mono text-[#1D1A18]"
                  aria-label="Default date for imported pages"
                />
              </div>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
                isDragging
                  ? 'border-[#8E3B56] bg-[#F6ECEF]/60'
                  : 'border-[#E5DFDC] bg-[#F8F7F6]'
              }`}
            >
              <Upload className="w-8 h-8 text-[#8E3B56] mx-auto" />
              <p className="text-sm font-semibold text-[#1D1A18] mt-3">
                Select or drag &amp; drop one or multiple book page photos
              </p>
              <p className="text-xs text-[#665E59] mt-1 max-w-md mx-auto">
                Import a whole month&apos;s work book pages from your phone gallery at once. Every image is scanned automatically into an editable salary table.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  disabled={isBatchScanning}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#8E3B56] hover:bg-[#6F2B42] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-4 h-4" />
                  <span>{isBatchScanning ? 'Scanning Pages...' : 'Import Images from Gallery'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={isBatchScanning}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-[#E5DFDC] hover:bg-[#F1EEEC] text-[#1D1A18] text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  <Camera className="w-4 h-4" />
                  <span>Take Photo of Page</span>
                </button>
              </div>
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleFileChange}
                className="hidden"
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            {batchError && (
              <p className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs font-medium text-[#B91C1C]">
                {batchError}
              </p>
            )}

            {/* Imported Pages Queue */}
            {importedPages.length > 0 && (
              <div className="space-y-4 pt-2 border-t border-[#E5DFDC]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#1D1A18]">
                    Imported Book Pages ({importedPages.length})
                  </p>
                  <div className="flex items-center gap-3 text-xs">
                    <label className="inline-flex items-center gap-1.5 text-[#665E59] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={filterByActivePage}
                        onChange={(e) => setFilterByActivePage(e.target.checked)}
                        className="accent-[#8E3B56]"
                      />
                      <span>Show only selected page&apos;s rows</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setImportedPages([]);
                        setDraftRows([]);
                        setActivePageId('');
                      }}
                      className="text-[#665E59] hover:text-[#B91C1C] cursor-pointer"
                    >
                      Clear batch
                    </button>
                  </div>
                </div>

                <div className="flex gap-3 overflow-x-auto pb-2">
                  {importedPages.map((pg, idx) => {
                    const isActive = activePage?.id === pg.id;
                    return (
                      <div
                        key={pg.id}
                        className={`relative shrink-0 w-36 rounded-xl border overflow-hidden transition-colors bg-white ${
                          isActive ? 'border-[#8E3B56] ring-2 ring-[#8E3B56]/20' : 'border-[#E5DFDC]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActivePageId(pg.id)}
                          className="block w-full text-left cursor-pointer"
                        >
                          <img
                            src={pg.imageDataUrl}
                            alt={`Book page ${idx + 1}`}
                            className="w-full h-24 object-cover"
                          />
                          <div className="p-2">
                            <p className="text-[11px] font-semibold text-[#1D1A18] truncate">
                              Page {idx + 1}
                            </p>
                            {pg.status === 'scanning' ? (
                              <p className="text-[10px] text-[#8E3B56] inline-flex items-center gap-1">
                                <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                                Scanning...
                              </p>
                            ) : pg.status === 'queued' ? (
                              <p className="text-[10px] text-[#665E59]">Queued</p>
                            ) : pg.status === 'error' ? (
                              <p className="text-[10px] text-[#B91C1C] font-medium">Scan failed</p>
                            ) : (
                              <p className="text-[10px] text-[#15803D] font-medium">
                                {pg.entryCount} row{pg.entryCount === 1 ? '' : 's'}
                              </p>
                            )}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemovePage(pg.id)}
                          className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-[#1D1A18]/75 text-white flex items-center justify-center hover:bg-[#B91C1C] cursor-pointer"
                          aria-label={`Remove page ${idx + 1}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Selected Page Preview + Editable Review Table */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                  {activePage && (
                    <div className="xl:col-span-4 space-y-3 bg-[#F8F7F6] p-4 rounded-xl border border-[#E5DFDC]">
                      <div className="relative group">
                        <img
                          src={activePage.imageDataUrl}
                          alt={activePage.fileName}
                          className="w-full max-h-80 object-contain rounded-lg border border-[#E5DFDC] bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setZoomImageUrl(activePage.imageDataUrl);
                            setZoomLabel(activePage.fileName);
                          }}
                          className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1D1A18]/80 text-white text-[11px] font-medium cursor-pointer"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                          <span>Zoom</span>
                        </button>
                      </div>

                      <div className="space-y-1.5 text-xs">
                        <p className="font-semibold text-[#1D1A18] truncate">{activePage.fileName}</p>
                        {activePage.summaryNotes && (
                          <p className="text-[#665E59] leading-relaxed">{activePage.summaryNotes}</p>
                        )}
                        {activePage.error && (
                          <p className="text-[#B91C1C] font-medium">{activePage.error}</p>
                        )}

                        {activePage.printedTotal > 0 && (
                          <div
                            className={`p-2.5 rounded-lg border text-[11px] flex items-start gap-2 ${
                              Math.abs(activePageExtractedTotal - activePage.printedTotal) < 1
                                ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#14532D]'
                                : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                            }`}
                          >
                            {Math.abs(activePageExtractedTotal - activePage.printedTotal) < 1 ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0 mt-0.5" />
                            ) : (
                              <AlertTriangle className="w-3.5 h-3.5 text-[#B45309] shrink-0 mt-0.5" />
                            )}
                            <span className="font-mono tabular-nums">
                              Book total: {formatLKR(activePage.printedTotal)} · Extracted: {formatLKR(activePageExtractedTotal)}
                            </span>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => scanSinglePage(activePage)}
                        disabled={activePage.status === 'scanning'}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-[#E5DFDC] hover:bg-[#F1EEEC] text-xs font-medium text-[#1D1A18] cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Re-scan Page with Current Format</span>
                      </button>
                    </div>
                  )}

                  <div className={`${activePage ? 'xl:col-span-8' : 'xl:col-span-12'} space-y-3 min-w-0`}>
                    {/* Bulk Quick Controls */}
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-[#665E59] font-medium">Quick apply:</span>
                      <button
                        type="button"
                        onClick={() => applyBulkToVisible({ workerId: effectiveWorkerId })}
                        className="px-2.5 py-1.5 rounded-md bg-[#F1EEEC] hover:bg-[#E5DFDC] text-[#1D1A18] font-medium cursor-pointer"
                      >
                        Assign all to {workerMap.get(effectiveWorkerId)?.name.split(' ')[0] || 'worker'}
                      </button>
                      <button
                        type="button"
                        onClick={() => applyBulkToVisible({ commissionRate: 20 })}
                        className="px-2.5 py-1.5 rounded-md bg-[#F1EEEC] hover:bg-[#E5DFDC] text-[#1D1A18] font-medium cursor-pointer"
                      >
                        Set all 20%
                      </button>
                      <button
                        type="button"
                        onClick={() => applyBulkToVisible({ commissionRate: 25 })}
                        className="px-2.5 py-1.5 rounded-md bg-[#F1EEEC] hover:bg-[#E5DFDC] text-[#1D1A18] font-medium cursor-pointer"
                      >
                        Set all 25%
                      </button>
                      <button
                        type="button"
                        onClick={() => applyBulkToVisible({ date: targetDate })}
                        className="px-2.5 py-1.5 rounded-md bg-[#F1EEEC] hover:bg-[#E5DFDC] text-[#1D1A18] font-medium cursor-pointer"
                      >
                        Set date {targetDate}
                      </button>
                    </div>

                    <div className="overflow-x-auto border border-[#E5DFDC] rounded-xl">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-[#F8F7F6] border-b border-[#E5DFDC] text-left text-[#665E59]">
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3">Worker</th>
                            <th className="py-2.5 px-3">Service</th>
                            <th className="py-2.5 px-3">Amount (Rs.)</th>
                            <th className="py-2.5 px-3">Rate</th>
                            <th className="py-2.5 px-3 text-right">Comm.</th>
                            <th className="py-2.5 px-2" />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5DFDC]">
                          {displayedDraftRows.length === 0 ? (
                            <tr>
                              <td colSpan={7} className="py-8 px-4 text-center text-[#665E59]">
                                {isBatchScanning
                                  ? 'Scanning your imported pages...'
                                  : 'No rows extracted yet. Click "Add Row" below to enter manually.'}
                              </td>
                            </tr>
                          ) : (
                            displayedDraftRows.map((row) => {
                              const comm = (Number(row.amount) || 0) * (row.commissionRate / 100);
                              return (
                                <tr key={row.tempId}>
                                  <td className="p-2">
                                    <input
                                      type="date"
                                      value={row.date}
                                      onChange={(e) => updateDraftRow(row.tempId, { date: e.target.value })}
                                      className="px-2 py-1 rounded border border-[#E5DFDC] font-mono"
                                    />
                                  </td>
                                  <td className="p-2">
                                    <select
                                      value={row.workerId}
                                      onChange={(e) => updateDraftRow(row.tempId, { workerId: e.target.value })}
                                      className="px-2 py-1 rounded border border-[#E5DFDC] max-w-[135px] bg-white"
                                    >
                                      {activeWorkers.map((w) => (
                                        <option key={w.id} value={w.id}>
                                          {w.name}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                  <td className="p-2">
                                    <input
                                      type="text"
                                      value={row.service}
                                      onChange={(e) => updateDraftRow(row.tempId, { service: e.target.value })}
                                      placeholder="Service name"
                                      className="px-2 py-1 rounded border border-[#E5DFDC] w-full min-w-[130px]"
                                    />
                                  </td>
                                  <td className="p-2">
                                    <input
                                      type="number"
                                      min="0"
                                      value={row.amount}
                                      onChange={(e) => updateDraftRow(row.tempId, { amount: e.target.value })}
                                      className="px-2 py-1 rounded border border-[#E5DFDC] w-24 font-mono tabular-nums"
                                    />
                                  </td>
                                  <td className="p-2">
                                    <div className="inline-flex rounded bg-[#F1EEEC] p-0.5">
                                      {([20, 25] as const).map((r) => (
                                        <button
                                          key={r}
                                          type="button"
                                          onClick={() => updateDraftRow(row.tempId, { commissionRate: r })}
                                          className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                                            row.commissionRate === r
                                              ? 'bg-white text-[#8E3B56]'
                                              : 'text-[#665E59]'
                                          }`}
                                        >
                                          {r}%
                                        </button>
                                      ))}
                                    </div>
                                  </td>
                                  <td className="p-2 text-right font-mono tabular-nums font-semibold text-[#1D1A18] whitespace-nowrap">
                                    {formatLKR(comm)}
                                  </td>
                                  <td className="p-2">
                                    <button
                                      type="button"
                                      onClick={() => removeDraftRow(row.tempId)}
                                      className="p-1 text-[#665E59] hover:text-[#B91C1C] cursor-pointer"
                                      aria-label="Remove row"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>

                    <button
                      type="button"
                      onClick={addEmptyDraftRow}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5DFDC] text-xs font-medium text-[#1D1A18] hover:bg-[#F8F7F6] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Missing Row</span>
                    </button>

                    {/* Live Salary Calculation Preview directly from these book images */}
                    {liveSalaryPreview && (
                      <div className="rounded-xl bg-[#24161A] text-white p-5 space-y-4">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <div>
                            <p className="text-xs text-[#E8C5B0]">
                              Live Salary Preview · {formatMonthLabel(liveSalaryPreview.targetMonth)}
                            </p>
                            <h3 className="font-display text-lg font-semibold mt-0.5">
                              {liveSalaryPreview.worker.name}
                            </h3>
                          </div>
                          <div className="text-right">
                            <p className="text-[11px] text-[#D6CECA]">Estimated Net Salary</p>
                            <p className="font-mono tabular-nums text-2xl font-semibold text-white">
                              {formatLKR(liveSalaryPreview.after.netSalary)}
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-white/15 text-xs">
                          <div>
                            <p className="text-[#D6CECA]">Basic Salary</p>
                            <p className="font-mono tabular-nums font-semibold mt-0.5">
                              {formatLKR(liveSalaryPreview.after.basicSalary)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#D6CECA]">From these pages</p>
                            <p className="font-mono tabular-nums font-semibold text-[#E8C5B0] mt-0.5">
                              +{formatLKR(liveSalaryPreview.addedComm20 + liveSalaryPreview.addedComm25)}
                            </p>
                            <p className="text-[10px] text-[#D6CECA] font-mono tabular-nums">
                              20%: {formatLKR(liveSalaryPreview.addedComm20)} · 25%: {formatLKR(liveSalaryPreview.addedComm25)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#D6CECA]">Milestone Bonus</p>
                            <p className="font-mono tabular-nums font-semibold text-[#86EFAC] mt-0.5">
                              +{formatLKR(liveSalaryPreview.after.milestoneBonus)}
                            </p>
                            <p className="text-[10px] text-[#D6CECA] truncate">
                              {liveSalaryPreview.after.milestoneTierLabel}
                            </p>
                          </div>
                          <div>
                            <p className="text-[#D6CECA]">Late Deduction</p>
                            <p className="font-mono tabular-nums font-semibold text-[#FCA5A5] mt-0.5">
                              -{formatLKR(liveSalaryPreview.after.lateDeduction)}
                            </p>
                            <p className="text-[10px] text-[#D6CECA] font-mono tabular-nums">
                              {formatDurationMinutes(liveSalaryPreview.after.totalLateMinutes)} late
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                          <button
                            type="button"
                            onClick={() => handleSaveBatch(false)}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Save to Payroll</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveBatch(true)}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#8E3B56] hover:bg-[#A64867] text-white text-xs font-semibold cursor-pointer"
                          >
                            <span>Save &amp; Open Payroll Sheet</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Quick Manual Entry */}
          <section className="bg-white border border-[#E5DFDC] rounded-xl p-5">
            <h2 className="font-display text-base font-semibold text-[#1D1A18] mb-3">
              Add Single Work Entry Manually
            </h2>
            <form onSubmit={handleManualAdd} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-medium text-[#665E59] mb-1">Date</label>
                <input
                  type="date"
                  value={manualDate}
                  onChange={(e) => setManualDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5DFDC] text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#665E59] mb-1">Worker</label>
                <select
                  value={manualWorkerId || activeWorkers[0]?.id || ''}
                  onChange={(e) => setManualWorkerId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#E5DFDC] text-xs bg-white"
                >
                  {activeWorkers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#665E59] mb-1">Service</label>
                <input
                  type="text"
                  value={manualService}
                  onChange={(e) => setManualService(e.target.value)}
                  placeholder="e.g. Facial / Hair Cut"
                  className="w-full px-3 py-2 rounded-lg border border-[#E5DFDC] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#665E59] mb-1">Amount (Rs.)</label>
                <input
                  type="number"
                  min="1"
                  value={manualAmount}
                  onChange={(e) => setManualAmount(e.target.value)}
                  placeholder="0"
                  required
                  className="w-full px-3 py-2 rounded-lg border border-[#E5DFDC] text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#665E59] mb-1">Commission Tier</label>
                <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#F1EEEC] rounded-lg">
                  {([20, 25] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setManualRate(r)}
                      className={`py-1.5 rounded text-xs font-semibold cursor-pointer ${
                        manualRate === r ? 'bg-white text-[#8E3B56]' : 'text-[#665E59]'
                      }`}
                    >
                      {r}%
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#1D1A18] hover:bg-[#332E2B] text-white text-xs font-medium cursor-pointer h-[36px]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Entry</span>
              </button>
            </form>
          </section>

          {/* Commission Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-[#E5DFDC] rounded-xl p-5">
              <p className="text-xs text-[#665E59]">20% Tier Work · {formatMonthLabel(monthFilter)}</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#1D1A18] mt-1">
                {formatLKR(totals.comm20)}
              </p>
              <p className="text-xs text-[#665E59] mt-0.5 font-mono tabular-nums">
                From {formatLKR(totals.gross20)} gross work
              </p>
            </div>
            <div className="bg-white border border-[#E5DFDC] rounded-xl p-5">
              <p className="text-xs text-[#665E59]">25% Tier Work · {formatMonthLabel(monthFilter)}</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#1D1A18] mt-1">
                {formatLKR(totals.comm25)}
              </p>
              <p className="text-xs text-[#665E59] mt-0.5 font-mono tabular-nums">
                From {formatLKR(totals.gross25)} gross work
              </p>
            </div>
            <div className="bg-white border border-[#E5DFDC] rounded-xl p-5">
              <p className="text-xs text-[#665E59]">Total Commission Earned</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#8E3B56] mt-1">
                {formatLKR(totals.totalComm)}
              </p>
              <p className="text-xs text-[#665E59] mt-0.5">
                {filteredEntries.length} recorded jobs
              </p>
            </div>
          </div>

          {/* Saved Entries Ledger */}
          <section className="bg-white border border-[#E5DFDC] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5DFDC] flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-semibold text-[#1D1A18]">Saved Work Entries</h2>
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="month"
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-[#E5DFDC] text-xs font-mono"
                />
                <select
                  value={workerFilter}
                  onChange={(e) => setWorkerFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-[#E5DFDC] text-xs bg-white"
                >
                  <option value="all">All workers</option>
                  {workers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredEntries.length === 0 ? (
              <p className="px-6 py-12 text-center text-xs text-[#665E59]">
                No work book entries recorded for {formatMonthLabel(monthFilter)} yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[#F8F7F6] border-b border-[#E5DFDC] text-left text-xs font-medium text-[#665E59]">
                      <th className="py-3 px-6">Date</th>
                      <th className="py-3 px-4">Worker</th>
                      <th className="py-3 px-4">Service</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4 text-right">Rate</th>
                      <th className="py-3 px-4 text-right">Commission</th>
                      <th className="py-3 px-4" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5DFDC]">
                    {filteredEntries.map((entry) => (
                      <tr key={entry.id} className="hover:bg-[#F8F7F6]/70">
                        <td className="py-3 px-6 font-mono tabular-nums text-xs text-[#665E59] whitespace-nowrap">
                          {formatDateShort(entry.date)}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-[#1D1A18] whitespace-nowrap">
                          {workerMap.get(entry.workerId)?.name || 'Unknown'}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#1D1A18]">
                          {entry.service}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                          {formatLKR(entry.amount)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-medium text-[#8E3B56]">
                          {entry.commissionRate}%
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-[#1D1A18]">
                          {formatLKR(entry.commissionAmount)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onDeleteEntry(entry.id)}
                            className="p-1.5 text-[#665E59] hover:text-[#B91C1C] cursor-pointer"
                            aria-label="Delete entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Past Scanned Pages */}
          {workScans.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-lg font-semibold text-[#1D1A18]">Saved Book Page Images</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
                {workScans.slice(0, 18).map((scan) => (
                  <button
                    key={scan.id}
                    type="button"
                    onClick={() => {
                      setZoomImageUrl(scan.imageDataUrl);
                      setZoomLabel(
                        `Work Record Page · ${formatDateShort(scan.date)} · ${scan.entryCount} items`
                      );
                    }}
                    className="bg-white border border-[#E5DFDC] rounded-xl overflow-hidden text-left hover:border-[#8E3B56] transition-colors cursor-pointer"
                  >
                    <img
                      src={scan.imageDataUrl}
                      alt={`Scanned page ${scan.date}`}
                      className="w-full h-24 object-cover"
                    />
                    <div className="p-2">
                      <p className="font-mono text-[10px] text-[#665E59]">{scan.date}</p>
                      <p className="text-xs font-medium text-[#1D1A18] truncate">
                        {scan.entryCount} items
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {zoomImageUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-[#1D1A18]/70" onClick={() => setZoomImageUrl('')} />
          <div className="relative bg-white rounded-2xl border border-[#E5DFDC] max-w-3xl w-full overflow-hidden z-10">
            <div className="px-5 py-3.5 border-b border-[#E5DFDC] flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-[#1D1A18] truncate">{zoomLabel}</p>
              <button
                type="button"
                onClick={() => setZoomImageUrl('')}
                className="p-1.5 rounded-lg text-[#665E59] hover:bg-[#F1EEEC] cursor-pointer"
                aria-label="Close zoom preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#F8F7F6] max-h-[78vh] overflow-auto flex justify-center">
              <img
                src={zoomImageUrl}
                alt={zoomLabel}
                className="max-w-full rounded-lg border border-[#E5DFDC]"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
