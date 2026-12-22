import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  RotateCcw,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { analyzeRecurringHotspot } from '../lib/ai';
import { AnalyzeHotspotOutput } from '../lib/aiValidation';
import { useOps } from '../context/OpsContext';
import {
  Department,
  HOTSPOT_STATUS_META,
  HotspotStatus,
  Severity,
} from '../types/domain';
import { formatDateTime, formatShortDate } from '../lib/format';
import {
  DeptBadge,
  HotspotStatusBadge,
  ReportStatusBadge,
} from '../components/layout/StatusPill';
import {
  Button,
  EmptyState,
  Input,
  SearchInput,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
} from '../components/ui';

const HOTSPOT_STATUS_LIST: HotspotStatus[] = [
  'detected',
  'accepted',
  'action_in_progress',
  'monitoring',
  'reopened',
  'resolved',
  'dismissed',
];

export const RecurringIssuesPage: React.FC = () => {
  const {
    state,
    role,
    hotspots,
    selectedHotspotId,
    setSelectedHotspotId,
    setSelectedReportId,
    setSelectedParcelId,
    setSelectedInspectionId,
    setActiveSection,
    focusMapOn,
    acceptHotspotRecommendation,
    createPermanentActionTask,
    markPermanentFixCompleted,
    resolveHotspot,
    dismissHotspot,
  } = useOps();

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<Department | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<HotspotStatus | 'all'>('all');
  const [sortBy, setSortBy] = useState<'count' | 'recent' | 'interval'>('count');
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Officer inline action forms
  const [taskOpen, setTaskOpen] = useState(false);
  const [taskDept, setTaskDept] = useState<Department>('sanitation');
  const [taskWorker, setTaskWorker] = useState(state.staff[0]?.name || '');
  const [taskDate, setTaskDate] = useState(
    new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10)
  );
  const [taskPriority, setTaskPriority] = useState<Severity>('high');
  const [taskNotes, setTaskNotes] = useState('');
  const [dismissOpen, setDismissOpen] = useState(false);
  const [dismissReason, setDismissReason] = useState('');
  const [fixCompleteNote, setFixCompleteNote] = useState('');
  const [hsAiBusy, setHsAiBusy] = useState(false);
  const [hsAiError, setHsAiError] = useState('');
  const [hsAiData, setHsAiData] = useState<AnalyzeHotspotOutput | null>(null);

  const kpis = useMemo(() => {
    const activeHotspots = hotspots.filter(
      (h) => h.status !== 'resolved' && h.status !== 'dismissed'
    ).length;
    const uniqueLinkedReports = new Set(hotspots.flatMap((h) => h.linkedCaseIds)).size;
    const reopenedCases = hotspots.reduce((sum, h) => sum + h.reopenedCount, 0);
    const awaitingAction = hotspots.filter(
      (h) => h.status === 'detected' || h.status === 'accepted' || h.status === 'reopened'
    ).length;
    return { activeHotspots, uniqueLinkedReports, reopenedCases, awaitingAction };
  }, [hotspots]);

  const categories = useMemo(
    () => Array.from(new Set(hotspots.map((h) => h.category))).sort(),
    [hotspots]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = hotspots.filter((h) => {
      if (deptFilter !== 'all' && h.department !== deptFilter) return false;
      if (categoryFilter !== 'all' && h.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && h.status !== statusFilter) return false;
      if (
        q &&
        !(
          h.id.toLowerCase().includes(q) ||
          h.locationLabel.toLowerCase().includes(q) ||
          h.category.toLowerCase().includes(q) ||
          h.linkedCaseIds.some((cid) => cid.toLowerCase().includes(q))
        )
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'recent') {
        return new Date(b.lastReportedAt).getTime() - new Date(a.lastReportedAt).getTime();
      }
      if (sortBy === 'interval') {
        return (a.avgDaysBetween || 999) - (b.avgDaysBetween || 999);
      }
      return b.reports.length - a.reports.length;
    });
  }, [categoryFilter, deptFilter, hotspots, search, sortBy, statusFilter]);

  const activeHotspot = selectedHotspotId
    ? hotspots.find((h) => h.id === selectedHotspotId) || null
    : null;

  useEffect(() => {
    if (selectedHotspotId) {
      setDrawerOpen(true);
    }
  }, [selectedHotspotId]);

  useEffect(() => {
    if (activeHotspot) {
      setTaskDept(activeHotspot.department);
      const deptWorker = state.staff.find((s) => s.department === activeHotspot.department);
      setTaskWorker(activeHotspot.assignedWorker || deptWorker?.name || state.staff[0]?.name || '');
      setTaskOpen(false);
      setDismissOpen(false);
      setDismissReason('');
      setFixCompleteNote('');
      setHsAiError('');
      setHsAiData(null);
    }
  }, [activeHotspot?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const resetFilters = () => {
    setSearch('');
    setDeptFilter('all');
    setCategoryFilter('all');
    setStatusFilter('all');
    setSortBy('count');
  };

  const openLinkedReport = (reportId: string) => {
    const target = state.reports.find((r) => r.id === reportId);
    if (!target) return;
    setSelectedReportId(target.id);
    setSelectedParcelId(null);
    setSelectedInspectionId(null);
    focusMapOn(target.coordinates, 17, target.landmark);
  };

  const evidencePhotos = useMemo(() => {
    if (!activeHotspot) return [];
    return activeHotspot.reports.flatMap((r) =>
      (r.evidencePhotos || []).map((ph) => ({ ...ph, reportId: r.id }))
    );
  }, [activeHotspot]);

  const anyFilter =
    Boolean(search.trim()) ||
    deptFilter !== 'all' ||
    categoryFilter !== 'all' ||
    statusFilter !== 'all';

  return (
    <div className="flex h-full w-full flex-1 overflow-hidden bg-bg">
      <div className="register flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Clean Header with quiet inline summary */}
        <div className="border-b border-border bg-surface px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-text">
              Recurring Issues
            </h2>
            <div className="text-[12px] text-text-muted tabular-nums">
              {kpis.activeHotspots} active · {kpis.uniqueLinkedReports} linked reports ·{' '}
              {kpis.reopenedCases} reopened · {kpis.awaitingAction} awaiting action
            </div>
          </div>
          <p className="mt-0.5 text-[12px] text-text-muted">
            Review repeated reports within 100 m of each other.
          </p>
        </div>

        {/* Filter Bar */}
        <div className="register-filters flex flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2.5 sm:px-5">
            <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search place, category, or Case ID..."
            className="w-full sm:w-72"
          />
          <Select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value as Department | 'all')}
            className="w-auto min-w-[132px]"
          >
            <option value="all">All departments</option>
            <option value="sanitation">Sanitation</option>
            <option value="drainage">Drainage</option>
            <option value="traffic">Traffic</option>
            <option value="revenue">Revenue</option>
          </Select>
          <Select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-auto min-w-[140px]"
          >
            <option value="all">All categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </Select>
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as HotspotStatus | 'all')}
            className="w-auto min-w-[140px]"
          >
            <option value="all">All statuses</option>
            {HOTSPOT_STATUS_LIST.map((st) => (
              <option key={st} value={st}>
                {HOTSPOT_STATUS_META[st].label}
              </option>
            ))}
          </Select>
          <Select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'count' | 'recent' | 'interval')}
            className="w-auto min-w-[140px]"
          >
            <option value="count">Most reports</option>
            <option value="recent">Most recent</option>
            <option value="interval">Shortest interval</option>
          </Select>
          {anyFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-[12px] font-medium text-primary hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>

        {/* Table / Mobile List */}
        <div className="flex-1 overflow-auto p-4 sm:p-5">
          {filtered.length === 0 ? (
            <div className="rounded-[6px] border border-border bg-surface py-6">
              <EmptyState
                title="No recurring hotspots match"
                description="Try clearing your filters to see all detected spots."
                action={
                  <Button variant="secondary" onClick={resetFilters}>
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset filters
                  </Button>
                }
              />
            </div>
          ) : (
            <>
              <div className="register-table">
                <Table className="min-w-[740px]">
                  <TableHead>
                    <tr>
                      <TableHeaderCell>Location</TableHeaderCell>
                      <TableHeaderCell>Department</TableHeaderCell>
                      <TableHeaderCell>Reports</TableHeaderCell>
                      <TableHeaderCell>Reopened</TableHeaderCell>
                      <TableHeaderCell>Repeats every</TableHeaderCell>
                      <TableHeaderCell>Peak day</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                    </tr>
                  </TableHead>
                  <TableBody>
                    {filtered.map((h) => (
                      <TableRow
                        key={h.id}
                        selected={drawerOpen && activeHotspot?.id === h.id}
                        onClick={() => {
                          setSelectedHotspotId(h.id);
                          setDrawerOpen(true);
                        }}
                        className="cursor-pointer"
                      >
                        <TableCell className="max-w-[260px]">
                          <div className="truncate text-[13px] font-medium text-text">
                            {h.locationLabel}
                          </div>
                          <div className="text-[11px] text-text-muted tabular-nums">
                            {h.id} · {h.category}
                          </div>
                        </TableCell>
                        <TableCell>
                          <DeptBadge department={h.department} compact />
                        </TableCell>
                        <TableCell className="font-medium text-text tabular-nums">
                          {h.reports.length}
                        </TableCell>
                        <TableCell className="text-text-secondary tabular-nums">
                          {h.reopenedCount}
                        </TableCell>
                        <TableCell className="text-text-secondary tabular-nums">
                          {h.avgDaysBetween > 0 ? `${h.avgDaysBetween} days` : '—'}
                        </TableCell>
                        <TableCell className="text-text-secondary">{h.mostCommonDayOfWeek}</TableCell>
                        <TableCell>
                          <HotspotStatusBadge status={h.status} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="register-list divide-y divide-border overflow-hidden rounded-[6px] border border-border bg-surface">
                {filtered.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      setSelectedHotspotId(h.id);
                      setDrawerOpen(true);
                    }}
                    className="block w-full px-3.5 py-3 text-left hover:bg-surface-muted"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] text-text-muted tabular-nums">{h.id}</span>
                      <HotspotStatusBadge status={h.status} />
                    </div>
                    <div className="mt-1 text-[13px] font-medium text-text">{h.locationLabel}</div>
                    <div className="mt-0.5 text-[12px] text-text-muted">
                      {h.category} · {h.reports.length} reports · usually {h.mostCommonDayOfWeek}
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Right Hotspot Details Drawer */}
      {drawerOpen && activeHotspot && (
        <aside className="fixed inset-x-0 bottom-0 z-[600] flex max-h-[82vh] w-full flex-col rounded-t-[8px] border-t border-border-strong bg-surface shadow-sheet lg:static lg:h-full lg:max-h-none lg:w-[400px] lg:shrink-0 lg:rounded-none lg:border-l lg:border-t-0 lg:shadow-none">
          <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-2.5">
            <span className="text-[12px] font-semibold text-text tabular-nums">
              {activeHotspot.id}
            </span>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="rounded-[4px] p-1 text-text-muted hover:bg-surface-muted hover:text-text"
              aria-label="Close hotspot details"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 divide-y divide-border overflow-y-auto px-4 py-3 text-[12px]">
            <section className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <DeptBadge department={activeHotspot.department} compact />
                <HotspotStatusBadge status={activeHotspot.status} />
              </div>
              <h3 className="mt-1.5 text-[15px] font-semibold text-text">
                {activeHotspot.locationLabel}
              </h3>
              <p className="mt-0.5 text-text-muted">
                {activeHotspot.category} · {activeHotspot.ward}
              </p>
              <p className="mt-2.5 text-[13px] leading-relaxed text-text-secondary">
                {activeHotspot.patternSummary}
              </p>
              <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-text-muted tabular-nums">
                <span>First: {formatShortDate(activeHotspot.firstReportedAt)}</span>
                <span>Last: {formatShortDate(activeHotspot.lastReportedAt)}</span>
                <span>Reopened: {activeHotspot.reopenedCount}x</span>
              </div>

              {activeHotspot.status === 'monitoring' && activeHotspot.followUpUntil && (
                <div className="mt-2.5 rounded-[4px] border border-[#b7dcc3] bg-[#edf6f0] px-3 py-2 text-[12px] text-success">
                  30-day follow-up active until {formatShortDate(activeHotspot.followUpUntil)}. A new{' '}
                  <strong>{activeHotspot.category}</strong> report within 100 m reopens this spot.
                </div>
              )}

              {activeHotspot.status === 'reopened' && (
                <div className="mt-2.5 rounded-[4px] border border-[#e6c1c1] bg-[#fbf0f0] px-3 py-2 text-[12px] text-danger">
                  <strong>Permanent fix did not hold.</strong> The issue returned within 100 m
                  during follow-up.
                </div>
              )}
            </section>

            {/* Recommended Permanent Fixes */}
            <section className="py-3">
              <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                Recommended fixes
              </h4>
              <div className="divide-y divide-border/70">
                {activeHotspot.recommendations.map((rec) => {
                  const isAccepted = activeHotspot.acceptedRecommendation === rec;
                  return (
                    <div
                      key={rec}
                      className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                    >
                      <span
                        className={`text-[12px] ${
                          isAccepted ? 'font-medium text-primary' : 'text-text'
                        }`}
                      >
                        {rec}
                      </span>
                      {role === 'officer' && !isAccepted && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => acceptHotspotRecommendation(activeHotspot.id, rec)}
                        >
                          Accept
                        </Button>
                      )}
                      {isAccepted && (
                        <span className="shrink-0 text-[11px] font-medium text-primary">
                          Accepted
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Officer Actions */}
            {role === 'officer' && (
              <section className="space-y-2.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                    Actions
                  </h4>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={hsAiBusy}
                    onClick={async () => {
                      if (hsAiBusy) return;
                      setHsAiError('');
                      setHsAiBusy(true);
                      const res = await analyzeRecurringHotspot({
                        hotspotId: activeHotspot.id,
                        locationLabel: activeHotspot.locationLabel,
                        category: activeHotspot.category,
                        department: activeHotspot.department,
                        reportCount: activeHotspot.reports.length,
                        reopenedCount: activeHotspot.reopenedCount,
                        avgDaysBetween: activeHotspot.avgDaysBetween,
                        mostCommonDay: activeHotspot.mostCommonDayOfWeek,
                        linkedTitles: activeHotspot.reports.map((r) => r.title),
                        patternSummary: activeHotspot.patternSummary,
                      });
                      setHsAiBusy(false);
                      if (!res.ok) setHsAiError(res.message);
                      else setHsAiData(res.data);
                    }}
                  >
                    {hsAiBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-[#c23b22]" />
                    )}
                    <span>{hsAiBusy ? 'Analyzing…' : 'Analyze pattern'}</span>
                  </Button>
                </div>

                {hsAiError && (
                  <p role="alert" className="text-[12px] text-danger">
                    {hsAiError}
                  </p>
                )}

                {hsAiData && (
                  <div className="space-y-2 rounded-[6px] border border-border bg-surface-muted p-3 text-[12px] text-text-secondary">
                    <p className="font-medium text-text">{hsAiData.officerSummary}</p>
                    {hsAiData.observedFacts.length > 0 && (
                      <div>
                        <div className="font-medium text-text">Observed facts (from records)</div>
                        <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                          {hsAiData.observedFacts.map((f) => (
                            <li key={f}>{f}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {hsAiData.aiHypotheses.length > 0 && (
                      <div>
                        <div className="font-medium text-text">AI hypotheses (verify on site)</div>
                        <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                          {hsAiData.aiHypotheses.map((h) => (
                            <li key={h}>{h}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {hsAiData.temporaryMeasures.length > 0 && (
                      <div>
                        <span className="font-medium text-text">Temporary: </span>
                        {hsAiData.temporaryMeasures.join('; ')}
                      </div>
                    )}
                    {hsAiData.permanentMeasures.length > 0 && (
                      <div>
                        <span className="font-medium text-text">Permanent: </span>
                        {hsAiData.permanentMeasures.join('; ')}
                      </div>
                    )}
                    {hsAiData.preventiveLocations.length > 0 && (
                      <div>
                        <span className="font-medium text-text">Preventive checks: </span>
                        {hsAiData.preventiveLocations.join(', ')}
                      </div>
                    )}
                    {hsAiData.crossDepartmentDependencies.length > 0 && (
                      <div>
                        <span className="font-medium text-text">Dependencies: </span>
                        {hsAiData.crossDepartmentDependencies.join(', ')}
                      </div>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setTaskOpen((o) => !o);
                      setDismissOpen(false);
                    }}
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    Create permanent task
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => markPermanentFixCompleted(activeHotspot.id, fixCompleteNote)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Mark fixed
                  </Button>
                  {activeHotspot.status === 'monitoring' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => resolveHotspot(activeHotspot.id)}
                    >
                      Mark resolved
                    </Button>
                  )}
                  {activeHotspot.status !== 'dismissed' && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setDismissOpen((o) => !o);
                        setTaskOpen(false);
                      }}
                      className="text-danger hover:bg-[#fbf0f0] hover:text-danger"
                    >
                      Dismiss
                    </Button>
                  )}
                </div>

                {activeHotspot.permanentActionWoId && (
                  <button
                    type="button"
                    onClick={() => setActiveSection('assignments')}
                    className="text-[12px] font-medium text-primary hover:underline"
                  >
                    Open linked work order {activeHotspot.permanentActionWoId} →
                  </button>
                )}

                {taskOpen && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      createPermanentActionTask({
                        hotspotId: activeHotspot.id,
                        department: taskDept,
                        worker: taskWorker,
                        targetDate: taskDate,
                        priority: taskPriority,
                        notes: taskNotes,
                      });
                      setTaskNotes('');
                      setTaskOpen(false);
                    }}
                    className="space-y-2 border-t border-border pt-2.5"
                  >
                    <div className="grid grid-cols-2 gap-2">
                      <Select
                        value={taskDept}
                        onChange={(e) => setTaskDept(e.target.value as Department)}
                      >
                        <option value="sanitation">Sanitation</option>
                        <option value="drainage">Drainage</option>
                        <option value="traffic">Traffic</option>
                        <option value="revenue">Revenue</option>
                      </Select>
                      <Select
                        value={taskWorker}
                        onChange={(e) => setTaskWorker(e.target.value)}
                      >
                        {state.staff.map((s) => (
                          <option key={s.id} value={s.name}>
                            {s.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        type="date"
                        value={taskDate}
                        onChange={(e) => setTaskDate(e.target.value)}
                      />
                      <Select
                        value={taskPriority}
                        onChange={(e) => setTaskPriority(e.target.value as Severity)}
                      >
                        <option value="critical">Critical</option>
                        <option value="high">High</option>
                        <option value="medium">Medium</option>
                        <option value="low">Low</option>
                      </Select>
                    </div>
                    <Input
                      value={taskNotes}
                      onChange={(e) => setTaskNotes(e.target.value)}
                      placeholder="Instruction for the assigned team..."
                    />
                    <div className="flex gap-2">
                      <Button type="submit" variant="primary" className="flex-1">
                        Dispatch task
                      </Button>
                      <Button variant="ghost" onClick={() => setTaskOpen(false)}>
                        Cancel
                      </Button>
                    </div>
                  </form>
                )}

                {dismissOpen && (
                  <div className="space-y-2 border-t border-border pt-2.5">
                    <Textarea
                      rows={2}
                      value={dismissReason}
                      onChange={(e) => setDismissReason(e.target.value)}
                      placeholder="Reason for dismissing this hotspot..."
                    />
                    <div className="flex gap-2">
                      <Button
                        variant="danger"
                        className="flex-1"
                        disabled={!dismissReason.trim()}
                        onClick={() => {
                          dismissHotspot(activeHotspot.id, dismissReason);
                          setDismissReason('');
                          setDismissOpen(false);
                        }}
                      >
                        Confirm dismissal
                      </Button>
                      <Button variant="ghost" onClick={() => setDismissOpen(false)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Evidence */}
            {evidencePhotos.length > 0 && (
              <section className="py-3">
                <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                  Evidence ({evidencePhotos.length})
                </h4>
                <div className="grid grid-cols-3 gap-2">
                  {evidencePhotos.slice(0, 6).map((ph) => (
                    <div
                      key={ph.id}
                      className="aspect-square overflow-hidden rounded-[4px] border border-border bg-surface-muted"
                    >
                      <img src={ph.dataUrl} alt={ph.caption} className="h-full w-full object-cover" />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Timeline */}
            <section className="py-3">
              <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                Timeline
              </h4>
              <ol className="space-y-2.5 border-l border-border pl-3.5">
                {activeHotspot.timeline.map((t) => (
                  <li key={t.id} className="relative">
                    <span
                      className={`absolute -left-[18px] top-1.5 h-2 w-2 rounded-full border border-surface ${
                        t.action.toLowerCase().includes('did not hold')
                          ? 'bg-danger'
                          : 'bg-primary'
                      }`}
                    />
                    <div className="font-medium text-text">{t.action}</div>
                    <div className="text-[11px] text-text-muted tabular-nums">
                      {t.actor} · {formatDateTime(t.timestamp)}
                    </div>
                    {t.note && <div className="mt-0.5 text-text-secondary">{t.note}</div>}
                  </li>
                ))}
              </ol>
            </section>

            {/* Linked Cases */}
            <section className="py-3">
              <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                Linked cases ({activeHotspot.reports.length})
              </h4>
              <div className="divide-y divide-border/70">
                {activeHotspot.reports.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => openLinkedReport(r.id)}
                    className="flex w-full items-center justify-between gap-2 py-2 text-left hover:bg-surface-muted/60"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-text">{r.title}</div>
                      <div className="text-[11px] text-text-muted tabular-nums">
                        {r.id} · {formatShortDate(r.reportedAt)}
                      </div>
                    </div>
                    <ReportStatusBadge status={r.status} />
                  </button>
                ))}
              </div>
            </section>
          </div>

          <div className="shrink-0 border-t border-border bg-surface px-4 py-2.5">
            <Button
              variant="secondary"
              size="md"
              className="w-full"
              onClick={() => {
                setSelectedHotspotId(activeHotspot.id);
                focusMapOn(activeHotspot.coordinates, 17, activeHotspot.locationLabel);
              }}
            >
              <ExternalLink className="h-4 w-4" />
              View on map
            </Button>
          </div>
        </aside>
      )}
    </div>
  );
};
