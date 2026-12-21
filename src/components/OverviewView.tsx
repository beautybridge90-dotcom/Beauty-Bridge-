import React, { useMemo } from 'react';
import { Camera, UserPlus, BookOpen, FileSpreadsheet, ArrowRight, Clock } from 'lucide-react';
import type {
  AppView,
  AttendanceRecord,
  SalonNotification,
  SalonSettings,
  WorkBookEntry,
  Worker,
} from '../types';
import {
  calculateWorkerMonthlyPayroll,
  formatDurationMinutes,
  formatLKR,
  formatMonthLabel,
  formatTimeDisplay,
  getCurrentMonthKey,
  getTodayKey,
} from '../lib/payroll';
import { Avatar } from './Avatar';

const HERO_BANNER_SRC = '/src/assets/images/salon_studio_banner_1797821009502.jpg';

interface OverviewViewProps {
  workers: Worker[];
  attendance: AttendanceRecord[];
  workEntries: WorkBookEntry[];
  notifications: SalonNotification[];
  settings: SalonSettings;
  onNavigate: (view: AppView) => void;
  onLoadSampleData: () => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  workers,
  attendance,
  workEntries,
  notifications,
  settings,
  onNavigate,
  onLoadSampleData,
}) => {
  const todayKey = getTodayKey();
  const monthKey = getCurrentMonthKey();

  const activeWorkers = useMemo(() => workers.filter((w) => w.active), [workers]);
  const todayRecords = useMemo(
    () => attendance.filter((a) => a.date === todayKey),
    [attendance, todayKey]
  );

  const workerMap = useMemo(() => new Map(workers.map((w) => [w.id, w])), [workers]);

  const stats = useMemo(() => {
    const presentCount = todayRecords.length;
    const lateCount = todayRecords.filter((r) => r.lateMinutes > 0).length;
    const stillInSalon = todayRecords.filter((r) => r.checkInIso && !r.checkOutIso).length;
    const totalEstPayroll = activeWorkers.reduce((sum, w) => {
      return sum + calculateWorkerMonthlyPayroll(w, monthKey, attendance, workEntries, settings).netSalary;
    }, 0);
    return { presentCount, lateCount, stillInSalon, totalEstPayroll };
  }, [activeWorkers, attendance, workEntries, settings, monthKey, todayRecords]);

  return (
    <div className="space-y-8">
      {/* Studio Welcome Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-[#24161A] border border-[#E5DFDC]">
        <img
          src={HERO_BANNER_SRC}
          alt="Serene boutique salon interior"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-45"
        />
        <div className="relative bg-gradient-to-r from-[#1D1517]/92 via-[#1D1517]/75 to-[#1D1517]/30 px-6 py-8 md:px-10 md:py-10 flex flex-col md:flex-row md:items-end md:justify-between gap-6">
          <div className="max-w-xl">
            <p className="text-xs text-[#E8C5B0] font-medium">
              {formatMonthLabel(monthKey)} · Shift starts {settings.shiftStart} · Late fee {formatLKR(settings.lateRatePerHour)}/hr
            </p>
            <h1 className="font-display text-3xl md:text-4xl font-semibold text-white mt-2 tracking-tight [text-wrap:balance]">
              Daily salon attendance &amp; monthly payroll, simplified
            </h1>
            <p className="text-sm text-[#EDE6E3] mt-2.5 leading-relaxed max-w-lg">
              Mark arrivals and departures with facial recognition, scan 20% and 25% work record book pages, and export confirmed Excel pay sheets in one tap.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('checkin')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#8E3B56] hover:bg-[#6F2B42] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>Face Check-In</span>
            </button>
            {workers.length === 0 && (
              <button
                type="button"
                onClick={onLoadSampleData}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/25 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Load Sample Data</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5DFDC] rounded-xl p-5">
          <p className="text-xs font-medium text-[#665E59]">Present Today</p>
          <p className="font-mono tabular-nums text-2xl md:text-3xl font-semibold text-[#1D1A18] mt-2">
            {stats.presentCount}
            <span className="text-sm font-normal text-[#665E59]"> / {activeWorkers.length}</span>
          </p>
          <p className="text-xs text-[#665E59] mt-1.5">
            {stats.stillInSalon} currently in salon
          </p>
        </div>

        <div className="bg-white border border-[#E5DFDC] rounded-xl p-5">
          <p className="text-xs font-medium text-[#665E59]">Late Arrivals Today</p>
          <p className={`font-mono tabular-nums text-2xl md:text-3xl font-semibold mt-2 ${stats.lateCount > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
            {stats.lateCount}
          </p>
          <p className="text-xs text-[#665E59] mt-1.5">
            After {settings.shiftStart} ({formatLKR(settings.lateRatePerHour)}/hr)
          </p>
        </div>

        <div className="bg-white border border-[#E5DFDC] rounded-xl p-5">
          <p className="text-xs font-medium text-[#665E59]">Work Book Entries</p>
          <p className="font-mono tabular-nums text-2xl md:text-3xl font-semibold text-[#1D1A18] mt-2">
            {workEntries.filter((e) => e.date.startsWith(monthKey)).length}
          </p>
          <p className="text-xs text-[#665E59] mt-1.5">
            Logged for {formatMonthLabel(monthKey)}
          </p>
        </div>

        <div className="bg-white border border-[#E5DFDC] rounded-xl p-5">
          <p className="text-xs font-medium text-[#665E59]">Estimated Payroll</p>
          <p className="font-mono tabular-nums text-xl md:text-2xl font-semibold text-[#1D1A18] mt-2.5 truncate">
            {formatLKR(stats.totalEstPayroll)}
          </p>
          <p className="text-xs text-[#665E59] mt-1.5">
            Basic + Comm + Bonus − Late
          </p>
        </div>
      </section>

      {/* Main Split: Today's Attendance + Quick Actions / Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <section className="lg:col-span-2 bg-white border border-[#E5DFDC] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5DFDC] flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-semibold text-[#1D1A18]">Today&apos;s Attendance</h2>
              <p className="text-xs text-[#665E59] mt-0.5">
                {new Date().toLocaleDateString('en-US', {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('checkin')}
              className="text-xs font-medium text-[#8E3B56] hover:text-[#6F2B42] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <span>Record punch</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {activeWorkers.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-[#1D1A18]">No salon workers registered yet</p>
              <p className="text-xs text-[#665E59] mt-1.5 max-w-sm mx-auto">
                Register your team with their phone gallery photos so facial recognition can mark arrivals and departures automatically.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('workers')}
                className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1D1A18] hover:bg-[#332E2B] text-white text-xs font-medium transition-colors cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add First Worker</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E5DFDC] bg-[#F8F7F6] text-left text-xs font-medium text-[#665E59]">
                    <th className="py-3 px-6">Worker</th>
                    <th className="py-3 px-4">Check-In</th>
                    <th className="py-3 px-4">Check-Out</th>
                    <th className="py-3 px-4 text-right">Late Fee</th>
                    <th className="py-3 px-6 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5DFDC]">
                  {activeWorkers.map((worker) => {
                    const rec = todayRecords.find((r) => r.workerId === worker.id);
                    const isPresent = Boolean(rec?.checkInIso);
                    const isDone = Boolean(rec?.checkOutIso);
                    const isLate = Boolean(rec && rec.lateMinutes > 0);
                    return (
                      <tr key={worker.id} className="hover:bg-[#F8F7F6]/70 transition-colors">
                        <td className="py-3 px-6">
                          <div className="flex items-center gap-3">
                            <Avatar src={rec?.checkInPhoto || worker.photoDataUrl} name={worker.name} size="sm" />
                            <div className="min-w-0">
                              <p className="font-medium text-[#1D1A18] truncate">{worker.name}</p>
                              <p className="text-xs text-[#665E59] truncate">{worker.role}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#1D1A18]">
                          {formatTimeDisplay(rec?.checkInIso)}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#1D1A18]">
                          {formatTimeDisplay(rec?.checkOutIso)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                          {isLate ? (
                            <span className="text-[#B91C1C]">
                              -{formatLKR(rec!.lateDeduction)} ({formatDurationMinutes(rec!.lateMinutes)})
                            </span>
                          ) : (
                            <span className="text-[#665E59]">—</span>
                          )}
                        </td>
                        <td className="py-3 px-6 text-right text-xs font-medium whitespace-nowrap">
                          {!isPresent ? (
                            <span className="text-[#665E59]">Not arrived</span>
                          ) : isDone ? (
                            <span className="text-[#15803D]">Checked out</span>
                          ) : isLate ? (
                            <span className="text-[#B45309]">In salon · Late</span>
                          ) : (
                            <span className="text-[#15803D]">In salon · On time</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="space-y-6">
          {/* Quick Workflows */}
          <section className="bg-white border border-[#E5DFDC] rounded-xl p-6 space-y-3">
            <h2 className="font-display text-lg font-semibold text-[#1D1A18]">Quick Actions</h2>
            <button
              type="button"
              onClick={() => onNavigate('checkin')}
              className="w-full flex items-center justify-between px-4 py-3 rounded-lg bg-[#F8F7F6] hover:bg-[#F1EEEC] text-sm font-medium text-[#1D1A18] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Camera className="w-4 h-4 text-[#8E3B56]" />
                <span>Take Attendance Photo</span>
              </span>
              <ArrowRight className="w-4 h-4 text-[#665E59]" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('workbook')}
              className="w-full flex items-center justify-between px-4 py-3 rounded-lg bg-[#F8F7F6] hover:bg-[#F1EEEC] text-sm font-medium text-[#1D1A18] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <BookOpen className="w-4 h-4 text-[#8E3B56]" />
                <span>Scan Work Record Page</span>
              </span>
              <ArrowRight className="w-4 h-4 text-[#665E59]" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('payroll')}
              className="w-full flex items-center justify-between px-4 py-3 rounded-lg bg-[#F8F7F6] hover:bg-[#F1EEEC] text-sm font-medium text-[#1D1A18] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <FileSpreadsheet className="w-4 h-4 text-[#8E3B56]" />
                <span>Prepare Monthly Excel</span>
              </span>
              <ArrowRight className="w-4 h-4 text-[#665E59]" />
            </button>
          </section>

          {/* Recent Alerts */}
          <section className="bg-white border border-[#E5DFDC] rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E5DFDC] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#8E3B56]" />
              <h2 className="font-display text-lg font-semibold text-[#1D1A18]">Recent Activity</h2>
            </div>
            {notifications.length === 0 ? (
              <p className="px-6 py-8 text-xs text-[#665E59] text-center">
                Check-ins, departures, and scanned pages appear here.
              </p>
            ) : (
              <div className="divide-y divide-[#E5DFDC]">
                {notifications.slice(0, 4).map((n) => {
                  const worker = n.workerId ? workerMap.get(n.workerId) : undefined;
                  return (
                    <div key={n.id} className="px-6 py-3.5 flex items-start gap-3">
                      {worker ? (
                        <Avatar src={n.workerPhoto || worker.photoDataUrl} name={worker.name} size="sm" />
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[#1D1A18] truncate">{n.title}</p>
                        <p className="text-[11px] text-[#665E59] mt-0.5 line-clamp-2">{n.message}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
