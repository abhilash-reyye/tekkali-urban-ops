import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { useOps } from '../context/OpsContext';
import {
  Department,
  DEPARTMENT_META,
  isReportClosed,
  LAND_STATUS_LABELS,
  LandStatus,
  OVERDUE_CLASS_META,
  OverdueClassification,
  ReportStatus,
  Severity,
  STATUS_LABELS,
  STATUS_ORDER,
} from '../types/domain';
import { exportReportsCsv, getSlaState } from '../lib/format';
import { classifyInspectionLocation } from '../lib/geo';
import { Button, Select } from '../components/ui';

type DateWindow = '7' | '30' | '90' | 'all';

export const AnalyticsPage: React.FC = () => {
  const { state, hotspots, setActiveSection, pushToast } = useOps();

  const [windowDays, setWindowDays] = useState<DateWindow>('all');
  const [deptFilter, setDeptFilter] = useState<Department | 'all'>('all');

  const today = new Date().toISOString().slice(0, 10);

  const metrics = useMemo(() => {
    const nowMs = Date.now();
    const cutoffMs = windowDays === 'all' ? 0 : nowMs - Number(windowDays) * 86400 * 1000;
    const prevCutoffMs =
      windowDays === 'all' ? 0 : nowMs - Number(windowDays) * 2 * 86400 * 1000;

    const scoped = state.reports.filter((r) => {
      if (deptFilter !== 'all' && r.department !== deptFilter) return false;
      if (cutoffMs > 0 && new Date(r.reportedAt).getTime() < cutoffMs) return false;
      return true;
    });

    const prevPeriodCount =
      windowDays === 'all'
        ? null
        : state.reports.filter((r) => {
            if (deptFilter !== 'all' && r.department !== deptFilter) return false;
            const t = new Date(r.reportedAt).getTime();
            return t >= prevCutoffMs && t < cutoffMs;
          }).length;

    const open = scoped.filter((r) => !isReportClosed(r.status)).length;
    const critical = scoped.filter(
      (r) => r.severity === 'critical' && !isReportClosed(r.status)
    ).length;
    const unassigned = scoped.filter((r) => !isReportClosed(r.status) && !r.assignedTo).length;
    const closedList = scoped.filter((r) => isReportClosed(r.status));
    const withinSla = closedList.filter((r) => {
      const hrs =
        (new Date(r.updatedAt).getTime() - new Date(r.reportedAt).getTime()) / 3600000;
      return hrs <= r.slaHours;
    }).length;
    const avgResolutionHours =
      closedList.length > 0
        ? Math.round(
            closedList.reduce(
              (s, r) =>
                s +
                Math.max(
                  1,
                  (new Date(r.updatedAt).getTime() - new Date(r.reportedAt).getTime()) / 3600000
                ),
              0
            ) / closedList.length
          )
        : 0;

    const slaBreached = scoped.filter((r) => getSlaState(r).breached).length;

    const byDept: Record<Department, number> = {
      sanitation: 0,
      drainage: 0,
      traffic: 0,
      revenue: 0,
    };
    const byStatus: Record<ReportStatus, number> = {
      reported: 0,
      under_review: 0,
      assigned: 0,
      in_progress: 0,
      work_completed: 0,
      verified_closed: 0,
      rejected: 0,
      reopened: 0,
    };
    const bySeverity: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0 };
    const byArea = new Map<string, number>();

    scoped.forEach((r) => {
      byDept[r.department] += 1;
      byStatus[r.status] += 1;
      bySeverity[r.severity] += 1;
      byArea.set(r.landmark, (byArea.get(r.landmark) || 0) + 1);
    });

    const inspectionCounts: Record<OverdueClassification, number> = {
      current: 0,
      due_soon: 0,
      overdue: 0,
      critically_overdue: 0,
      never_inspected: 0,
    };
    state.inspectionLocations
      .filter((l) => deptFilter === 'all' || l.department === deptFilter)
      .forEach((l) => {
        inspectionCounts[classifyInspectionLocation(l).classification] += 1;
      });
    const overdueInspections =
      inspectionCounts.overdue +
      inspectionCounts.critically_overdue +
      inspectionCounts.never_inspected;

    const landCounts: Record<LandStatus, number> = {
      clear: 0,
      under_verification: 0,
      flagged: 0,
      encroached: 0,
      disputed: 0,
    };
    state.landParcels.forEach((p) => {
      landCounts[p.status] += 1;
    });
    const landDueCount = state.landParcels.filter(
      (p) => p.nextVerificationDueDate && p.nextVerificationDueDate <= today
    ).length;

    const overdueAssignments = state.assignments.filter(
      (a) => a.status !== 'completed' && a.dueDate < today
    ).length;

    const scopedHotspots = hotspots.filter(
      (h) => deptFilter === 'all' || h.department === deptFilter
    );
    const activeHotspots = scopedHotspots.filter(
      (h) => h.status !== 'resolved' && h.status !== 'dismissed'
    ).length;
    const monitoringHotspots = scopedHotspots.filter((h) => h.status === 'monitoring').length;
    const reopenedHotspots = scopedHotspots.filter((h) => h.status === 'reopened').length;
    const resolvedHotspots = scopedHotspots.filter((h) => h.status === 'resolved').length;

    const workerLoad = state.staff.map((s) => ({
      name: s.name,
      department: s.department,
      active: state.assignments.filter(
        (a) => a.assignee === s.name && a.status !== 'completed'
      ).length,
    }));

    return {
      scoped,
      total: scoped.length,
      prevPeriodCount,
      open,
      critical,
      unassigned,
      withinSlaPct: closedList.length > 0 ? Math.round((withinSla / closedList.length) * 100) : 0,
      avgResolutionHours,
      slaBreached,
      overdueAssignments,
      byDept,
      byStatus,
      bySeverity,
      topAreas: Array.from(byArea.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6),
      inspectionCounts,
      overdueInspections,
      landCounts,
      landDueCount,
      activeHotspots,
      monitoringHotspots,
      reopenedHotspots,
      resolvedHotspots,
      totalHotspots: scopedHotspots.length,
      workerLoad,
    };
  }, [
    deptFilter,
    hotspots,
    state.assignments,
    state.inspectionLocations,
    state.landParcels,
    state.reports,
    state.staff,
    today,
    windowDays,
  ]);

  const periodDeltaText =
    metrics.prevPeriodCount === null
      ? 'Report volume, response times and inspection coverage.'
      : metrics.total === metrics.prevPeriodCount
      ? `Same volume as the previous ${windowDays} days (${metrics.prevPeriodCount}).`
      : `${metrics.total > metrics.prevPeriodCount ? '+' : ''}${
          metrics.total - metrics.prevPeriodCount
        } vs. the previous ${windowDays} days (${metrics.prevPeriodCount}).`;

  const maxDept = Math.max(1, ...Object.values(metrics.byDept));
  const maxFunnel = Math.max(1, ...Object.values(metrics.byStatus));
  const maxArea = Math.max(1, ...metrics.topAreas.map((a) => a[1]));

  return (
    <div className="flex h-full flex-col overflow-hidden bg-bg">
      {/* Clean Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3.5 sm:px-5">
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-text">Analytics</h2>
          <p className="mt-0.5 text-[12px] text-text-muted">{periodDeltaText}</p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Select
            value={windowDays}
            onChange={(e) => setWindowDays(e.target.value as DateWindow)}
            className="!w-auto min-w-[128px]"
            aria-label="Date range"
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="all">All time</option>
          </Select>

          <Select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value as Department | 'all')}
            className="!w-auto min-w-[146px]"
            aria-label="Department filter"
          >
            <option value="all">All departments</option>
            <option value="sanitation">Sanitation</option>
            <option value="drainage">Drainage</option>
            <option value="traffic">Traffic</option>
            <option value="revenue">Government Land</option>
          </Select>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              exportReportsCsv(metrics.scoped);
              pushToast(`Exported ${metrics.scoped.length} filtered records to CSV`, 'success');
            }}
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-5">
        <div className="analysis-sheet mx-auto max-w-6xl space-y-5">

          <section className="grid grid-cols-2 divide-y divide-border overflow-hidden rounded-[6px] border border-border bg-surface sm:grid-cols-3 lg:grid-cols-6 lg:divide-x lg:divide-y-0">
            {[
              { label: 'Open cases', value: metrics.open, sub: `${metrics.critical} critical`, target: 'reports' as const },
              { label: 'Unassigned', value: metrics.unassigned, sub: `${metrics.overdueAssignments} overdue orders`, target: 'assignments' as const },
              { label: 'Closed on time', value: `${metrics.withinSlaPct}%`, sub: `Avg ${metrics.avgResolutionHours}h`, target: 'reports' as const },
              { label: 'Overdue checks', value: metrics.overdueInspections, sub: 'Inspections due', target: 'inspections' as const },
              { label: 'Active hotspots', value: metrics.activeHotspots, sub: `${metrics.reopenedHotspots} reopened`, target: 'recurring' as const },
              { label: 'Land checks due', value: metrics.landDueCount, sub: `${state.landParcels.length} total parcels`, target: 'land' as const },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => setActiveSection(item.target)}
                className="px-4 py-3.5 text-left transition-colors hover:bg-surface-muted/70"
              >
                <div className="text-[12px] text-text-muted">{item.label}</div>
                <div className="mt-1 text-[22px] font-semibold tracking-tight text-text tabular-nums">
                  {item.value}
                </div>
                <div className="mt-0.5 text-[11px] text-text-muted">{item.sub}</div>
              </button>
            ))}
          </section>

          {/* Primary Charts: Department Breakdown & Case Lifecycle */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <section className="rounded-[6px] border border-border bg-surface p-4 sm:p-5">
              <div className="mb-4 flex items-baseline justify-between">
                <h3 className="text-[14px] font-semibold text-text">Reports by department</h3>
                <span className="text-[12px] text-text-muted tabular-nums">
                  {metrics.total} total
                </span>
              </div>
              <div className="space-y-3.5">
                {(['sanitation', 'drainage', 'traffic', 'revenue'] as Department[]).map((d) => {
                  const m = DEPARTMENT_META[d];
                  const val = metrics.byDept[d];
                  return (
                    <div key={d} className="space-y-1">
                      <div className="flex justify-between text-[13px]">
                        <span className="font-medium text-text">{m.label}</span>
                        <span className="text-text-secondary tabular-nums">{val}</span>
                      </div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className="chart-bar anim-bar h-full rounded-full"
                          style={{ width: `${(val / maxDept) * 100}%`, backgroundColor: m.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3.5 text-[12px]">
                {(['critical', 'high', 'medium', 'low'] as Severity[]).map((sev) => (
                  <div key={sev} className="flex items-center gap-1.5">
                    <span className="capitalize text-text-muted">{sev}</span>
                    <span className="font-semibold text-text tabular-nums">
                      {metrics.bySeverity[sev]}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-[6px] border border-border bg-surface p-4 sm:p-5">
              <div className="mb-4 flex items-baseline justify-between">
                <h3 className="text-[14px] font-semibold text-text">Case lifecycle</h3>
                <span className="text-[12px] text-text-muted tabular-nums">
                  {metrics.slaBreached} past target
                </span>
              </div>
              <div className="space-y-2.5">
                {STATUS_ORDER.map((st) => {
                  const count = metrics.byStatus[st];
                  const pct = (count / maxFunnel) * 100;
                  return (
                    <div key={st} className="grid grid-cols-[130px_1fr_32px] items-center gap-3 text-[12px]">
                      <span className="truncate text-text-secondary">{STATUS_LABELS[st]}</span>
                      <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className="chart-bar anim-bar h-full rounded-full bg-primary"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-right font-medium text-text tabular-nums">{count}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Operational Breakdown Lists (flat divider rows, no box-in-box clutter) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <section className="rounded-[6px] border border-border bg-surface p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-[14px] font-semibold text-text">Inspection coverage</h3>
                <button
                  type="button"
                  onClick={() => setActiveSection('inspections')}
                  className="text-[12px] font-medium text-[#c23b22] hover:underline"
                >
                  Open
                </button>
              </div>
              <div className="divide-y divide-border text-[13px]">
                {(['current', 'due_soon', 'overdue', 'critically_overdue', 'never_inspected'] as OverdueClassification[]).map(
                  (cls) => (
                    <div key={cls} className="flex items-center justify-between py-2 first:pt-0 last:pb-0">
                      <span className="flex items-center gap-2 text-text-secondary">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: OVERDUE_CLASS_META[cls].border }}
                        />
                        {OVERDUE_CLASS_META[cls].label}
                      </span>
                      <span className="font-medium text-text tabular-nums">
                        {metrics.inspectionCounts[cls]}
                      </span>
                    </div>
                  )
                )}
              </div>
            </section>

            <section className="rounded-[6px] border border-border bg-surface p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-[14px] font-semibold text-text">Hotspots &amp; land</h3>
                <button
                  type="button"
                  onClick={() => setActiveSection('recurring')}
                  className="text-[12px] font-medium text-[#c23b22] hover:underline"
                >
                  Open
                </button>
              </div>
              <div className="divide-y divide-border text-[13px]">
                <div className="flex justify-between py-2 first:pt-0">
                  <span className="text-text-secondary">Hotspots active</span>
                  <span className="font-medium text-text tabular-nums">{metrics.activeHotspots}</span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-text-secondary">30-day follow-up</span>
                  <span className="font-medium text-text tabular-nums">{metrics.monitoringHotspots}</span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-text-secondary">Hotspots resolved</span>
                  <span className="font-medium text-text tabular-nums">{metrics.resolvedHotspots}</span>
                </div>
                {(['clear', 'under_verification', 'flagged', 'encroached', 'disputed'] as LandStatus[]).map((st) => (
                  <div key={st} className="flex justify-between py-2 last:pb-0">
                    <span className="text-text-secondary">Land: {LAND_STATUS_LABELS[st]}</span>
                    <span className="font-medium text-text tabular-nums">
                      {metrics.landCounts[st]}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-[6px] border border-border bg-surface p-4 sm:p-5">
              <h3 className="mb-3 text-[14px] font-semibold text-text">Most reported areas</h3>
              <div className="space-y-3">
                {metrics.topAreas.map(([area, cnt]) => (
                  <div key={area} className="space-y-1 text-[12px]">
                    <div className="flex justify-between gap-2">
                      <span className="truncate text-text">{area}</span>
                      <span className="font-medium text-text tabular-nums">{cnt}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
                      <div
                        className="chart-bar anim-bar h-full rounded-full bg-[#4e525a]"
                        style={{ width: `${(cnt / maxArea) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Fair Worker Load Balance */}
          <section className="rounded-[6px] border border-border bg-surface p-4 sm:p-5">
            <div className="mb-3">
              <h3 className="text-[14px] font-semibold text-text">Staff workload</h3>
              <p className="mt-0.5 text-[12px] text-text-muted">
                Used for fair capacity balancing — not for individual performance ranking.
              </p>
            </div>
            <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:divide-y-0 sm:gap-x-8 md:grid-cols-3">
              {metrics.workerLoad.map((w) => (
                <div
                  key={w.name}
                  className="flex items-center justify-between gap-2 py-2.5 sm:border-b sm:border-border/70"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-text">{w.name}</div>
                    <div className="text-[11px] capitalize text-text-muted">{w.department}</div>
                  </div>
                  <span className="shrink-0 text-[12px] text-text-secondary tabular-nums">
                    {w.active} open
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
