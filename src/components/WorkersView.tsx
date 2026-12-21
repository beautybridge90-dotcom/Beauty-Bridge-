import React, { useMemo, useRef, useState } from 'react';
import { UserPlus, Upload, Search, Pencil, Trash2, X, Camera } from 'lucide-react';
import type { CommissionRate, SalonSettings, WorkBookEntry, Worker, AttendanceRecord } from '../types';
import { compressImageFile } from '../lib/imageUtils';
import { calculateWorkerMonthlyPayroll, formatLKR, getCurrentMonthKey } from '../lib/payroll';
import { Avatar } from './Avatar';

interface WorkersViewProps {
  workers: Worker[];
  attendance: AttendanceRecord[];
  workEntries: WorkBookEntry[];
  settings: SalonSettings;
  onAddWorker: (worker: Worker) => void;
  onUpdateWorker: (worker: Worker) => void;
  onDeleteWorker: (workerId: string) => void;
}

interface WorkerFormState {
  id?: string;
  name: string;
  role: string;
  phone: string;
  photoDataUrl: string;
  defaultCommissionRate: CommissionRate;
  basicSalary: string;
  joinedDate: string;
  active: boolean;
}

export const WorkersView: React.FC<WorkersViewProps> = ({
  workers,
  attendance,
  workEntries,
  settings,
  onAddWorker,
  onUpdateWorker,
  onDeleteWorker,
}) => {
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const monthKey = getCurrentMonthKey();

  const [form, setForm] = useState<WorkerFormState>({
    name: '',
    role: 'Hair Stylist',
    phone: '',
    photoDataUrl: '',
    defaultCommissionRate: 20,
    basicSalary: String(settings.defaultBasicSalary),
    joinedDate: new Date().toISOString().slice(0, 10),
    active: true,
  });

  const filteredWorkers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return workers;
    return workers.filter(
      (w) => w.name.toLowerCase().includes(q) || w.role.toLowerCase().includes(q) || w.phone.includes(q)
    );
  }, [workers, search]);

  const openAddModal = () => {
    setError('');
    setForm({
      name: '',
      role: 'Hair Stylist',
      phone: '',
      photoDataUrl: '',
      defaultCommissionRate: 20,
      basicSalary: String(settings.defaultBasicSalary),
      joinedDate: new Date().toISOString().slice(0, 10),
      active: true,
    });
    setShowModal(true);
  };

  const openEditModal = (worker: Worker) => {
    setError('');
    setForm({
      id: worker.id,
      name: worker.name,
      role: worker.role,
      phone: worker.phone,
      photoDataUrl: worker.photoDataUrl,
      defaultCommissionRate: worker.defaultCommissionRate,
      basicSalary: String(worker.basicSalary),
      joinedDate: worker.joinedDate,
      active: worker.active,
    });
    setShowModal(true);
  };

  const handlePhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const compressed = await compressImageFile(file, 720, 0.85);
      setForm((prev) => ({ ...prev, photoDataUrl: compressed }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load image from gallery.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      setError('Please enter the worker name.');
      return;
    }
    const basicSalaryNum = Number(form.basicSalary);
    if (!Number.isFinite(basicSalaryNum) || basicSalaryNum < 0) {
      setError('Please enter a valid basic salary.');
      return;
    }

    if (form.id) {
      const existing = workers.find((w) => w.id === form.id);
      if (!existing) return;
      onUpdateWorker({
        ...existing,
        name: trimmedName,
        role: form.role.trim() || 'Stylist',
        phone: form.phone.trim(),
        photoDataUrl: form.photoDataUrl,
        defaultCommissionRate: form.defaultCommissionRate,
        basicSalary: basicSalaryNum,
        joinedDate: form.joinedDate || existing.joinedDate,
        active: form.active,
      });
    } else {
      onAddWorker({
        id: `w-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: trimmedName,
        role: form.role.trim() || 'Stylist',
        phone: form.phone.trim(),
        photoDataUrl: form.photoDataUrl,
        defaultCommissionRate: form.defaultCommissionRate,
        basicSalary: basicSalaryNum,
        joinedDate: form.joinedDate || new Date().toISOString().slice(0, 10),
        active: true,
        createdAt: new Date().toISOString(),
      });
    }
    setShowModal(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold text-[#1D1A18] tracking-tight">
            Salon Workers
          </h1>
          <p className="text-sm text-[#665E59] mt-1">
            Register staff with clear gallery portraits for accurate daily facial recognition.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#8E3B56] hover:bg-[#6F2B42] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>Register Worker</span>
        </button>
      </div>

      {workers.length > 0 && (
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-[#665E59] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, role, or phone..."
            className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-white border border-[#E5DFDC] text-sm text-[#1D1A18] placeholder:text-[#665E59]/70"
          />
        </div>
      )}

      {filteredWorkers.length === 0 ? (
        <div className="bg-white border border-[#E5DFDC] rounded-xl px-6 py-16 text-center">
          <p className="text-base font-medium text-[#1D1A18]">
            {workers.length === 0 ? 'No workers registered yet' : 'No matching workers found'}
          </p>
          <p className="text-sm text-[#665E59] mt-1.5 max-w-md mx-auto">
            {workers.length === 0
              ? 'Add your salon team members and import their clear front-facing photos from your phone gallery to enable instant check-in.'
              : 'Try a different search term.'}
          </p>
          {workers.length === 0 && (
            <button
              type="button"
              onClick={openAddModal}
              className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1D1A18] hover:bg-[#332E2B] text-white text-sm font-medium transition-colors cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>Add First Worker</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredWorkers.map((worker) => {
            const payroll = calculateWorkerMonthlyPayroll(worker, monthKey, attendance, workEntries, settings);
            return (
              <div
                key={worker.id}
                className="bg-white border border-[#E5DFDC] rounded-xl p-5 flex flex-col gap-4"
              >
                <div className="flex items-start gap-4">
                  <Avatar src={worker.photoDataUrl} name={worker.name} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-lg font-semibold text-[#1D1A18] truncate">
                        {worker.name}
                      </h3>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditModal(worker)}
                          className="p-1.5 rounded-md text-[#665E59] hover:text-[#1D1A18] hover:bg-[#F1EEEC] transition-colors cursor-pointer"
                          aria-label={`Edit ${worker.name}`}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(worker.id)}
                          className="p-1.5 rounded-md text-[#665E59] hover:text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                          aria-label={`Remove ${worker.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-[#665E59] mt-0.5">{worker.role}</p>
                    <p className="text-xs text-[#665E59] mt-1">
                      {worker.phone || 'No phone'} · 20% &amp; 25% rates ·{' '}
                      {worker.photoDataUrl ? (
                        <span className="text-[#15803D] font-medium">Face ready</span>
                      ) : (
                        <span className="text-[#B45309] font-medium">Photo needed</span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#E5DFDC] grid grid-cols-4 gap-2 text-xs">
                  <div>
                    <p className="text-[#665E59]">Basic</p>
                    <p className="font-mono tabular-nums font-semibold text-[#1D1A18] mt-0.5 text-[11px]">
                      {formatLKR(worker.basicSalary)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#665E59]">20% Comm.</p>
                    <p className="font-mono tabular-nums font-semibold text-[#1D1A18] mt-0.5 text-[11px]">
                      {formatLKR(payroll.commission20)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#665E59]">25% Comm.</p>
                    <p className="font-mono tabular-nums font-semibold text-[#1D1A18] mt-0.5 text-[11px]">
                      {formatLKR(payroll.commission25)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[#665E59]">Est. Net</p>
                    <p className="font-mono tabular-nums font-semibold text-[#8E3B56] mt-0.5 text-[11px]">
                      {formatLKR(payroll.netSalary)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Worker Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={form.id ? 'Edit worker' : 'Register worker'}
        >
          <div className="fixed inset-0 bg-[#1D1A18]/45" onClick={() => setShowModal(false)} />
          <div className="relative bg-white border border-[#E5DFDC] rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto z-10">
            <div className="px-6 py-5 border-b border-[#E5DFDC] flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold text-[#1D1A18]">
                {form.id ? 'Edit Worker Profile' : 'Register New Worker'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-2 rounded-lg text-[#665E59] hover:text-[#1D1A18] hover:bg-[#F1EEEC] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              {/* Gallery Photo Import */}
              <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-xl bg-[#F8F7F6] border border-[#E5DFDC]">
                <Avatar src={form.photoDataUrl} name={form.name || 'New Worker'} size="xl" />
                <div className="flex-1 text-center sm:text-left">
                  <p className="text-sm font-medium text-[#1D1A18]">Face Recognition Portrait</p>
                  <p className="text-xs text-[#665E59] mt-0.5">
                    Import a clear front-facing photo from your gallery for accurate matching.
                  </p>
                  <div className="mt-3 flex flex-wrap justify-center sm:justify-start gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploading}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1D1A18] hover:bg-[#332E2B] text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploading ? 'Loading...' : 'Import from Gallery'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      disabled={uploading}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#E5DFDC] hover:bg-[#F1EEEC] text-[#1D1A18] text-xs font-medium transition-colors cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Take Photo</span>
                    </button>
                    {form.photoDataUrl && (
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, photoDataUrl: '' }))}
                        className="px-2.5 py-2 text-xs text-[#B91C1C] hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoFile}
                    className="hidden"
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="user"
                    onChange={handlePhotoFile}
                    className="hidden"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#1D1A18] mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Nimali Perera"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E5DFDC] text-sm text-[#1D1A18]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1D1A18] mb-1.5">
                    Role / Specialty
                  </label>
                  <input
                    type="text"
                    value={form.role}
                    onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
                    placeholder="e.g. Hair Stylist"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E5DFDC] text-sm text-[#1D1A18]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1D1A18] mb-1.5">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="e.g. 077 123 4567"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E5DFDC] text-sm text-[#1D1A18]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1D1A18] mb-1.5">
                    Monthly Basic Salary (Rs.)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={form.basicSalary}
                    onChange={(e) => setForm((p) => ({ ...p, basicSalary: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#E5DFDC] text-sm font-mono tabular-nums text-[#1D1A18]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1D1A18] mb-1.5">
                    Commission Rates
                  </label>
                  <div className="px-3.5 py-2.5 rounded-lg bg-[#F6ECEF] border border-[#E5DFDC] text-xs text-[#1D1A18] leading-snug">
                    <span className="font-semibold text-[#8E3B56]">Both 20% &amp; 25% enabled</span>
                    <span className="block text-[11px] text-[#665E59] mt-0.5">
                      All workers earn 20% and 25% per work book line item.
                    </span>
                  </div>
                </div>
              </div>

              {error && <p className="text-xs font-medium text-[#B91C1C]">{error}</p>}

              <div className="pt-2 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2.5 rounded-lg text-sm font-medium text-[#665E59] hover:bg-[#F1EEEC] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg bg-[#8E3B56] hover:bg-[#6F2B42] text-white text-sm font-medium transition-colors cursor-pointer"
                >
                  {form.id ? 'Save Changes' : 'Register Worker'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-[#1D1A18]/45" onClick={() => setConfirmDeleteId(null)} />
          <div className="relative bg-white border border-[#E5DFDC] rounded-xl p-6 w-full max-w-sm z-10">
            <h3 className="font-display text-lg font-semibold text-[#1D1A18]">Remove worker?</h3>
            <p className="text-xs text-[#665E59] mt-2 leading-relaxed">
              This removes the worker profile from the active roster. Existing past records remain safe until cleared.
            </p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-[#665E59] hover:bg-[#F1EEEC] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteWorker(confirmDeleteId);
                  setConfirmDeleteId(null);
                }}
                className="px-4 py-2 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-medium cursor-pointer"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
