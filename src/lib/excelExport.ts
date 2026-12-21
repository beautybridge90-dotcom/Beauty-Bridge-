import * as XLSX from 'xlsx';
import type {
  AttendanceRecord,
  MonthlyPayrollSnapshot,
  SalonSettings,
  WorkBookEntry,
  Worker,
  WorkerMonthlyPayroll,
} from '../types';
import { formatDurationMinutes, formatMonthLabel, formatTimeDisplay } from './payroll';

export function exportPayrollToExcel(params: {
  monthKey: string;
  salonName: string;
  settings: SalonSettings;
  rows: WorkerMonthlyPayroll[];
  workers: Worker[];
  attendance: AttendanceRecord[];
  workEntries: WorkBookEntry[];
  snapshot?: MonthlyPayrollSnapshot;
  isConfirmed: boolean;
}): string {
  const { monthKey, salonName, settings, rows, workers, attendance, workEntries, snapshot, isConfirmed } = params;
  const workerMap = new Map(workers.map((w) => [w.id, w.name]));
  const monthLabel = formatMonthLabel(monthKey);
  const statusText = isConfirmed
    ? `CONFIRMED (${snapshot ? new Date(snapshot.confirmedAt).toLocaleString() : new Date().toLocaleString()})`
    : 'DRAFT PREVIEW';

  const workbook = XLSX.utils.book_new();

  // Sheet 1: Monthly Payroll Summary
  const summarySheetData: Array<Array<string | number>> = [
    [`${salonName} — Monthly Salary Pay Sheet`],
    [`Month: ${monthLabel}`, '', `Status: ${statusText}`, '', `Shift Start: ${settings.shiftStart}`, '', `Late Rate: Rs. ${settings.lateRatePerHour}/hr`],
    [],
    [
      'Worker Name',
      'Role',
      'Basic Salary (Rs.)',
      '20% Work Gross (Rs.)',
      '20% Commission (Rs.)',
      '25% Work Gross (Rs.)',
      '25% Commission (Rs.)',
      'Total Commission (Rs.)',
      'Salary Before Bonus (Rs.)',
      'Milestone Bonus (Rs.)',
      'Bonus Tier',
      'Days Present',
      'Late Days',
      'Total Late Duration',
      'Late Deduction (Rs.)',
      'Net Payable Salary (Rs.)',
    ],
  ];

  let sumBasic = 0;
  let sumG20 = 0;
  let sumC20 = 0;
  let sumG25 = 0;
  let sumC25 = 0;
  let sumComm = 0;
  let sumPre = 0;
  let sumBonus = 0;
  let sumDed = 0;
  let sumNet = 0;

  for (const r of rows) {
    sumBasic += r.basicSalary;
    sumG20 += r.gross20;
    sumC20 += r.commission20;
    sumG25 += r.gross25;
    sumC25 += r.commission25;
    sumComm += r.totalCommission;
    sumPre += r.preBonusSalary;
    sumBonus += r.milestoneBonus;
    sumDed += r.lateDeduction;
    sumNet += r.netSalary;

    summarySheetData.push([
      r.workerName,
      r.workerRole,
      r.basicSalary,
      r.gross20,
      r.commission20,
      r.gross25,
      r.commission25,
      r.totalCommission,
      r.preBonusSalary,
      r.milestoneBonus,
      r.milestoneTierLabel,
      r.daysPresent,
      r.lateDaysCount,
      formatDurationMinutes(r.totalLateMinutes),
      r.lateDeduction,
      r.netSalary,
    ]);
  }

  summarySheetData.push([]);
  summarySheetData.push([
    'TOTAL',
    `${rows.length} workers`,
    Math.round(sumBasic * 100) / 100,
    Math.round(sumG20 * 100) / 100,
    Math.round(sumC20 * 100) / 100,
    Math.round(sumG25 * 100) / 100,
    Math.round(sumC25 * 100) / 100,
    Math.round(sumComm * 100) / 100,
    Math.round(sumPre * 100) / 100,
    Math.round(sumBonus * 100) / 100,
    '',
    '',
    '',
    '',
    Math.round(sumDed * 100) / 100,
    Math.round(sumNet * 100) / 100,
  ]);

  const wsSummary = XLSX.utils.aoa_to_sheet(summarySheetData);
  wsSummary['!cols'] = [
    { wch: 22 },
    { wch: 18 },
    { wch: 16 },
    { wch: 17 },
    { wch: 17 },
    { wch: 17 },
    { wch: 17 },
    { wch: 18 },
    { wch: 20 },
    { wch: 17 },
    { wch: 20 },
    { wch: 12 },
    { wch: 10 },
    { wch: 15 },
    { wch: 17 },
    { wch: 20 },
  ];
  XLSX.utils.book_append_sheet(workbook, wsSummary, 'Monthly Payroll');

  // Sheet 2: Attendance Log
  const monthAtt = attendance
    .filter((a) => a.date.startsWith(monthKey))
    .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1));

  const attData: Array<Array<string | number>> = [
    [`${salonName} — Daily Attendance Log (${monthLabel})`],
    [],
    ['Date', 'Worker Name', 'Check-In Time', 'Check-Out Time', 'Hours Worked', 'Late Minutes', 'Late Duration', 'Late Deduction (Rs.)', 'Method'],
    ...monthAtt.map((a) => [
      a.date,
      workerMap.get(a.workerId) || 'Unknown',
      formatTimeDisplay(a.checkInIso),
      formatTimeDisplay(a.checkOutIso),
      formatDurationMinutes(a.workedMinutes),
      a.lateMinutes,
      formatDurationMinutes(a.lateMinutes),
      a.lateDeduction,
      a.checkInMethod === 'face-ai' ? 'Facial Recognition' : 'Manual Entry',
    ]),
  ];
  const wsAtt = XLSX.utils.aoa_to_sheet(attData);
  wsAtt['!cols'] = [
    { wch: 13 },
    { wch: 22 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 13 },
    { wch: 14 },
    { wch: 18 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(workbook, wsAtt, 'Attendance Log');

  // Sheet 3: Work Record Entries
  const monthEntries = workEntries
    .filter((e) => e.date.startsWith(monthKey))
    .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1));

  const entryData: Array<Array<string | number>> = [
    [`${salonName} — Work Record Book Entries (${monthLabel})`],
    [],
    ['Date', 'Worker Name', 'Service Description', 'Gross Amount (Rs.)', 'Commission Rate (%)', 'Commission Earned (Rs.)', 'Notes'],
    ...monthEntries.map((e) => [
      e.date,
      workerMap.get(e.workerId) || 'Unknown',
      e.service,
      e.amount,
      e.commissionRate,
      e.commissionAmount,
      e.notes || '',
    ]),
  ];
  const wsEntries = XLSX.utils.aoa_to_sheet(entryData);
  wsEntries['!cols'] = [
    { wch: 13 },
    { wch: 22 },
    { wch: 30 },
    { wch: 16 },
    { wch: 17 },
    { wch: 20 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(workbook, wsEntries, 'Work Records');

  const safeSalon = salonName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'BEAUTY_BRIDGE';
  const suffix = isConfirmed ? 'CONFIRMED' : 'DRAFT';
  const fileName = `${safeSalon}_Payroll_${monthKey}_${suffix}.xlsx`;
  XLSX.writeFile(workbook, fileName);
  return fileName;
}
