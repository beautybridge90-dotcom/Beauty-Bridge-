import React from 'react';
import { X, CheckCheck, LogIn, LogOut, BookOpen, FileSpreadsheet, UserPlus } from 'lucide-react';
import type { SalonNotification } from '../types';
import { Avatar } from './Avatar';

interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: SalonNotification[];
  onMarkAllRead: () => void;
  onClearAll: () => void;
}

function getIcon(type: SalonNotification['type']) {
  switch (type) {
    case 'check-in':
      return LogIn;
    case 'check-out':
      return LogOut;
    case 'workbook':
      return BookOpen;
    case 'payroll':
      return FileSpreadsheet;
    case 'worker':
      return UserPlus;
  }
}

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  open,
  onClose,
  notifications,
  onMarkAllRead,
  onClearAll,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Salon notifications">
      <div className="fixed inset-0 bg-[#1D1A18]/40" onClick={onClose} />
      <div className="relative w-full max-w-md bg-white h-full border-l border-[#E5DFDC] flex flex-col z-10">
        <div className="px-6 py-5 border-b border-[#E5DFDC] flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#1D1A18]">Notifications</h2>
            <p className="text-xs text-[#665E59] mt-0.5">
              Arrival, departure, and payroll activity
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-[#665E59] hover:text-[#1D1A18] hover:bg-[#F1EEEC] transition-colors cursor-pointer"
            aria-label="Close notifications"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-3 border-b border-[#E5DFDC] flex items-center justify-between gap-3 bg-[#F8F7F6]">
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8E3B56] hover:text-[#6F2B42] whitespace-nowrap cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Mark all read</span>
          </button>
          {notifications.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="text-xs font-medium text-[#665E59] hover:text-[#1D1A18] whitespace-nowrap cursor-pointer"
            >
              Clear history
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#E5DFDC]">
          {notifications.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <p className="text-sm font-medium text-[#1D1A18]">No notifications yet</p>
              <p className="text-xs text-[#665E59] mt-1.5 max-w-xs mx-auto">
                Whenever a worker checks in or leaves using facial recognition, you will see an instant alert here.
              </p>
            </div>
          ) : (
            notifications.map((n) => {
              const Icon = getIcon(n.type);
              const timeStr = new Date(n.timestamp).toLocaleString('en-US', {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              });
              return (
                <div
                  key={n.id}
                  className={`px-6 py-4 flex items-start gap-3.5 transition-colors ${
                    n.read ? 'bg-white' : 'bg-[#F6ECEF]/50'
                  }`}
                >
                  {n.workerPhoto ? (
                    <Avatar src={n.workerPhoto} name={n.title} size="sm" />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-[#F1EEEC] text-[#8E3B56] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-[#1D1A18] truncate">{n.title}</p>
                      <span className="font-mono tabular-nums text-[11px] text-[#665E59] shrink-0">
                        {timeStr}
                      </span>
                    </div>
                    <p className="text-xs text-[#665E59] mt-1 leading-relaxed">{n.message}</p>
                    {n.isLate && (
                      <p className="text-[11px] font-medium text-[#B91C1C] mt-1">
                        Late arrival recorded
                      </p>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
