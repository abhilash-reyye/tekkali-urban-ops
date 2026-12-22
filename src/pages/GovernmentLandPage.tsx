import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  Camera,
  CheckCircle2,
  ExternalLink,
  MapPin,
  RotateCcw,
  X,
} from 'lucide-react';
import { useOps } from '../context/OpsContext';
import {
  LAND_STATUS_LABELS,
  LAND_VERIFICATION_LABELS,
  LandStatus,
  LandVerificationResult,
} from '../types/domain';
import { formatArea, formatDistance, formatShortDate } from '../lib/format';
import { haversineMeters } from '../lib/geo';
import { DeptBadge, LandStatusBadge } from '../components/layout/StatusPill';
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

const LAND_STATUS_ORDER: LandStatus[] = [
  'clear',
  'under_verification',
  'flagged',
  'encroached',
  'disputed',
];

export const GovernmentLandPage: React.FC = () => {
  const {
    state,
    role,
    selectedParcelId,
    setSelectedParcelId,
    setSelectedReportId,
    focusMapOn,
    scheduleLandVerification,
    recordLandVerification,
    openNewReport,
    toggleLayer,
    layers,
  } = useOps();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<LandStatus | 'all'>('all');
  const [sortBy, setSortBy] = useState<'due' | 'last' | 'area'>('due');
  const [editingId, setEditingId] = useState<string | null>(selectedParcelId || null);

  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [schWorker, setSchWorker] = useState('D. Prasad (VRO)');
  const [schDue, setSchDue] = useState(
    new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)
  );
  const [schNote, setSchNote] = useState('');

  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyResult, setVerifyResult] = useState<LandVerificationResult>('boundary_intact');
  const [verifyNotes, setVerifyNotes] = useState('');
  const [verifyPhoto, setVerifyPhoto] = useState<{ fileName: string; dataUrl: string } | null>(null);

  useEffect(() => {
    if (selectedParcelId && state.landParcels.some((p) => p.id === selectedParcelId)) {
      setEditingId(selectedParcelId);
    }
  }, [selectedParcelId, state.landParcels]);

  const counts = useMemo(() => {
    const c: Record<LandStatus, number> = {
      clear: 0,
      under_verification: 0,
      flagged: 0,
      encroached: 0,
      disputed: 0,
    };
    state.landParcels.forEach((p) => {
      c[p.status] += 1;
    });
    return c;
  }, [state.landParcels]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = state.landParcels.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (
        q &&
        !(
          p.id.toLowerCase().includes(q) ||
          p.surveyNo.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          p.ward.toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'area') return b.areaSqm - a.areaSqm;
      if (sortBy === 'last') return a.lastVerifiedDate.localeCompare(b.lastVerifiedDate);
      return (a.nextVerificationDueDate || '9999').localeCompare(
        b.nextVerificationDueDate || '9999'
      );
    });
  }, [search, sortBy, state.landParcels, statusFilter]);

  const activeParcel = editingId
    ? state.landParcels.find((p) => p.id === editingId) || null
    : null;

  const nearbyCivicIssues = useMemo(() => {
    if (!activeParcel) return [];
    const radius = state.settings.nearbyIssueRadiusMeters || 350;
    return state.reports
      .filter((r) => r.department !== 'revenue')
      .map((r) => ({ report: r, distance: haversineMeters(activeParcel.center, r.coordinates) }))
      .filter((x) => x.distance <= radius)
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 5);
  }, [activeParcel, state.reports, state.settings.nearbyIssueRadiusMeters]);

  const linkedReports = useMemo(
    () => (activeParcel ? state.reports.filter((r) => r.parcelId === activeParcel.id) : []),
    [activeParcel, state.reports]
  );

  const viewOnMap = (id: string) => {
    const p = state.landParcels.find((x) => x.id === id);
    if (!p) return;
    if (!layers.landParcels) toggleLayer('landParcels');
    setSelectedParcelId(p.id);
    setSelectedReportId(null);
    focusMapOn(p.center, 17, `${p.surveyNo} — ${p.name}`);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setVerifyPhoto({ fileName: file.name, dataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setSortBy('due');
  };

  const createsReport =
    verifyResult === 'encroachment_suspected' || verifyResult === 'encroachment_confirmed';

  return (
    <div className="flex h-full w-full flex-1 overflow-hidden bg-bg">
      <div className="register flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Clean Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3.5 sm:px-5">
          <div>
            <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-text">
              Government Land
            </h2>
            <p className="mt-0.5 text-[12px] text-text-muted">
              These example boundaries are for demonstration only. Check official survey records before acting.
            </p>
          </div>
          {role === 'officer' && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                if (!activeParcel && state.landParcels[0]) setEditingId(state.landParcels[0].id);
                setScheduleOpen(true);
              }}
            >
              <CalendarPlus className="h-4 w-4" />
              Schedule verification
            </Button>
          )}
        </div>

        <div className="inspection-status bg-surface px-4 pb-3">
          <Select aria-label="Land status" value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as typeof statusFilter)}>
            <option value="all">All parcels ({state.landParcels.length})</option>
            {LAND_STATUS_ORDER.map(st => (
              <option key={st} value={st}>{LAND_STATUS_LABELS[st]} ({counts[st]})</option>
            ))}
          </Select>
        </div>
        <div className="inspection-tabs flex items-center gap-1 overflow-x-auto border-b border-border bg-surface px-4 sm:px-5">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`relative shrink-0 px-2.5 py-2.5 text-[12px] font-medium transition-colors ${
              statusFilter === 'all' ? 'text-text' : 'text-text-muted hover:text-text'
            }`}
          >
            All <span className="ml-1 tabular-nums text-text-muted">{state.landParcels.length}</span>
            {statusFilter === 'all' && <span className="absolute inset-x-0 bottom-0 h-[2px] bg-primary" />}
          </button>
          {LAND_STATUS_ORDER.map((st) => {
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(active ? 'all' : st)}
                className={`relative shrink-0 px-2.5 py-2.5 text-[12px] font-medium transition-colors ${
                  active ? 'text-text' : 'text-text-muted hover:text-text'
                }`}
              >
                {LAND_STATUS_LABELS[st]}{' '}
                <span className="ml-1 tabular-nums text-text-muted">{counts[st]}</span>
                {active && <span className="absolute inset-x-0 bottom-0 h-[2px] bg-primary" />}
              </button>
            );
          })}
        </div>

        {/* Search & Sort */}
        <div className="register-filters flex flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2.5 sm:px-5">
            <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search parcel ID, survey ref, or location..."
            className="w-full sm:w-64"
          />
          <Select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'due' | 'last' | 'area')}
            className="w-auto min-w-[150px]"
          >
            <option value="due">Next verification due</option>
            <option value="last">Oldest verified</option>
            <option value="area">Largest area</option>
          </Select>
          {(search.trim() || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-[12px] font-medium text-primary hover:underline"
            >
              Clear filters
            </button>
          )}
          <span className="ml-auto text-[12px] text-text-muted tabular-nums">
            {visible.length} of {state.landParcels.length} parcels
          </span>
        </div>

        {/* Table / Mobile List */}
        <div className="flex-1 overflow-auto p-4 sm:p-5">
          {visible.length === 0 ? (
            <div className="rounded-[6px] border border-border bg-surface py-6">
              <EmptyState
                title="No parcels match"
                description="Try clearing your search or status filter."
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
                <Table className="min-w-[700px]">
                  <TableHead>
                    <tr>
                      <TableHeaderCell>Parcel</TableHeaderCell>
                      <TableHeaderCell>Location</TableHeaderCell>
                      <TableHeaderCell>Area</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      <TableHeaderCell>Last verified</TableHeaderCell>
                      <TableHeaderCell>Next due</TableHeaderCell>
                      <TableHeaderCell className="text-right">Map</TableHeaderCell>
                    </tr>
                  </TableHead>
                  <TableBody>
                    {visible.map((p) => (
                      <TableRow
                        key={p.id}
                        selected={activeParcel?.id === p.id}
                        onClick={() => setEditingId(p.id)}
                        className="cursor-pointer"
                      >
                        <TableCell className="whitespace-nowrap tabular-nums">
                          <div className="font-medium text-text">{p.surveyNo}</div>
                          <div className="text-[11px] text-text-muted">{p.id}</div>
                        </TableCell>
                        <TableCell className="max-w-[240px]">
                          <div className="truncate text-[13px] font-medium text-text">{p.name}</div>
                          <div className="text-[11px] text-text-muted">
                            {[p.ward, p.classification].filter(Boolean).join(' · ')}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-text-secondary tabular-nums">
                          {formatArea(p.areaSqm)}
                        </TableCell>
                        <TableCell>
                          <LandStatusBadge status={p.status} />
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-text-secondary tabular-nums">
                          {formatShortDate(p.lastVerifiedDate)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-text-secondary tabular-nums">
                          {p.nextVerificationDueDate
                            ? formatShortDate(p.nextVerificationDueDate)
                            : '—'}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              viewOnMap(p.id);
                            }}
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            View
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="register-list divide-y divide-border overflow-hidden rounded-[6px] border border-border bg-surface">
                {visible.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setEditingId(p.id)}
                    className="block w-full px-3.5 py-3 text-left hover:bg-surface-muted"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] text-text-muted tabular-nums">
                        {p.surveyNo} · {p.id}
                      </span>
                      <LandStatusBadge status={p.status} />
                    </div>
                    <div className="mt-1 text-[13px] font-medium text-text">{p.name}</div>
                    <div className="mt-0.5 text-[12px] text-text-muted">
                      {p.ward} · {formatArea(p.areaSqm)}
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Right Parcel Details Drawer */}
      {activeParcel && (
        <aside className="fixed inset-x-0 bottom-0 z-[600] flex max-h-[82vh] w-full flex-col rounded-t-[8px] border-t border-border-strong bg-surface shadow-sheet lg:static lg:h-full lg:max-h-none lg:w-[380px] lg:shrink-0 lg:rounded-none lg:border-l lg:border-t-0 lg:shadow-none">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <span className="text-[12px] font-semibold text-[#3f6212] tabular-nums">
              {activeParcel.id} · {activeParcel.surveyNo}
            </span>
            <button
              type="button"
              onClick={() => setEditingId(null)}
              className="rounded-[4px] p-1 text-text-muted hover:bg-surface-muted hover:text-text"
              aria-label="Close parcel details"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 divide-y divide-border overflow-y-auto px-4 py-3 text-[12px]">
            <section className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-text-muted">Demo boundary</span>
                <LandStatusBadge status={activeParcel.status} />
              </div>
              <h3 className="mt-1.5 text-[15px] font-semibold text-text">{activeParcel.name}</h3>
              <p className="mt-0.5 text-text-muted">
                {activeParcel.ward} · {formatArea(activeParcel.areaSqm)}
                {role !== 'citizen' && activeParcel.assignedWorker
                  ? ` · ${activeParcel.assignedWorker}`
                  : ''}
              </p>
            </section>

            <section className="py-3">
              <dl className="space-y-1.5">
                <div className="grid grid-cols-[110px_1fr] gap-2">
                  <dt className="text-text-muted">Land use</dt>
                  <dd className="text-text">{activeParcel.authorizedUse}</dd>
                </div>
                <div className="grid grid-cols-[110px_1fr] gap-2">
                  <dt className="text-text-muted">Observation</dt>
                  <dd className="text-text-secondary">{activeParcel.currentObservation}</dd>
                </div>
                {role !== 'citizen' && activeParcel.officerInstructions && (
                  <div className="grid grid-cols-[110px_1fr] gap-2">
                    <dt className="text-text-muted">Instructions</dt>
                    <dd className="text-text-secondary">{activeParcel.officerInstructions}</dd>
                  </div>
                )}
              </dl>
            </section>

            <section className="py-3">
              <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                Linked reports ({linkedReports.length})
              </h4>
              {linkedReports.length === 0 ? (
                <p className="text-text-muted">No reports linked to this parcel.</p>
              ) : (
                <div className="divide-y divide-border/70">
                  {linkedReports.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setSelectedReportId(r.id);
                        setSelectedParcelId(null);
                        focusMapOn(r.coordinates, 17, r.landmark);
                      }}
                      className="flex w-full items-center justify-between gap-2 py-2 text-left hover:bg-surface-muted/60"
                    >
                      <span className="truncate font-medium text-text">{r.title}</span>
                      <span className="shrink-0 text-[11px] text-text-muted tabular-nums">
                        {r.id}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {nearbyCivicIssues.length > 0 && (
              <section className="py-3">
                <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                  Nearby issues ({state.settings.nearbyIssueRadiusMeters || 350} m)
                </h4>
                <div className="divide-y divide-border/70">
                  {nearbyCivicIssues.map(({ report: nr, distance }) => (
                    <button
                      key={nr.id}
                      type="button"
                      onClick={() => {
                        setSelectedReportId(nr.id);
                        setSelectedParcelId(null);
                        focusMapOn(nr.coordinates, 17, nr.landmark);
                      }}
                      className="flex w-full items-center justify-between gap-2 py-2 text-left hover:bg-surface-muted/60"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <DeptBadge department={nr.department} compact />
                        <span className="truncate text-text">{nr.title}</span>
                      </div>
                      <span className="shrink-0 text-[11px] font-medium text-primary tabular-nums">
                        {formatDistance(distance)}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section className="py-3">
              <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                Verification history ({activeParcel.verificationHistory?.length || 0})
              </h4>
              <ol className="space-y-2.5 border-l border-border pl-3.5">
                {(activeParcel.verificationHistory || []).map((v) => (
                  <li key={v.id} className="relative">
                    <span className="absolute -left-[18px] top-1.5 h-2 w-2 rounded-full border border-surface bg-[#3f6212]" />
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-text">
                        {LAND_VERIFICATION_LABELS[v.result]}
                      </span>
                      <span className="text-[11px] text-text-muted tabular-nums">
                        {formatShortDate(v.date)}
                      </span>
                    </div>
                    {v.notes && <div className="mt-0.5 text-text-secondary">{v.notes}</div>}
                    {v.linkedReportId && (
                      <div className="mt-0.5 text-[11px] font-medium text-danger">
                        Linked report: {v.linkedReportId}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          </div>

          <div className="space-y-2 border-t border-border bg-surface px-4 py-2.5">
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1" onClick={() => viewOnMap(activeParcel.id)}>
                <ExternalLink className="h-4 w-4" />
                View on map
              </Button>
              {role !== 'citizen' && (
                <Button variant="primary" className="flex-1" onClick={() => setVerifyOpen(true)}>
                  <CheckCircle2 className="h-4 w-4" />
                  Verify
                </Button>
              )}
            </div>
            <button
              type="button"
              onClick={() =>
                openNewReport({
                  coords: activeParcel.center,
                  department: 'revenue',
                  channel: role === 'field_worker' ? 'field_log' : 'citizen_app',
                })
              }
              className="flex w-full items-center justify-center gap-1.5 py-1 text-[12px] font-medium text-text-secondary hover:text-text"
            >
              <MapPin className="h-3.5 w-3.5" />
              Report encroachment on {activeParcel.surveyNo}
            </button>
          </div>
        </aside>
      )}

      {/* Schedule Verification Modal */}
      <Modal
        open={role === 'officer' && scheduleOpen && Boolean(activeParcel)}
        onClose={() => setScheduleOpen(false)}
        title={activeParcel ? `Schedule verification · ${activeParcel.surveyNo}` : 'Schedule verification'}
        maxWidthClass="max-w-md"
      >
        {activeParcel && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              scheduleLandVerification({
                parcelId: activeParcel.id,
                worker: schWorker,
                dueDate: schDue,
                instructions: schNote,
              });
              setScheduleOpen(false);
              setSchNote('');
            }}
            className="space-y-3.5 p-4 text-[13px]"
          >
            <div>
              <label className="mb-1 block text-[12px] font-medium text-text-secondary">
                Assign Revenue worker
              </label>
              <Select value={schWorker} onChange={(e) => setSchWorker(e.target.value)}>
                {state.staff.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name} ({s.department})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-text-secondary">
                Due date
              </label>
              <Input type="date" value={schDue} onChange={(e) => setSchDue(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-text-secondary">
                Instructions (optional)
              </label>
              <Textarea
                rows={2}
                value={schNote}
                onChange={(e) => setSchNote(e.target.value)}
                placeholder="Survey markers to check or access notes..."
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <Button variant="ghost" onClick={() => setScheduleOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Schedule &amp; notify
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Record Verification Modal */}
      <Modal
        open={role !== 'citizen' && verifyOpen && Boolean(activeParcel)}
        onClose={() => setVerifyOpen(false)}
        title={activeParcel ? `Record verification · ${activeParcel.surveyNo}` : 'Record verification'}
        maxWidthClass="max-w-md"
      >
        {activeParcel && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              recordLandVerification({
                parcelId: activeParcel.id,
                result: verifyResult,
                notes: verifyNotes,
                evidencePhoto: verifyPhoto || undefined,
              });
              setVerifyOpen(false);
              setVerifyNotes('');
              setVerifyPhoto(null);
            }}
            className="space-y-3.5 p-4 text-[13px]"
          >
            <div>
              <label className="mb-1 block text-[12px] font-medium text-text-secondary">
                Finding
              </label>
              <Select
                value={verifyResult}
                onChange={(e) => setVerifyResult(e.target.value as LandVerificationResult)}
              >
                {(Object.keys(LAND_VERIFICATION_LABELS) as LandVerificationResult[]).map((k) => (
                  <option key={k} value={k}>
                    {LAND_VERIFICATION_LABELS[k]}
                  </option>
                ))}
              </Select>
            </div>
            {createsReport && (
              <div className="flex items-start gap-2 rounded-[4px] border border-[#e6cfa3] bg-[#fcf5e8] px-3 py-2 text-[12px] text-warning">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  This will automatically create a linked Revenue report on the map and Reports
                  list.
                </span>
              </div>
            )}
            <div>
              <label className="mb-1 block text-[12px] font-medium text-text-secondary">
                Notes
              </label>
              <Textarea
                rows={3}
                value={verifyNotes}
                onChange={(e) => setVerifyNotes(e.target.value)}
                placeholder="Boundary marker condition or encroachment details..."
              />
            </div>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-[4px] border border-dashed border-border-strong bg-surface-muted px-3 py-2.5 text-[12px] text-text-secondary hover:border-primary hover:text-primary">
              <Camera className="h-4 w-4" />
              <span className="truncate">
                {verifyPhoto ? verifyPhoto.fileName : 'Add boundary photo (optional)'}
              </span>
              <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
            </label>
            <div className="flex justify-end gap-2 border-t border-border pt-3">
              <Button variant="ghost" onClick={() => setVerifyOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Submit verification
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
