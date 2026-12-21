import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  RefreshCw,
  Upload,
  CheckCircle2,
  AlertTriangle,
  ScanFace,
  RotateCcw,
  Clock,
} from 'lucide-react';
import type { AttendanceRecord, SalonSettings, Worker } from '../types';
import { captureVideoFrame, compressImageFile } from '../lib/imageUtils';
import {
  computeLateDeduction,
  computeLateMinutes,
  formatDurationMinutes,
  formatLKR,
  formatTimeDisplay,
  getTodayKey,
} from '../lib/payroll';
import { Avatar } from './Avatar';

interface CheckInViewProps {
  workers: Worker[];
  attendance: AttendanceRecord[];
  settings: SalonSettings;
  onRecordAttendance: (payload: {
    workerId: string;
    mode: 'check-in' | 'check-out';
    timestampIso: string;
    photoDataUrl: string;
    confidence?: number;
    method: 'face-ai' | 'manual';
  }) => void;
  onNavigateWorkers: () => void;
}

interface MatchResult {
  faceDetected: boolean;
  multipleFaces: boolean;
  matchedWorkerId: string;
  matchedWorkerName: string;
  confidence: number;
  reasoning: string;
  candidates: Array<{ workerId: string; workerName: string; score: number }>;
}

export const CheckInView: React.FC<CheckInViewProps> = ({
  workers,
  attendance,
  settings,
  onRecordAttendance,
  onNavigateWorkers,
}) => {
  const activeWorkers = useMemo(() => workers.filter((w) => w.active), [workers]);
  const workersWithPhotos = useMemo(
    () => activeWorkers.filter((w) => w.photoDataUrl && w.photoDataUrl.startsWith('data:image/')),
    [activeWorkers]
  );

  const [mode, setMode] = useState<'check-in' | 'check-out'>(() =>
    new Date().getHours() >= 15 ? 'check-out' : 'check-in'
  );
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [capturedPhoto, setCapturedPhoto] = useState<string>('');
  const [capturedIso, setCapturedIso] = useState<string>('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [matchResult, setMatchResult] = useState<MatchResult | null>(null);
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>('');
  const [nowTime, setNowTime] = useState(() => new Date());

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const todayKey = getTodayKey();
  const todayRecords = useMemo(
    () => attendance.filter((a) => a.date === todayKey),
    [attendance, todayKey]
  );
  const workerMap = useMemo(() => new Map(workers.map((w) => [w.id, w])), [workers]);

  useEffect(() => {
    const id = setInterval(() => setNowTime(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const startCamera = async (desiredFacing: 'user' | 'environment' = facingMode) => {
    setCameraError('');
    setScanError('');
    stopCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera access is not available in this browser. Use "Upload Photo" instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: desiredFacing,
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setCameraError('Could not access camera. Please allow camera permission or upload a photo.');
    }
  };

  const runFaceRecognition = async (photoDataUrl: string) => {
    if (workersWithPhotos.length === 0) {
      setScanError('Register at least one worker with a gallery photo to run facial recognition.');
      return;
    }
    setScanning(true);
    setScanError('');
    setMatchResult(null);
    try {
      const response = await fetch('/api/attendance/recognize-face', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          capturedImage: photoDataUrl,
          workers: workersWithPhotos.map((w) => ({
            id: w.id,
            name: w.name,
            photo: w.photoDataUrl,
          })),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || 'Facial recognition request failed.');
      }
      const result = data as MatchResult;
      setMatchResult(result);
      if (result.matchedWorkerId) {
        setSelectedWorkerId(result.matchedWorkerId);
        // Auto-suggest check-out if already checked in today without checking out
        const existingToday = todayRecords.find((r) => r.workerId === result.matchedWorkerId);
        if (existingToday?.checkInIso && !existingToday?.checkOutIso) {
          setMode('check-out');
        }
      } else if (result.candidates?.length > 0) {
        setSelectedWorkerId(result.candidates[0].workerId);
      }
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Unable to verify face right now.');
    } finally {
      setScanning(false);
    }
  };

  const handleCaptureFrame = async () => {
    if (!videoRef.current) return;
    const frame = captureVideoFrame(videoRef.current, 800, 0.85, facingMode === 'user');
    if (!frame) {
      setCameraError('Could not capture camera frame. Please try again.');
      return;
    }
    const iso = new Date().toISOString();
    setCapturedPhoto(frame);
    setCapturedIso(iso);
    stopCamera();
    await runFaceRecognition(frame);
  };

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanError('');
    setCameraError('');
    try {
      const compressed = await compressImageFile(file, 800, 0.85);
      const iso = new Date().toISOString();
      setCapturedPhoto(compressed);
      setCapturedIso(iso);
      stopCamera();
      await runFaceRecognition(compressed);
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Failed to load photo.');
    }
  };

  const handleFlipCamera = () => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(next);
    if (cameraActive) {
      startCamera(next);
    }
  };

  const handleReset = () => {
    setCapturedPhoto('');
    setCapturedIso('');
    setMatchResult(null);
    setScanError('');
    setSelectedWorkerId('');
  };

  const handleConfirm = () => {
    if (!selectedWorkerId) return;
    const isAiMatch = Boolean(matchResult?.matchedWorkerId && matchResult.matchedWorkerId === selectedWorkerId);
    onRecordAttendance({
      workerId: selectedWorkerId,
      mode,
      timestampIso: capturedIso || new Date().toISOString(),
      photoDataUrl: capturedPhoto,
      confidence: isAiMatch ? matchResult?.confidence : undefined,
      method: isAiMatch ? 'face-ai' : 'manual',
    });
    handleReset();
  };

  const previewTimestamp = capturedIso || nowTime.toISOString();
  const previewLateMins =
    mode === 'check-in' ? computeLateMinutes(previewTimestamp, settings.shiftStart) : 0;
  const previewLateDed = computeLateDeduction(previewLateMins, settings.lateRatePerHour);
  const selectedWorker = selectedWorkerId ? workerMap.get(selectedWorkerId) : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#1D1A18] tracking-tight">
            Face Check-In &amp; Out
          </h1>
          <p className="text-sm text-[#665E59] mt-1">
            Show a worker&apos;s face to your phone camera to mark arrival or departure time automatically.
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="font-mono tabular-nums text-xl font-semibold text-[#1D1A18]">
              {nowTime.toLocaleTimeString('en-US', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: true,
              })}
            </p>
            <p className="text-xs text-[#665E59]">
              Shift start {settings.shiftStart} · {formatLKR(settings.lateRatePerHour)}/hr late
            </p>
          </div>
        </div>
      </div>

      {activeWorkers.length === 0 ? (
        <div className="bg-white border border-[#E5DFDC] rounded-xl px-6 py-16 text-center">
          <ScanFace className="w-10 h-10 text-[#8E3B56] mx-auto" />
          <p className="text-base font-medium text-[#1D1A18] mt-4">Register your team first</p>
          <p className="text-sm text-[#665E59] mt-1.5 max-w-md mx-auto">
            Add workers and import their photos from your gallery so facial recognition can identify them when checking in.
          </p>
          <button
            type="button"
            onClick={onNavigateWorkers}
            className="mt-6 px-5 py-2.5 rounded-lg bg-[#8E3B56] hover:bg-[#6F2B42] text-white text-sm font-medium cursor-pointer"
          >
            Go to Workers
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Camera / Snapshot Panel */}
          <section className="lg:col-span-7 bg-white border border-[#E5DFDC] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E5DFDC] flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center p-1 bg-[#F1EEEC] rounded-lg">
                <button
                  type="button"
                  onClick={() => setMode('check-in')}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'check-in'
                      ? 'bg-white text-[#8E3B56] shadow-xs'
                      : 'text-[#665E59] hover:text-[#1D1A18]'
                  }`}
                >
                  Morning Arrival
                </button>
                <button
                  type="button"
                  onClick={() => setMode('check-out')}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'check-out'
                      ? 'bg-white text-[#8E3B56] shadow-xs'
                      : 'text-[#665E59] hover:text-[#1D1A18]'
                  }`}
                >
                  End of Day Leave
                </button>
              </div>

              <span className="text-xs text-[#665E59] font-mono tabular-nums">
                {workersWithPhotos.length} faces registered
              </span>
            </div>

            <div className="relative bg-[#1D1A18] aspect-[4/3] w-full flex items-center justify-center overflow-hidden">
              {capturedPhoto ? (
                <img
                  src={capturedPhoto}
                  alt="Captured attendance photo"
                  className="w-full h-full object-cover"
                />
              ) : (
                <>
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className={`w-full h-full object-cover ${
                      facingMode === 'user' ? 'scale-x-[-1]' : ''
                    } ${cameraActive ? 'block' : 'hidden'}`}
                  />
                  {cameraActive && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="w-48 h-60 sm:w-56 sm:h-72 rounded-full border-2 border-white/70 border-dashed" />
                    </div>
                  )}
                  {!cameraActive && (
                    <div className="text-center px-6 py-10 max-w-sm">
                      <ScanFace className="w-12 h-12 text-[#E8C5B0] mx-auto opacity-80" />
                      <p className="text-sm font-medium text-white mt-3">
                        Ready for face check-in
                      </p>
                      <p className="text-xs text-[#D6CECA] mt-1">
                        Open your phone camera to snap the worker&apos;s face, or upload a photo taken today.
                      </p>
                    </div>
                  )}
                </>
              )}

              {scanning && (
                <div className="absolute inset-0 bg-[#1D1A18]/65 flex flex-col items-center justify-center text-white px-4 text-center">
                  <RefreshCw className="w-8 h-8 animate-spin text-[#E8C5B0]" />
                  <p className="text-sm font-medium mt-3">Matching face with registered workers...</p>
                </div>
              )}
            </div>

            {cameraError && (
              <p className="px-5 py-3 text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] border-t border-[#FECACA]">
                {cameraError}
              </p>
            )}

            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3 bg-[#F8F7F6] border-t border-[#E5DFDC]">
              {capturedPhoto ? (
                <>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-[#E5DFDC] text-xs font-medium text-[#1D1A18] hover:bg-[#F1EEEC] cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Retake Photo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runFaceRecognition(capturedPhoto)}
                    disabled={scanning || workersWithPhotos.length === 0}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1D1A18] hover:bg-[#332E2B] text-white text-xs font-medium disabled:opacity-50 cursor-pointer"
                  >
                    <ScanFace className="w-4 h-4" />
                    <span>{scanning ? 'Matching...' : 'Re-run Face Match'}</span>
                  </button>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {!cameraActive ? (
                      <button
                        type="button"
                        onClick={() => startCamera()}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#8E3B56] hover:bg-[#6F2B42] text-white text-sm font-medium transition-colors cursor-pointer"
                      >
                        <Camera className="w-4 h-4" />
                        <span>Open Camera</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={handleCaptureFrame}
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#8E3B56] hover:bg-[#6F2B42] text-white text-sm font-medium transition-colors cursor-pointer"
                        >
                          <Camera className="w-4 h-4" />
                          <span>Capture Face</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleFlipCamera}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-white border border-[#E5DFDC] text-xs font-medium text-[#1D1A18] hover:bg-[#F1EEEC] cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Flip</span>
                        </button>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => uploadInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-[#E5DFDC] text-xs font-medium text-[#1D1A18] hover:bg-[#F1EEEC] cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Upload Photo</span>
                  </button>
                  <input
                    ref={uploadInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleUploadPhoto}
                    className="hidden"
                  />
                </>
              )}
            </div>
          </section>

          {/* Match Verification & Confirm Panel */}
          <section className="lg:col-span-5 bg-white border border-[#E5DFDC] rounded-2xl p-6 space-y-5">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#1D1A18]">
                Verification &amp; Time Log
              </h2>
              <p className="text-xs text-[#665E59] mt-0.5">
                Confirm the matched worker to record the exact timestamp and notify you.
              </p>
            </div>

            {scanError && (
              <div className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
                {scanError}
              </div>
            )}

            {matchResult && (
              <div
                className={`p-4 rounded-xl border text-xs space-y-2 ${
                  matchResult.matchedWorkerId
                    ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#14532D]'
                    : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm">
                  {matchResult.matchedWorkerId ? (
                    <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0" />
                  )}
                  <span>
                    {matchResult.matchedWorkerId
                      ? `Matched: ${matchResult.matchedWorkerName} (${matchResult.confidence}%)`
                      : matchResult.multipleFaces
                      ? 'Multiple faces detected'
                      : !matchResult.faceDetected
                      ? 'No clear face detected'
                      : 'Low confidence match — verify manually'}
                  </span>
                </div>
                {matchResult.reasoning && (
                  <p className="leading-relaxed opacity-90">{matchResult.reasoning}</p>
                )}
              </div>
            )}

            {/* Side-by-side portrait confirmation */}
            {selectedWorker && (
              <div className="flex items-center gap-4 p-4 rounded-xl bg-[#F8F7F6] border border-[#E5DFDC]">
                <Avatar src={selectedWorker.photoDataUrl} name={selectedWorker.name} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="font-display text-base font-semibold text-[#1D1A18] truncate">
                    {selectedWorker.name}
                  </p>
                  <p className="text-xs text-[#665E59] truncate">{selectedWorker.role}</p>
                  <p className="text-xs text-[#1D1A18] mt-1 font-mono tabular-nums">
                    {mode === 'check-in' ? 'Arrival' : 'Departure'}: {formatTimeDisplay(previewTimestamp)}
                  </p>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#1D1A18] mb-1.5">
                Worker (confirm or select manually)
              </label>
              <select
                value={selectedWorkerId}
                onChange={(e) => setSelectedWorkerId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-white border border-[#E5DFDC] text-sm text-[#1D1A18]"
              >
                <option value="">Select worker...</option>
                {activeWorkers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} — {w.role}
                  </option>
                ))}
              </select>
            </div>

            {/* Live Late Fee Preview */}
            {mode === 'check-in' && (
              <div className="p-4 rounded-xl bg-[#F8F7F6] border border-[#E5DFDC] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Clock className={`w-4 h-4 ${previewLateMins > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}`} />
                  <div>
                    <p className="text-xs font-semibold text-[#1D1A18]">
                      {previewLateMins > 0
                        ? `${formatDurationMinutes(previewLateMins)} late after ${settings.shiftStart}`
                        : `On time (shift starts ${settings.shiftStart})`}
                    </p>
                    <p className="text-[11px] text-[#665E59]">
                      Deduction rate: {formatLKR(settings.lateRatePerHour)}/hr pro-rated per minute
                    </p>
                  </div>
                </div>
                <span
                  className={`font-mono tabular-nums text-sm font-semibold shrink-0 ${
                    previewLateMins > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                  }`}
                >
                  {previewLateMins > 0 ? `-${formatLKR(previewLateDed)}` : 'Rs. 0'}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={handleConfirm}
              disabled={!selectedWorkerId}
              className="w-full py-3 rounded-lg bg-[#8E3B56] hover:bg-[#6F2B42] disabled:bg-[#D6CECA] text-white text-sm font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {mode === 'check-in' ? 'Confirm Morning Arrival' : 'Confirm End of Day Departure'}
            </button>
          </section>
        </div>
      )}

      {/* Today's Log */}
      {todayRecords.length > 0 && (
        <section className="bg-white border border-[#E5DFDC] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5DFDC]">
            <h2 className="font-display text-lg font-semibold text-[#1D1A18]">
              Today&apos;s Recorded Punches
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5DFDC] bg-[#F8F7F6] text-left text-xs font-medium text-[#665E59]">
                  <th className="py-3 px-6">Worker</th>
                  <th className="py-3 px-4">Arrival</th>
                  <th className="py-3 px-4">Departure</th>
                  <th className="py-3 px-4">Hours</th>
                  <th className="py-3 px-4 text-right">Late Deduction</th>
                  <th className="py-3 px-6 text-right">Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFDC]">
                {todayRecords.map((rec) => {
                  const w = workerMap.get(rec.workerId);
                  return (
                    <tr key={rec.id}>
                      <td className="py-3 px-6">
                        <div className="flex items-center gap-3">
                          <Avatar src={rec.checkInPhoto || w?.photoDataUrl} name={w?.name || 'Worker'} size="sm" />
                          <span className="font-medium text-[#1D1A18]">{w?.name || 'Unknown'}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs">
                        {formatTimeDisplay(rec.checkInIso)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs">
                        {formatTimeDisplay(rec.checkOutIso)}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#665E59]">
                        {rec.workedMinutes > 0 ? formatDurationMinutes(rec.workedMinutes) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                        {rec.lateMinutes > 0 ? (
                          <span className="text-[#B91C1C]">
                            -{formatLKR(rec.lateDeduction)} ({formatDurationMinutes(rec.lateMinutes)})
                          </span>
                        ) : (
                          <span className="text-[#15803D]">On time</span>
                        )}
                      </td>
                      <td className="py-3 px-6 text-right text-xs text-[#665E59]">
                        {rec.checkInMethod === 'face-ai'
                          ? `Face verified${rec.checkInConfidence ? ` (${rec.checkInConfidence}%)` : ''}`
                          : 'Manual'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
