import type { AppDatabase } from '../types';
import { DEFAULT_SETTINGS } from './payroll';

const DB_NAME = 'beauty_bridge_salon_db';
const DB_VERSION = 1;
const STORE_NAME = 'state';
const STATE_KEY = 'app_data_v1';

export function createEmptyDatabase(): AppDatabase {
  return {
    settings: { ...DEFAULT_SETTINGS },
    workers: [],
    attendance: [],
    workEntries: [],
    workScans: [],
    payrollSnapshots: [],
    notifications: [],
  };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open local database'));
  });
}

function mergeWithDefaults(raw: Partial<AppDatabase> | null | undefined): AppDatabase {
  const base = createEmptyDatabase();
  if (!raw || typeof raw !== 'object') return base;
  return {
    settings: {
      ...base.settings,
      ...(raw.settings || {}),
      milestoneTiers:
        Array.isArray(raw.settings?.milestoneTiers) && raw.settings.milestoneTiers.length > 0
          ? raw.settings.milestoneTiers
          : base.settings.milestoneTiers,
    },
    workers: Array.isArray(raw.workers) ? raw.workers : [],
    attendance: Array.isArray(raw.attendance) ? raw.attendance : [],
    workEntries: Array.isArray(raw.workEntries) ? raw.workEntries : [],
    workScans: Array.isArray(raw.workScans) ? raw.workScans : [],
    payrollSnapshots: Array.isArray(raw.payrollSnapshots) ? raw.payrollSnapshots : [],
    notifications: Array.isArray(raw.notifications) ? raw.notifications : [],
  };
}

export async function loadAppDatabase(): Promise<AppDatabase> {
  try {
    const db = await openDatabase();
    return await new Promise<AppDatabase>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(STATE_KEY);
      req.onsuccess = () => {
        db.close();
        resolve(mergeWithDefaults(req.result as Partial<AppDatabase> | undefined));
      };
      req.onerror = () => {
        db.close();
        resolve(loadFromLocalStorageFallback());
      };
    });
  } catch {
    return loadFromLocalStorageFallback();
  }
}

export async function saveAppDatabase(data: AppDatabase): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(data, STATE_KEY);
      req.onsuccess = () => {
        db.close();
        resolve();
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(data));
    } catch {
      // Ignore quota errors in fallback mode
    }
  }
}

function loadFromLocalStorageFallback(): AppDatabase {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    if (!raw) return createEmptyDatabase();
    return mergeWithDefaults(JSON.parse(raw) as Partial<AppDatabase>);
  } catch {
    return createEmptyDatabase();
  }
}

export function exportDatabaseJson(data: AppDatabase): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `beauty-bridge-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
