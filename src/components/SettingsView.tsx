import React, { useRef, useState } from 'react';
import { Upload, Bell, Download, Trash2, RotateCcw, Check } from 'lucide-react';
import type { AppDatabase, SalonSettings } from '../types';
import { compressImageFile } from '../lib/imageUtils';
import { DEFAULT_SETTINGS } from '../lib/payroll';
import { requestNotificationPermission } from '../lib/notifications';
import { exportDatabaseJson } from '../lib/storage';
import { DEFAULT_APP_ICON } from './Sidebar';

interface SettingsViewProps {
  settings: SalonSettings;
  database: AppDatabase;
  onSaveSettings: (settings: SalonSettings) => void;
  onImportDatabase: (db: AppDatabase) => void;
  onResetAllData: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  database,
  onSaveSettings,
  onImportDatabase,
  onResetAllData,
}) => {
  const [draft, setDraft] = useState<SalonSettings>(settings);
  const [savedNotice, setSavedNotice] = useState(false);
  const [notifStatus, setNotifStatus] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [confirmReset, setConfirmReset] = useState(false);
  const [backupError, setBackupError] = useState('');

  const iconInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings(draft);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleIconUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const compressed = await compressImageFile(file, 512, 0.9);
    const updated = { ...draft, customIconDataUrl: compressed };
    setDraft(updated);
    onSaveSettings(updated);
  };

  const handleEnableNotifications = async () => {
    const perm = await requestNotificationPermission();
    setNotifStatus(perm);
    const updated = { ...draft, enableBrowserNotifications: perm === 'granted' };
    setDraft(updated);
    onSaveSettings(updated);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupError('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as AppDatabase;
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.workers)) {
        throw new Error('Invalid backup file format.');
      }
      onImportDatabase(parsed);
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Could not import backup file.');
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-3xl font-semibold text-[#1D1A18] tracking-tight">
          Salon Settings
        </h1>
        <p className="text-sm text-[#665E59] mt-1">
          Configure your app icon, shift hours, Rs. 170/hr late rule, milestone bonuses, and backups.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Branding & Custom App Icon */}
        <section className="bg-white border border-[#E5DFDC] rounded-xl p-6 space-y-5">
          <h2 className="font-display text-lg font-semibold text-[#1D1A18]">Branding &amp; App Icon</h2>
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <img
              src={draft.customIconDataUrl || DEFAULT_APP_ICON}
              alt="Salon app icon preview"
              referrerPolicy="no-referrer"
              className="w-20 h-20 rounded-2xl object-cover border border-[#E5DFDC] shrink-0"
            />
            <div className="space-y-2 flex-1">
              <p className="text-xs text-[#665E59]">
                Upload your custom BEAUTY BRIDGE icon image from your phone gallery or computer to use across the app.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => iconInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1D1A18] hover:bg-[#332E2B] text-white text-xs font-medium cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Custom Icon</span>
                </button>
                {draft.customIconDataUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      const updated = { ...draft, customIconDataUrl: undefined };
                      setDraft(updated);
                      onSaveSettings(updated);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs text-[#665E59] hover:text-[#1D1A18] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Use Default Emblem</span>
                  </button>
                )}
              </div>
              <input
                ref={iconInputRef}
                type="file"
                accept="image/*"
                onChange={handleIconUpload}
                className="hidden"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#1D1A18] mb-1.5">Salon Name</label>
            <input
              type="text"
              value={draft.salonName}
              onChange={(e) => setDraft((d) => ({ ...d, salonName: e.target.value }))}
              className="w-full max-w-sm px-3.5 py-2.5 rounded-lg border border-[#E5DFDC] text-sm"
            />
          </div>
        </section>

        {/* Attendance & Salary Rules */}
        <section className="bg-white border border-[#E5DFDC] rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-[#1D1A18]">
              Attendance &amp; Payroll Rules
            </h2>
            <button
              type="button"
              onClick={() => setDraft({ ...DEFAULT_SETTINGS, customIconDataUrl: draft.customIconDataUrl })}
              className="text-xs font-medium text-[#665E59] hover:text-[#1D1A18] cursor-pointer"
            >
              Reset defaults
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#1D1A18] mb-1.5">
                Shift Start Time
              </label>
              <input
                type="time"
                value={draft.shiftStart}
                onChange={(e) => setDraft((d) => ({ ...d, shiftStart: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#E5DFDC] text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1D1A18] mb-1.5">
                Late Deduction / Hour (Rs.)
              </label>
              <input
                type="number"
                min="0"
                value={draft.lateRatePerHour}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, lateRatePerHour: Math.max(0, Number(e.target.value) || 0) }))
                }
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#E5DFDC] text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1D1A18] mb-1.5">
                Default Basic Salary (Rs.)
              </label>
              <input
                type="number"
                min="0"
                step="500"
                value={draft.defaultBasicSalary}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, defaultBasicSalary: Math.max(0, Number(e.target.value) || 0) }))
                }
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#E5DFDC] text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-[#E5DFDC]">
            <p className="text-xs font-medium text-[#1D1A18]">Milestone Bonus Tiers</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {draft.milestoneTiers.map((tier, idx) => (
                <div key={idx} className="flex items-center gap-2 text-xs">
                  <span className="text-[#665E59] whitespace-nowrap">Pass</span>
                  <input
                    type="number"
                    value={tier.threshold}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      setDraft((d) => ({
                        ...d,
                        milestoneTiers: d.milestoneTiers.map((t, i) =>
                          i === idx ? { ...t, threshold: val } : t
                        ),
                      }));
                    }}
                    className="w-28 px-2.5 py-1.5 rounded border border-[#E5DFDC] font-mono tabular-nums"
                  />
                  <span className="text-[#665E59]">→</span>
                  <input
                    type="number"
                    value={tier.bonus}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      setDraft((d) => ({
                        ...d,
                        milestoneTiers: d.milestoneTiers.map((t, i) =>
                          i === idx ? { ...t, bonus: val } : t
                        ),
                      }));
                    }}
                    className="w-24 px-2.5 py-1.5 rounded border border-[#E5DFDC] font-mono tabular-nums text-[#15803D] font-semibold"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              className="px-5 py-2.5 rounded-lg bg-[#8E3B56] hover:bg-[#6F2B42] text-white text-sm font-medium cursor-pointer"
            >
              Save Settings
            </button>
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D]">
                <Check className="w-4 h-4" />
                Saved
              </span>
            )}
          </div>
        </section>
      </form>

      {/* Notifications */}
      <section className="bg-white border border-[#E5DFDC] rounded-xl p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-[#1D1A18]">Alerts &amp; Notifications</h2>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[#1D1A18]">Device arrival &amp; departure alerts</p>
            <p className="text-xs text-[#665E59] mt-0.5">
              Status: {notifStatus === 'granted' ? 'Enabled' : notifStatus === 'denied' ? 'Blocked in browser' : 'Not enabled'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleEnableNotifications}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F8F7F6] hover:bg-[#F1EEEC] border border-[#E5DFDC] text-xs font-medium text-[#1D1A18] cursor-pointer"
          >
            <Bell className="w-4 h-4 text-[#8E3B56]" />
            <span>{notifStatus === 'granted' ? 'Notifications Enabled' : 'Enable Notifications'}</span>
          </button>
        </div>

        <label className="flex items-center gap-3 cursor-pointer text-sm text-[#1D1A18]">
          <input
            type="checkbox"
            checked={draft.enableSoundAlerts}
            onChange={(e) => {
              const updated = { ...draft, enableSoundAlerts: e.target.checked };
              setDraft(updated);
              onSaveSettings(updated);
            }}
            className="w-4 h-4 accent-[#8E3B56]"
          />
          <span>Play gentle chime sound when a worker arrives or leaves</span>
        </label>
      </section>

      {/* Local Data Backup & Restore */}
      <section className="bg-white border border-[#E5DFDC] rounded-xl p-6 space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#1D1A18]">Local Device Backup</h2>
          <p className="text-xs text-[#665E59] mt-0.5">
            All salon records and photos are saved locally in this browser. Export a backup regularly to keep your data safe.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => exportDatabaseJson(database)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1D1A18] hover:bg-[#332E2B] text-white text-xs font-medium cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export Backup (.json)</span>
          </button>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-[#E5DFDC] hover:bg-[#F8F7F6] text-xs font-medium text-[#1D1A18] cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Restore Backup</span>
          </button>
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#B91C1C] hover:underline cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear All Data</span>
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportJson}
            className="hidden"
          />
        </div>
        {backupError && <p className="text-xs text-[#B91C1C]">{backupError}</p>}
      </section>

      {confirmReset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-[#1D1A18]/50" onClick={() => setConfirmReset(false)} />
          <div className="relative bg-white rounded-xl border border-[#E5DFDC] p-6 max-w-sm w-full z-10">
            <h3 className="font-display text-lg font-semibold text-[#1D1A18]">Clear all salon data?</h3>
            <p className="text-xs text-[#665E59] mt-2 leading-relaxed">
              This permanently removes all workers, attendance logs, work entries, and payroll archives stored on this device.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3.5 py-2 text-xs font-medium text-[#665E59] hover:bg-[#F1EEEC] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetAllData();
                  setConfirmReset(false);
                }}
                className="px-4 py-2 text-xs font-medium bg-[#B91C1C] hover:bg-[#991B1B] text-white rounded-lg cursor-pointer"
              >
                Clear Everything
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
