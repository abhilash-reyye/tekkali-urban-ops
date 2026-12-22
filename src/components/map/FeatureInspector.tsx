import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronRight,
  Landmark,
  Loader2,
  MapPin,
  Navigation,
  RotateCcw,
  Sparkles,
  Star,
  ThumbsUp,
  Upload,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import { analyzeCaseForOfficer, compareBeforeAfterPhotos } from '../../lib/ai';
import { AnalyzeCaseOutput, ComparePhotosOutput } from '../../lib/aiValidation';
import { useOps } from '../../context/OpsContext';
import {
  CasePriorityLevel,
  CHANNEL_LABELS,
  Department,
  Inspection,
  isReportClosed,
  LandStatus,
  OverlapCluster,
  Severity,
  UrbanReport,
} from '../../types/domain';
import {
  formatArea,
  formatDateTime,
  formatDistance,
  formatShortDate,
  getSlaState,
} from '../../lib/format';
import { findNearbyReports } from '../../lib/geo';
import {
  DeptBadge,
  InspectionStatusBadge,
  LandStatusBadge,
  PriorityBadge,
  ReportStatusBadge,
  SeverityBadge,
} from '../layout/StatusPill';
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Modal,
  OverflowMenu,
  OverflowMenuItem,
  Select,
  Tabs,
  Textarea,
} from '../ui';

interface FeatureInspectorProps {
  open: boolean;
  tab: 'detail' | 'overlaps';
  onTabChange: (tab: 'detail' | 'overlaps') => void;
  onClose: () => void;
  overlaps: OverlapCluster[];
  selectedReport: UrbanReport | null;
  selectedInspection: Inspection | null;
  showViewOnMapButton?: boolean;
  embedded?: boolean;
  backLabel?: string;
}

const MetaRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="grid grid-cols-[112px_1fr] items-baseline gap-2 py-1.5 text-[12px]">
    <dt className="text-text-muted">{label}</dt>
    <dd className="min-w-0 text-text">{children}</dd>
  </div>
);

