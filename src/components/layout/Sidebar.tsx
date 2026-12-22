import React, { useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  ClipboardCheck,
  Compass,
  FileText,
  Landmark,
  Map as MapIcon,
  Menu,
  MoreHorizontal,
  PlusCircle,
  Repeat,
  Settings,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import { canOpen } from '../../lib/access';
import { useOps } from '../../context/OpsContext';
import { NavSection } from '../../types/domain';
import { Drawer, Popover } from '../ui';

interface RailItem {
  id: NavSection | 'report_action';
  label: string;
  ariaLabel: string;
  icon: LucideIcon;
  count?: number;
}

export const Sidebar: React.FC = () => {
  const {
    state,
    role,
    accountId,
    activeSection,
    setActiveSection,
    openNewReport,
    hotspots,
  } = useOps();

  const [moreOpen, setMoreOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const moreBtnRef = useRef<HTMLButtonElement>(null);

  const workerTaskCount = useMemo(
    () =>
      state.assignments.filter(
        (a) => a.workerId === accountId && a.status !== 'completed'
      ).length,
    [accountId, state.assignments]
  );

  const openInspectionsCount = useMemo(
    () => state.inspections.filter((i) => i.status !== 'completed').length,
    [state.inspections]
  );

  const openAssignmentsCount = useMemo(
    () => state.assignments.filter((a) => a.status !== 'completed').length,
    [state.assignments]
  );

  // Strictly ≤ 5 primary destinations per role
  const primaryItems = useMemo<RailItem[]>(() => {
    if (!accountId) {
      return [
        { id: 'map', label: 'Explore', ariaLabel: 'Explore', icon: Compass },
        { id: 'report_action', label: 'Report', ariaLabel: 'Report an issue', icon: PlusCircle },
      ];
    }
    if (role === 'citizen') {
      return [
        { id: 'map', label: 'Explore', ariaLabel: 'Explore', icon: Compass },
        {
          id: 'reports',
          label: 'Reports',
          ariaLabel: 'My Reports',
          icon: FileText,
          count: state.reports.filter((r) => r.ownerKey === accountId).length || undefined,
        },
        { id: 'report_action', label: 'Report', ariaLabel: 'Report an issue', icon: PlusCircle },
      ];
    }
    if (role === 'field_worker') {
      return [
        {
          id: 'map',
          label: 'Next task',
          ariaLabel: 'Next task',
          icon: Wrench,
          count: workerTaskCount || undefined,
        },
        {
          id: 'assignments',
          label: 'Queue',
          ariaLabel: 'My tasks',
          icon: MapIcon,
        },
        {
          id: 'inspections',
          label: 'Checks',
          ariaLabel: 'Inspections',
          icon: ClipboardCheck,
          count: openInspectionsCount || undefined,
        },
      ];
    }
    // Municipal Officer — max 5 primary destinations
    return [
      { id: 'map', label: 'Map', ariaLabel: 'Operations Map', icon: MapIcon },
      { id: 'reports', label: 'Reports', ariaLabel: 'Reports', icon: FileText },
      {
        id: 'assignments',
        label: 'Dispatch',
        ariaLabel: 'Assignments',
        icon: Wrench,
        count: openAssignmentsCount || undefined,
      },
      {
        id: 'inspections',
        label: 'Checks',
        ariaLabel: 'Inspections',
        icon: ClipboardCheck,
      },
      { id: 'analytics', label: 'Analytics', ariaLabel: 'Analytics', icon: BarChart3 },
    ];
  }, [accountId, openAssignmentsCount, openInspectionsCount, role, state.reports, workerTaskCount]);

  // Secondary tools tucked cleanly in More popover
  const secondaryItems = useMemo<RailItem[]>(() => {
    if (!accountId) return [];
    const activeHotspots = hotspots.filter((h) => h.openCount > 0).length;
    const flaggedLand = state.landParcels.filter((p) => p.status !== 'clear').length;
    const candidates: RailItem[] = [
      {
        id: 'recurring',
        label: 'Recurring Issues',
        ariaLabel: 'Recurring Issues',
        icon: Repeat,
        count: activeHotspots || undefined,
      },
      {
        id: 'land',
        label: 'Government Land',
        ariaLabel: 'Government Land',
        icon: Landmark,
        count: flaggedLand || undefined,
      },
      { id: 'settings', label: 'Settings', ariaLabel: 'Settings', icon: Settings },
    ];
    return candidates.filter((item) => item.id !== 'report_action' && canOpen(item.id, role, true));
  }, [accountId, hotspots, role, state.landParcels]);

  const secondaryActive = secondaryItems.some((i) => i.id === activeSection);

  const handleSelect = (item: RailItem) => {
    if (item.id === 'report_action') {
      openNewReport({ channel: role === 'officer' ? 'call_desk' : 'citizen_app' });
      return;
    }
    setActiveSection(item.id);
    setMoreOpen(false);
    setMobileMenuOpen(false);
  };

  return (
    <>
      {/* ────────── DESKTOP PERMANENT COMPACT LEFT NAVIGATION RAIL ────────── */}
      <aside
        aria-label="Primary navigation"
        className="section-nav top-nav hidden w-[74px] shrink-0 flex-col items-center justify-between border-r border-[#e6e6e2] bg-[#fafafa] py-2.5 lg:flex"
      >
        <div className="flex w-full flex-col items-center gap-1 px-1.5">
          {primaryItems.map((item) => {
            const Icon = item.icon;
            const active = item.id !== 'report_action' && activeSection === item.id;
            const isReport = item.id === 'report_action';
            return (
              <button
                key={item.id}
                type="button"
                aria-label={item.ariaLabel}
                aria-current={active ? 'page' : undefined}
                onClick={() => handleSelect(item)}
                className={`group relative flex w-full flex-col items-center gap-1 rounded-[6px] px-1 py-2 text-[11px] font-medium leading-tight transition-colors duration-150 ${
                  active
                    ? 'bg-[#ffffff] text-[#111214] shadow-[0_0_0_1px_#e6e6e2]'
                    : isReport
                    ? 'text-[#c23b22] hover:bg-[#fdf1ee]'
                    : 'text-[#6e737d] hover:bg-[#f0f0ec] hover:text-[#111214]'
                }`}
              >
                {active && (
                  <span
                    className="anim-rail-bar absolute -left-[6px] bottom-2.5 top-2.5 w-[2.5px] rounded-r-full bg-[#c23b22]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative">
                  <Icon className="h-[19px] w-[19px]" strokeWidth={active || isReport ? 2 : 1.75} />
                  {item.count !== undefined && item.count > 0 && (
                    <span className="absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#111214] px-1 text-[9.5px] font-semibold text-white tabular-nums">
                      {item.count > 9 ? '9+' : item.count}
                    </span>
                  )}
                </span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Bottom Contextual Secondary Tools */}
        {secondaryItems.length > 0 && (
          <div className="relative w-full px-1.5">
            <button
              ref={moreBtnRef}
              type="button"
              aria-label="More sections"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((o) => !o)}
              className={`relative flex w-full flex-col items-center gap-1 rounded-[6px] px-1 py-2 text-[11px] font-medium leading-tight transition-colors duration-150 ${
                secondaryActive || moreOpen
                  ? 'bg-white text-[#111214] shadow-[0_0_0_1px_#e6e6e2]'
                  : 'text-[#6e737d] hover:bg-[#f0f0ec] hover:text-[#111214]'
              }`}
            >
              {secondaryActive && (
                <span
                  className="anim-rail-bar absolute -left-[6px] bottom-2.5 top-2.5 w-[2.5px] rounded-r-full bg-[#c23b22]"
                  aria-hidden="true"
                />
              )}
              <MoreHorizontal className="h-[19px] w-[19px]" strokeWidth={1.8} />
              <span>More</span>
            </button>

            <Popover
              open={moreOpen}
              onClose={() => setMoreOpen(false)}
              anchorRef={moreBtnRef}
              placement="custom"
              widthClass="w-56"
              className="bottom-0 left-full ml-2"
            >
              <div className="nav-links p-1" role="menu">
                {secondaryItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      onClick={() => handleSelect(item)}
                      className={`flex w-full items-center gap-2.5 rounded-[5px] px-2.5 py-2 text-left text-[13px] transition-colors ${
                        active
                          ? 'bg-[#fdf1ee] font-medium text-[#a32e19]'
                          : 'text-[#111214] hover:bg-[#f6f6f4]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0 opacity-75" strokeWidth={1.8} />
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.count !== undefined && item.count > 0 && (
                        <span className="text-[11.5px] text-[#6e737d] tabular-nums">
                          {item.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </Popover>
          </div>
        )}
      </aside>

      {/* ────────── MOBILE PERSISTENT BOTTOM NAVIGATION ────────── */}
      <nav className="section-nav app-bottom-nav" aria-label="Mobile navigation">
        {primaryItems.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const active = item.id !== 'report_action' && activeSection === item.id;
          const isReport = item.id === 'report_action';
          return (
            <button
              key={item.id}
              type="button"
              aria-label={item.ariaLabel}
              aria-current={active ? 'page' : undefined}
              onClick={() => handleSelect(item)}
              className={`flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[6px] px-1 text-[11px] font-medium transition-colors ${
                active
                  ? 'text-[#c23b22]'
                  : isReport
                  ? 'text-[#c23b22]'
                  : 'text-[#6e737d]'
              }`}
            >
              <Icon className="h-[20px] w-[20px]" strokeWidth={active || isReport ? 2.1 : 1.75} />
              <span>{item.label}</span>
            </button>
          );
        })}

        {secondaryItems.length > 0 && (
          <button
            type="button"
            aria-label="More sections"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen(true)}
            className={`flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[6px] px-1 text-[11px] font-medium transition-colors ${
              secondaryActive ? 'text-[#c23b22]' : 'text-[#6e737d]'
            }`}
          >
            <Menu className="h-[20px] w-[20px]" strokeWidth={1.75} />
            <span>More</span>
          </button>
        )}
      </nav>

      {/* Mobile More Drawer */}
      <Drawer open={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} side="right" widthClass="w-72">
        <div
          className="flex h-full flex-col bg-white"
          role="dialog"
          aria-modal="true"
          aria-label="More sections"
        >
          <div className="flex h-[52px] items-center justify-between border-b border-[#e6e6e2] px-4">
            <span className="text-[14px] font-semibold text-[#111214]">More</span>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-[6px] text-[#4e525a] hover:bg-[#f2f2ef]"
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <nav className="flex-1 space-y-0.5 overflow-y-auto p-2" aria-label="Additional sections">
            {role === 'officer' && (
              <button
                type="button"
                onClick={() => {
                  setActiveSection('analytics');
                  setMobileMenuOpen(false);
                }}
                className={`flex min-h-[46px] w-full items-center gap-3 rounded-[6px] px-3 text-left text-[14px] transition-colors ${
                  activeSection === 'analytics'
                    ? 'bg-[#fdf1ee] font-medium text-[#a32e19]'
                    : 'text-[#111214] hover:bg-[#f6f6f4]'
                }`}
              >
                <BarChart3 className="h-[18px] w-[18px] shrink-0 opacity-75" />
                <span className="flex-1 truncate">Analytics</span>
              </button>
            )}
            {secondaryItems.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item)}
                  className={`flex min-h-[46px] w-full items-center gap-3 rounded-[6px] px-3 text-left text-[14px] transition-colors ${
                    active
                      ? 'bg-[#fdf1ee] font-medium text-[#a32e19]'
                      : 'text-[#111214] hover:bg-[#f6f6f4]'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px] shrink-0 opacity-75" />
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.count !== undefined && item.count > 0 && (
                    <span className="text-[12px] text-[#6e737d] tabular-nums">{item.count}</span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </Drawer>
    </>
  );
};
