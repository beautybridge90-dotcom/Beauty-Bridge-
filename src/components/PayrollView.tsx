import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  CheckCircle2,
  Download,
  ChevronDown,
  ChevronUp,
  Award,
} from 'lucide-react';
import type {
  AttendanceRecord,
  MonthlyPayrollSnapshot,
  SalonSettings,
  WorkBookEntry,
  Worker,
} from '../types';
import {
  calculateWorkerMonthlyPayroll,
  formatDurationMinutes,
  formatLKR,
  formatMonthLabel,
  getCurrentMonthKey,
} from '../lib/payroll';
import { exportPayrollToExcel } from '../lib/excelExport';

interface PayrollViewProps {
  workers: Worker[];
  attendance: AttendanceRecord[];
  workEntries: WorkBookEntry[];
  settings: SalonSettings;
  snapshots: MonthlyPayrollSnapshot[];
  onConfirmPayroll: (snapshot: MonthlyPayrollSnapshot, fileName: string) => void;
}

export const PayrollView: React.FC<PayrollViewProps> = ({
  workers,
  attendance,
  workEntries,
  settings,
  snapshots,
  onConfirmPayroll,
}) => {
  const [monthKey, setMonthKey] = useState(getCurrentMonthKey());
  const [expandedWorkerId, setExpandedWorkerId] = useState<string | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  const activeWorkers = useMemo(() => workers.filter((w) => w.active), [workers]);

  const rows = useMemo(() => {
    return activeWorkers.map((w) =>
      calculateWorkerMonthlyPayroll(w, monthKey, attendance, workEntries, settings)
    );
  }, [activeWorkers, monthKey, attendance, workEntries, settings]);

  const existingSnapshot = useMemo(
    () => snapshots.find((s) => s.monthKey === monthKey),
    [snapshots, monthKey]
  );

  const totals = useMemo(() => {
    return rows.reduce(
      (acc, r) => ({
        basic: acc.basic + r.basicSalary,
        comm20: acc.comm20 + r.commission20,
        comm25: acc.comm25 + r.commission25,
        totalComm: acc.totalComm + r.totalCommission,
        bonuses: acc.bonuses + r.milestoneBonus,
        deductions: acc.deductions + r.lateDeduction,
        net: acc.net + r.netSalary,
      }),
      { basic: 0, comm20: 0, comm25: 0, totalComm: 0, bonuses: 0, deductions: 0, net: 0 }
    );
  }, [rows]);

  const handleDownloadDraft = () => {
    exportPayrollToExcel({
      monthKey,
      salonName: settings.salonName,
      settings,
      rows,
      workers,
      attendance,
      workEntries,
      isConfirmed: false,
    });
  };

  const handleConfirmAndExport = () => {
    const snapshot: MonthlyPayrollSnapshot = {
      id: `pay-${monthKey}-${Date.now()}`,
      monthKey,
      confirmedAt: new Date().toISOString(),
      salonName: settings.salonName,
      shiftStart: settings.shiftStart,
      lateRatePerHour: settings.lateRatePerHour,
      rows,
      totalNetPayroll: Math.round(totals.net * 100) / 100,
      totalCommission: Math.round(totals.totalComm * 100) / 100,
      totalBonuses: Math.round(totals.bonuses * 100) / 100,
      totalDeductions: Math.round(totals.deductions * 100) / 100,
    };

    const fileName = exportPayrollToExcel({
      monthKey,
      salonName: settings.salonName,
      settings,
      rows,
      workers,
      attendance,
      workEntries,
      snapshot,
      isConfirmed: true,
    });

    onConfirmPayroll(snapshot, fileName);
    setShowConfirmModal(false);
  };

  const handleRedownloadSnapshot = (snap: MonthlyPayrollSnapshot) => {
    exportPayrollToExcel({
      monthKey: snap.monthKey,
      salonName: snap.salonName,
      settings,
      rows: snap.rows,
      workers,
      attendance,
      workEntries,
      snapshot: snap,
      isConfirmed: true,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#1D1A18] tracking-tight">
            Monthly Payroll Sheet
          </h1>
          <p className="text-sm text-[#665E59] mt-1">
            All workers earn both 20% &amp; 25% commissions per book entry + basic {formatLKR(settings.defaultBasicSalary)} + milestone bonuses − late fees ({formatLKR(settings.lateRatePerHour)}/hr after {settings.shiftStart}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="month"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
            className="px-3.5 py-2.5 rounded-lg bg-white border border-[#E5DFDC] text-xs font-mono text-[#1D1A18]"
          />
          <button
            type="button"
            onClick={handleDownloadDraft}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-[#E5DFDC] hover:bg-[#F1EEEC] text-xs font-medium text-[#1D1A18] disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Draft Excel</span>
          </button>
          <button
            type="button"
            onClick={() => setShowConfirmModal(true)}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#8E3B56] hover:bg-[#6F2B42] text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{existingSnapshot ? 'Re-confirm & Export Excel' : 'Confirm Monthly Payroll'}</span>
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5DFDC] rounded-xl p-5">
          <p className="text-xs text-[#665E59]">Basic Salaries</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-[#1D1A18] mt-1.5">
            {formatLKR(totals.basic)}
          </p>
          <p className="text-xs text-[#665E59] mt-1">{rows.length} active workers</p>
        </div>
        <div className="bg-white border border-[#E5DFDC] rounded-xl p-5">
          <p className="text-xs text-[#665E59]">Total Commission</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-[#1D1A18] mt-1.5">
            {formatLKR(totals.totalComm)}
          </p>
          <p className="text-xs text-[#665E59] mt-1 font-mono tabular-nums">
            20%: {formatLKR(totals.comm20)} · 25%: {formatLKR(totals.comm25)}
          </p>
        </div>
        <div className="bg-white border border-[#E5DFDC] rounded-xl p-5">
          <p className="text-xs text-[#665E59]">Bonuses / Late Fees</p>
          <p className="font-mono tabular-nums text-lg font-semibold mt-1.5">
            <span className="text-[#15803D]">+{formatLKR(totals.bonuses)}</span>
            <span className="text-[#665E59] mx-1.5">/</span>
            <span className="text-[#B91C1C]">-{formatLKR(totals.deductions)}</span>
          </p>
          <p className="text-xs text-[#665E59] mt-1">Milestone &amp; tardiness</p>
        </div>
        <div className="bg-[#24161A] rounded-xl p-5 text-white">
          <p className="text-xs text-[#E8C5B0]">Net Payable Total</p>
          <p className="font-mono tabular-nums text-xl md:text-2xl font-semibold mt-1.5">
            {formatLKR(totals.net)}
          </p>
          <p className="text-xs text-[#D6CECA] mt-1">
            {existingSnapshot ? `Confirmed ${new Date(existingSnapshot.confirmedAt).toLocaleDateString()}` : formatMonthLabel(monthKey)}
          </p>
        </div>
      </div>

      {/* Milestone Rules Legend */}
      <div className="bg-white border border-[#E5DFDC] rounded-xl px-5 py-3.5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#665E59]">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[#1D1A18]">
          <Award className="w-3.5 h-3.5 text-[#8E3B56]" />
          Salary Milestone Bonuses:
        </span>
        {settings.milestoneTiers
          .slice()
          .sort((a, b) => a.threshold - b.threshold)
          .map((t) => (
            <span key={t.threshold} className="font-mono tabular-nums">
              Pass {formatLKR(t.threshold)} → <strong className="text-[#15803D]">+{formatLKR(t.bonus)}</strong>
            </span>
          ))}
      </div>

      {/* Main Payroll Table */}
      <section className="bg-white border border-[#E5DFDC] rounded-xl overflow-hidden">
        {rows.length === 0 ? (
          <p className="px-6 py-16 text-center text-sm text-[#665E59]">
            Register salon workers to generate the monthly payroll sheet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F8F7F6] border-b border-[#E5DFDC] text-left text-xs font-medium text-[#665E59]">
                  <th className="py-3 px-5">Worker</th>
                  <th className="py-3 px-3 text-right">Basic</th>
                  <th className="py-3 px-3 text-right">20% Comm.</th>
                  <th className="py-3 px-3 text-right">25% Comm.</th>
                  <th className="py-3 px-3 text-right">Pre-Bonus</th>
                  <th className="py-3 px-3 text-right">Bonus</th>
                  <th className="py-3 px-3 text-right">Late Ded.</th>
                  <th className="py-3 px-5 text-right">Net Salary</th>
                  <th className="py-3 px-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFDC]">
                {rows.map((r) => {
                  const isOpen = expandedWorkerId === r.workerId;
                  return (
                    <React.Fragment key={r.workerId}>
                      <tr className="hover:bg-[#F8F7F6]/70 transition-colors">
                        <td className="py-3.5 px-5">
                          <p className="font-semibold text-[#1D1A18]">{r.workerName}</p>
                          <p className="text-[11px] text-[#665E59]">
                            {r.workerRole} · {r.daysPresent} days · {r.entryCount} jobs
                          </p>
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs">
                          {formatLKR(r.basicSalary)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs">
                          {formatLKR(r.commission20)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs">
                          {formatLKR(r.commission25)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs font-medium text-[#1D1A18]">
                          {formatLKR(r.preBonusSalary)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs font-semibold text-[#15803D]">
                          {r.milestoneBonus > 0 ? `+${formatLKR(r.milestoneBonus)}` : '—'}
                        </td>
                        <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs font-medium text-[#B91C1C]">
                          {r.lateDeduction > 0 ? `-${formatLKR(r.lateDeduction)}` : '—'}
                        </td>
                        <td className="py-3.5 px-5 text-right font-mono tabular-nums text-sm font-semibold text-[#1D1A18]">
                          {formatLKR(r.netSalary)}
                        </td>
                        <td className="py-3.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => setExpandedWorkerId(isOpen ? null : r.workerId)}
                            className="p-1.5 rounded-md text-[#665E59] hover:bg-[#F1EEEC] cursor-pointer"
                            aria-label="Toggle breakdown"
                          >
                            {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          </button>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-[#F8F7F6]">
                          <td colSpan={9} className="px-6 py-4">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs">
                              <div className="space-y-1.5">
                                <p className="font-semibold text-[#1D1A18]">Commission Breakdown</p>
                                <p className="text-[#665E59] font-mono tabular-nums">
                                  20% tier: {formatLKR(r.gross20)} × 20% = {formatLKR(r.commission20)}
                                </p>
                                <p className="text-[#665E59] font-mono tabular-nums">
                                  25% tier: {formatLKR(r.gross25)} × 25% = {formatLKR(r.commission25)}
                                </p>
                                <p className="text-[#1D1A18] font-medium font-mono tabular-nums">
                                  Total: {formatLKR(r.totalCommission)}
                                </p>
                              </div>
                              <div className="space-y-1.5">
                                <p className="font-semibold text-[#1D1A18]">Attendance &amp; Late Deductions</p>
                                <p className="text-[#665E59]">
                                  Days present: {r.daysPresent} · Late days: {r.lateDaysCount}
                                </p>
                                <p className="text-[#665E59] font-mono tabular-nums">
                                  Total late time: {formatDurationMinutes(r.totalLateMinutes)}
                                </p>
                                <p className="text-[#B91C1C] font-medium font-mono tabular-nums">
                                  Deduction: -{formatLKR(r.lateDeduction)}
                                </p>
                              </div>
                              <div className="space-y-1.5">
                                <p className="font-semibold text-[#1D1A18]">Bonus Milestone Progress</p>
                                <p className="text-[#15803D] font-medium">
                                  Current: {r.milestoneTierLabel} (+{formatLKR(r.milestoneBonus)})
                                </p>
                                {r.nextTierThreshold && r.nextTierBonus ? (
                                  <p className="text-[#665E59] font-mono tabular-nums">
                                    {formatLKR(r.amountToNextTier)} more to unlock +{formatLKR(r.nextTierBonus)} bonus
                                  </p>
                                ) : (
                                  <p className="text-[#15803D]">Highest bonus tier achieved</p>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Confirmed History Archive */}
      {snapshots.length > 0 && (
        <section className="bg-white border border-[#E5DFDC] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5DFDC]">
            <h2 className="font-display text-lg font-semibold text-[#1D1A18]">
              Confirmed Payroll Archive
            </h2>
          </div>
          <div className="divide-y divide-[#E5DFDC]">
            {snapshots
              .slice()
              .sort((a, b) => (a.confirmedAt < b.confirmedAt ? 1 : -1))
              .map((snap) => (
                <div
                  key={snap.id}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-sm font-semibold text-[#1D1A18]">
                      {formatMonthLabel(snap.monthKey)}
                    </p>
                    <p className="text-xs text-[#665E59] mt-0.5 font-mono tabular-nums">
                      Confirmed {new Date(snap.confirmedAt).toLocaleString()} · {snap.rows.length} workers · Net {formatLKR(snap.totalNetPayroll)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRedownloadSnapshot(snap)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#F8F7F6] hover:bg-[#F1EEEC] border border-[#E5DFDC] text-xs font-medium text-[#1D1A18] cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-[#15803D]" />
                    <span>Download Excel</span>
                  </button>
                </div>
              ))}
          </div>
        </section>
      )}

      {/* Confirmation Modal */}
      {showConfirmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm monthly payroll"
        >
          <div className="fixed inset-0 bg-[#1D1A18]/50" onClick={() => setShowConfirmModal(false)} />
          <div className="relative bg-white border border-[#E5DFDC] rounded-2xl p-6 w-full max-w-md z-10 space-y-5">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#1D1A18]">
                Confirm {formatMonthLabel(monthKey)} Payroll?
              </h2>
              <p className="text-xs text-[#665E59] mt-1.5 leading-relaxed">
                This saves a confirmed monthly payroll record and immediately prepares and downloads your multi-sheet Excel (.xlsx) salary pay sheet.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#F8F7F6] border border-[#E5DFDC] space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[#665E59]">Workers included</span>
                <span className="font-mono tabular-nums font-semibold">{rows.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#665E59]">Total basic salaries</span>
                <span className="font-mono tabular-nums">{formatLKR(totals.basic)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#665E59]">Total commissions (20% + 25%)</span>
                <span className="font-mono tabular-nums">{formatLKR(totals.totalComm)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#665E59]">Milestone bonuses</span>
                <span className="font-mono tabular-nums text-[#15803D]">+{formatLKR(totals.bonuses)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#665E59]">Late arrival deductions</span>
                <span className="font-mono tabular-nums text-[#B91C1C]">-{formatLKR(totals.deductions)}</span>
              </div>
              <div className="pt-2 border-t border-[#E5DFDC] flex justify-between text-sm font-semibold text-[#1D1A18]">
                <span>Net Payable Payroll</span>
                <span className="font-mono tabular-nums">{formatLKR(totals.net)}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2.5 rounded-lg text-sm font-medium text-[#665E59] hover:bg-[#F1EEEC] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmAndExport}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#8E3B56] hover:bg-[#6F2B42] text-white text-sm font-semibold cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Confirm &amp; Download Excel</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
