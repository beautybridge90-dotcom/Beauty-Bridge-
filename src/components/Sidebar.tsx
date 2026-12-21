import React from 'react';
import {
  LayoutDashboard,
  Camera,
  Users,
  BookOpen,
  FileSpreadsheet,
  Settings,
  Bell,
} from 'lucide-react';
import type { AppView } from '../types';

export const DEFAULT_APP_ICON = '/src/assets/images/beauty_bridge_icon_1797821008287.jpg';

interface SidebarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  salonName: string;
  customIconUrl?: string;
  unreadCount: number;
  onOpenNotifications: () => void;
}

const NAV_ITEMS: Array<{
  id: AppView;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'checkin', label: 'Face Check-In', shortLabel: 'Check-In', icon: Camera },
  { id: 'workers', label: 'Workers', shortLabel: 'Workers', icon: Users },
  { id: 'workbook', label: 'Work Book', shortLabel: 'Book', icon: BookOpen },
  { id: 'payroll', label: 'Payroll', shortLabel: 'Payroll', icon: FileSpreadsheet },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onNavigate,
  salonName,
  customIconUrl,
  unreadCount,
  onOpenNotifications,
}) => {
  const iconSrc = customIconUrl || DEFAULT_APP_ICON;

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-[#E5DFDC] min-h-screen sticky top-0 h-screen">
        <div className="px-6 py-6 border-b border-[#E5DFDC] flex items-center gap-3.5">
          <img
            src={iconSrc}
            alt={`${salonName} app icon`}
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-xl object-cover shrink-0 border border-[#E5DFDC]"
          />
          <div className="min-w-0">
            <span className="block font-display text-lg font-semibold tracking-tight text-[#1D1A18] truncate leading-tight">
              {salonName}
            </span>
            <span className="block text-xs text-[#665E59] truncate mt-0.5">
              Salon Operations
            </span>
          </div>
        </div>

        <nav aria-label="Main navigation" className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#F6ECEF] text-[#8E3B56]'
                    : 'text-[#665E59] hover:text-[#1D1A18] hover:bg-[#F8F7F6]'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon className="w-4.5 h-4.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E5DFDC]">
          <button
            type="button"
            onClick={onOpenNotifications}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-medium text-[#1D1A18] bg-[#F8F7F6] hover:bg-[#F1EEEC] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5 whitespace-nowrap">
              <Bell className="w-4 h-4 text-[#8E3B56] shrink-0" />
              <span>Notifications</span>
            </span>
            {unreadCount > 0 && (
              <span className="font-mono tabular-nums text-xs font-semibold text-[#8E3B56]">
                {unreadCount} new
              </span>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Bottom Tab Bar (<=15% viewport height) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-[#E5DFDC] safe-pb"
      >
        <div className="grid grid-cols-5 h-16">
          {NAV_ITEMS.filter((i) => i.id !== 'settings').map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-medium transition-colors cursor-pointer ${
                  active ? 'text-[#8E3B56]' : 'text-[#665E59]'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="whitespace-nowrap">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
