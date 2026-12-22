import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  CloudRain,
  ExternalLink,
  Navigation,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { useOps } from '../context/OpsContext';
import { DEMO_WORKER_ROUTE } from '../data/seedInspectionLocations';
import {
  AssignmentStatus,
  UrbanReport,
  InspectionLocation,
} from '../types/domain';
import { formatDistance, formatShortDate } from '../lib/format';
import {
  computePriorityScore,
  findNearbyOverdueLocations,
  haversineMeters,
} from '../lib/geo';
import {
  AssignmentStatusBadge,
  DeptBadge,
  PriorityBadge,
  SeverityBadge,
} from '../components/layout/StatusPill';
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Select,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Textarea,
} from '../components/ui';

export const WorkAssignmentsPage: React.FC = () => {
  const {
    state,
    role,
    accountId,
    actorName,
    dispatch,
    scheduleLocationInspection,
    assignReport,
    addReportNote,
    updateAssignmentStatus,
    setWorkerAvailability,
    setHeavyRainMode,
    setSelectedReportId,
    setSelectedParcelId,
    setSelectedInspectionId,
    setActiveInspectLocationId,
    snoozedNearbyIds,
    snoozeNearbyLocation,
    focusMapOn,
    pushToast,
  } = useOps();

  const today = dispatch.today;

  const [filterStatus, setFilterStatus] = useState<AssignmentStatus | 'all'>('all');
  const [assignDrafts, setAssignDrafts] = useState<
    Record<string, { worker: string; dueDate: string }>
  >({});
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [blockReasonMap, setBlockReasonMap] = useState<Record<string, string>>({});
  const [showBlockId, setShowBlockId] = useState<string | null>(null);
  const [proofMap, setProofMap] = useState<Record<string, { name: string; dataUrl: string }>>({});
  const [checkingWeather, setCheckingWeather] = useState(false);

  const workerStats = useMemo(() => {
    return state.staff.map((s) => {
      const activeAssignments = state.assignments.filter(
        (a) => a.workerId === s.profileId && a.status !== 'completed'
      );
      const avail = s.availability || 'available';
      return { ...s, activeAssignments, activeCount: activeAssignments.length, availability: avail };
    });
  }, [state.assignments, state.staff]);

  const unassignedQueue = useMemo(() => {
    return dispatch.queue.map(report => {
        const priority = report.priority;
        const freeAnyWorkers = workerStats.filter(w => w.availability === 'available')
          .sort((a, b) => {
            const score = (id: string) => report.inspection ? Number(!dispatch.free.includes(id)) : Number(dispatch.protectedWorkers.has(id));
            return score(a.profileId!) - score(b.profileId!);
          });
        const freeDeptWorkers = freeAnyWorkers.filter(w => w.department === report.department);
        let nearbyWorker: { id: string; name: string; distance: number } | null = null;
        for (const w of workerStats) {
          if (w.availability !== 'available') continue;
          for (const a of w.activeAssignments) {
            const ar = state.reports.find((x) => x.id === a.reportId);
            if (!ar) continue;
            const d = haversineMeters(report.coordinates, ar.coordinates);
            if (!nearbyWorker || d < nearbyWorker.distance) {
              nearbyWorker = { id: w.id, name: w.name, distance: d };
            }
          }
        }

        const recommendedWorker =
          (report.inspection ? freeDeptWorkers.find(w => dispatch.free.includes(w.profileId!))?.id || freeAnyWorkers.find(w => dispatch.free.includes(w.profileId!))?.id : undefined) ||
          freeDeptWorkers[0]?.id ||
          (nearbyWorker && nearbyWorker.distance <= 500 ? nearbyWorker.id : undefined) ||
          freeAnyWorkers[0]?.id ||
          null;

        return {
          report,
          priority,
          nearbyWorker: nearbyWorker && nearbyWorker.distance <= 500 ? nearbyWorker : null,
          recommendedWorker,
          waitingReason:
            freeDeptWorkers.length === 0 ? 'No department worker available' : null,
        };
      });
  }, [dispatch, state.reports, workerStats]);

  const demoScenarioItems = useMemo(() => {
    const nowMs = Date.now();
    const context = { nowMs, heavyRainExpected: state.settings.heavyRainExpected };
    const sample = { id: 'hospital', title: 'Blocked drain near Area Hospital', category: 'Blocked drain',
      severity: 'critical', department: 'drainage', coordinates: [18.6015,84.2386], upvotes: 0,
      status: 'reported', reportedAt: new Date(nowMs).toISOString() } satisfies Partial<UrbanReport>;
    const market = { ...sample, id: 'market', title: 'Garbage near Market Yard', category: 'Garbage',
      severity: 'medium', department: 'sanitation', coordinates: [18.6051,84.233], upvotes: 20 } satisfies Partial<UrbanReport>;
    const school: InspectionLocation = { id: 'school', name: 'School inspection', category: 'School entrance', ward: '',
      coordinates: [18.6068,84.2308], department: 'sanitation', frequencyDays: 30, history: [],
      lastInspectedDate: new Date(Date.parse(today) - 90 * 86400000).toISOString().slice(0,10) };
    return [sample, market, school].map(item => {
      const priority = computePriorityScore(item, context);
      return { id: item.id, title: 'name' in item ? item.name : item.title, score: priority.score,
        reason: priority.summaryLine, status: 'name' in item ? 'Reserved visit' : item.id === 'hospital' ? 'Assign' : 'Queued' };
    }).sort((a,b) => b.score - a.score);
  }, [state.settings.heavyRainExpected, today]);

  const visibleAssignments = useMemo(() => {
    const base =
      role === 'field_worker'
        ? state.assignments.filter((a) => a.workerId === accountId)
        : state.assignments;
    return base
      .filter((a) => filterStatus === 'all' || a.status === filterStatus)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [filterStatus, accountId, role, state.assignments]);

  const handleCheckLiveWeather = async () => {
    setCheckingWeather(true);
    try {
      const res = await fetch(
        'https://api.open-meteo.com/v1/forecast?latitude=18.6048&longitude=84.2345&current=rain,precipitation'
      );
      if (!res.ok) throw new Error('HTTP error');
      const data = (await res.json()) as { current?: { rain?: number; precipitation?: number } };
      const rainMm = data.current?.rain ?? data.current?.precipitation;
      if (rainMm === undefined) throw new Error('Weather data unavailable');
      setHeavyRainMode(rainMm > 0.5, `Open-Meteo (${rainMm.toFixed(1)} mm)`);
    } catch {
      pushToast('Weather service unavailable — use the manual heavy rain switch.', 'warn');
    } finally {
      setCheckingWeather(false);
    }
  };

  const handleOpenInMap = (reportId: string) => {
    const target = state.reports.find((r) => r.id === reportId);
    if (!target) return;
    setSelectedReportId(target.id);
    setSelectedParcelId(null);
    setSelectedInspectionId(null);
    focusMapOn(target.coordinates, 17, target.landmark);
  };

  const handleUploadProof = (woId: string, file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProofMap((prev) => ({
          ...prev,
          [woId]: { name: file.name, dataUrl: reader.result as string },
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  // === SIMPLE TASK-FOCUSED FIELD WORKER VIEW ===
  if (role === 'field_worker') {
    const todaysTasks = visibleAssignments.filter(
      (a) => a.status !== 'completed' && a.dueDate <= today
    );
    const otherTasks = visibleAssignments.filter(
      (a) => !(a.status !== 'completed' && a.dueDate <= today)
    );
    const scheduledInspections = state.inspections.filter(
      (ins) => (ins.workerId ? ins.workerId === accountId : ins.inspector === actorName) && ins.status !== 'completed'
    );
    const nearbyMatch = findNearbyOverdueLocations(
      DEMO_WORKER_ROUTE.map((w) => w.coords),
      state.inspectionLocations,
      500,
      snoozedNearbyIds
    )[0];

    const renderWorkerTask = (wo: (typeof visibleAssignments)[number]) => {
      const linked = state.reports.find((r) => r.id === wo.reportId);
      const isOverdue = wo.status !== 'completed' && wo.dueDate < today;
      const proof = proofMap[wo.id];

      return (
        <article
          key={wo.id}
          className="rounded-[6px] border border-border bg-surface p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-text-muted tabular-nums">
                <span>{wo.id}</span>
                <span>·</span>
                <span>{wo.reportId}</span>
                {isOverdue && <Badge tone="danger">Overdue</Badge>}
                {wo.isPermanentAction && <Badge tone="warning">Permanent fix</Badge>}
              </div>
              <h3 className="text-[15px] font-semibold text-text leading-snug">{wo.title}</h3>
              <p className="text-[12px] text-text-secondary">
                {linked ? `${linked.landmark} · ${linked.ward}` : wo.ward} · Due{' '}
                <span className="tabular-nums">{formatShortDate(wo.dueDate)}</span>
              </p>
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <DeptBadge department={wo.department} compact />
                <SeverityBadge severity={wo.priority} />
                <AssignmentStatusBadge status={wo.status} />
              </div>
            </div>

            <div className="flex shrink-0 gap-2">
              <Button variant="secondary" size="sm" onClick={() => handleOpenInMap(wo.reportId)}>
                <ExternalLink className="h-3.5 w-3.5" />
                Map
              </Button>
              {linked && (
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${linked.coordinates[0]},${linked.coordinates[1]}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 min-h-[40px] sm:min-h-0 items-center gap-1.5 rounded-[4px] border border-border-strong bg-surface px-2.5 text-[12px] font-medium text-text hover:bg-surface-muted"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  Directions
                </a>
              )}
            </div>
          </div>

          {wo.blockedReason && (
            <div className="mt-3 rounded-[4px] border border-[#e6cfa3] bg-[#fcf5e8] px-3 py-2 text-[12px] text-warning">
              <strong>Escalated:</strong> {wo.blockedReason}
            </div>
          )}

          {wo.status !== 'completed' ? (
            <div className="mt-3.5 space-y-3 border-t border-border pt-3.5">
              <div className="flex gap-2">
                <Input
                  value={notesMap[wo.id] || ''}
                  onChange={(e) => setNotesMap((p) => ({ ...p, [wo.id]: e.target.value }))}
                  placeholder="Write a quick progress note..."
                />
                <Button
                  variant="secondary"
                  onClick={() => {
                    const txt = (notesMap[wo.id] || '').trim();
                    if (!txt) return;
                    addReportNote(wo.reportId, txt, 'Field progress note');
                    setNotesMap((p) => ({ ...p, [wo.id]: '' }));
                  }}
                >
                  Save note
                </Button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[4px] border border-dashed border-border-strong bg-surface-muted px-3 text-[12px] text-text-secondary hover:border-primary hover:text-primary">
                    <Upload className="h-4 w-4" />
                    <span className="max-w-[160px] truncate">{proof ? proof.name : 'Add photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleUploadProof(wo.id, e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                  {proof && (
                    <img
                      src={proof.dataUrl}
                      alt="Proof preview"
                      className="h-9 w-12 rounded-[4px] border border-border object-cover"
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {wo.status === 'pending' && (
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() => updateAssignmentStatus(wo.id, 'accepted')}
                    >
                      Accept
                    </Button>
                  )}
                  {wo.status !== 'in_progress' && (
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() =>
                        updateAssignmentStatus(wo.id, 'in_progress', {
                          notes: notesMap[wo.id] || 'Arrived at site and started work.',
                        })
                      }
                    >
                      Start work
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="md"
                    onClick={() => setShowBlockId(showBlockId === wo.id ? null : wo.id)}
                  >
                    Can’t finish
                  </Button>
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() =>
                      updateAssignmentStatus(wo.id, 'completed', {
                        notes: notesMap[wo.id] || 'Completed on site — ready for verification.',
                        proofPhotoName: proof?.name,
                        proofPhotoDataUrl: proof?.dataUrl,
                      })
                    }
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Mark completed
                  </Button>
                </div>
              </div>

              {showBlockId === wo.id && (
                <div className="space-y-2 border-t border-border pt-3">
                  <Textarea
                    rows={2}
                    value={blockReasonMap[wo.id] || ''}
                    onChange={(e) =>
                      setBlockReasonMap((p) => ({ ...p, [wo.id]: e.target.value }))
                    }
                    placeholder="Explain what is blocking this task..."
                  />
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" onClick={() => setShowBlockId(null)}>
                      Cancel
                    </Button>
                    <Button
                      variant="danger"
                      disabled={!(blockReasonMap[wo.id] || '').trim()}
                      onClick={() => {
                        updateAssignmentStatus(wo.id, 'blocked', {
                          blockedReason: blockReasonMap[wo.id].trim(),
                        });
                        setShowBlockId(null);
                      }}
                    >
                      Escalate to officer
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-3 flex items-center gap-1.5 border-t border-border pt-2.5 text-[12px] font-medium text-primary">
              <CheckCircle2 className="h-4 w-4" />
              Completed — synced with Officer &amp; Citizen
            </div>
          )}
        </article>
      );
    };

    return (
      <div className="flex h-full flex-col overflow-hidden bg-bg">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3.5 sm:px-5">
          <div>
            <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-text">My Tasks</h2>
            <p className="mt-0.5 text-[12px] text-text-muted">
              Assigned work and scheduled inspections for {actorName}.
            </p>
          </div>
          <span className="text-[12px] font-medium text-text-secondary tabular-nums">
            {todaysTasks.length} due today or overdue
          </span>
        </div>

        <div className="mx-auto w-full max-w-3xl flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
          {nearbyMatch && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#e6cfa3] bg-[#fcf5e8] px-4 py-3 text-[13px]">
              <div>
                <div className="font-medium text-text">
                  Nearby spot hasn’t been checked for{' '}
                  {nearbyMatch.state.daysSinceLast !== null
                    ? `${nearbyMatch.state.daysSinceLast} days`
                    : 'a while'}
                </div>
                <div className="text-[12px] text-text-secondary">
                  {nearbyMatch.location.name} · {formatDistance(nearbyMatch.distanceMeters)} away
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setActiveInspectLocationId(nearbyMatch.location.id)}
                >
                  Inspect now
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => snoozeNearbyLocation(nearbyMatch.location.id, 'not_safe')}
                >
                  Not safe
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => snoozeNearbyLocation(nearbyMatch.location.id, 'remind_later')}
                >
                  Later
                </Button>
              </div>
            </div>
          )}

          {scheduledInspections.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="text-[13px] font-semibold text-text">
                Scheduled inspections ({scheduledInspections.length})
              </h3>
              <div className="divide-y divide-border overflow-hidden rounded-[6px] border border-border bg-surface">
                {scheduledInspections.map((ins) => (
                  <div
                    key={ins.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <ClipboardCheck className="h-4 w-4 text-warning" />
                        <span className="text-[13px] font-medium text-text">{ins.title}</span>
                      </div>
                      <div className="mt-0.5 text-[12px] text-text-muted">
                        {ins.locationLabel} · Due {formatShortDate(ins.scheduledDate)}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setSelectedInspectionId(ins.locationId || ins.id);
                          focusMapOn(ins.coordinates, 17, ins.locationLabel);
                        }}
                      >
                        Map
                      </Button>
                      {ins.locationId && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => setActiveInspectLocationId(ins.locationId!)}
                        >
                          Inspect
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-2.5">
            <h3 className="text-[13px] font-semibold text-text">
              Today &amp; overdue ({todaysTasks.length})
            </h3>
            {todaysTasks.length === 0 ? (
              <div className="rounded-[6px] border border-border bg-surface py-6">
                <EmptyState
                  title="Nothing overdue today"
                  description="Check back later or inspect a nearby location on your route."
                />
              </div>
            ) : (
              <div className="space-y-3">{todaysTasks.map(renderWorkerTask)}</div>
            )}
          </section>

          {otherTasks.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="text-[13px] font-semibold text-text">
                Upcoming &amp; completed ({otherTasks.length})
              </h3>
              <div className="space-y-3">{otherTasks.map(renderWorkerTask)}</div>
            </section>
          )}
        </div>
      </div>
    );
  }

  // === MUNICIPAL OFFICER DISPATCH BOARD ===
  return (
    <div className="flex h-full flex-col overflow-hidden bg-bg">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3.5 sm:px-5">
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-text">
            Work Assignments
          </h2>
          <p className="mt-0.5 text-[12px] text-text-muted">
            Prioritize unassigned cases and balance workload across available field staff.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-[12px] text-text-secondary">
            <CloudRain className="h-4 w-4 text-info" />
            <span>Heavy rain (manual)</span>
            <Switch
              checked={state.settings.heavyRainExpected}
              onChange={(checked) =>
                setHeavyRainMode(checked, 'Manual demonstration toggle')
              }
              label="Toggle heavy rain priority boost"
            />
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleCheckLiveWeather}
            disabled={checkingWeather}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingWeather ? 'animate-spin' : ''}`} />
            Check weather
          </Button>
        </div>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
        {state.settings.heavyRainExpected && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[#bfd5df] bg-[#edf4f7] px-4 py-2.5 text-[12.5px] text-[#174860]">
            <span>
              <strong>Heavy rainfall expected:</strong> drainage and waterlogging cases are boosted
              by up to 15 points ({state.settings.weatherSourceLabel}).
            </span>
          </div>
        )}

        {/* Unassigned Queue + Worker Availability Split */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <section className="overflow-hidden rounded-[6px] border border-border bg-surface xl:col-span-8">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <h3 className="text-[13px] font-semibold text-text">
                Recommended queue ({unassignedQueue.length})
              </h3>
              <span className="text-[11px] text-text-muted">Sorted by priority score</span>
            </div>

            {dispatch.target > 0 && (
              <p className="border-b border-border px-4 py-2 text-[12px] text-text-secondary">
                Today’s inspection reserve · {Math.min(dispatch.covered, dispatch.target)} of {dispatch.target} slots covered
                {dispatch.remaining > 0 && (dispatch.free.length < dispatch.remaining ? ' · Waiting for staff' : ' · Assign an overdue visit below')}
              </p>
            )}
            {unassignedQueue.length === 0 ? (
              <EmptyState
                title="No work waiting for dispatch"
                description="Reports and overdue inspections will appear here."
                className="py-8"
              />
            ) : (
              <div className="max-h-[420px] divide-y divide-border overflow-y-auto">
                {unassignedQueue.map(
                  ({ report, priority, nearbyWorker, recommendedWorker, waitingReason }, idx) => {
                    const visit = state.inspections.find(i => i.workerId && i.locationId === report.id && i.status !== 'completed');
                    const draft = assignDrafts[report.id] || {
                      worker: state.staff.find(w => w.profileId === visit?.workerId && w.availability === 'available')?.id || recommendedWorker || '',
                      dueDate: report.inspection ? today : new Date(Date.now() + 86400000).toISOString().slice(0, 10),
                    };
                    return (
                      <div
                        key={report.id}
                        className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-surface-muted/60"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-[12px]">
                            <span className="font-medium text-text-muted tabular-nums">
                              #{idx + 1} · {report.inspection ? 'Inspection' : 'Report'} · {report.id}
                            </span>
                            <DeptBadge department={report.department} compact />
                            <PriorityBadge level={priority.level} />
                            <strong className="tabular-nums">{priority.score}/100</strong>
                          </div>
                          <div className="text-[13px] font-medium text-text">{report.title}</div>
                          <div className="text-[12px] text-text-secondary">
                            {priority.summaryLine}
                          </div>
                          <details className="text-[11px] text-text-muted">
                            <summary className="cursor-pointer">Score breakdown</summary>
                            <ul>{priority.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
                          </details>
                          {visit && <p className="text-xs">Scheduled · {visit.inspector} · {visit.scheduledDate}</p>}
                          {(nearbyWorker || waitingReason) && (
                            <div className="text-[11px] text-text-muted">
                              {nearbyWorker && (
                                <span className="text-primary">
                                  Nearby: {nearbyWorker.name} ({formatDistance(nearbyWorker.distance)})
                                </span>
                              )}
                              {nearbyWorker && waitingReason && ' · '}
                              {waitingReason && (
                                <span className="text-warning">{waitingReason}</span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_146px_auto] sm:items-center">
                          <Select
                            aria-label={"Worker for " + report.title}
                            value={draft.worker}
                            onChange={(e) =>
                              setAssignDrafts((p) => ({
                                ...p,
                                [report.id]: { ...draft, worker: e.target.value },
                              }))
                            }
                            className="w-full"
                          >
                            {!draft.worker && <option value="">{state.staff.length ? 'Waiting for staff' : 'No linked workers'}</option>}
                            {state.staff.map((s) => (
                              <option key={s.id} value={s.id} disabled={s.availability !== 'available'}>
                                {s.name} ({s.availability || 'available'})
                              </option>
                            ))}
                          </Select>
                          <Input
                            type="date"
                            value={draft.dueDate}
                            onChange={(e) =>
                              setAssignDrafts((p) => ({
                                ...p,
                                [report.id]: { ...draft, dueDate: e.target.value },
                              }))
                            }
                            className="w-full"
                            min={report.inspection ? today : undefined}
                            aria-label="Due date"
                          />
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={!draft.dueDate || !state.staff.some(w => w.id === draft.worker && w.availability === 'available')}
                            onClick={() => {
                              const staff = state.staff.find((s) => s.id === draft.worker);
                              if (report.inspection) {
                                void scheduleLocationInspection({ locationId: report.id, worker: draft.worker,
                                  scheduledDate: draft.dueDate, priority: priority.factors.risk >= 26 ? 'high' : 'medium',
                                  instructions: report.inspection.officerInstructions || '' });
                                return;
                              }
                              assignReport(
                                report.id,
                                draft.worker,
                                staff?.roleTitle || 'Municipal Team',
                                draft.dueDate
                              );
                            }}
                          >
                            {report.inspection ? visit ? 'Reschedule' : 'Schedule' : 'Assign'}
                          </Button>
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            )}
          </section>

          <section className="overflow-hidden rounded-[6px] border border-border bg-surface xl:col-span-4">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <h3 className="text-[13px] font-semibold text-text">Staff availability</h3>
              <span className="text-[11px] text-text-muted">Live</span>
            </div>
            <div className="divide-y divide-border">
              {workerStats.map((w) => (
                <div key={w.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-text">{w.name}</div>
                    <div className="text-[11px] text-text-muted tabular-nums">
                      {w.department.charAt(0).toUpperCase() + w.department.slice(1)} ·{' '}
                      {w.activeCount} active
                    </div>
                  </div>
                  <Select
                    value={w.availability}
                    onChange={(e) =>
                      setWorkerAvailability(
                        w.id,
                        e.target.value as 'available' | 'busy' | 'off_duty'
                      )
                    }
                    className="w-[110px] shrink-0"
                    aria-label={`Availability for ${w.name}`}
                  >
                    <option value="available">Available</option>
                    <option value="busy">Busy</option>
                    <option value="off_duty">Off duty</option>
                  </Select>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Collapsible Demo Scenario (keeps main dispatch calm while preserving Phase 7 demo) */}
        <details className="rounded-[6px] border border-border bg-surface">
          <summary className="cursor-pointer select-none px-4 py-2.5 text-[12px] font-medium text-text-secondary hover:text-text">
            Example priority ranking: 2 workers, 3 competing issues (toggle heavy rain above)
          </summary>
          <div className="grid grid-cols-1 divide-y divide-border border-t border-border md:grid-cols-3 md:divide-x md:divide-y-0">
            {demoScenarioItems.map((item, idx) => (
              <div key={item.id} className="px-4 py-3 text-[12px]">
                <div className="flex items-center justify-between text-[11px] text-text-muted tabular-nums">
                  <span>
                    #{idx + 1} · Score {item.score}
                  </span>
                  <span>{item.status}</span>
                </div>
                <div className="mt-1 font-medium text-text">{item.title}</div>
                <div className="mt-0.5 text-text-secondary">{item.reason}</div>
              </div>
            ))}
          </div>
        </details>

        {/* Dispatched Orders */}
        <section className="orders space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-text">
              Dispatched orders ({visibleAssignments.length})
            </h3>
            <Select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as AssignmentStatus | 'all')}
              className="w-auto min-w-[140px] shrink-0"
            >
              <option value="all">All statuses</option>
              <option value="pending">Pending</option>
              <option value="accepted">Accepted</option>
              <option value="in_progress">In progress</option>
              <option value="blocked">Blocked</option>
              <option value="completed">Completed</option>
            </Select>
          </div>

          <div className="register-table">
            <Table className="min-w-[780px]">
              <TableHead>
                <tr>
                  <TableHeaderCell>Order</TableHeaderCell>
                  <TableHeaderCell>Task</TableHeaderCell>
                  <TableHeaderCell>Department</TableHeaderCell>
                  <TableHeaderCell>Worker</TableHeaderCell>
                  <TableHeaderCell>Due</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell className="text-right">Map</TableHeaderCell>
                </tr>
              </TableHead>
              <TableBody>
                {visibleAssignments.map((wo) => {
                  const isOverdue = wo.status !== 'completed' && wo.dueDate < today;
                  return (
                    <TableRow key={wo.id}>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        <div className="font-medium text-text">{wo.id}</div>
                        <div className="text-[11px] text-text-muted">{wo.reportId}</div>
                      </TableCell>
                      <TableCell className="max-w-[280px]">
                        <div className="text-[13px] font-medium text-text">{wo.title}</div>
                        {wo.blockedReason && (
                          <div className="mt-0.5 text-[11px] text-warning">{wo.blockedReason}</div>
                        )}
                      </TableCell>
                      <TableCell>
                        <DeptBadge department={wo.department} compact />
                      </TableCell>
                      <TableCell className="text-text-secondary whitespace-nowrap">
                        {wo.assignee}
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        <span className={isOverdue ? 'font-medium text-danger' : 'text-text-secondary'}>
                          {formatShortDate(wo.dueDate)}
                        </span>
                        {isOverdue && <div className="text-[11px] text-danger">Overdue</div>}
                      </TableCell>
                      <TableCell>
                        <AssignmentStatusBadge status={wo.status} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" onClick={() => handleOpenInMap(wo.reportId)}>
                          <ExternalLink className="h-3.5 w-3.5" />
                          View
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="register-list divide-y divide-border overflow-hidden rounded-[6px] border border-border bg-surface">
            {visibleAssignments.map((wo) => {
              const isOverdue = wo.status !== 'completed' && wo.dueDate < today;
              return (
                <div key={wo.id} className="space-y-1.5 px-3.5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] text-text-muted tabular-nums">
                      {wo.id} · {wo.assignee}
                    </span>
                    <AssignmentStatusBadge status={wo.status} />
                  </div>
                  <div className="text-[13px] font-medium text-text">{wo.title}</div>
                  <div className="flex items-center justify-between text-[12px] text-text-muted">
                    <span className={isOverdue ? 'font-medium text-danger' : ''}>
                      Due {formatShortDate(wo.dueDate)}
                    </span>
                    <Button variant="ghost" size="sm" onClick={() => handleOpenInMap(wo.reportId)}>
                      Map
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
