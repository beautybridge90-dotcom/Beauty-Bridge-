import type { AttendanceRecord, WorkBookEntry, Worker } from '../types';
import { computeLateDeduction, computeLateMinutes, getCurrentMonthKey, getTodayKey } from './payroll';

function makePortraitPlaceholder(initials: string, bg: string, fg: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">
    <rect width="320" height="320" fill="${bg}"/>
    <circle cx="160" cy="126" r="52" fill="${fg}" fill-opacity="0.18"/>
    <path d="M68 292c8-56 46-88 92-88s84 32 92 88" fill="${fg}" fill-opacity="0.18"/>
    <text x="160" y="182" text-anchor="middle" font-family="Georgia, serif" font-size="78" fill="${fg}" font-weight="600">${initials}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function buildSampleDataset(): {
  workers: Worker[];
  attendance: AttendanceRecord[];
  workEntries: WorkBookEntry[];
} {
  const monthKey = getCurrentMonthKey();
  const todayKey = getTodayKey();
  const nowIso = new Date().toISOString();

  const workers: Worker[] = [
    {
      id: 'w-nimali',
      name: 'Nimali Perera',
      role: 'Senior Bridal & Hair Stylist',
      phone: '077 482 1190',
      photoDataUrl: makePortraitPlaceholder('NP', '#2E1E24', '#E8C5B0'),
      defaultCommissionRate: 25,
      basicSalary: 35000,
      joinedDate: '2024-03-10',
      active: true,
      createdAt: nowIso,
    },
    {
      id: 'w-kasuni',
      name: 'Kasuni Silva',
      role: 'Skin Care & Facial Specialist',
      phone: '071 905 4421',
      photoDataUrl: makePortraitPlaceholder('KS', '#26302B', '#DFE6DC'),
      defaultCommissionRate: 25,
      basicSalary: 35000,
      joinedDate: '2024-08-15',
      active: true,
      createdAt: nowIso,
    },
    {
      id: 'w-dilani',
      name: 'Dilani Fernando',
      role: 'Hair Cut & Nail Technician',
      phone: '076 318 7742',
      photoDataUrl: makePortraitPlaceholder('DF', '#2C2A32', '#E5DCEB'),
      defaultCommissionRate: 20,
      basicSalary: 35000,
      joinedDate: '2025-01-20',
      active: true,
      createdAt: nowIso,
    },
  ];

  const attendance: AttendanceRecord[] = [
    {
      id: 'a-1',
      workerId: 'w-nimali',
      date: todayKey,
      checkInIso: `${todayKey}T09:22:00`,
      checkInMethod: 'face-ai',
      checkInConfidence: 96,
      lateMinutes: computeLateMinutes(`${todayKey}T09:22:00`, '09:30'),
      lateDeduction: computeLateDeduction(computeLateMinutes(`${todayKey}T09:22:00`, '09:30'), 170),
      workedMinutes: 0,
    },
    {
      id: 'a-2',
      workerId: 'w-kasuni',
      date: todayKey,
      checkInIso: `${todayKey}T10:15:00`,
      checkInMethod: 'face-ai',
      checkInConfidence: 92,
      lateMinutes: computeLateMinutes(`${todayKey}T10:15:00`, '09:30'),
      lateDeduction: computeLateDeduction(computeLateMinutes(`${todayKey}T10:15:00`, '09:30'), 170),
      workedMinutes: 0,
    },
  ];

  const workEntries: WorkBookEntry[] = [
    {
      id: 'e-1',
      workerId: 'w-nimali',
      date: `${monthKey}-03`,
      service: 'Bridal Dressing & Hair',
      amount: 145000,
      commissionRate: 25,
      commissionAmount: 36250,
      createdAt: nowIso,
    },
    {
      id: 'e-2',
      workerId: 'w-nimali',
      date: `${monthKey}-07`,
      service: 'Keratin Treatment',
      amount: 42000,
      commissionRate: 25,
      commissionAmount: 10500,
      createdAt: nowIso,
    },
    {
      id: 'e-3',
      workerId: 'w-nimali',
      date: `${monthKey}-11`,
      service: 'Hair Color & Highlights',
      amount: 98000,
      commissionRate: 25,
      commissionAmount: 24500,
      createdAt: nowIso,
    },
    {
      id: 'e-4',
      workerId: 'w-kasuni',
      date: `${monthKey}-05`,
      service: 'Gold Facial Package (x6)',
      amount: 64000,
      commissionRate: 25,
      commissionAmount: 16000,
      createdAt: nowIso,
    },
    {
      id: 'e-5',
      workerId: 'w-kasuni',
      date: `${monthKey}-09`,
      service: 'Cleanup & Threading Batch',
      amount: 18500,
      commissionRate: 20,
      commissionAmount: 3700,
      createdAt: nowIso,
    },
    {
      id: 'e-6',
      workerId: 'w-dilani',
      date: `${monthKey}-04`,
      service: 'Hair Cuts & Blow Dry',
      amount: 34000,
      commissionRate: 20,
      commissionAmount: 6800,
      createdAt: nowIso,
    },
    {
      id: 'e-7',
      workerId: 'w-dilani',
      date: `${monthKey}-10`,
      service: 'Gel Manicure & Pedicure',
      amount: 26000,
      commissionRate: 25,
      commissionAmount: 6500,
      createdAt: nowIso,
    },
  ];

  return { workers, attendance, workEntries };
}