export const FeatureInspector: React.FC<FeatureInspectorProps> = ({
  open,
  tab,
  onTabChange,
  onClose,
  overlaps,
  selectedReport,
  selectedInspection,
  showViewOnMapButton = false,
  embedded = false,
  backLabel,
}) => {
  const {
    state,
    role,
    dispatch,
    accountId,
    selectedParcelId,
    setSelectedReportId,
    setSelectedParcelId,
    setSelectedInspectionId,
    focusMapOn,
    openNewReport,
    updateReportStatus,
    updateReportMeta,
    assignReport,
    addReportNote,
    reportCannotComplete,
    rateResolution,
    addReportEvidencePhoto,
    upvoteReport,
    supportPending,
    toggleInspectionCheck,
    updateInspectionStatus,
    updateAssignmentStatus,
    updateParcelStatus,
    setActiveSection,
    pushToast,
  } = useOps();

  // Optional Gemini advisory state (officer case review + before/after photo comparison)
  const [caseAiBusy, setCaseAiBusy] = useState(false);
  const [caseAiError, setCaseAiError] = useState('');
  const [caseAiData, setCaseAiData] = useState<AnalyzeCaseOutput | null>(null);
  const [compareBusy, setCompareBusy] = useState(false);
  const [compareError, setCompareError] = useState('');
  const [compareData, setCompareData] = useState<ComparePhotosOutput | null>(null);

  useEffect(() => {
    setCaseAiError('');
    setCaseAiData(null);
    setCompareError('');
    setCompareData(null);
  }, [selectedReport?.id]);

  // Officer inline action drawers
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignStaff, setAssignStaff] = useState(state.staff.find(w => w.availability === 'available')?.id || '');
  const [assignDue, setAssignDue] = useState(
    new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  );
  const [assignPriority, setAssignPriority] = useState<CasePriorityLevel>('P2 High');
  const [assignDep, setAssignDep] = useState('');
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [verifyConfirmOpen, setVerifyConfirmOpen] = useState(false);
  const [verifyNote, setVerifyNote] = useState('');

  // Field worker states
  const [noteText, setNoteText] = useState('');
  const [cannotOpen, setCannotOpen] = useState(false);
  const [cannotReason, setCannotReason] = useState('');
  const [completeOpen, setCompleteOpen] = useState(false);
  const [completeNote, setCompleteNote] = useState('');
  const [proofName, setProofName] = useState<string | undefined>(undefined);
  const [proofDataUrl, setProofDataUrl] = useState<string | undefined>(undefined);

  // Citizen states
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState('');
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('');

  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [parcelStatusDraft, setParcelStatusDraft] = useState<LandStatus>('clear');
  const [parcelObsDraft, setParcelObsDraft] = useState('');
  const [inspectionFindingsDraft, setInspectionFindingsDraft] = useState('');

  const selectedParcel = useMemo(
    () => state.landParcels.find((p) => p.id === selectedReport?.parcelId) || null,
    [state.landParcels, selectedReport?.parcelId]
  );

  const activeParcel = useMemo(
    () => state.landParcels.find((p) => p.id === selectedParcelId) || null,
    [state.landParcels, selectedParcelId]
  );

  const priority = selectedReport ? dispatch.scores.get(selectedReport.id) : null;

  const relatedOverlap = useMemo(() => {
    if (!selectedReport) return null;
    return overlaps.find((o) => o.reportIds.includes(selectedReport.id)) || null;
  }, [overlaps, selectedReport]);

  const nearbyIncidents = useMemo(() => {
    if (!selectedReport) return [];
    return findNearbyReports(
      selectedReport,
      state.reports,
      state.settings.nearbyIssueRadiusMeters || 350,
      5
    );
  }, [selectedReport, state.reports, state.settings.nearbyIssueRadiusMeters]);

  const linkedAssignment = useMemo(() => {
    if (!selectedReport) return null;
    return (
      state.assignments.find(
        (a) => a.reportId === selectedReport.id && a.status !== 'completed'
      ) || null
    );
  }, [selectedReport, state.assignments]);

  useEffect(() => {
    if (activeParcel) {
      setParcelStatusDraft(activeParcel.status);
      setParcelObsDraft(activeParcel.currentObservation);
    }
  }, [activeParcel]);

  useEffect(() => {
    if (selectedInspection) {
      setInspectionFindingsDraft(selectedInspection.findings || '');
    }
  }, [selectedInspection]);

  useEffect(() => {
    setAssignOpen(false);
    setRejectOpen(false);
    setVerifyConfirmOpen(false);
    setCannotOpen(false);
    setCompleteOpen(false);
    setReopenOpen(false);
    setProofName(undefined);
    setProofDataUrl(undefined);
    setNoteText('');
    if (selectedReport && priority) {
      setAssignPriority(priority.level);
      setAssignStaff(state.staff.find(w => w.profileId === selectedReport.assignedWorkerId)?.id || state.staff[0]?.id || '');
      if (selectedReport.dueDate) setAssignDue(selectedReport.dueDate);
    }
  }, [selectedReport?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;

  const isClosed = selectedReport ? isReportClosed(selectedReport.status) : false;
  const isOwnCitizenReport =
    !!accountId && selectedReport?.ownerKey === accountId;
  const assignedWorker = role === 'field_worker' && !!accountId && selectedReport?.assignedWorkerId === accountId;

  const handleProofFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProofName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setProofDataUrl(typeof reader.result === 'string' ? reader.result : undefined);
    };
    reader.readAsDataURL(file);
  };

  const handleAddEvidence = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!selectedReport) return;
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        addReportEvidencePhoto(selectedReport.id, {
          fileName: file.name,
          caption: `Photo added by ${role.replace('_', ' ')}`,
          takenAt: new Date().toISOString(),
          dataUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAssignSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReport) return;
    const staff = state.staff.find((s) => s.id === assignStaff);
    assignReport(
      selectedReport.id,
      assignStaff,
      staff ? staff.roleTitle : 'Municipal Team',
      assignDue,
      assignDep,
      assignPriority
    );
    setAssignDep('');
    setAssignOpen(false);
  };

  const handleCompleteWork = () => {
    if (!selectedReport) return;
    updateReportStatus(
      selectedReport.id,
      'work_completed',
      completeNote.trim() || 'Work completed on ground; submitted for officer verification.',
      proofName,
      proofDataUrl
    );
    setCompleteNote('');
    setProofName(undefined);
    setProofDataUrl(undefined);
    setCompleteOpen(false);
  };

  const selectReportAndFly = (r: UrbanReport) => {
    setSelectedReportId(r.id);
    setSelectedParcelId(null);
    setSelectedInspectionId(null);
    focusMapOn(r.coordinates, 17, r.landmark);
  };

  // Secondary actions moved cleanly into overflow menu
  const overflowItems: OverflowMenuItem[] = [];
  if (selectedReport) {
    if (showViewOnMapButton) {
      overflowItems.push({
        id: 'view-map',
        label: 'View on map',
        icon: <MapPin className="h-4 w-4" />,
        onClick: () => selectReportAndFly(selectedReport),
      });
    } else {
      overflowItems.push({
        id: 'zoom',
        label: 'Zoom to incident',
        icon: <Navigation className="h-4 w-4" />,
        onClick: () => focusMapOn(selectedReport.coordinates, 18, selectedReport.landmark),
      });
    }
    if (role === 'field_worker') {
      overflowItems.push({
        id: 'navigate',
        label: 'Open directions',
        icon: <Navigation className="h-4 w-4" />,
        onClick: () =>
          window.open(
            `https://www.google.com/maps/dir/?api=1&destination=${selectedReport.coordinates[0]},${selectedReport.coordinates[1]}`,
            '_blank',
            'noreferrer'
          ),
      });
    }
    if (role === 'officer' && !isClosed) {
      overflowItems.push({
        id: 'reassign',
        label: selectedReport.assignedTo ? 'Reassign worker' : 'Assign worker',
        icon: <UserPlus className="h-4 w-4" />,
        onClick: () => {
          setAssignOpen(true);
          setRejectOpen(false);
          setVerifyConfirmOpen(false);
        },
      });
      if (selectedReport.status !== 'under_review' && selectedReport.status !== 'reported') {
        overflowItems.push({
          id: 'verify',
          label: 'Verify & close',
          icon: <CheckCircle2 className="h-4 w-4" />,
          onClick: () => {
            setVerifyConfirmOpen(true);
            setAssignOpen(false);
            setRejectOpen(false);
          },
        });
      }
      overflowItems.push({
        id: 'reject',
        label: 'Reject case...',
        icon: <XCircle className="h-4 w-4" />,
        danger: true,
        dividerBefore: true,
        onClick: () => {
          setRejectOpen(true);
          setAssignOpen(false);
          setVerifyConfirmOpen(false);
        },
      });
    }
    if (assignedWorker && !isClosed) {
      overflowItems.push({
        id: 'cannot-complete',
        label: 'Report cannot complete...',
        icon: <XCircle className="h-4 w-4" />,
        danger: true,
        dividerBefore: true,
        onClick: () => {
          setCannotOpen(true);
          setCompleteOpen(false);
        },
      });
    }
  }

  // Compute the single primary next action for the sticky footer
  const renderStickyPrimaryAction = () => {
    if (tab !== 'detail' || !selectedReport) return null;

    if (role === 'officer' && !isClosed) {
      if (selectedReport.status === 'work_completed') {
        return (
          <Button
            variant="primary"
            size="md"
            className="w-full"
            onClick={() => {
              setVerifyConfirmOpen(true);
              setAssignOpen(false);
              setRejectOpen(false);
            }}
          >
            <CheckCircle2 className="h-4 w-4" />
            Verify &amp; close case
          </Button>
        );
      }
      if (selectedReport.status === 'reported') {
        return (
          <Button
            variant="primary"
            size="md"
            className="w-full"
            onClick={() =>
              updateReportStatus(
                selectedReport.id,
                'under_review',
                'Case reviewed by Municipal Officer desk.'
              )
            }
          >
            Start review
          </Button>
        );
      }
      return (
        <Button
          variant="primary"
          size="md"
          className="w-full"
          onClick={() => {
            setAssignOpen((o) => !o);
            setRejectOpen(false);
            setVerifyConfirmOpen(false);
          }}
        >
          <UserPlus className="h-4 w-4" />
          {selectedReport.assignedTo ? 'Update assignment' : 'Assign worker'}
        </Button>
      );
    }

    if (assignedWorker && !isClosed) {
      if (linkedAssignment && linkedAssignment.status === 'pending') {
        return (
          <Button
            variant="primary"
            size="md"
            className="w-full"
            onClick={() =>
              updateAssignmentStatus(linkedAssignment.id, 'accepted', {
                notes: 'Worker accepted assignment and scheduled site visit.',
              })
            }
          >
            Accept assignment
          </Button>
        );
      }
      if (selectedReport.status !== 'in_progress' && selectedReport.status !== 'work_completed') {
        return (
          <Button
            variant="primary"
            size="md"
            className="w-full"
            onClick={() =>
              updateReportStatus(
                selectedReport.id,
                'in_progress',
                'Field team arrived and started on-site work.'
              )
            }
          >
            Start work
          </Button>
        );
      }
      if (selectedReport.status === 'in_progress') {
        return (
          <Button
            variant="primary"
            size="md"
            className="w-full"
            onClick={() => {
              setCompleteOpen((o) => !o);
              setCannotOpen(false);
            }}
          >
            <CheckCircle2 className="h-4 w-4" />
            Mark work completed
          </Button>
        );
      }
    }

    if (role === 'citizen') {
      if (!accountId) return <Button variant="primary" onClick={() => openNewReport()}>Log in to report</Button>;
      if (isOwnCitizenReport && selectedReport.status === 'verified_closed') {
        return (
          <Button
            variant="secondary"
            size="md"
            className="w-full"
            onClick={() => setReopenOpen((o) => !o)}
          >
            <RotateCcw className="h-4 w-4" />
            Issue returned? Reopen case
          </Button>
        );
      }
      if (isClosed) return null;
      const supported = isOwnCitizenReport || selectedReport.supportedByMe;
      const pending = supportPending.has(selectedReport.id);
      return (
        <Button
          variant="primary"
          size="md"
          className="w-full"
          disabled={supported || pending}
          onClick={() => upvoteReport(selectedReport.id)}
        >
          <ThumbsUp className="h-4 w-4" />
          {supported ? 'Supported' : pending ? 'Saving…' : 'Support this report'} ({selectedReport.upvotes})
        </Button>
      );
    }

    return null;
  };

  const stickyAction = renderStickyPrimaryAction();

  return (
    <>
      <aside
        aria-label="Case inspector"
        className={
          embedded
            ? 'flex h-full min-h-0 w-full flex-col bg-white'
            : 'anim-panel-right fixed inset-x-0 bottom-0 z-[600] flex max-h-[84vh] w-full flex-col rounded-t-[14px] border-t border-[#e6e6e2] bg-white shadow-sheet lg:static lg:h-full lg:max-h-none lg:w-[390px] lg:shrink-0 lg:rounded-none lg:border-l lg:border-t-0 lg:shadow-none'
        }
      >
        {!embedded && (
          <div className="flex justify-center pt-2 lg:hidden">
            <span className="h-1 w-10 rounded-full bg-[#d2d2cc]" aria-hidden="true" />
          </div>
        )}

        {/* Top header bar */}
        <div className="flex shrink-0 items-center justify-between border-b border-[#e6e6e2] px-3 py-1.5">
          {embedded && backLabel && tab === 'detail' ? (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 items-center gap-1.5 rounded-[7px] px-2 text-[13px] font-medium text-[#4e525a] hover:bg-[#f2f2ef] hover:text-[#111214]"
            >
              <span aria-hidden="true">←</span>
              <span>{backLabel}</span>
            </button>
          ) : role !== 'citizen' && overlaps.length > 0 ? (
            <Tabs
              className="border-b-0"
              value={tab}
              onChange={onTabChange}
              options={[
                { value: 'detail', label: 'Details' },
                { value: 'overlaps', label: 'Overlaps', count: overlaps.length },
              ]}
            />
          ) : (
            <span className="px-1 text-[13px] font-semibold text-[#111214]">
              {tab === 'overlaps' ? 'Overlaps' : 'Details'}
            </span>
          )}
          <div className="flex items-center gap-0.5">
            {tab === 'detail' && overflowItems.length > 0 && (
              <OverflowMenu items={overflowItems} ariaLabel="Case actions" />
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 w-8 items-center justify-center rounded-[7px] text-[#6e737d] hover:bg-[#f2f2ef] hover:text-[#111214]"
              aria-label="Close details"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 text-[13px]">
          {tab === 'overlaps' ? (
            <div className="space-y-3">
              <p className="text-[12px] text-text-secondary">
                Active cross-department clusters within{' '}
                <span className="font-medium text-text tabular-nums">
                  {state.settings.overlapRadiusMeters} m
                </span>{' '}
                or sharing an asset ID.
              </p>
              {overlaps.length === 0 ? (
                <EmptyState
                  title="No overlaps detected"
                  description="No active incidents from multiple departments currently share a zone."
                />
              ) : (
                <div className="divide-y divide-border">
                  {overlaps.map((ov) => (
                    <div key={ov.id} className="py-3 first:pt-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] text-text-muted tabular-nums">
                            {ov.locationKey} · {ov.reportIds.length} active
                          </div>
                          <div className="text-[13px] font-medium text-text">
                            {ov.locationLabel}
                          </div>
                        </div>
                        <SeverityBadge severity={ov.highestSeverity} />
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {ov.departments.map((d) => (
                          <DeptBadge key={d} department={d} compact />
                        ))}
                      </div>
                      <p className="mt-1.5 text-[11px] text-text-secondary">
                        Sequence: <span className="text-text">{ov.recommendedOrder}</span>
                      </p>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="mt-2"
                        onClick={() => focusMapOn(ov.center, 18, ov.locationLabel)}
                      >
                        <Navigation className="h-3.5 w-3.5" />
                        Zoom to zone
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : selectedReport ? (
            <div className="divide-y divide-border">
              {/* Header & Overview */}
              <section className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-text-muted tabular-nums">
                    {selectedReport.id}
                  </span>
                  <ReportStatusBadge status={selectedReport.status} />
                </div>
                <h2 className="mt-1 text-[15px] font-semibold leading-snug text-text">
                  {selectedReport.title}
                </h2>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <DeptBadge department={selectedReport.department} />
                  <SeverityBadge severity={selectedReport.severity} />
                  {role !== 'citizen' && priority && <PriorityBadge level={priority.level} />}
                  {isOwnCitizenReport && role === 'citizen' && (
                    <Badge tone="primary">My report</Badge>
                  )}
                </div>
                <p className="mt-2.5 text-[13px] leading-relaxed text-text-secondary">
                  {selectedReport.description}
                </p>

                {selectedReport.rejectionReason && selectedReport.status === 'rejected' && (
                  <div className="mt-2.5 rounded-[4px] border border-[#e6c1c1] bg-[#fbf0f0] px-2.5 py-2 text-[12px] text-danger">
                    <strong>Rejection reason:</strong> {selectedReport.rejectionReason}
                  </div>
                )}
                {selectedReport.cannotCompleteReason && (
                  <div className="mt-2.5 rounded-[4px] border border-[#e6cfa3] bg-[#fcf5e8] px-2.5 py-2 text-[12px] text-warning">
                    <strong>Escalated:</strong> {selectedReport.cannotCompleteReason}
                  </div>
                )}
                {role !== 'citizen' && relatedOverlap && (
                  <div className="mt-2.5 text-[12px] text-danger">
                    Cross-dept overlap ({relatedOverlap.departments.length} departments) —{' '}
                    <span className="text-text-secondary">{relatedOverlap.recommendedOrder}</span>
                  </div>
                )}
              </section>

              {/* Inline Action Forms (only visible when triggered) */}
              {(assignOpen || verifyConfirmOpen || rejectOpen || completeOpen || cannotOpen || reopenOpen) && (
                <section className="py-3 space-y-2.5">
                  {assignOpen && role === 'officer' && (
                    <form onSubmit={handleAssignSubmit} className="space-y-2">
                      <div className="text-[12px] font-semibold text-text">Assign field worker</div>
                      <Select value={assignStaff} onChange={(e) => setAssignStaff(e.target.value)}>
                        {!state.staff.length && <option value="">No linked workers</option>}
                        {state.staff.map((s) => (
                          <option key={s.id} value={s.id} disabled={s.availability !== 'available'}>
                            {s.name} ({s.department})
                          </option>
                        ))}
                      </Select>
                      <div className="grid grid-cols-2 gap-2">
                        <Input
                          type="date"
                          value={assignDue}
                          onChange={(e) => setAssignDue(e.target.value)}
                          aria-label="Due date"
                        />
                        <Select
                          value={assignPriority}
                          onChange={(e) => setAssignPriority(e.target.value as CasePriorityLevel)}
                          aria-label="Priority"
                        >
                          <option value="P1 Urgent">P1 Urgent</option>
                          <option value="P2 High">P2 High</option>
                          <option value="P3 Normal">P3 Normal</option>
                          <option value="P4 Low">P4 Low</option>
                        </Select>
                      </div>
                      <Input
                        value={assignDep}
                        onChange={(e) => setAssignDep(e.target.value)}
                        placeholder="Optional instruction or dependency..."
                      />
                      <div className="flex gap-2">
                        <Button type="submit" disabled={!state.staff.some(w => w.id === assignStaff && w.availability === 'available')} variant="primary" className="flex-1">
                          Confirm assignment
                        </Button>
                        <Button variant="ghost" onClick={() => setAssignOpen(false)}>
                          Cancel
                        </Button>
                      </div>
                    </form>
                  )}

                  {verifyConfirmOpen && role === 'officer' && (
                    <div className="space-y-2">
                      <div className="text-[12px] font-semibold text-text">
                        Verify &amp; close case
                      </div>
                      <Input
                        value={verifyNote}
                        onChange={(e) => setVerifyNote(e.target.value)}
                        placeholder="Optional verification remark..."
                      />
                      <div className="flex gap-2">
                        <Button
                          variant="primary"
                          className="flex-1"
                          onClick={() => {
                            updateReportStatus(
                              selectedReport.id,
                              'verified_closed',
                              verifyNote.trim() || 'Work verified on record and closed.'
                            );
                            setVerifyNote('');
                            setVerifyConfirmOpen(false);
                          }}
                        >
                          Confirm closure
                        </Button>
                        <Button variant="ghost" onClick={() => setVerifyConfirmOpen(false)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}

                  {rejectOpen && role === 'officer' && (
                    <div className="space-y-2">
                      <div className="text-[12px] font-semibold text-danger">
                        Reject case (reason required)
                      </div>
                      <Textarea
                        rows={2}
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Duplicate ticket, outside boundary, or insufficient detail..."
                      />
                      <div className="flex gap-2">
                        <Button
                          variant="danger"
                          className="flex-1"
                          disabled={!rejectReason.trim()}
                          onClick={() => {
                            updateReportStatus(selectedReport.id, 'rejected', rejectReason.trim());
                            setRejectReason('');
                            setRejectOpen(false);
                          }}
                        >
                          Confirm rejection
                        </Button>
                        <Button variant="ghost" onClick={() => setRejectOpen(false)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}

                  {completeOpen && assignedWorker && (
                    <div className="space-y-2">
                      <div className="text-[12px] font-semibold text-text">Submit completion</div>
                      <Input
                        value={completeNote}
                        onChange={(e) => setCompleteNote(e.target.value)}
                        placeholder="Completion summary..."
                      />
                      <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-[4px] border border-dashed border-border-strong bg-surface-muted px-3 py-2 text-[12px] text-text-secondary hover:border-primary hover:text-primary">
                        <Upload className="h-4 w-4" />
                        <span className="truncate">{proofName || 'Upload completion photo'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleProofFileSelect}
                          className="hidden"
                        />
                      </label>
                      <div className="flex gap-2">
                        <Button variant="primary" className="flex-1" onClick={handleCompleteWork}>
                          Submit completed
                        </Button>
                        <Button variant="ghost" onClick={() => setCompleteOpen(false)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}

                  {cannotOpen && assignedWorker && (
                    <div className="space-y-2">
                      <div className="text-[12px] font-semibold text-danger">
                        Escalate: cannot complete
                      </div>
                      <Textarea
                        rows={2}
                        value={cannotReason}
                        onChange={(e) => setCannotReason(e.target.value)}
                        placeholder="Explain what is blocking completion..."
                      />
                      <div className="flex gap-2">
                        <Button
                          variant="danger"
                          className="flex-1"
                          disabled={!cannotReason.trim()}
                          onClick={() => {
                            reportCannotComplete(selectedReport.id, cannotReason);
                            setCannotReason('');
                            setCannotOpen(false);
                          }}
                        >
                          Escalate to officer
                        </Button>
                        <Button variant="ghost" onClick={() => setCannotOpen(false)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}

                  {reopenOpen && role === 'citizen' && (
                    <div className="space-y-2">
                      <div className="text-[12px] font-semibold text-text">Reopen closed case</div>
                      <Input
                        value={reopenReason}
                        onChange={(e) => setReopenReason(e.target.value)}
                        placeholder="Tell us why the issue returned..."
                      />
                      <div className="flex gap-2">
                        <Button
                          variant="primary"
                          className="flex-1"
                          onClick={() => {
                            updateReportStatus(
                              selectedReport.id,
                              'reopened',
                              reopenReason.trim() || 'Resident reports issue has returned.'
                            );
                            setReopenReason('');
                            setReopenOpen(false);
                          }}
                        >
                          Confirm reopen
                        </Button>
                        <Button variant="ghost" onClick={() => setReopenOpen(false)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* Location */}
              <section className="py-3">
                <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                  Location
                </h3>
                <dl>
                  <MetaRow label="Place">
                    <span className="font-medium">{selectedReport.landmark}</span>
                  </MetaRow>
                  <MetaRow label="Ward">{selectedReport.ward}</MetaRow>
                  <MetaRow label="Coordinates">
                    <span className="tabular-nums text-text-secondary">
                      {selectedReport.coordinates[0].toFixed(5)}°N,{' '}
                      {selectedReport.coordinates[1].toFixed(5)}°E
                    </span>
                  </MetaRow>
                  {selectedParcel && (
                    <MetaRow label="Land parcel">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedParcelId(selectedParcel.id);
                          setSelectedReportId(null);
                          setSelectedInspectionId(null);
                        }}
                        className="font-medium text-[#3f6212] hover:underline"
                      >
                        {selectedParcel.surveyNo}
                      </button>
                    </MetaRow>
                  )}
                  {role !== 'citizen' && (selectedReport.segmentId || selectedReport.drainId) && (
                    <MetaRow label="Asset ID">
                      <span className="tabular-nums text-text-secondary">
                        {[selectedReport.segmentId, selectedReport.drainId].filter(Boolean).join(' · ')}
                      </span>
                    </MetaRow>
                  )}
                </dl>
              </section>

              {/* Assignment / Ownership */}
              <section className="py-3">
                <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                  {role === 'citizen' ? 'Status & details' : 'Assignment'}
                </h3>
                <dl>
                  <MetaRow label="Category">{selectedReport.category}</MetaRow>
                  {role !== 'citizen' && (
                    <MetaRow label="Assigned to">
                      <span>{selectedReport.assignedTo || 'Unassigned'}</span>
                      {selectedReport.dueDate && (
                        <span className="ml-1.5 text-[11px] text-text-muted tabular-nums">
                          (Due {formatShortDate(selectedReport.dueDate)})
                        </span>
                      )}
                    </MetaRow>
                  )}
                  <MetaRow label="Reported">
                    <span className="tabular-nums">{formatDateTime(selectedReport.reportedAt)}</span>
                    {role !== 'citizen' && (
                      <span
                        className={`ml-1.5 text-[11px] font-medium ${
                          getSlaState(selectedReport).breached ? 'text-danger' : 'text-primary'
                        }`}
                      >
                        · {getSlaState(selectedReport).label}
                      </span>
                    )}
                  </MetaRow>
                  <MetaRow label="Last updated">
                    <span className="tabular-nums">{formatDateTime(selectedReport.updatedAt)}</span>
                  </MetaRow>
                  {role !== 'citizen' && priority && (
                    <MetaRow label="Priority score">
                      <span className="tabular-nums font-medium">{priority.score}/100</span>
                      <span className="text-text-secondary">
                        {' '}· {priority.reasons.join(' · ')}
                      </span>
                    </MetaRow>
                  )}
                  {role !== 'citizen' && (
                    <MetaRow label="Source">
                      {CHANNEL_LABELS[selectedReport.channel]} · {selectedReport.reportedBy}
                    </MetaRow>
                  )}
                </dl>

                {/* Officer inline triage controls */}
                {role === 'officer' && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-text-muted">Department</label>
                      <Select
                        value={selectedReport.department}
                        onChange={(e) =>
                          updateReportMeta(selectedReport.id, {
                            department: e.target.value as Department,
                          })
                        }
                      >
                        <option value="sanitation">Sanitation</option>
                        <option value="drainage">Drainage</option>
                        <option value="traffic">Traffic</option>
                        <option value="revenue">Revenue</option>
                      </Select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-text-muted">Severity</label>
                      <Select
                        value={selectedReport.severity}
                        onChange={(e) =>
                          updateReportMeta(selectedReport.id, {
                            severity: e.target.value as Severity,
                          })
                        }
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                        <option value="critical">Critical</option>
                      </Select>
                    </div>
                  </div>
                )}

                {/* Phase 4: Officer AI Decision Support (advisory only — never alters score or status) */}
                {role === 'officer' && (
                  <div className="mt-3 space-y-2 border-t border-border pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={caseAiBusy}
                        onClick={async () => {
                          if (caseAiBusy) return;
                          setCaseAiError('');
                          setCaseAiBusy(true);
                          const res = await analyzeCaseForOfficer({
                            caseId: selectedReport.id,
                            title: selectedReport.title,
                            description: selectedReport.description,
                            department: selectedReport.department,
                            category: selectedReport.category,
                            severity: selectedReport.severity,
                            landmark: selectedReport.landmark,
                            ward: selectedReport.ward,
                            status: selectedReport.status,
                            priorityScore: priority?.score,
                            priorityReasons: priority?.reasons,
                            nearbyCount: nearbyIncidents.length,
                            imageDataUrl: selectedReport.evidencePhotos?.[0]?.dataUrl,
                          });
                          setCaseAiBusy(false);
                          if (!res.ok) setCaseAiError(res.message);
                          else setCaseAiData(res.data);
                        }}
                      >
                        {caseAiBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5 text-[#c23b22]" />
                        )}
                        <span>{caseAiBusy ? 'Analyzing…' : 'Analyze case'}</span>
                      </Button>
                      <span className="text-[11px] text-text-muted">Advisory only</span>
                    </div>

                    {caseAiError && (
                      <p role="alert" className="text-[12px] text-danger">
                        {caseAiError}
                      </p>
                    )}

                    {caseAiData && (
                      <div className="space-y-2 rounded-[6px] border border-border bg-surface-muted p-3 text-[12px] text-text-secondary">
                        <p className="text-text">{caseAiData.summary}</p>
                        {caseAiData.safetyConcerns.length > 0 && (
                          <div>
                            <div className="font-medium text-text">Safety concerns</div>
                            <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                              {caseAiData.safetyConcerns.map((item) => (
                                <li key={item}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {caseAiData.possibleRootCauses.length > 0 && (
                          <div>
                            <div className="font-medium text-text">Possible causes</div>
                            <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                              {caseAiData.possibleRootCauses.map((item) => (
                                <li key={item}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {caseAiData.inspectionChecklist.length > 0 && (
                          <div>
                            <div className="font-medium text-text">Inspection checklist</div>
                            <ul className="mt-0.5 list-disc space-y-0.5 pl-4">
                              {caseAiData.inspectionChecklist.map((item) => (
                                <li key={item}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {caseAiData.suggestedCorrectiveAction && (
                          <div>
                            <span className="font-medium text-text">Short-term action: </span>
                            {caseAiData.suggestedCorrectiveAction}
                          </div>
                        )}
                        {caseAiData.possiblePermanentSolution && (
                          <div>
                            <span className="font-medium text-text">Permanent fix: </span>
                            {caseAiData.possiblePermanentSolution}
                          </div>
                        )}
                        {caseAiData.departmentCoordination.length > 0 && (
                          <div>
                            <span className="font-medium text-text">Coordinate with: </span>
                            {caseAiData.departmentCoordination.join(', ')}
                          </div>
                        )}
                        {caseAiData.priorityExplanation && (
                          <div className="border-t border-border pt-1.5 text-[11.5px] text-text-muted">
                            {caseAiData.priorityExplanation}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Worker / Citizen progress note input */}
                {((assignedWorker && !isClosed) ||
                  (role === 'citizen' && isOwnCitizenReport && !isClosed)) && (
                  <div className="mt-3 flex gap-1.5">
                    <Input
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder={
                        role === 'field_worker'
                          ? 'Add progress note...'
                          : 'Add more information...'
                      }
                    />
                    <Button
                      variant="secondary"
                      onClick={() => {
                        if (!noteText.trim()) return;
                        addReportNote(
                          selectedReport.id,
                          noteText,
                          role === 'citizen' ? 'Additional information added' : undefined
                        );
                        setNoteText('');
                      }}
                    >
                      Send
                    </Button>
                  </div>
                )}

                {/* Citizen Rating after Verified & Closed */}
                {role === 'citizen' &&
                  isOwnCitizenReport &&
                  selectedReport.status === 'verified_closed' && (
                    <div className="mt-3 border-t border-border pt-3">
                      {selectedReport.citizenRating ? (
                        <div className="text-[12px]">
                          <div className="font-medium text-primary">
                            Your rating: {selectedReport.citizenRating.stars}/5 stars
                          </div>
                          {selectedReport.citizenRating.comment && (
                            <p className="mt-0.5 text-text-secondary">
                              “{selectedReport.citizenRating.comment}”
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div className="text-[12px] font-medium text-text">
                            Rate this resolution
                          </div>
                          <div className="flex gap-1">
                            {[1, 2, 3, 4, 5].map((st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() => setRatingStars(st)}
                                className={`inline-flex h-8 w-8 items-center justify-center rounded-[4px] border ${
                                  st <= ratingStars
                                    ? 'border-[#d97706] bg-[#fcf5e8] text-[#d97706]'
                                    : 'border-border bg-surface text-text-muted'
                                }`}
                                aria-label={`Rate ${st} stars`}
                              >
                                <Star className="h-4 w-4 fill-current" />
                              </button>
                            ))}
                          </div>
                          <Input
                            value={ratingComment}
                            onChange={(e) => setRatingComment(e.target.value)}
                            placeholder="Optional comment..."
                          />
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              rateResolution(selectedReport.id, ratingStars, ratingComment);
                              setRatingComment('');
                            }}
                          >
                            Submit rating
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
              </section>

              {/* Evidence */}
              <section className="py-3">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                    Evidence ({selectedReport.evidencePhotos?.length || 0})
                  </h3>
                  {accountId && (
                    <label className="cursor-pointer text-[12px] font-medium text-[#c23b22] hover:underline">
                      Add photo
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleAddEvidence}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
                {selectedReport.evidencePhotos && selectedReport.evidencePhotos.length > 0 ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-3 gap-2">
                      {selectedReport.evidencePhotos.map((ph) => (
                        <button
                          key={ph.id}
                          type="button"
                          onClick={() => setLightboxUrl(ph.dataUrl)}
                          className="group relative aspect-square overflow-hidden rounded-[4px] border border-border bg-surface-muted"
                          title={`${ph.caption} (${formatShortDate(ph.takenAt)})`}
                        >
                          <img
                            src={ph.dataUrl}
                            alt={ph.caption}
                            className="h-full w-full object-cover transition-opacity group-hover:opacity-90"
                          />
                        </button>
                      ))}
                    </div>

                    {role !== 'citizen' && selectedReport.evidencePhotos.length >= 2 && (
                      <div className="space-y-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={compareBusy}
                          onClick={async () => {
                            const photos = selectedReport.evidencePhotos || [];
                            if (photos.length < 2 || compareBusy) return;
                            setCompareError('');
                            setCompareBusy(true);
                            const res = await compareBeforeAfterPhotos({
                              caseId: selectedReport.id,
                              category: selectedReport.category,
                              title: selectedReport.title,
                              beforeDataUrl: photos[0].dataUrl,
                              afterDataUrl: photos[photos.length - 1].dataUrl,
                            });
                            setCompareBusy(false);
                            if (!res.ok) setCompareError(res.message);
                            else setCompareData(res.data);
                          }}
                        >
                          {compareBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5 text-[#c23b22]" />
                          )}
                          <span>{compareBusy ? 'Comparing…' : 'Compare photos'}</span>
                        </Button>
                        {compareError && (
                          <p role="alert" className="text-[12px] text-danger">
                            {compareError}
                          </p>
                        )}
                        {compareData && (
                          <div className="space-y-1.5 rounded-[6px] border border-border bg-surface-muted p-2.5 text-[12px] text-text-secondary">
                            <div className="font-medium text-text">
                              Assessment:{' '}
                              {compareData.resolutionAssessment.replace(/_/g, ' ')}
                            </div>
                            <p>{compareData.comparisonSummary}</p>
                            {compareData.visibleUnresolvedIssues.length > 0 && (
                              <ul className="list-disc space-y-0.5 pl-4 text-text">
                                {compareData.visibleUnresolvedIssues.map((it) => (
                                  <li key={it}>{it}</li>
                                ))}
                              </ul>
                            )}
                            {compareData.recommendFurtherReview && (
                              <p className="font-medium text-warning">
                                Officer review recommended: {compareData.reviewReason}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-[12px] text-text-muted">
                    <Camera className="h-4 w-4 opacity-60" />
                    <span>No photographs attached.</span>
                  </div>
                )}
              </section>

              {/* Nearby incidents */}
              {nearbyIncidents.length > 0 && (
                <section className="py-3">
                  <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                    Nearby ({state.settings.nearbyIssueRadiusMeters || 350} m)
                  </h3>
                  <div className="divide-y divide-border/70">
                    {nearbyIncidents.map(({ report: nr, distanceMeters }) => (
                      <button
                        key={nr.id}
                        type="button"
                        onClick={() => selectReportAndFly(nr)}
                        className="flex w-full items-center justify-between gap-2 py-2 text-left transition-colors hover:bg-surface-muted/70"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-[12px] font-medium text-text">
                            {nr.title}
                          </div>
                          <div className="text-[11px] text-text-muted">
                            {nr.id} · {nr.landmark}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1 text-[11px] font-medium text-primary tabular-nums">
                          {formatDistance(distanceMeters)}
                          <ChevronRight className="h-3.5 w-3.5 text-text-muted" />
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Activity Timeline */}
              <section className="pt-3 pb-1">
                <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                  Activity
                </h3>
                {(selectedReport.activityLog || []).length === 0 ? (
                  <p className="text-[12px] text-text-muted">No activity recorded yet.</p>
                ) : (
                  <ol className="space-y-2.5 border-l border-border pl-3.5">
                    {(selectedReport.activityLog || []).map((entry) => (
                      <li key={entry.id} className="relative">
                        <span
                          className="absolute -left-[18px] top-1.5 h-2 w-2 rounded-full border border-surface bg-primary"
                          aria-hidden="true"
                        />
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-[12px] font-medium text-text">{entry.action}</span>
                          <span className="shrink-0 text-[10px] text-text-muted tabular-nums">
                            {formatDateTime(entry.timestamp)}
                          </span>
                        </div>
                        <div className="text-[11px] text-text-muted">
                          {entry.actor}
                          {role !== 'citizen' && entry.actorRole
                            ? ` · ${entry.actorRole.replace('_', ' ')}`
                            : ''}
                        </div>
                        {entry.note && (
                          <p className="mt-0.5 text-[11px] text-text-secondary">{entry.note}</p>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </div>
          ) : selectedInspection ? (
            <div className="divide-y divide-border">
              <section className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-text-muted tabular-nums">
                    {selectedInspection.id}
                  </span>
                  <InspectionStatusBadge status={selectedInspection.status} />
                </div>
                <h2 className="mt-1 text-[15px] font-semibold text-text">
                  {selectedInspection.title}
                </h2>
                <div className="mt-1.5">
                  <DeptBadge department={selectedInspection.department} compact />
                </div>
              </section>

              <section className="py-3">
                <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                  Checklist
                </h3>
                <div className="space-y-2">
                  {selectedInspection.checklist.map((item) => (
                    <label key={item.id} className="flex cursor-pointer items-start gap-2 text-[12px]">
                      <input
                        type="checkbox"
                        checked={item.checked}
                        disabled={role === 'citizen'}
                        onChange={() => toggleInspectionCheck(selectedInspection.id, item.id)}
                        className="mt-0.5 h-4 w-4 accent-[#111214]"
                      />
                      <span className={item.checked ? 'line-through text-text-muted' : 'text-text'}>
                        {item.label}
                      </span>
                    </label>
                  ))}
                </div>
              </section>

              {role !== 'citizen' && (
                <section className="space-y-2 pt-3">
                  <Textarea
                    rows={2}
                    value={inspectionFindingsDraft}
                    onChange={(e) => setInspectionFindingsDraft(e.target.value)}
                    placeholder="Site findings..."
                  />
                  <div className="flex gap-2">
                    <Button
                      variant="primary"
                      className="flex-1"
                      onClick={() =>
                        updateInspectionStatus(
                          selectedInspection.id,
                          'completed',
                          inspectionFindingsDraft
                        )
                      }
                    >
                      Mark completed
                    </Button>
                    <Button variant="secondary" onClick={() => setActiveSection('inspections')}>
                      All
                    </Button>
                  </div>
                </section>
              )}
            </div>
          ) : activeParcel ? (
            <div className="divide-y divide-border">
              <section className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#3f6212] tabular-nums">
                    <Landmark className="h-3.5 w-3.5" />
                    {activeParcel.id}
                  </span>
                  <LandStatusBadge status={activeParcel.status} />
                </div>
                <h2 className="mt-1 text-[15px] font-semibold text-text">{activeParcel.name}</h2>
                <div className="mt-1 text-[12px] text-text-secondary">
                  {activeParcel.surveyNo} · {formatArea(activeParcel.areaSqm)} · Demo boundary
                </div>
              </section>

              <section className="py-3">
                <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                  Observation
                </h3>
                <p className="text-[13px] leading-relaxed text-text-secondary">
                  {activeParcel.currentObservation}
                </p>
              </section>

              {role === 'officer' && (
                <section className="space-y-2 py-3">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                    Update boundary record
                  </h3>
                  <Select
                    value={parcelStatusDraft}
                    onChange={(e) => setParcelStatusDraft(e.target.value as LandStatus)}
                  >
                    <option value="clear">Verified</option>
                    <option value="under_verification">Verification Due</option>
                    <option value="flagged">Encroachment Suspected</option>
                    <option value="encroached">Encroachment Confirmed</option>
                    <option value="disputed">Disputed</option>
                  </Select>
                  <Textarea
                    rows={2}
                    value={parcelObsDraft}
                    onChange={(e) => setParcelObsDraft(e.target.value)}
                  />
                  <Button
                    variant="primary"
                    className="w-full"
                    onClick={() =>
                      updateParcelStatus(activeParcel.id, parcelStatusDraft, parcelObsDraft)
                    }
                  >
                    Save boundary record
                  </Button>
                </section>
              )}

              <section className="pt-3">
                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={() => {
                    openNewReport({
                      coords: activeParcel.center,
                      department: 'revenue',
                      channel: role === 'field_worker' ? 'field_log' : 'citizen_app',
                    });
                    pushToast(`Pre-filled Revenue report for ${activeParcel.surveyNo}`, 'info');
                  }}
                >
                  <MapPin className="h-4 w-4" />
                  Log report on {activeParcel.surveyNo}
                </Button>
              </section>
            </div>
          ) : (
            <EmptyState
              icon={<MapPin className="h-6 w-6" />}
              title="No feature selected"
              description="Click a marker, land boundary, or list item to inspect its details and next steps."
            />
          )}
        </div>

        {/* Sticky Primary Next Action Footer */}
        {stickyAction && (
          <div className="shrink-0 border-t border-border bg-surface px-4 py-2.5">
            {stickyAction}
          </div>
        )}
      </aside>

      <Modal
        open={Boolean(lightboxUrl)}
        onClose={() => setLightboxUrl(null)}
        title="Evidence photograph"
        maxWidthClass="max-w-2xl"
      >
        {lightboxUrl && (
          <div className="flex items-center justify-center bg-surface-muted p-3">
            <img src={lightboxUrl} alt="Evidence photograph" className="max-h-[75vh] w-auto rounded-[4px]" />
          </div>
        )}
      </Modal>
    </>
  );
};
