export type AppView =
  | 'overview'
  | 'checkin'
  | 'workers'
  | 'workbook'
  | 'payroll'
  | 'settings';

export type CommissionRate = 20 | 25;

export type BookLayoutMode =
  | 'auto'
  | 'two-column-20-25'
  | 'inline-rate'
  | 'all-20'
  | 'all-25';

export interface BookScanConfig {
  layoutMode: BookLayoutMode;
  defaultRate: CommissionRate;
  skipHandwrittenTotals: boolean;
  customInstructions: string;
}

export interface MilestoneTier {
  threshold: number;
  bonus: number;
}

export interface SalonSettings {
  salonName: string;
  customIconDataUrl?: string;
  shiftStart: string; // HH:mm, default "09:30"
  lateRatePerHour: number; // default 170
  defaultBasicSalary: number; // default 35000
  milestoneTiers: MilestoneTier[];
  enableBrowserNotifications: boolean;
  enableSoundAlerts: boolean;
  bookScanConfig?: BookScanConfig;
}

export interface Worker {
  id: string;
  name: string;
  role: string;
  phone: string;
  photoDataUrl: string;
  defaultCommissionRate: CommissionRate;
  basicSalary: number;
  joinedDate: string; // YYYY-MM-DD
  active: boolean;
  createdAt: string;
}

export interface AttendanceRecord {
  id: string;
  workerId: string;
  date: string; // YYYY-MM-DD
  checkInIso?: string;
  checkInPhoto?: string;
  checkInConfidence?: number;
  checkInMethod?: 'face-ai' | 'manual';
  checkOutIso?: string;
  checkOutPhoto?: string;
  checkOutConfidence?: number;
  checkOutMethod?: 'face-ai' | 'manual';
  lateMinutes: number;
  lateDeduction: number;
  workedMinutes: number;
  notes?: string;
}

export interface WorkBookEntry {
  id: string;
  workerId: string;
  date: string; // YYYY-MM-DD
  service: string;
  amount: number;
  commissionRate: CommissionRate;
  commissionAmount: number;
  scanId?: string;
  notes?: string;
  createdAt: string;
}

export interface WorkBookScan {
  id: string;
  date: string; // YYYY-MM-DD
  imageDataUrl: string;
  entryCount: number;
  totalAmount: number;
  detectedWorkerName?: string;
  createdAt: string;
}

export interface WorkerMonthlyPayroll {
  workerId: string;
  workerName: string;
  workerRole: string;
  monthKey: string; // YYYY-MM
  basicSalary: number;
  gross20: number;
  commission20: number;
  gross25: number;
  commission25: number;
  totalCommission: number;
  entryCount: number;
  preBonusSalary: number;
  milestoneBonus: number;
  milestoneTierLabel: string;
  nextTierThreshold: number | null;
  nextTierBonus: number | null;
  amountToNextTier: number;
  daysPresent: number;
  lateDaysCount: number;
  totalLateMinutes: number;
  totalWorkedMinutes: number;
  lateDeduction: number;
  netSalary: number;
}

export interface MonthlyPayrollSnapshot {
  id: string;
  monthKey: string; // YYYY-MM
  confirmedAt: string;
  salonName: string;
  shiftStart: string;
  lateRatePerHour: number;
  rows: WorkerMonthlyPayroll[];
  totalNetPayroll: number;
  totalCommission: number;
  totalBonuses: number;
  totalDeductions: number;
}

export interface SalonNotification {
  id: string;
  type: 'check-in' | 'check-out' | 'payroll' | 'workbook' | 'worker';
  title: string;
  message: string;
  timestamp: string;
  workerId?: string;
  workerPhoto?: string;
  isLate?: boolean;
  read: boolean;
}

export interface AppDatabase {
  settings: SalonSettings;
  workers: Worker[];
  attendance: AttendanceRecord[];
  workEntries: WorkBookEntry[];
  workScans: WorkBookScan[];
  payrollSnapshots: MonthlyPayrollSnapshot[];
  notifications: SalonNotification[];
}
