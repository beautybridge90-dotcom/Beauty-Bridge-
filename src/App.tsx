import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Settings as SettingsIcon, Camera, CheckCircle2, X } from 'lucide-react';
import type {
  AppDatabase,
  AppView,
  AttendanceRecord,
  MonthlyPayrollSnapshot,
  SalonNotification,
  SalonSettings,
  WorkBookEntry,
  WorkBookScan,
  Worker,
} from './types';
import { createEmptyDatabase, loadAppDatabase, saveAppDatabase } from './lib/storage';
import {
  computeLateDeduction,
  computeLateMinutes,
  computeWorkedMinutes,
  formatDurationMinutes,
  formatLKR,
  formatMonthLabel,
  formatTimeDisplay,
  getTodayKey,
} from './lib/payroll';
import { playSalonChime, sendBrowserNotification } from './lib/notifications';
import { buildSampleDataset } from './lib/sampleData';
import { DEFAULT_APP_ICON, Sidebar } from './components/Sidebar';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { OverviewView } from './components/OverviewView';
import { CheckInView } from './components/CheckInView';
import { WorkersView } from './components/WorkersView';
import { WorkBookView } from './components/WorkBookView';
import { PayrollView } from './components/PayrollView';
import { SettingsView } from './components/SettingsView';

interface ToastMessage {
  id: string;
  title: string;
  message: string;
  tone: 'success' | 'warning' | 'info';
}

