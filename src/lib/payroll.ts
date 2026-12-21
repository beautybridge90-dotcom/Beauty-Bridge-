import type {
  AttendanceRecord,
  MilestoneTier,
  SalonSettings,
  WorkBookEntry,
  Worker,
  WorkerMonthlyPayroll,
} from '../types';

export const DEFAULT_MILESTONE_TIERS: MilestoneTier[] = [
  { threshold: 50000, bonus: 2000 },
  { threshold: 100000, bonus: 4000 },
  { threshold: 150000, bonus: 6000 },
  { threshold: 200000, bonus: 8000 },
];

export const DEFAULT_BOOK_SCAN_CONFIG = {
  layoutMode: 'auto' as const,
  defaultRate: 20 as const,
  skipHandwrittenTotals: true,
  customInstructions: '',
};

export const DEFAULT_SETTINGS: SalonSettings = {
  salonName: 'BEAUTY BRIDGE',
  shiftStart: '09:30',
  lateRatePerHour: 170,
  defaultBasicSalary: 35000,
  milestoneTiers: DEFAULT_MILESTONE_TIERS,
  enableBrowserNotifications: false,
  enableSoundAlerts: true,
  bookScanConfig: DEFAULT_BOOK_SCAN_CONFIG,
};

export function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentMonthKey(): string {
  return getTodayKey().slice(0, 7);
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

export function formatTimeDisplay(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatDateShort(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDurationMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function formatLKR(amount: number, showDecimals = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = safe.toLocaleString('en-US', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 2,
  });
  return `Rs. ${formatted}`;
}

export function parseShiftStartMinutes(shiftStart: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec((shiftStart || '09:30').trim());
  if (!match) return 9 * 60 + 30;
  const hh = Math.min(23, Math.max(0, Number(match[1])));
  const mm = Math.min(59, Math.max(0, Number(match[2])));
  return hh * 60 + mm;
}

export function computeLateMinutes(checkInIso: string, shiftStart = '09:30'): number {
  const date = new Date(checkInIso);
  if (Number.isNaN(date.getTime())) return 0;
  const arrivalMinutes = date.getHours() * 60 + date.getMinutes();
  const shiftMinutes = parseShiftStartMinutes(shiftStart);
  return Math.max(0, arrivalMinutes - shiftMinutes);
}

export function computeLateDeduction(lateMinutes: number, lateRatePerHour = 170): number {
  const safeMinutes = Math.max(0, lateMinutes);
  const deduction = (safeMinutes / 60) * lateRatePerHour;
  return Math.round(deduction * 100) / 100;
}

export function computeWorkedMinutes(checkInIso?: string, checkOutIso?: string): number {
  if (!checkInIso || !checkOutIso) return 0;
  const start = new Date(checkInIso).getTime();
  const end = new Date(checkOutIso).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 0;
  return Math.round((end - start) / 60000);
}

export function computeMilestoneBonus(
  preBonusSalary: number,
  tiers: MilestoneTier[] = DEFAULT_MILESTONE_TIERS
): {
  bonus: number;
  tierLabel: string;
  nextTierThreshold: number | null;
  nextTierBonus: number | null;
  amountToNextTier: number;
} {
  const sorted = [...tiers]
    .filter((t) => t.threshold > 0 && t.bonus >= 0)
    .sort((a, b) => a.threshold - b.threshold);

  let reached: MilestoneTier | null = null;
  let next: MilestoneTier | null = null;

  for (const tier of sorted) {
    if (preBonusSalary >= tier.threshold) {
      reached = tier;
    } else if (!next) {
      next = tier;
    }
  }

  return {
    bonus: reached ? reached.bonus : 0,
    tierLabel: reached ? `Passed ${formatLKR(reached.threshold)}` : 'Below Rs. 50,000',
    nextTierThreshold: next ? next.threshold : null,
    nextTierBonus: next ? next.bonus : null,
    amountToNextTier: next ? Math.max(0, Math.round((next.threshold - preBonusSalary) * 100) / 100) : 0,
  };
}

export function calculateWorkerMonthlyPayroll(
  worker: Worker,
  monthKey: string,
  allAttendance: AttendanceRecord[],
  allWorkEntries: WorkBookEntry[],
  settings: SalonSettings
): WorkerMonthlyPayroll {
  const monthAttendance = allAttendance.filter(
    (r) => r.workerId === worker.id && r.date.startsWith(monthKey)
  );
  const monthEntries = allWorkEntries.filter(
    (e) => e.workerId === worker.id && e.date.startsWith(monthKey)
  );

  let gross20 = 0;
  let commission20 = 0;
  let gross25 = 0;
  let commission25 = 0;

  for (const entry of monthEntries) {
    const amount = Number(entry.amount) || 0;
    if (entry.commissionRate === 25) {
      gross25 += amount;
      commission25 += amount * 0.25;
    } else {
      gross20 += amount;
      commission20 += amount * 0.20;
    }
  }

  gross20 = Math.round(gross20 * 100) / 100;
  commission20 = Math.round(commission20 * 100) / 100;
  gross25 = Math.round(gross25 * 100) / 100;
  commission25 = Math.round(commission25 * 100) / 100;

  const totalCommission = Math.round((commission20 + commission25) * 100) / 100;
  const basicSalary = Number.isFinite(worker.basicSalary)
    ? worker.basicSalary
    : settings.defaultBasicSalary;
  const preBonusSalary = Math.round((basicSalary + totalCommission) * 100) / 100;

  const bonusInfo = computeMilestoneBonus(preBonusSalary, settings.milestoneTiers);

  let totalLateMinutes = 0;
  let lateDeduction = 0;
  let lateDaysCount = 0;
  let totalWorkedMinutes = 0;

  for (const rec of monthAttendance) {
    const lateMins = rec.checkInIso
      ? computeLateMinutes(rec.checkInIso, settings.shiftStart)
      : rec.lateMinutes || 0;
    const ded = computeLateDeduction(lateMins, settings.lateRatePerHour);
    totalLateMinutes += lateMins;
    lateDeduction += ded;
    if (lateMins > 0) lateDaysCount += 1;
    totalWorkedMinutes += rec.workedMinutes || computeWorkedMinutes(rec.checkInIso, rec.checkOutIso);
  }

  lateDeduction = Math.round(lateDeduction * 100) / 100;
  const netSalary = Math.round((preBonusSalary + bonusInfo.bonus - lateDeduction) * 100) / 100;

  return {
    workerId: worker.id,
    workerName: worker.name,
    workerRole: worker.role,
    monthKey,
    basicSalary,
    gross20,
    commission20,
    gross25,
    commission25,
    totalCommission,
    entryCount: monthEntries.length,
    preBonusSalary,
    milestoneBonus: bonusInfo.bonus,
    milestoneTierLabel: bonusInfo.tierLabel,
    nextTierThreshold: bonusInfo.nextTierThreshold,
    nextTierBonus: bonusInfo.nextTierBonus,
    amountToNextTier: bonusInfo.amountToNextTier,
    daysPresent: monthAttendance.length,
    lateDaysCount,
    totalLateMinutes,
    totalWorkedMinutes,
    lateDeduction,
    netSalary,
  };
}
