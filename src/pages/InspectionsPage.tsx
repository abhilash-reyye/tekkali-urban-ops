import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  ExternalLink,
  MapPin,
  Navigation,
  RotateCcw,
  X,
} from 'lucide-react';
import { useOps } from '../context/OpsContext';
import { DEMO_WORKER_ROUTE } from '../data/seedInspectionLocations';
import {
  Department,
  INSPECTION_RESULT_LABELS,
  InspectionLocation,
  OVERDUE_CLASS_META,
  OverdueClassification,
  Severity,
} from '../types/domain';
import { formatDistance, formatShortDate } from '../lib/format';
import {
  classifyInspectionLocation,
  findNearbyOverdueLocations,
  haversineMeters,
} from '../lib/geo';
import { DeptBadge, OverdueClassBadge } from '../components/layout/StatusPill';
import {
  Button,
  EmptyState,
  Input,
  Modal,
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

const CLASS_ORDER: OverdueClassification[] = [
  'critically_overdue',
  'overdue',
  'never_inspected',
  'due_soon',
  'current',
];

export const InspectionsPage: React.FC = () => {
  const {
    state,
    role,
    dispatch,
    accountId,
    selectedInspectionId,
    focusMapOn,
    setSelectedInspectionId,
    setActiveInspectLocationId,
    scheduleLocationInspection,
    updateLocationFrequency,
    snoozedNearbyIds,
    snoozeNearbyLocation,
  } = useOps();

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<Department | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [classFilter, setClassFilter] = useState<OverdueClassification | 'all'>('all');
  const [sortBy, setSortBy] = useState<'most_overdue' | 'next_due' | 'department'>('most_overdue');
  const [selectedLocId, setSelectedLocId] = useState<string | null>(null);

  // Schedule modal state (Officer only)
  const [scheduleTargetId, setScheduleTargetId] = useState<string | null>(null);
  const [schWorker, setSchWorker] = useState(state.staff[0]?.id || '');
  const [schDate, setSchDate] = useState(new Date().toISOString().slice(0, 10));
  const [schPriority, setSchPriority] = useState<Severity>('high');
  const [schInstructions, setSchInstructions] = useState('');

  const enrichedLocations = useMemo(() => {
    return state.inspectionLocations.map((loc) => {
      const overdueState = classifyInspectionLocation(loc);
      const complaintCount = state.reports.filter(
        (r) => haversineMeters(loc.coordinates, r.coordinates) <= 180
      ).length;
      return { loc, st: overdueState, complaintCount };
    });
  }, [state.inspectionLocations, state.reports, dispatch.today]);

  const roleLocations = useMemo(() => {
    if (role === 'citizen') {
      const myReports = state.reports.filter((r) => r.ownerKey === accountId);
      if (myReports.length === 0) return enrichedLocations.slice(0, 4);
      return enrichedLocations.filter(
        ({ loc }) =>
          loc.comparisonTag ||
          myReports.some((r) => haversineMeters(loc.coordinates, r.coordinates) <= 450)
      );
    }
    return enrichedLocations;
  }, [enrichedLocations, role, state.reports]);

  const summaryCounts = useMemo(() => {
    const c: Record<OverdueClassification, number> = {
      current: 0,
      due_soon: 0,
      overdue: 0,
      critically_overdue: 0,
      never_inspected: 0,
    };
    enrichedLocations.forEach(({ st }) => {
      c[st.classification] += 1;
    });
    return c;
  }, [enrichedLocations]);

  const categories = useMemo(
    () => Array.from(new Set(state.inspectionLocations.map((l) => l.category))).sort(),
    [state.inspectionLocations]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = roleLocations.filter(({ loc, st }) => {
      if (deptFilter !== 'all' && loc.department !== deptFilter) return false;
      if (categoryFilter !== 'all' && loc.category !== categoryFilter) return false;
      if (classFilter !== 'all' && st.classification !== classFilter) return false;
      if (q && !(loc.id.toLowerCase().includes(q) || loc.name.toLowerCase().includes(q))) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'department') return a.loc.department.localeCompare(b.loc.department);
      if (sortBy === 'next_due') {
        if (!a.st.nextDueDate && !b.st.nextDueDate) return 0;
        if (!a.st.nextDueDate) return -1;
        if (!b.st.nextDueDate) return 1;
        return a.st.nextDueDate.localeCompare(b.st.nextDueDate);
      }
      return b.st.daysOverdue - a.st.daysOverdue;
    });
  }, [categoryFilter, classFilter, deptFilter, roleLocations, search, sortBy]);

  const nearbyOverduePrompt = useMemo(() => {
    if (role !== 'field_worker') return null;
    const matches = findNearbyOverdueLocations(
      DEMO_WORKER_ROUTE.map((w) => w.coords),
      state.inspectionLocations,
      500,
      snoozedNearbyIds
    );
    return matches[0] || null;
  }, [role, snoozedNearbyIds, state.inspectionLocations, dispatch.today]);

  const streetA = enrichedLocations.find((x) => x.loc.comparisonTag === 'street_a') || null;
  const streetB = enrichedLocations.find((x) => x.loc.comparisonTag === 'street_b') || null;

  useEffect(() => {
    if (selectedInspectionId) setSelectedLocId(selectedInspectionId);
  }, [selectedInspectionId]);
  const activeEntry = selectedLocId
    ? roleLocations.find((x) => x.loc.id === selectedLocId) || null
    : null;

  const openScheduleModal = (loc: InspectionLocation) => {
    setScheduleTargetId(loc.id);
    setSchWorker(loc.assignedWorker || state.staff[0]?.name || '');
    setSchDate(dispatch.today);
    setSchPriority('high');
    setSchInstructions(loc.officerInstructions || '');
  };

  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleTargetId) return;
    const saved = await scheduleLocationInspection({
      locationId: scheduleTargetId,
      worker: schWorker,
      scheduledDate: schDate,
      priority: schPriority,
      instructions: schInstructions,
    });
    if (saved) setScheduleTargetId(null);
  };

  const resetFilters = () => {
    setSearch('');
    setDeptFilter('all');
    setCategoryFilter('all');
    setClassFilter('all');
    setSortBy('most_overdue');
  };

  const scheduleTarget = scheduleTargetId
    ? state.inspectionLocations.find((l) => l.id === scheduleTargetId) || null
    : null;

  const anyFilter = Boolean(search.trim()) || deptFilter !== 'all' || categoryFilter !== 'all' || classFilter !== 'all';

  return (
    <div className="flex h-full w-full flex-1 overflow-hidden bg-bg">
      <div className="register flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Clean Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-text">
              {role === 'citizen' ? 'Nearby Inspections' : 'Inspections'}
            </h2>
            <p className="mt-0.5 text-[12px] text-text-muted">
              Check which locations need a visit and schedule inspections.
            </p>
          </div>
          {role === 'officer' && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                const target = activeEntry?.loc || state.inspectionLocations[0];
                if (target) openScheduleModal(target);
              }}
            >
              <CalendarPlus className="h-4 w-4" />
              Schedule inspection
            </Button>
          )}
        </div>

        <div className="inspection-status bg-surface px-4 pb-3">
          <Select aria-label="Inspection status" value={classFilter}
            onChange={e => setClassFilter(e.target.value as typeof classFilter)}>
            <option value="all">All locations ({enrichedLocations.length})</option>
            {CLASS_ORDER.map(cls => (
              <option key={cls} value={cls}>{OVERDUE_CLASS_META[cls].label} ({summaryCounts[cls]})</option>
            ))}
          </Select>
        </div>
        <div className="inspection-tabs flex items-center gap-1 overflow-x-auto border-b border-border bg-surface px-4 sm:px-5">
          <button
            type="button"
            onClick={() => setClassFilter('all')}
            className={`relative shrink-0 px-2.5 py-2.5 text-[12px] font-medium transition-colors ${
              classFilter === 'all' ? 'text-text' : 'text-text-muted hover:text-text'
            }`}
          >
            All <span className="ml-1 tabular-nums text-text-muted">{enrichedLocations.length}</span>
            {classFilter === 'all' && <span className="absolute inset-x-0 bottom-0 h-[2px] bg-primary" />}
          </button>
          {CLASS_ORDER.map((cls) => {
            const active = classFilter === cls;
            return (
              <button
                key={cls}
                type="button"
                onClick={() => setClassFilter(active ? 'all' : cls)}
                className={`relative shrink-0 px-2.5 py-2.5 text-[12px] font-medium transition-colors ${
                  active ? 'text-text' : 'text-text-muted hover:text-text'
                }`}
              >
                {OVERDUE_CLASS_META[cls].label}{' '}
                <span className="ml-1 tabular-nums text-text-muted">{summaryCounts[cls]}</span>
                {active && <span className="absolute inset-x-0 bottom-0 h-[2px] bg-primary" />}
              </button>
            );
          })}
        </div>

        {/* Scrollable Workspace */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {/* Field Worker Nearby Overdue Prompt */}
          {nearbyOverduePrompt && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#e6cfa3] bg-[#fcf5e8] px-4 py-3">
              <div className="flex items-start gap-2.5">
                <Navigation className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <div className="text-[13px]">
                  <div className="font-medium text-text">
                    {nearbyOverduePrompt.location.name} hasn’t been inspected in{' '}
                    {nearbyOverduePrompt.state.daysSinceLast !== null
                      ? `${nearbyOverduePrompt.state.daysSinceLast} days`
                      : 'a long time'}
                    .
                  </div>
                  <div className="mt-0.5 text-[12px] text-text-secondary">
                    {formatDistance(nearbyOverduePrompt.distanceMeters)} from your route — check it
                    if safe to do so.
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setActiveInspectLocationId(nearbyOverduePrompt.location.id)}
                >
                  Accept &amp; inspect
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => snoozeNearbyLocation(nearbyOverduePrompt.location.id, 'not_safe')}
                >
                  Not safe now
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    snoozeNearbyLocation(nearbyOverduePrompt.location.id, 'remind_later')
                  }
                >
                  Remind later
                </Button>
              </div>
            </div>
          )}

          {/* Quiet Side-by-Side Comparison: Street A vs Street B */}
          {streetA && streetB && (
            <details className="rounded-md border border-border bg-surface">
              <summary className="cursor-pointer px-4 py-3 text-[13px] font-medium">
                Compare complaints and inspection dates on two streets
              </summary>
              <div className="grid grid-cols-1 divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
                <div className="px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-text-muted">Street A</span>
                    <OverdueClassBadge classification={streetA.st.classification} />
                  </div>
                  <div className="mt-1 text-[13px] font-semibold text-text">{streetA.loc.name}</div>
                  <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[12px] text-text-secondary">
                    <span>
                      <strong className="font-semibold text-text tabular-nums">
                        {streetA.complaintCount}
                      </strong>{' '}
                      complaints
                    </span>
                    <span>
                      Checked{' '}
                      <strong className="font-semibold text-text tabular-nums">
                        {streetA.st.daysSinceLast ?? '—'} days ago
                      </strong>
                    </span>
                  </div>
                </div>
                <div className="px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-text-muted">Street B</span>
                    <OverdueClassBadge classification={streetB.st.classification} />
                  </div>
                  <div className="mt-1 text-[13px] font-semibold text-text">{streetB.loc.name}</div>
                  <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[12px] text-text-secondary">
                    <span>
                      <strong className="font-semibold text-text tabular-nums">
                        {streetB.complaintCount}
                      </strong>{' '}
                      complaints
                    </span>
                    <span>
                      Checked{' '}
                      <strong className="font-semibold text-danger tabular-nums">
                        {streetB.st.daysSinceLast !== null
                          ? `${streetB.st.daysSinceLast} days ago`
                          : 'Never'}
                      </strong>
                    </span>
                  </div>
                </div>
              </div>
              <div className="border-t border-border bg-surface-muted/50 px-4 py-2 text-[12px] text-text-secondary">
                A street with few complaints may still need an inspection.
              </div>
            </details>
          )}

          {/* Filter Row */}
          <div className="register-filters flex flex-wrap items-center gap-2">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search location or ID..."
              className="w-full sm:w-64"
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
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'most_overdue' | 'next_due' | 'department')
              }
              className="w-auto min-w-[140px]"
            >
              <option value="most_overdue">Most overdue</option>
              <option value="next_due">Next due date</option>
              <option value="department">Department</option>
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
            <span className="ml-auto text-[12px] text-text-muted tabular-nums">
              {filtered.length} locations
            </span>
          </div>

          {/* Table / Mobile List */}
          {filtered.length === 0 ? (
            <div className="rounded-[6px] border border-border bg-surface py-6">
              <EmptyState
                title="No inspection locations match"
                description="Try clearing your search or choosing another status tab."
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
                <Table className="min-w-[760px]">
                  <TableHead>
                    <tr>
                      <TableHeaderCell>Location</TableHeaderCell>
                      <TableHeaderCell>Department</TableHeaderCell>
                      <TableHeaderCell>Last checked</TableHeaderCell>
                      <TableHeaderCell>Next due</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      {role !== 'citizen' && <TableHeaderCell>Assigned to</TableHeaderCell>}
                      <TableHeaderCell className="text-right">Actions</TableHeaderCell>
                    </tr>
                  </TableHead>
                  <TableBody>
                    {filtered.map(({ loc, st }) => (
                      <TableRow
                        key={loc.id}
                        selected={activeEntry?.loc.id === loc.id}
                        onClick={() => setSelectedLocId(loc.id)}
                        className="cursor-pointer"
                      >
                        <TableCell className="max-w-[260px]">
                          <div className="truncate text-[13px] font-medium text-text" title={loc.name}>
                            {loc.name}
                          </div>
                          <div className="text-[11px] text-text-muted tabular-nums">
                            {loc.id} · {loc.category}
                          </div>
                        </TableCell>
                        <TableCell>
                          <DeptBadge department={loc.department} compact />
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <div className="text-text tabular-nums">
                            {loc.lastInspectedDate ? formatShortDate(loc.lastInspectedDate) : 'Never'}
                          </div>
                          {st.daysSinceLast !== null && (
                            <div className="text-[11px] text-text-muted tabular-nums">
                              {st.daysSinceLast}d ago
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-text-secondary tabular-nums">
                          {st.nextDueDate ? formatShortDate(st.nextDueDate) : 'Unscheduled'}
                        </TableCell>
                        <TableCell>
                          <OverdueClassBadge classification={st.classification} />
                        </TableCell>
                        {role !== 'citizen' && (
                          <TableCell className="text-text-secondary whitespace-nowrap">
                            {loc.assignedWorker || <span className="text-text-muted">Unassigned</span>}
                          </TableCell>
                        )}
                        <TableCell className="text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedInspectionId(loc.id);
                                focusMapOn(loc.coordinates, 17, loc.name);
                              }}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              Map
                            </Button>
                            {role === 'officer' && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openScheduleModal(loc);
                                }}
                              >
                                Schedule
                              </Button>
                            )}
                            {role !== 'citizen' && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveInspectLocationId(loc.id);
                                }}
                              >
                                Inspect
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="register-list divide-y divide-border overflow-hidden rounded-[6px] border border-border bg-surface">
                {filtered.map(({ loc, st }) => (
                  <div
                    key={loc.id}
                    onClick={() => setSelectedLocId(loc.id)}
                    className="cursor-pointer px-3.5 py-3 hover:bg-surface-muted"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] text-text-muted tabular-nums">{loc.id}</span>
                      <OverdueClassBadge classification={st.classification} />
                    </div>
                    <div className="mt-1 text-[13px] font-medium text-text">{loc.name}</div>
                    <div className="mt-0.5 text-[12px] text-text-muted">
                      {loc.category} ·{' '}
                      {loc.lastInspectedDate ? `${st.daysSinceLast}d ago` : 'Never checked'}
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedInspectionId(loc.id);
                          focusMapOn(loc.coordinates, 17, loc.name);
                        }}
                      >
                        View on map
                      </Button>
                      {role !== 'citizen' && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveInspectLocationId(loc.id);
                          }}
                        >
                          Inspect now
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Right Inspection History Drawer (opens only when a location is clicked) */}
      {activeEntry && (
        <aside className="fixed inset-x-0 bottom-0 z-[600] flex max-h-[82vh] w-full flex-col rounded-t-[8px] border-t border-border-strong bg-surface shadow-sheet lg:static lg:h-full lg:max-h-none lg:w-[360px] lg:shrink-0 lg:rounded-none lg:border-l lg:border-t-0 lg:shadow-none">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <span className="text-[12px] font-semibold text-text tabular-nums">
              {activeEntry.loc.id}
            </span>
            <button
              type="button"
              onClick={() => setSelectedLocId(null)}
              className="rounded-[4px] p-1 text-text-muted hover:bg-surface-muted hover:text-text"
              aria-label="Close location details"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 divide-y divide-border overflow-y-auto px-4 py-3 text-[12px]">
            <section className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <DeptBadge department={activeEntry.loc.department} compact />
                <OverdueClassBadge classification={activeEntry.st.classification} />
              </div>
              <h3 className="mt-1.5 text-[15px] font-semibold text-text">
                {activeEntry.loc.name}
              </h3>
              <p className="mt-0.5 text-text-muted">
                {activeEntry.loc.ward} · {activeEntry.complaintCount} complaints nearby
              </p>
            </section>

            <section className="py-3">
              <dl className="space-y-1.5">
                <div className="grid grid-cols-[110px_1fr] gap-2">
                  <dt className="text-text-muted">Last result</dt>
                  <dd className="text-text">
                    {activeEntry.loc.lastResult
                      ? INSPECTION_RESULT_LABELS[activeEntry.loc.lastResult]
                      : 'No record yet'}
                  </dd>
                </div>
                <div className="grid grid-cols-[110px_1fr] items-center gap-2">
                  <dt className="text-text-muted">Frequency</dt>
                  <dd>
                    {role === 'officer' ? (
                      <Select
                        value={activeEntry.loc.frequencyDays}
                        onChange={(e) =>
                          updateLocationFrequency(activeEntry.loc.id, Number(e.target.value))
                        }
                        className="h-7 w-auto"
                      >
                        <option value={7}>Every 7 days</option>
                        <option value={14}>Every 14 days</option>
                        <option value={21}>Every 21 days</option>
                        <option value={30}>Every 30 days</option>
                        <option value={60}>Every 60 days</option>
                      </Select>
                    ) : (
                      <span className="text-text">Every {activeEntry.loc.frequencyDays} days</span>
                    )}
                  </dd>
                </div>
                {role !== 'citizen' && activeEntry.loc.officerInstructions && (
                  <div className="grid grid-cols-[110px_1fr] gap-2">
                    <dt className="text-text-muted">Instructions</dt>
                    <dd className="text-text-secondary">{activeEntry.loc.officerInstructions}</dd>
                  </div>
                )}
              </dl>
            </section>

            {activeEntry.loc.lastEvidenceDataUrl && (
              <section className="py-3">
                <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                  Last photo
                </h4>
                <img
                  src={activeEntry.loc.lastEvidenceDataUrl}
                  alt={activeEntry.loc.name}
                  className="max-h-40 w-full rounded-[4px] border border-border object-cover"
                />
              </section>
            )}

            <section className="py-3">
              <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                History ({activeEntry.loc.history.length})
              </h4>
              {activeEntry.loc.history.length === 0 ? (
                <p className="text-text-muted">No inspections recorded yet.</p>
              ) : (
                <ol className="space-y-2.5 border-l border-border pl-3.5">
                  {activeEntry.loc.history.map((h) => (
                    <li key={h.id} className="relative">
                      <span className="absolute -left-[18px] top-1.5 h-2 w-2 rounded-full border border-surface bg-primary" />
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-text">
                          {INSPECTION_RESULT_LABELS[h.result]}
                        </span>
                        <span className="text-[11px] text-text-muted tabular-nums">
                          {formatShortDate(h.date)}
                        </span>
                      </div>
                      {role !== 'citizen' && (
                        <div className="text-[11px] text-text-muted">{h.inspector}</div>
                      )}
                      {h.notes && <div className="mt-0.5 text-text-secondary">{h.notes}</div>}
                      {h.linkedReportId && (
                        <div className="mt-0.5 text-[11px] font-medium text-danger">
                          Linked report: {h.linkedReportId}
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          <div className="flex shrink-0 gap-2 border-t border-border bg-surface px-4 py-2.5">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => {
                setSelectedInspectionId(activeEntry.loc.id);
                focusMapOn(activeEntry.loc.coordinates, 17, activeEntry.loc.name);
              }}
            >
              <MapPin className="h-4 w-4" />
              View on map
            </Button>
            {role !== 'citizen' && (
              <Button
                variant="primary"
                className="flex-1"
                onClick={() => setActiveInspectLocationId(activeEntry.loc.id)}
              >
                Inspect now
              </Button>
            )}
          </div>
        </aside>
      )}

      {/* Officer Schedule Modal */}
      <Modal
        open={role === 'officer' && Boolean(scheduleTarget)}
        onClose={() => setScheduleTargetId(null)}
        title={scheduleTarget ? `Schedule inspection · ${scheduleTarget.id}` : 'Schedule inspection'}
        maxWidthClass="max-w-md"
      >
        {scheduleTarget && (
          <form onSubmit={handleScheduleSubmit} className="space-y-3.5 p-4 text-[13px]">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-text-secondary">
                Location
              </label>
              <Select
                value={scheduleTargetId || ''}
                onChange={(e) => setScheduleTargetId(e.target.value)}
              >
                {state.inspectionLocations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.id})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-text-secondary">
                Assign worker
              </label>
              <Select value={schWorker} onChange={(e) => setSchWorker(e.target.value)}>
                {state.staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.department})
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[12px] font-medium text-text-secondary">
                  Date
                </label>
                <Input type="date" value={schDate} onChange={(e) => setSchDate(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-text-secondary">
                  Priority
                </label>
                <Select
                  value={schPriority}
                  onChange={(e) => setSchPriority(e.target.value as Severity)}
                >
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </Select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-text-secondary">
                Instructions (optional)
              </label>
              <Textarea
                rows={2}
                value={schInstructions}
                onChange={(e) => setSchInstructions(e.target.value)}
                placeholder="Specific checks, access notes, or safety gear..."
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <Button variant="ghost" onClick={() => setScheduleTargetId(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Save &amp; notify
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