export default function App() {
  const [database, setDatabase] = useState<AppDatabase>(() => createEmptyDatabase());
  const [hydrated, setHydrated] = useState(false);
  const [activeView, setActiveView] = useState<AppView>('overview');
  const [notifOpen, setNotifOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Hydrate from IndexedDB on startup
  useEffect(() => {
    let active = true;
    loadAppDatabase().then((loaded) => {
      if (active) {
        setDatabase(loaded);
        setHydrated(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Persist changes back to IndexedDB
  useEffect(() => {
    if (!hydrated) return;
    saveAppDatabase(database).catch(() => {});
  }, [database, hydrated]);

  // Keep browser favicon and title synced with salon branding
  useEffect(() => {
    document.title = `${database.settings.salonName} — Salon Attendance & Payroll`;
    const iconHref = database.settings.customIconDataUrl || DEFAULT_APP_ICON;
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (link) {
      link.href = iconHref;
    }
  }, [database.settings.salonName, database.settings.customIconDataUrl]);

  const showToast = useCallback((title: string, message: string, tone: ToastMessage['tone'] = 'success') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: String(Date.now()), title, message, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4800);
  }, []);

  const pushNotification = useCallback(
    (entry: Omit<SalonNotification, 'id' | 'timestamp' | 'read'>) => {
      const notif: SalonNotification = {
        ...entry,
        id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        read: false,
      };
      setDatabase((prev) => ({
        ...prev,
        notifications: [notif, ...prev.notifications].slice(0, 120),
      }));
      if (database.settings.enableBrowserNotifications) {
        sendBrowserNotification(notif.title, notif.message, database.settings.customIconDataUrl);
      }
    },
    [database.settings.enableBrowserNotifications, database.settings.customIconDataUrl]
  );

  const unreadCount = useMemo(
    () => database.notifications.filter((n) => !n.read).length,
    [database.notifications]
  );

  const handleRecordAttendance = useCallback(
    (payload: {
      workerId: string;
      mode: 'check-in' | 'check-out';
      timestampIso: string;
      photoDataUrl: string;
      confidence?: number;
      method: 'face-ai' | 'manual';
    }) => {
      const worker = database.workers.find((w) => w.id === payload.workerId);
      if (!worker) return;

      const dateKey = payload.timestampIso.slice(0, 10) || getTodayKey();
      const timeStr = formatTimeDisplay(payload.timestampIso);

      let lateMins = 0;
      let lateDed = 0;

      setDatabase((prev) => {
        const existingIdx = prev.attendance.findIndex(
          (r) => r.workerId === payload.workerId && r.date === dateKey
        );
        const nextList = [...prev.attendance];

        if (payload.mode === 'check-in') {
          lateMins = computeLateMinutes(payload.timestampIso, prev.settings.shiftStart);
          lateDed = computeLateDeduction(lateMins, prev.settings.lateRatePerHour);

          if (existingIdx >= 0) {
            const existing = nextList[existingIdx];
            nextList[existingIdx] = {
              ...existing,
              checkInIso: payload.timestampIso,
              checkInPhoto: payload.photoDataUrl || existing.checkInPhoto,
              checkInConfidence: payload.confidence,
              checkInMethod: payload.method,
              lateMinutes: lateMins,
              lateDeduction: lateDed,
              workedMinutes: computeWorkedMinutes(payload.timestampIso, existing.checkOutIso),
            };
          } else {
            const record: AttendanceRecord = {
              id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              workerId: payload.workerId,
              date: dateKey,
              checkInIso: payload.timestampIso,
              checkInPhoto: payload.photoDataUrl,
              checkInConfidence: payload.confidence,
              checkInMethod: payload.method,
              lateMinutes: lateMins,
              lateDeduction: lateDed,
              workedMinutes: 0,
            };
            nextList.unshift(record);
          }
        } else {
          if (existingIdx >= 0) {
            const existing = nextList[existingIdx];
            nextList[existingIdx] = {
              ...existing,
              checkOutIso: payload.timestampIso,
              checkOutPhoto: payload.photoDataUrl || existing.checkOutPhoto,
              checkOutConfidence: payload.confidence,
              checkOutMethod: payload.method,
              workedMinutes: computeWorkedMinutes(existing.checkInIso, payload.timestampIso),
            };
          } else {
            const record: AttendanceRecord = {
              id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              workerId: payload.workerId,
              date: dateKey,
              checkOutIso: payload.timestampIso,
              checkOutPhoto: payload.photoDataUrl,
              checkOutConfidence: payload.confidence,
              checkOutMethod: payload.method,
              lateMinutes: 0,
              lateDeduction: 0,
              workedMinutes: 0,
            };
            nextList.unshift(record);
          }
        }

        return { ...prev, attendance: nextList };
      });

      if (payload.mode === 'check-in') {
        const computedLate = computeLateMinutes(payload.timestampIso, database.settings.shiftStart);
        const computedDed = computeLateDeduction(computedLate, database.settings.lateRatePerHour);
        const isLate = computedLate > 0;
        const msg = isLate
          ? `Arrived at ${timeStr} (${formatDurationMinutes(computedLate)} late, -${formatLKR(computedDed)})`
          : `Arrived on time at ${timeStr}`;
        pushNotification({
          type: 'check-in',
          title: `${worker.name} checked in`,
          message: msg,
          workerId: worker.id,
          workerPhoto: payload.photoDataUrl || worker.photoDataUrl,
          isLate,
        });
        showToast(`${worker.name} checked in`, msg, isLate ? 'warning' : 'success');
        if (database.settings.enableSoundAlerts) playSalonChime('arrival');
      } else {
        const msg = `Departed the salon at ${timeStr}`;
        pushNotification({
          type: 'check-out',
          title: `${worker.name} checked out`,
          message: msg,
          workerId: worker.id,
          workerPhoto: payload.photoDataUrl || worker.photoDataUrl,
        });
        showToast(`${worker.name} checked out`, msg, 'info');
        if (database.settings.enableSoundAlerts) playSalonChime('departure');
      }
    },
    [database.settings, database.workers, pushNotification, showToast]
  );

  const handleAddWorker = useCallback(
    (worker: Worker) => {
      setDatabase((prev) => ({ ...prev, workers: [worker, ...prev.workers] }));
      pushNotification({
        type: 'worker',
        title: 'Worker registered',
        message: `${worker.name} (${worker.role}) added with basic salary ${formatLKR(worker.basicSalary)}.`,
        workerId: worker.id,
        workerPhoto: worker.photoDataUrl,
      });
      showToast('Worker registered', `${worker.name} is ready for face check-in.`, 'success');
    },
    [pushNotification, showToast]
  );

  const handleUpdateWorker = useCallback(
    (worker: Worker) => {
      setDatabase((prev) => ({
        ...prev,
        workers: prev.workers.map((w) => (w.id === worker.id ? worker : w)),
      }));
      showToast('Profile updated', `Saved changes for ${worker.name}.`, 'success');
    },
    [showToast]
  );

  const handleDeleteWorker = useCallback(
    (workerId: string) => {
      setDatabase((prev) => ({
        ...prev,
        workers: prev.workers.filter((w) => w.id !== workerId),
      }));
      showToast('Worker removed', 'Profile removed from active roster.', 'info');
    },
    [showToast]
  );

  const handleSaveEntries = useCallback(
    (entries: WorkBookEntry[], scans?: WorkBookScan[]) => {
      setDatabase((prev) => ({
        ...prev,
        workEntries: [...entries, ...prev.workEntries],
        workScans: scans && scans.length > 0 ? [...scans, ...prev.workScans] : prev.workScans,
      }));
      const totalAmt = entries.reduce((s, e) => s + e.amount, 0);
      pushNotification({
        type: 'workbook',
        title: 'Work entries saved',
        message: `Added ${entries.length} job${entries.length === 1 ? '' : 's'} totaling ${formatLKR(totalAmt)}.`,
      });
      showToast(
        'Entries saved to payroll',
        `${entries.length} work record${entries.length === 1 ? '' : 's'} added.`,
        'success'
      );
    },
    [pushNotification, showToast]
  );

  const handleDeleteEntry = useCallback((entryId: string) => {
    setDatabase((prev) => ({
      ...prev,
      workEntries: prev.workEntries.filter((e) => e.id !== entryId),
    }));
  }, []);

  const handleConfirmPayroll = useCallback(
    (snapshot: MonthlyPayrollSnapshot, fileName: string) => {
      setDatabase((prev) => ({
        ...prev,
        payrollSnapshots: [
          snapshot,
          ...prev.payrollSnapshots.filter((s) => s.monthKey !== snapshot.monthKey),
        ],
      }));
      const msg = `${formatMonthLabel(snapshot.monthKey)} confirmed (${formatLKR(snapshot.totalNetPayroll)}). Downloaded ${fileName}.`;
      pushNotification({
        type: 'payroll',
        title: 'Monthly payroll confirmed',
        message: msg,
      });
      showToast('Excel payroll downloaded', msg, 'success');
      if (database.settings.enableSoundAlerts) playSalonChime('alert');
    },
    [database.settings.enableSoundAlerts, pushNotification, showToast]
  );

  const handleSaveSettings = useCallback((settings: SalonSettings) => {
    setDatabase((prev) => ({ ...prev, settings }));
  }, []);

  const handleLoadSampleData = useCallback(() => {
    const sample = buildSampleDataset();
    setDatabase((prev) => ({
      ...prev,
      workers: sample.workers,
      attendance: sample.attendance,
      workEntries: sample.workEntries,
    }));
    showToast(
      'Sample salon data loaded',
      'Added 3 sample workers, today’s check-ins, and sample 20%/25% work records.',
      'info'
    );
  }, [showToast]);

  const handleImportDatabase = useCallback(
    (nextDb: AppDatabase) => {
      setDatabase(nextDb);
      showToast('Backup restored', 'All salon records have been restored.', 'success');
    },
    [showToast]
  );

  const handleResetAllData = useCallback(() => {
    setDatabase(createEmptyDatabase());
    showToast('Data cleared', 'All local salon records have been reset.', 'info');
  }, [showToast]);

  const handleMarkAllRead = useCallback(() => {
    setDatabase((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
  }, []);

  const handleClearNotifications = useCallback(() => {
    setDatabase((prev) => ({ ...prev, notifications: [] }));
  }, []);

  const viewTitle: Record<AppView, string> = {
    overview: 'Overview',
    checkin: 'Face Check-In',
    workers: 'Workers',
    workbook: 'Work Record Book',
    payroll: 'Payroll',
    settings: 'Settings',
  };

  return (
    <div className="min-h-screen flex bg-[#F8F7F6] text-[#1D1A18]">
      <Sidebar
        activeView={activeView}
        onNavigate={setActiveView}
        salonName={database.settings.salonName}
        customIconUrl={database.settings.customIconDataUrl}
        unreadCount={unreadCount}
        onOpenNotifications={() => setNotifOpen(true)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Utility Header */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-[#E5DFDC] px-4 sm:px-6 lg:px-8 h-14 lg:h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={database.settings.customIconDataUrl || DEFAULT_APP_ICON}
              alt={database.settings.salonName}
              referrerPolicy="no-referrer"
              className="lg:hidden w-8 h-8 rounded-lg object-cover border border-[#E5DFDC] shrink-0"
            />
            <div className="min-w-0">
              <span className="lg:hidden font-display text-base font-semibold text-[#1D1A18] truncate block">
                {database.settings.salonName}
              </span>
              <span className="hidden lg:block text-sm font-medium text-[#665E59] whitespace-nowrap">
                {database.settings.salonName} <span aria-hidden="true" className="mx-1.5 text-[#D6CECA]">/</span>{' '}
                <span className="text-[#1D1A18]">{viewTitle[activeView]}</span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeView !== 'checkin' && (
              <button
                type="button"
                onClick={() => setActiveView('checkin')}
                className="hidden sm:inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#8E3B56] hover:bg-[#6F2B42] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Check-In</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              className="relative p-2 rounded-lg text-[#1D1A18] hover:bg-[#F1EEEC] transition-colors cursor-pointer"
              aria-label="Open notifications"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#8E3B56] text-white text-[10px] font-mono font-semibold flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveView('settings')}
              className="lg:hidden p-2 rounded-lg text-[#1D1A18] hover:bg-[#F1EEEC] transition-colors cursor-pointer"
              aria-label="Open settings"
            >
              <SettingsIcon className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Live Arrival/Departure Toast */}
        {toast && (
          <div className="fixed top-20 right-4 sm:right-6 z-50 max-w-sm w-[calc(100%-2rem)] bg-[#1D1A18] text-white rounded-xl p-4 shadow-lg border border-white/10 flex items-start gap-3">
            <CheckCircle2
              className={`w-5 h-5 shrink-0 mt-0.5 ${
                toast.tone === 'warning' ? 'text-[#F59E0B]' : 'text-[#4ADE80]'
              }`}
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{toast.title}</p>
              <p className="text-xs text-[#D6CECA] mt-0.5 leading-relaxed">{toast.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-[#D6CECA] hover:text-white cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10 max-w-7xl w-full mx-auto">
          {!hydrated ? (
            <div className="py-24 text-center text-sm text-[#665E59]">
              Loading {database.settings.salonName}...
            </div>
          ) : activeView === 'overview' ? (
            <OverviewView
              workers={database.workers}
              attendance={database.attendance}
              workEntries={database.workEntries}
              notifications={database.notifications}
              settings={database.settings}
              onNavigate={setActiveView}
              onLoadSampleData={handleLoadSampleData}
            />
          ) : activeView === 'checkin' ? (
            <CheckInView
              workers={database.workers}
              attendance={database.attendance}
              settings={database.settings}
              onRecordAttendance={handleRecordAttendance}
              onNavigateWorkers={() => setActiveView('workers')}
            />
          ) : activeView === 'workers' ? (
            <WorkersView
              workers={database.workers}
              attendance={database.attendance}
              workEntries={database.workEntries}
              settings={database.settings}
              onAddWorker={handleAddWorker}
              onUpdateWorker={handleUpdateWorker}
              onDeleteWorker={handleDeleteWorker}
            />
          ) : activeView === 'workbook' ? (
            <WorkBookView
              workers={database.workers}
              attendance={database.attendance}
              workEntries={database.workEntries}
              workScans={database.workScans}
              settings={database.settings}
              onSaveSettings={handleSaveSettings}
              onSaveEntries={handleSaveEntries}
              onDeleteEntry={handleDeleteEntry}
              onNavigateWorkers={() => setActiveView('workers')}
              onNavigatePayroll={() => setActiveView('payroll')}
            />
          ) : activeView === 'payroll' ? (
            <PayrollView
              workers={database.workers}
              attendance={database.attendance}
              workEntries={database.workEntries}
              settings={database.settings}
              snapshots={database.payrollSnapshots}
              onConfirmPayroll={handleConfirmPayroll}
            />
          ) : (
            <SettingsView
              settings={database.settings}
              database={database}
              onSaveSettings={handleSaveSettings}
              onImportDatabase={handleImportDatabase}
              onResetAllData={handleResetAllData}
            />
          )}
        </main>
      </div>

      <NotificationsDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        notifications={database.notifications}
        onMarkAllRead={handleMarkAllRead}
        onClearAll={handleClearNotifications}
      />
    </div>
  );
}
