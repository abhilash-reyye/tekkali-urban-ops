import { SUPPORT_ACTION, canSupport } from '../lib/support';
import { Button, Modal, Textarea } from '../components/ui';
import { buildDispatch, localDay } from '../lib/dispatch';
import { canOpen } from '../lib/access';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ActivityLogEntry,
  AppSettings,
  AssignmentStatus,
  CasePriorityLevel,
  Department,
  EvidencePhoto,
  HotspotRecord,
  HotspotTimelineEntry,
  Inspection,
  InspectionHistoryRecord,
  InspectionResult,
  INSPECTION_RESULT_LABELS,
  InspectionStatus,
  IntakeChannel,
  isReportClosed,
  LandStatus,
  LandVerificationEntry,
  LandVerificationResult,
  LAND_VERIFICATION_LABELS,
  LatLng,
  LayerVisibility,
  NavSection,
  OverlapCluster,
  RecurringHotspot,
  ReportStatus,
  Severity,
  STATUS_LABELS,
  UrbanOpsState,
  UrbanReport,
  UserRole,
  WorkAssignment,
} from '../types/domain';
import { localOpsRepository, loadPreferences, savePreferences, readReceiptIds } from '../lib/repository';
import { useAuth } from './AuthContext';
import {
  fetchRemoteOpsSnapshot,
  insertRemoteReport,
  recordSupport,
  saveReportDetails,
  insertRemoteWorkOrder,
  saveOrderProgress,
  scheduleVisit,
  saveVisit,
  subscribeToOpsChanges,
  updateRemoteLandParcel,
  updateRemoteReportStatus,
  updateRemoteWorkerAvailability,
  upsertRemoteSetting,
} from '../lib/supabaseRepository';
import {
  classifyInspectionLocation,
  computeRecurringHotspots,
  detectOverlapClusters,
  findContainingParcel,
  findNearestLandParcel,
  findNearestRoadSegment,
  haversineMeters,
} from '../lib/geo';

export interface NewReportInput {
  title: string;
  description: string;
  department: Department;
  category: string;
  severity: Severity;
  channel: IntakeChannel;
  ward: string;
  landmark: string;
  coordinates: LatLng;
  reportedBy: string;
  reporterPhone?: string;
  evidenceNote?: string;
  evidencePhotos?: Omit<EvidencePhoto, 'id'>[];
  ownerKey?: string;
}

export interface NewInspectionInput {
  title: string;
  department: Department;
  ward: string;
  locationLabel: string;
  coordinates: LatLng;
  inspector: string;
  scheduledDate: string;
  linkedReportId?: string;
  segmentId?: string;
  parcelId?: string;
  checklistLabels: string[];
}

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'info' | 'warn';
}

interface OpsContextValue {
  dispatch: ReturnType<typeof buildDispatch>;
  loadingReports: boolean;
  syncFailed: boolean;
  state: UrbanOpsState;
  role: UserRole;
  accountId?: string;
  actorName: string;
  activeSection: NavSection;
  setActiveSection: (section: NavSection) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  layers: LayerVisibility;
  setLayers: React.Dispatch<React.SetStateAction<LayerVisibility>>;
  toggleLayer: (key: keyof LayerVisibility) => void;
  selectedReportId: string | null;
  setSelectedReportId: (id: string | null) => void;
  selectedParcelId: string | null;
  setSelectedParcelId: (id: string | null) => void;
  selectedInspectionId: string | null;
  setSelectedInspectionId: (id: string | null) => void;
  selectedHotspotId: string | null;
  setSelectedHotspotId: (id: string | null) => void;
  acceptHotspotRecommendation: (hotspotId: string, recommendation: string) => void;
  createPermanentActionTask: (input: {
    hotspotId: string;
    department: Department;
    worker: string;
    targetDate: string;
    priority: Severity;
    notes: string;
  }) => WorkAssignment | null;
  markPermanentFixCompleted: (hotspotId: string, note?: string) => void;
  resolveHotspot: (hotspotId: string, note?: string) => void;
  dismissHotspot: (hotspotId: string, reason: string) => void;
  mapFocusTarget: { coords: LatLng; zoom?: number; label?: string; token: number } | null;
  focusMapOn: (coords: LatLng, zoom?: number, label?: string) => void;
  isNewReportOpen: boolean;
  newReportPreset: { coords?: LatLng; department?: Department; channel?: IntakeChannel } | null;
  openNewReport: (preset?: { coords?: LatLng; department?: Department; channel?: IntakeChannel }) => void;
  closeNewReport: () => void;
  mapPickMode: boolean;
  setMapPickMode: (active: boolean) => void;
  overlaps: OverlapCluster[];
  hotspots: RecurringHotspot[];
  unreadCount: number;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (text: string, tone?: 'success' | 'info' | 'warn') => void;
  // Lifecycle Actions
  createReport: (input: NewReportInput) => Promise<UrbanReport>;
  updateReportStatus: (
    reportId: string,
    status: ReportStatus,
    note?: string,
    proofName?: string,
    proofDataUrl?: string
  ) => void;
  updateReportMeta: (
    reportId: string,
    patch: { department?: Department; severity?: Severity; priorityOverride?: CasePriorityLevel }
  ) => void;
  assignReport: (
    reportId: string,
    staffId: string,
    teamName: string,
    dueDate: string,
    dependency?: string,
    priorityOverride?: CasePriorityLevel
  ) => void;
  addReportNote: (reportId: string, text: string, actionLabel?: string) => void;
  reportCannotComplete: (reportId: string, reason: string) => void;
  rateResolution: (reportId: string, stars: number, comment?: string) => void;
  addReportEvidencePhoto: (reportId: string, photo: Omit<EvidencePhoto, 'id'>) => void;
  upvoteReport: (reportId: string) => Promise<boolean>;
  supportPending: ReadonlySet<string>;
  snoozedNearbyIds: string[];
  snoozeNearbyLocation: (locationId: string, reason: 'not_safe' | 'remind_later') => void;
  activeInspectLocationId: string | null;
  setActiveInspectLocationId: (id: string | null) => void;
  scheduleLocationInspection: (input: {
    locationId: string;
    worker: string;
    scheduledDate: string;
    priority: Severity;
    instructions: string;
  }) => Promise<Inspection | null>;
  updateLocationFrequency: (locationId: string, frequencyDays: number) => void;
  completeFieldInspection: (input: {
    locationId: string;
    inspectionId?: string;
    result: InspectionResult;
    notes: string;
    evidencePhoto?: { fileName: string; dataUrl: string };
    locationConfirmed: boolean;
  }) => Promise<{ createdReportId?: string } | null>;
  createInspection: (input: NewInspectionInput) => Inspection;
  toggleInspectionCheck: (inspectionId: string, checkId: string) => void;
  updateInspectionStatus: (inspectionId: string, status: InspectionStatus, findings?: string) => void;
  updateAssignmentStatus: (
    assignmentId: string,
    status: AssignmentStatus,
    opts?: { blockedReason?: string; notes?: string; proofPhotoName?: string; proofPhotoDataUrl?: string }
  ) => void;
  updateParcelStatus: (parcelId: string, status: LandStatus, observation: string) => void;
  scheduleLandVerification: (input: {
    parcelId: string;
    worker: string;
    dueDate: string;
    instructions: string;
  }) => void;
  recordLandVerification: (input: {
    parcelId: string;
    result: LandVerificationResult;
    notes: string;
    evidencePhoto?: { fileName: string; dataUrl: string };
  }) => { createdReportId?: string };
  setWorkerAvailability: (staffId: string, availability: 'available' | 'busy' | 'off_duty') => void;
  setHeavyRainMode: (enabled: boolean, sourceLabel?: string) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  resetDemoData: () => void;
  importStateJson: (raw: string) => void;
  exportStateJson: () => string;
}

const OpsContext = createContext<OpsContextValue | null>(null);

const SLA_BY_SEVERITY: Record<Severity, number> = {
  critical: 12,
  high: 24,
  medium: 48,
  low: 72,
};

function sectionFromUrl(): NavSection {
  const section = new URLSearchParams(window.location.search).get('section');
  switch (section) {
    case 'reports': case 'assignments': case 'inspections': case 'land':
    case 'recurring': case 'analytics': case 'settings': return section;
    default: return 'map';
  }
}

export const OpsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { mode, profile, checkingConnection } = useAuth();
  const [syncFailed, setSyncFailed] = useState(false);
  const [snapshotPending, setSnapshotPending] = useState(true);
  const loadingReports = checkingConnection || (mode === 'connected' && snapshotPending);
  const preferencesKey = profile?.id || 'guest';
  const [state, setState] = useState<UrbanOpsState>(() => {
    const base = localOpsRepository.load();
    return mode === 'connected' ? {
      ...base, settings: loadPreferences(preferencesKey, base.settings),
      reports: [], assignments: [], inspections: [], inspectionLocations: [], landParcels: [],
      notifications: [], staff: [], hotspotRecords: {},
    } : base;
  });
  const accountId = mode === 'connected' ? profile?.id : undefined;
  const actorName = profile?.full_name || 'Guest';
  const role: UserRole = accountId && profile ? profile.role : 'citizen';
  const [requestedSection, requestSection] = useState<NavSection>(sectionFromUrl);
  useEffect(() => {
    const restore = () => requestSection(sectionFromUrl());
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  const setActiveSection = useCallback((section: NavSection) => {
    if (section !== sectionFromUrl()) {
      const url = new URL(window.location.href);
      if (section === 'map') url.searchParams.delete('section');
      else url.searchParams.set('section', section);
      window.history.pushState(null, '', url);
    }
    requestSection(section);
  }, []);
  const activeSection = canOpen(requestedSection, role, !!accountId) ? requestedSection : 'map';
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [layers, setLayers] = useState<LayerVisibility>(() => ({
    sanitation: true,
    drainage: true,
    traffic: true,
    revenue: true,
    landParcels: true,
    overdueInspections: false,
    recurringHotspots: false,
    roadSegments: false,
    drainLines: false,
    overlaps: false,
  }));
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [selectedParcelId, setSelectedParcelId] = useState<string | null>(null);
  const [selectedInspectionId, setSelectedInspectionId] = useState<string | null>(null);
  const [selectedHotspotId, setSelectedHotspotId] = useState<string | null>(null);
  const [mapFocusTarget, setMapFocusTarget] = useState<{
    coords: LatLng;
    zoom?: number;
    label?: string;
    token: number;
  } | null>(null);
  const [isNewReportOpen, setIsNewReportOpen] = useState(false);
  const [newReportPreset, setNewReportPreset] = useState<{
    coords?: LatLng;
    department?: Department;
    channel?: IntakeChannel;
  } | null>(null);
  const [mapPickMode, setMapPickMode] = useState(false);
  const [snoozedNearbyIds, setSnoozedNearbyIds] = useState<string[]>([]);
  const [activeInspectLocationId, setActiveInspectLocationId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    if (mode === 'demo') {
      localOpsRepository.save(state);
    }
  }, [mode, state]);

  // Connected Mode: hydrate from Supabase (RLS enforced!) and subscribe to Realtime changes
  useEffect(() => {
    if (mode !== 'connected') return;
    let active = true;
    let revision = 0;

    const refresh = async () => {
      const current = ++revision;
      try {
        const snap = await fetchRemoteOpsSnapshot(accountId);
        if (!active || current !== revision || !snap) return;
        const receipts = readReceiptIds(preferencesKey);
        setSyncFailed(false);
        setState((prev) => ({
          ...prev,
          reports: snap.reports.filter(r => role === 'officer' || (r.isDemonstration && r.isPublic) || (!!accountId && r.ownerKey === accountId) ||
            (role === 'field_worker' && r.assignedWorkerId === accountId)),

          landParcels: snap.landParcels,
          inspectionLocations: snap.inspectionLocations,
          inspections: [...snap.inspections, ...prev.inspections.filter(i => !i.workerId)],
          assignments: snap.assignments.filter(a => role === 'officer' || (role === 'field_worker' && a.workerId === accountId)),
          staff: role === 'officer' ? snap.staff.filter(w => w.profileId) : snap.staff,
          notifications: snap.notifications.map(n => receipts.has(n.id) ? { ...n, read: true } : n),
          settings: { ...prev.settings, ...snap.settingsPatch },
          lastUpdated: new Date().toISOString(),
        }));
      } catch (err) {
        if (active && current === revision) setSyncFailed(true);
        console.warn('Supabase sync failed; keeping current view.', err);
      } finally {
        if (active && current === revision) setSnapshotPending(false);
      }
    };

    refresh();
    const unsub = subscribeToOpsChanges(() => {
      void refresh();
    });

    return () => {
      active = false;
      unsub();
    };
  }, [mode, profile?.id]);

  const pushToast = useCallback((text: string, tone: 'success' | 'info' | 'warn' = 'info') => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toggleLayer = useCallback((key: keyof LayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const focusMapOn = useCallback((coords: LatLng, zoom = 17, label?: string) => {
    setMapFocusTarget({ coords, zoom, label, token: Date.now() });
    setActiveSection('map');
  }, []);

  const openNewReport = useCallback(
    (preset?: { coords?: LatLng; department?: Department; channel?: IntakeChannel }) => {
      if (!accountId) {
        window.location.assign('/login?next=report');
        return;
      }
      setNewReportPreset(preset || null);
      setIsNewReportOpen(true);
      setMapPickMode(false);
    },
    [accountId]
  );

  useEffect(() => {
    const url = new URL(window.location.href);
    if (!accountId || url.searchParams.get('report') !== '1') return;
    url.searchParams.delete('report');
    window.history.replaceState(null, '', url);
    openNewReport();
  }, [accountId, openNewReport]);

  const closeNewReport = useCallback(() => {
    setIsNewReportOpen(false);
    setNewReportPreset(null);
  }, []);

  const overlaps = useMemo(
    () => detectOverlapClusters(state.reports, state.settings.overlapRadiusMeters),
    [state.reports, state.settings.overlapRadiusMeters]
  );

  const hotspots = useMemo(
    () =>
      computeRecurringHotspots(
        state.reports,
        state.hotspotRecords,
        100,
        state.settings.recurringHotspotThreshold || 3
      ),
    [state.hotspotRecords, state.reports, state.settings.recurringHotspotThreshold]
  );

  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const dispatch = useMemo(() => buildDispatch(state, new Set(hotspots.flatMap(h => h.linkedCaseIds)), clock),
    [state, hotspots, clock]);

  const unreadCount = useMemo(
    () =>
      state.notifications.filter(
        (n) => !n.read && (!n.targetRole || n.targetRole === 'all' || n.targetRole === role)
      ).length,
    [role, state.notifications]
  );

  const createReport = useCallback(
    async (input: NewReportInput): Promise<UrbanReport> => {
      if (!accountId) throw new Error('Log in to submit a report.');
      const now = new Date().toISOString();
      const id = 'TKL-' + now.slice(0, 4) + '-' + crypto.randomUUID().slice(0, 8).toUpperCase();
      const channel = role === 'citizen' ? 'citizen_app' : role === 'field_worker' ? 'field_log' : input.channel;
      const nearestSeg = findNearestRoadSegment(input.coordinates, state.roadSegments);
      const segmentId = nearestSeg && nearestSeg.distance <= 140 ? nearestSeg.segment.id : undefined;
      const containingParcel = findContainingParcel(input.coordinates, state.landParcels);
      const nearestParcelMatch =
        !containingParcel && input.department === 'revenue'
          ? findNearestLandParcel(input.coordinates, state.landParcels, 180)
          : null;
      const parcel = containingParcel || nearestParcelMatch?.parcel || null;
      const ownerKey = accountId;
      const newReport: UrbanReport = {
        id,
        title: input.title.trim(),
        description: input.description.trim(),
        department: input.department,
        category: input.category,
        severity: input.severity,
        status: channel === 'field_log' ? 'under_review' : 'reported',
        channel,
        ward: input.ward,
        landmark: input.landmark.trim() || (segmentId ? nearestSeg!.segment.name : 'Tekkali Town'),
        segmentId,
        parcelId: parcel?.id,
        coordinates: input.coordinates,
        reportedBy: role === 'officer' ? input.reportedBy.trim() || actorName : actorName,
        reporterPhone: input.reporterPhone?.trim() || undefined,
        ownerKey,
        reportedAt: now,
        updatedAt: now,
        slaHours: SLA_BY_SEVERITY[input.severity],
        evidenceNote: input.evidenceNote?.trim() || undefined,
        evidencePhotos: (input.evidencePhotos || []).map((p, idx) => ({
          ...p,
          id: `ph-${Date.now()}-${idx}`,
        })),
        activityLog: [
          {
            id: `act-${Date.now()}`,
            timestamp: now,
            actor: actorName,
            actorRole: role,
            action: 'Case Reported',
            note: `Logged via ${channel.replace('_', ' ')}${segmentId ? ` · Linked ${segmentId}` : ''}${
              parcel ? ` · Inside ${parcel.surveyNo}` : ''
            }`,
          },
        ],
        isPublic: true,
        upvotes: 1,
      };

      await insertRemoteReport({ report: newReport, userId: accountId, actorRole: role, isDemo: false });
      setState((prev) => {
        const nextReports = [newReport, ...prev.reports.filter(r => r.id !== id)];
        const prevHotspots = computeRecurringHotspots(prev.reports, prev.hotspotRecords, 100);
        const nextHotspots = computeRecurringHotspots(nextReports, prev.hotspotRecords, 100);
        const prevIds = new Set(prevHotspots.map((h) => h.id));

        const nextNotifs = [
          {
            id: `N-${Date.now()}`,
            title: `New ${input.department.toUpperCase()} Report: ${id}`,
            message: `${newReport.title} — ${newReport.landmark}${segmentId ? ` (${segmentId})` : ''}`,
            department: input.department,
            severity: input.severity,
            createdAt: now,
            read: false,
            targetRole: 'officer' as const,
            linkSection: 'reports' as NavSection,
            linkId: id,
          },
          ...prev.notifications,
        ];

        const nextHotspotRecords: Record<string, HotspotRecord> = { ...prev.hotspotRecords };

        // 1. Check if a new hotspot was just formed
        for (const hs of nextHotspots) {
          if (!prevIds.has(hs.id)) {
            nextNotifs.unshift({
              id: `N-HS-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              title: `Recurring Hotspot Detected: ${hs.id}`,
              message: `${hs.category} at ${hs.locationLabel} (${hs.reports.length} reports within 100 m). Permanent fix recommended.`,
              department: hs.department,
              severity: 'high',
              createdAt: now,
              read: false,
              targetRole: 'officer',
              linkSection: 'recurring',
              linkId: hs.id,
            });
          }
        }

        // 2. Check follow-up monitoring: if same category reported within 100m of a 'monitoring' hotspot -> AUTO-REOPEN!
        for (const hs of prevHotspots) {
          const rec = nextHotspotRecords[hs.id];
          const isMonitoring = (rec?.status || hs.status) === 'monitoring';
          const withinFollowUp =
            !rec?.followUpUntil || new Date(now).getTime() <= new Date(rec.followUpUntil).getTime();
          if (
            isMonitoring &&
            withinFollowUp &&
            hs.category === newReport.category &&
            haversineMeters(hs.coordinates, newReport.coordinates) <= 100
          ) {
            const failEntry: HotspotTimelineEntry = {
              id: `ht-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              timestamp: now,
              actor: newReport.reportedBy,
              actorRole: role,
              action: 'Permanent fix did not hold',
              note: `New report ${id} (${newReport.category}) submitted within 100 m during 30-day follow-up window.`,
            };
            nextHotspotRecords[hs.id] = {
              ...(rec || { hotspotId: hs.id, followUpDays: 30, timeline: hs.timeline }),
              status: 'reopened',
              timeline: [failEntry, ...(rec?.timeline || hs.timeline)],
            };
            nextNotifs.unshift({
              id: `N-FAIL-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              title: `Permanent Fix Did Not Hold: ${hs.id}`,
              message: `New report ${id} appeared within 100 m of ${hs.locationLabel} during follow-up. Hotspot reopened automatically.`,
              department: hs.department,
              severity: 'critical',
              createdAt: now,
              read: false,
              targetRole: 'officer',
              linkSection: 'recurring',
              linkId: hs.id,
            });
          }
        }

        return {
          ...prev,
          reports: nextReports,
          hotspotRecords: nextHotspotRecords,
          notifications: nextNotifs,
          lastUpdated: now,
        };
      });

      setSelectedReportId(id);
      setSelectedParcelId(null);
      setSelectedInspectionId(null);
      setLayers((prev) => ({ ...prev, [input.department]: true }));
      pushToast(`Submitted ${id}${segmentId ? ` → ${segmentId}` : ''}`, 'success');
      return newReport;
    },
    [mode, profile?.id, pushToast, role, state.landParcels, state.reports, state.roadSegments]
  );

  const updateReportStatus = useCallback(
    async (
      reportId: string,
      status: ReportStatus,
      note?: string,
      proofName?: string,
      proofDataUrl?: string
    ) => {
      const report = state.reports.find(r => r.id === reportId);
      if (!accountId || !report) return;
      if (role === 'citizen' && (report.ownerKey !== accountId || report.status !== 'verified_closed' || status !== 'reopened')) return;
      if (role === 'field_worker' && (report.assignedWorkerId !== accountId || !['in_progress', 'work_completed'].includes(status))) return;
      const now = new Date().toISOString();
      const actor = actorName;
      const label = STATUS_LABELS[status];
      try {
        await updateRemoteReportStatus({caseId: reportId, status, oldStatus: report.status, note, actorId: accountId, actorRole: role});
        const order = state.assignments.find(a => a.reportId === reportId && a.status !== 'completed');
        if (order && ['in_progress','work_completed','verified_closed'].includes(status)) {
          await saveOrderProgress(order.id, status === 'in_progress' ? 'in_progress' : 'completed', note);
        }
      } catch {
        return pushToast('Could not save the case update. Refresh and try again.', 'warn');
      }
      setState((prev) => {
        const target = prev.reports.find((r) => r.id === reportId);
        const nextReports = prev.reports.map((r) => {
          if (r.id !== reportId) return r;
          const entry: ActivityLogEntry = {
            id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            timestamp: now,
            actor,
            actorRole: role,
            action: `Status → ${label}`,
            note: note || undefined,
          };
          const nextPhotos =
            proofName && proofDataUrl
              ? [
                  {
                    id: `ph-${Date.now()}`,
                    fileName: proofName,
                    caption: note || `${label} evidence photo`,
                    takenAt: now,
                    dataUrl: proofDataUrl,
                  },
                  ...(r.evidencePhotos || []),
                ]
              : r.evidencePhotos;
          return {
            ...r,
            status,
            updatedAt: now,
            rejectionReason: status === 'rejected' ? note || r.rejectionReason : r.rejectionReason,
            resolutionNote:
              status === 'work_completed' || status === 'verified_closed'
                ? note ?? r.resolutionNote
                : r.resolutionNote,
            resolutionProofName: proofName ?? r.resolutionProofName,
            resolutionProofDataUrl: proofDataUrl ?? r.resolutionProofDataUrl,
            evidencePhotos: nextPhotos,
            activityLog: [entry, ...(r.activityLog || [])],
          };
        });

        // Sync linked work assignment status cleanly
        const mappedWoStatus: AssignmentStatus | null =
          status === 'in_progress'
            ? 'in_progress'
            : status === 'work_completed' || status === 'verified_closed'
            ? 'completed'
            : null;
        const nextAssignments = mappedWoStatus
          ? prev.assignments.map((a) =>
              a.reportId === reportId
                ? {
                    ...a,
                    status: mappedWoStatus,
                    notes: note || a.notes,
                    proofPhotoName: proofName ?? a.proofPhotoName,
                    proofPhotoDataUrl: proofDataUrl ?? a.proofPhotoDataUrl,
                    completedAt: mappedWoStatus === 'completed' ? now : a.completedAt,
                  }
                : a
            )
          : prev.assignments;

        const targetRole: UserRole | 'all' =
          status === 'work_completed'
            ? 'officer'
            : status === 'verified_closed' || status === 'rejected'
            ? 'citizen'
            : status === 'reopened'
            ? 'officer'
            : status === 'assigned'
            ? 'field_worker'
            : 'all';

        return {
          ...prev,
          reports: nextReports,
          assignments: nextAssignments,
          notifications: [
            {
              id: `N-${Date.now()}`,
              title: `${reportId}: ${label}`,
              message: `${actor} updated status to ${label}${note ? ` — ${note}` : ''}`,
              department: target?.department,
              severity: target?.severity || 'low',
              createdAt: now,
              read: false,
              targetRole,
              linkSection: 'reports',
              linkId: reportId,
            },
            ...prev.notifications,
          ],
          lastUpdated: now,
        };
      });
      pushToast(`${reportId} → ${label}`, 'success');
    },
    [accountId, actorName, pushToast, role, state.reports, state.assignments]
  );

  const updateReportMeta = useCallback(
    async (
      reportId: string,
      patch: { department?: Department; severity?: Severity; priorityOverride?: CasePriorityLevel }
    ) => {
      const now = new Date().toISOString();
      const actor = actorName;
      const changes: string[] = [];
      if (patch.department) changes.push(`Dept → ${patch.department.toUpperCase()}`);
      if (patch.severity) changes.push(`Severity → ${patch.severity.toUpperCase()}`);
      if (patch.priorityOverride) changes.push(`Priority → ${patch.priorityOverride}`);
      if (changes.length === 0 || role !== 'officer') return;
      if (patch.department || patch.severity) {
        try {
          await saveReportDetails(reportId, patch);
        } catch {
          return pushToast('Case details could not be saved. Please retry.', 'warn');
        }
      }

      setState((prev) => ({
        ...prev,
        reports: prev.reports.map((r) => {
          if (r.id !== reportId) return r;
          const entry: ActivityLogEntry = {
            id: `act-${Date.now()}`,
            timestamp: now,
            actor,
            actorRole: role,
            action: 'Case Details Updated',
            note: changes.join(' · '),
          };
          return {
            ...r,
            ...patch,
            updatedAt: now,
            slaHours: patch.severity ? SLA_BY_SEVERITY[patch.severity] : r.slaHours,
            activityLog: [entry, ...(r.activityLog || [])],
          };
        }),
        lastUpdated: now,
      }));
      pushToast(`Updated ${reportId}: ${changes.join(', ')}`, 'success');
    },
    [pushToast, role]
  );

  const addReportNote = useCallback(
    (reportId: string, text: string, actionLabel?: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const now = new Date().toISOString();
      const actor = actorName;
      const action =
        actionLabel ||
        (role === 'citizen'
          ? 'Additional Information Added'
          : role === 'field_worker'
          ? 'Field Progress Note'
          : 'Officer Review Note');
      setState((prev) => {
        const target = prev.reports.find((r) => r.id === reportId);
        return {
          ...prev,
          reports: prev.reports.map((r) => {
            if (r.id !== reportId) return r;
            const entry: ActivityLogEntry = {
              id: `act-${Date.now()}`,
              timestamp: now,
              actor,
              actorRole: role,
              action,
              note: trimmed,
            };
            return {
              ...r,
              updatedAt: now,
              activityLog: [entry, ...(r.activityLog || [])],
            };
          }),
          notifications: [
            {
              id: `N-${Date.now()}`,
              title: `${action}: ${reportId}`,
              message: `${actor}: ${trimmed}`,
              department: target?.department,
              severity: target?.severity || 'low',
              createdAt: now,
              read: false,
              targetRole: role === 'citizen' ? 'officer' : role === 'field_worker' ? 'officer' : 'field_worker',
              linkSection: 'reports',
              linkId: reportId,
            },
            ...prev.notifications,
          ],
          lastUpdated: now,
        };
      });
      pushToast(`Note added to ${reportId}`, 'success');
    },
    [pushToast, role]
  );

  const reportCannotComplete = useCallback(
    (reportId: string, reason: string) => {
      const trimmed = reason.trim();
      if (!trimmed) return;
      const now = new Date().toISOString();
      const actor = actorName;
      setState((prev) => {
        const target = prev.reports.find((r) => r.id === reportId);
        return {
          ...prev,
          reports: prev.reports.map((r) => {
            if (r.id !== reportId) return r;
            const entry: ActivityLogEntry = {
              id: `act-${Date.now()}`,
              timestamp: now,
              actor,
              actorRole: role,
              action: 'Cannot Complete — Escalated',
              note: trimmed,
            };
            return {
              ...r,
              updatedAt: now,
              cannotCompleteReason: trimmed,
              activityLog: [entry, ...(r.activityLog || [])],
            };
          }),
          assignments: prev.assignments.map((a) =>
            a.reportId === reportId && a.status !== 'completed'
              ? { ...a, status: 'blocked', blockedReason: trimmed }
              : a
          ),
          notifications: [
            {
              id: `N-${Date.now()}`,
              title: `Blocked / Cannot Complete: ${reportId}`,
              message: `${actor}: ${trimmed}`,
              department: target?.department,
              severity: 'high',
              createdAt: now,
              read: false,
              targetRole: 'officer',
              linkSection: 'assignments',
              linkId: reportId,
            },
            ...prev.notifications,
          ],
          lastUpdated: now,
        };
      });
      pushToast(`Flagged ${reportId} as blocked — Officer notified`, 'warn');
    },
    [pushToast, role]
  );

  const rateResolution = useCallback(
    (reportId: string, stars: number, comment?: string) => {
      const now = new Date().toISOString();
      const actor = actorName;
      setState((prev) => ({
        ...prev,
        reports: prev.reports.map((r) => {
          if (r.id !== reportId) return r;
          const entry: ActivityLogEntry = {
            id: `act-${Date.now()}`,
            timestamp: now,
            actor,
            actorRole: role,
            action: `Resolution Rated ${stars}/5`,
            note: comment?.trim() || undefined,
          };
          return {
            ...r,
            updatedAt: now,
            citizenRating: { stars, comment: comment?.trim() || undefined, ratedAt: now },
            activityLog: [entry, ...(r.activityLog || [])],
          };
        }),
        notifications: [
          {
            id: `N-${Date.now()}`,
            title: `Citizen Feedback (${stars}/5): ${reportId}`,
            message: comment?.trim() || `Resident rated verified resolution ${stars} out of 5.`,
            severity: stars <= 2 ? 'high' : 'low',
            createdAt: now,
            read: false,
            targetRole: 'officer',
            linkSection: 'reports',
            linkId: reportId,
          },
          ...prev.notifications,
        ],
        lastUpdated: now,
      }));
      pushToast(`Thank you — submitted ${stars}/5 rating for ${reportId}`, 'success');
    },
    [pushToast, role]
  );

  const addReportEvidencePhoto = useCallback(
    (reportId: string, photo: Omit<EvidencePhoto, 'id'>) => {
      const now = new Date().toISOString();
      const actor = actorName;
      setState((prev) => ({
        ...prev,
        reports: prev.reports.map((r) => {
          if (r.id !== reportId) return r;
          const entry: ActivityLogEntry = {
            id: `act-${Date.now()}`,
            timestamp: now,
            actor,
            actorRole: role,
            action: 'Evidence Photograph Attached',
            note: `${photo.fileName} — ${photo.caption}`,
          };
          return {
            ...r,
            updatedAt: now,
            evidencePhotos: [{ ...photo, id: `ph-${Date.now()}` }, ...(r.evidencePhotos || [])],
            activityLog: [entry, ...(r.activityLog || [])],
          };
        }),
        lastUpdated: now,
      }));
      pushToast(`Attached photo evidence to ${reportId}`, 'success');
    },
    [pushToast, role]
  );

  const [pendingOverride, setPendingOverride] = useState<Parameters<OpsContextValue['assignReport']> | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const assigning = React.useRef(false);
  const assignReport = useCallback(
    async (
      reportId: string,
      staffId: string,
      teamName: string,
      dueDate: string,
      dependency?: string,
      priorityOverride?: CasePriorityLevel,
      reason?: string
    ) => {
      if (role !== 'officer' || !accountId) return;
      const worker = state.staff.find(w => w.id === staffId);
      if (!worker?.profileId) return pushToast('Select a worker with a linked staff account.', 'warn');
      if (worker.availability && worker.availability !== 'available') return pushToast('This worker is unavailable. Select an available worker.', 'warn');
      const workerId = worker.profileId;
      if (assigning.current || !dueDate) return;
      const assignee = worker.name;
      if (dispatch.needsOverride(workerId) && !reason?.trim()) {
        setOverrideReason('');
        setPendingOverride([reportId, staffId, teamName, dueDate, dependency, priorityOverride]);
        return;
      }
      const target = state.reports.find(r => r.id === reportId);
      if (!target) return;
      const now = new Date().toISOString();
      const existing = state.assignments.find(a => a.reportId === reportId && a.status !== 'completed');
      const woId = existing?.id ?? 'WO-' + crypto.randomUUID().slice(0, 8).toUpperCase();
      try {
        assigning.current = true;
        await insertRemoteWorkOrder({
          overrideReason: reason,
          caseId: reportId, woId, workerName: assignee, workerId, dueDate, priority: target.severity,
          notes: dependency || 'Assigned to ' + assignee, actorId: accountId,
        });
      } catch {
        return pushToast('Could not finish assigning the case. Refresh to check its status.', 'warn');
      } finally {
        assigning.current = false;
      }
      setState((prev) => {
        const nextAssignments: WorkAssignment[] = existing
          ? prev.assignments.map((a) =>
              a.id === existing.id
                ? {
                    ...a,
                    assignee,
                    workerId,
                    teamName,
                    dueDate,
                    status: 'pending',
                    blockedReason: undefined,
                    sequenceDependency: dependency || a.sequenceDependency,
                  }
                : a
            )
          : [
              {
                id: woId,
                reportId,
                title: target.title,
                department: target.department,
                ward: target.ward,
                locationId: [target.segmentId, target.parcelId].filter(Boolean).join(' / ') || target.ward,
                assignee,
                workerId,
                teamName,
                priority: target.severity,
                status: 'pending',
                dueDate,
                createdAt: now,
                sequenceDependency: dependency || undefined,
                notes: `Assigned from Municipal Operations Desk for ${target.landmark}.`,
              },
              ...prev.assignments.filter(a => a.id !== woId),
            ];

        return {
          ...prev,
          reports: prev.reports.map((r) => {
            if (r.id !== reportId) return r;
            const entry: ActivityLogEntry = {
              id: `act-${Date.now()}`,
              timestamp: now,
              actor: actorName,
              actorRole: role,
              action: r.assignedTo ? `Reassigned to ${assignee}` : `Assigned to ${assignee}`,
              note: (reason ? 'Inspection reserve override — ' + reason + ' · ' : '') + `${teamName} · Due ${dueDate}${priorityOverride ? ` · ${priorityOverride}` : ''}${
                dependency ? ` · ${dependency}` : ''
              }`,
            };
            return {
              ...r,
              status: isReportClosed(r.status) ? r.status : 'assigned',
              assignedTo: assignee,
              assignedWorkerId: workerId,
              dueDate,
              priorityOverride: priorityOverride ?? r.priorityOverride,
              cannotCompleteReason: undefined,
              updatedAt: now,
              activityLog: [entry, ...(r.activityLog || [])],
            };
          }),
          assignments: nextAssignments,
          notifications: [
            {
              id: `N-${Date.now()}`,
              title: `Work Assigned: ${reportId}`,
              message: `Assigned to ${assignee} (${teamName}), due ${dueDate}.`,
              department: target.department,
              severity: target.severity,
              createdAt: now,
              read: false,
              targetRole: 'field_worker',
              linkSection: 'assignments',
              linkId: existing ? existing.id : woId,
            },
            ...prev.notifications,
          ],
          lastUpdated: now,
        };
      });
      pushToast(`Assigned ${reportId} to ${assignee}`, 'success');
    },
    [dispatch, accountId, actorName, pushToast, role, state.assignments, state.reports, state.staff]
  );

  const supportLocks = React.useRef(new Set<string>());
  const [supportPending, setSupportPending] = useState<ReadonlySet<string>>(new Set());
  const upvoteReport = useCallback(async (reportId: string): Promise<boolean> => {
    const report = state.reports.find(r => r.id === reportId);
    if (!accountId || !report?.remoteId || !canSupport(report, role, accountId) ||
        supportLocks.current.has(reportId)) return false;
    supportLocks.current.add(reportId);
    setSupportPending(new Set(supportLocks.current));
    try {
      const inserted = await recordSupport(report.remoteId, accountId);
      const now = new Date().toISOString();
      setState(prev => ({
        ...prev,
        reports: prev.reports.map(r => {
          if (r.id !== reportId || r.supportedByMe) return r;
          const entry: ActivityLogEntry = {
            id: 'support-' + accountId, timestamp: now, actor: actorName,
            actorRole: 'citizen', action: SUPPORT_ACTION,
          };
          return { ...r, upvotes: r.upvotes + 1, supportedByMe: true, activityLog: [entry, ...(r.activityLog || [])] };
        }),
      }));
      pushToast(inserted ? 'Support recorded.' : 'You have already supported this report.', 'info');
      return true;
    } catch {
      pushToast('Could not save your support. Please try again.', 'warn');
      return false;
    } finally {
      supportLocks.current.delete(reportId);
      setSupportPending(new Set(supportLocks.current));
    }
  }, [accountId, actorName, pushToast, role, state.reports]);

  const acceptHotspotRecommendation = useCallback(
    (hotspotId: string, recommendation: string) => {
      const hs = hotspots.find((h) => h.id === hotspotId);
      if (!hs) return;
      const now = new Date().toISOString();
      const actor = actorName;
      const entry: HotspotTimelineEntry = {
        id: `ht-${Date.now()}`,
        timestamp: now,
        actor,
        actorRole: role,
        action: 'Recommendation Accepted',
        note: recommendation,
      };
      setState((prev) => {
        const existing = prev.hotspotRecords[hotspotId];
        return {
          ...prev,
          hotspotRecords: {
            ...prev.hotspotRecords,
            [hotspotId]: {
              ...existing,
              hotspotId,
              followUpDays: existing?.followUpDays ?? 30,
              status: existing?.status === 'action_in_progress' ? 'action_in_progress' : 'accepted',
              acceptedRecommendation: recommendation,
              timeline: [entry, ...(existing?.timeline || hs.timeline)],
            },
          },
          lastUpdated: now,
        };
      });
      pushToast(`Accepted recommendation for ${hotspotId}`, 'success');
    },
    [hotspots, pushToast, role]
  );

  const createPermanentActionTask = useCallback(
    (input: {
      hotspotId: string;
      department: Department;
      worker: string;
      targetDate: string;
      priority: Severity;
      notes: string;
    }): WorkAssignment | null => {
      const hs = hotspots.find((h) => h.id === input.hotspotId);
      if (!hs) return null;
      const now = new Date().toISOString();
      const actor = actorName;
      const maxWo = state.assignments.reduce((max, a) => {
        const m = a.id.match(/(\d+)$/);
        const n = m ? Number(m[1]) : 0;
        return n > max ? n : max;
      }, 300);
      const woId = `WO-2026-${String(maxWo + 1).padStart(3, '0')}`;
      const staff = state.staff.find((s) => s.name === input.worker);
      const wo: WorkAssignment = {
        id: woId,
        reportId: hs.linkedCaseIds[0] || hs.id,
        hotspotId: hs.id,
        isPermanentAction: true,
        title: `[Permanent Fix] ${hs.acceptedRecommendation || hs.recommendations[0]} — ${hs.locationLabel}`,
        department: input.department,
        ward: hs.ward,
        locationId: hs.key,
        assignee: input.worker,
        teamName: staff?.roleTitle || 'Municipal Team',
        priority: input.priority,
        status: 'pending',
        dueDate: input.targetDate,
        createdAt: now,
        notes: input.notes.trim() || `Permanent root-cause action for recurring hotspot ${hs.id}.`,
      };

      const entry: HotspotTimelineEntry = {
        id: `ht-${Date.now()}`,
        timestamp: now,
        actor,
        actorRole: role,
        action: `Permanent Action Task Created (${woId})`,
        note: `Assigned to ${input.worker} (${input.department.toUpperCase()}) · Target ${input.targetDate}`,
      };

      setState((prev) => {
        const existing = prev.hotspotRecords[hs.id];
        return {
          ...prev,
          assignments: [wo, ...prev.assignments],
          hotspotRecords: {
            ...prev.hotspotRecords,
            [hs.id]: {
              ...existing,
              hotspotId: hs.id,
              followUpDays: existing?.followUpDays ?? 30,
              status: 'action_in_progress',
              assignedDept: input.department,
              assignedWorker: input.worker,
              targetDate: input.targetDate,
              permanentActionWoId: woId,
              timeline: [entry, ...(existing?.timeline || hs.timeline)],
            },
          },
          notifications: [
            {
              id: `N-${Date.now()}`,
              title: `Permanent Fix Task: ${woId}`,
              message: `Assigned to ${input.worker} for hotspot ${hs.id} (${hs.locationLabel}). Due ${input.targetDate}.`,
              department: input.department,
              severity: input.priority,
              createdAt: now,
              read: false,
              targetRole: 'field_worker',
              linkSection: 'assignments',
              linkId: woId,
            },
            ...prev.notifications,
          ],
          lastUpdated: now,
        };
      });
      pushToast(`Created permanent action task ${woId}`, 'success');
      return wo;
    },
    [hotspots, pushToast, role, state.assignments, state.staff]
  );

  const markPermanentFixCompleted = useCallback(
    (hotspotId: string, note?: string) => {
      const hs = hotspots.find((h) => h.id === hotspotId);
      if (!hs) return;
      const now = new Date().toISOString();
      const followUpDays = 30;
      const followUpUntil = new Date(Date.now() + followUpDays * 86400 * 1000).toISOString();
      const actor = actorName;
      const entry: HotspotTimelineEntry = {
        id: `ht-${Date.now()}`,
        timestamp: now,
        actor,
        actorRole: role,
        action: `Permanent Fix Completed — ${followUpDays}-Day Follow-Up Started`,
        note: note?.trim() || `Monitoring until ${followUpUntil.slice(0, 10)} for any recurrence within 100 m.`,
      };
      setState((prev) => {
        const existing = prev.hotspotRecords[hotspotId];
        return {
          ...prev,
          hotspotRecords: {
            ...prev.hotspotRecords,
            [hotspotId]: {
              ...existing,
              hotspotId,
              status: 'monitoring',
              fixCompletedAt: now,
              followUpDays,
              followUpUntil,
              timeline: [entry, ...(existing?.timeline || hs.timeline)],
            },
          },
          notifications: [
            {
              id: `N-${Date.now()}`,
              title: `Follow-Up Monitoring Started: ${hotspotId}`,
              message: `Permanent fix completed at ${hs.locationLabel}. Watching 100 m radius for ${followUpDays} days.`,
              department: hs.department,
              severity: 'low',
              createdAt: now,
              read: false,
              targetRole: 'officer',
              linkSection: 'recurring',
              linkId: hotspotId,
            },
            ...prev.notifications,
          ],
          lastUpdated: now,
        };
      });
      pushToast(`Permanent fix completed — 30-day follow-up started`, 'success');
    },
    [hotspots, pushToast, role]
  );

  const resolveHotspot = useCallback(
    (hotspotId: string, note?: string) => {
      const hs = hotspots.find((h) => h.id === hotspotId);
      if (!hs) return;
      const now = new Date().toISOString();
      const actor = actorName;
      const entry: HotspotTimelineEntry = {
        id: `ht-${Date.now()}`,
        timestamp: now,
        actor,
        actorRole: role,
        action: 'Hotspot Marked Resolved',
        note: note?.trim() || 'No recurrence observed during follow-up monitoring.',
      };
      setState((prev) => {
        const existing = prev.hotspotRecords[hotspotId];
        return {
          ...prev,
          hotspotRecords: {
            ...prev.hotspotRecords,
            [hotspotId]: {
              ...existing,
              hotspotId,
              followUpDays: existing?.followUpDays ?? 30,
              status: 'resolved',
              timeline: [entry, ...(existing?.timeline || hs.timeline)],
            },
          },
          lastUpdated: now,
        };
      });
      pushToast(`Hotspot ${hotspotId} marked Resolved`, 'success');
    },
    [hotspots, pushToast, role]
  );

  const dismissHotspot = useCallback(
    (hotspotId: string, reason: string) => {
      const hs = hotspots.find((h) => h.id === hotspotId);
      if (!hs || !reason.trim()) return;
      const now = new Date().toISOString();
      const actor = actorName;
      const entry: HotspotTimelineEntry = {
        id: `ht-${Date.now()}`,
        timestamp: now,
        actor,
        actorRole: role,
        action: 'Hotspot Dismissed',
        note: reason.trim(),
      };
      setState((prev) => {
        const existing = prev.hotspotRecords[hotspotId];
        return {
          ...prev,
          hotspotRecords: {
            ...prev.hotspotRecords,
            [hotspotId]: {
              ...existing,
              hotspotId,
              followUpDays: existing?.followUpDays ?? 30,
              status: 'dismissed',
              dismissReason: reason.trim(),
              timeline: [entry, ...(existing?.timeline || hs.timeline)],
            },
          },
          lastUpdated: now,
        };
      });
      pushToast(`Hotspot ${hotspotId} dismissed`, 'info');
    },
    [hotspots, pushToast, role]
  );

  const snoozeNearbyLocation = useCallback(
    (locationId: string, reason: 'not_safe' | 'remind_later') => {
      setSnoozedNearbyIds((prev) => (prev.includes(locationId) ? prev : [...prev, locationId]));
      pushToast(
        reason === 'not_safe'
          ? `Marked ${locationId} as not safe right now — hidden from prompt.`
          : `Will remind later for ${locationId}.`,
        'info'
      );
    },
    [pushToast]
  );

  const scheduling = React.useRef(false);
  const scheduleLocationInspection = useCallback(
    async (input: {
      locationId: string;
      worker: string;
      scheduledDate: string;
      priority: Severity;
      instructions: string;
    }): Promise<Inspection | null> => {
      const loc = state.inspectionLocations.find((l) => l.id === input.locationId);
      if (!loc || role !== 'officer' || scheduling.current) return null;
      const staff = state.staff.find(w => w.id === input.worker);
      if (!staff?.profileId || !input.scheduledDate || input.scheduledDate < dispatch.today) {
        pushToast('Choose a linked worker and a date from today onward.', 'warn');
        return null;
      }
      if (input.scheduledDate === dispatch.today && staff.availability && staff.availability !== 'available') {
        pushToast('Choose an available worker for today.', 'warn');
        return null;
      }
      const proactive = classifyInspectionLocation(loc).daysOverdue > 0;
      if (!proactive && input.scheduledDate === dispatch.today && dispatch.needsOverride(staff.profileId)) {
        pushToast('This slot is reserved for an overdue inspection. Choose another date or worker.', 'warn');
        return null;
      }
      const id = 'visit-' + loc.id;
      const now = new Date().toISOString();
      const inspection: Inspection = {
        id,
        title: `Scheduled Inspection — ${loc.name}`,
        department: loc.department,
        ward: loc.ward,
        locationLabel: `${loc.id} · ${loc.name}`,
        locationId: loc.id,
        priority: input.priority,
        instructions: input.instructions.trim() || undefined,
        coordinates: loc.coordinates,
        inspector: staff.name,
        workerId: staff.profileId,
        proactive,
        scheduledDate: input.scheduledDate,
        status: 'scheduled',
        findings: '',
        checklist: [
          { id: 'c1', label: 'Confirm physical presence at coordinates', checked: false },
          { id: 'c2', label: 'Record condition & observation notes', checked: false },
          { id: 'c3', label: 'Attach geotagged photograph evidence', checked: false },
        ],
      };

      scheduling.current = true;
      try {
        await scheduleVisit(inspection);
      } catch {
        pushToast('Unable to schedule the inspection. Check the location and connection.', 'warn');
        return null;
      } finally {
        scheduling.current = false;
      }
      setState((prev) => ({
        ...prev,
        inspections: [inspection, ...prev.inspections.filter(task => task.id !== id)],
        inspectionLocations: prev.inspectionLocations.map((l) =>
          l.id === loc.id
            ? {
                ...l,
                assignedWorker: staff.name,
                officerInstructions: input.instructions.trim() || l.officerInstructions,
              }
            : l
        ),
        notifications: [
          {
            id: `N-${Date.now()}`,
            title: `Inspection Scheduled: ${id}`,
            message: `Assigned to ${staff.name} at ${loc.name} (${input.scheduledDate}).`,
            department: loc.department,
            severity: input.priority,
            createdAt: now,
            read: false,
            targetRole: 'field_worker',
            linkSection: 'assignments',
            linkId: id,
          },
          ...prev.notifications,
        ],
        lastUpdated: now,
      }));
      pushToast(`Scheduled ${loc.name} for ${staff.name}`, 'success');
      return inspection;
    },
    [dispatch, role, pushToast, state.inspectionLocations, state.staff]
  );

  const updateLocationFrequency = useCallback(
    (locationId: string, frequencyDays: number) => {
      setState((prev) => ({
        ...prev,
        inspectionLocations: prev.inspectionLocations.map((l) =>
          l.id === locationId ? { ...l, frequencyDays } : l
        ),
        lastUpdated: new Date().toISOString(),
      }));
      pushToast(`Updated frequency for ${locationId} to every ${frequencyDays} days`, 'success');
    },
    [pushToast]
  );

  const completeFieldInspection = useCallback(
    async (input: {
      locationId: string;
      inspectionId?: string;
      result: InspectionResult;
      notes: string;
      evidencePhoto?: { fileName: string; dataUrl: string };
      locationConfirmed: boolean;
    }): Promise<{ createdReportId?: string } | null> => {
      const loc = state.inspectionLocations.find((l) => l.id === input.locationId);
      if (!loc || !accountId || role === 'citizen') return null;
      const now = new Date().toISOString();
      const today = localDay(Date.now());
      const actor = actorName;
      const shouldCreateReport =
        input.result === 'issue_found' ||
        input.result === 'blocked' ||
        input.result === 'encroachment_suspected';

      let createdReportId: string | undefined;
      let newReport: UrbanReport | undefined;

      if (shouldCreateReport) {
        createdReportId = 'TKL-' + today.slice(0,4) + '-' + crypto.randomUUID().slice(0,8).toUpperCase();
        const sev: Severity =
          input.result === 'blocked' || input.result === 'encroachment_suspected'
            ? 'high'
            : 'medium';
        const nearestSeg = findNearestRoadSegment(loc.coordinates, state.roadSegments);
        const parcel = findContainingParcel(loc.coordinates, state.landParcels);
        newReport = {
          id: createdReportId,
          ownerKey: accountId,
          title: `[Inspection Finding] ${INSPECTION_RESULT_LABELS[input.result]} — ${loc.name}`,
          description:
            input.notes.trim() ||
            `Auto-created from field inspection at ${loc.id} (${loc.name}). Result: ${INSPECTION_RESULT_LABELS[input.result]}.`,
          department: loc.department,
          category:
            input.result === 'encroachment_suspected'
              ? 'Drain Margin Encroachment'
              : input.result === 'blocked'
              ? 'Blocked Stormwater Drain'
              : loc.category,
          severity: sev,
          status: 'under_review',
          channel: 'field_log',
          ward: loc.ward,
          landmark: loc.name,
          segmentId: nearestSeg && nearestSeg.distance <= 140 ? nearestSeg.segment.id : undefined,
          parcelId: parcel?.id,
          coordinates: loc.coordinates,
          reportedBy: `${actor} (Inspection ${loc.id})`,
          reportedAt: now,
          updatedAt: now,
          slaHours: SLA_BY_SEVERITY[sev],
          evidencePhotos: input.evidencePhoto
            ? [
                {
                  id: `ph-${Date.now()}`,
                  fileName: input.evidencePhoto.fileName,
                  caption: `Inspection evidence — ${loc.name}`,
                  takenAt: now,
                  dataUrl: input.evidencePhoto.dataUrl,
                },
              ]
            : [],
          activityLog: [
            {
              id: `act-${Date.now()}`,
              timestamp: now,
              actor,
              actorRole: role,
              action: 'Auto-created from Field Inspection',
              note: `${loc.id} · Result: ${INSPECTION_RESULT_LABELS[input.result]}`,
            },
          ],
          isPublic: true,
          upvotes: 1,
        };
      }

      let remoteReportId: string | undefined;
      try {
        if (newReport) remoteReportId = await insertRemoteReport({ report: newReport, userId: accountId, actorRole: role });
        await saveVisit(loc.id, accountId, input.result, input.notes.trim(), remoteReportId);
      } catch {
        pushToast(remoteReportId ? 'Report saved, but the inspection could not be saved. Check the case before retrying.' : 'Unable to save the inspection. Check your connection.', 'warn');
        return null;
      }
      const historyEntry: InspectionHistoryRecord = {
        id: `H-${Date.now()}`,
        date: today,
        completedAt: now,
        inspector: actor,
        result: input.result,
        notes: input.notes.trim() || 'Inspection completed.',
        evidenceDataUrl: input.evidencePhoto?.dataUrl,
        evidenceFileName: input.evidencePhoto?.fileName,
        linkedReportId: createdReportId,
        locationConfirmed: input.locationConfirmed,
      };

      setState((prev) => ({
        ...prev,
        reports: newReport ? [newReport, ...prev.reports.filter(r => r.id !== newReport.id)] : prev.reports,
        inspectionLocations: prev.inspectionLocations.map((l) =>
          l.id === loc.id
            ? {
                ...l,
                lastInspectedDate: today,
                lastResult: input.result,
                lastEvidenceDataUrl: input.evidencePhoto?.dataUrl ?? l.lastEvidenceDataUrl,
                lastEvidenceFileName: input.evidencePhoto?.fileName ?? l.lastEvidenceFileName,
                history: [historyEntry, ...l.history],
              }
            : l
        ),
        inspections: prev.inspections.map((ins) =>
          ins.id === input.inspectionId || (ins.locationId === loc.id && ins.status !== 'completed')
            ? {
                ...ins,
                status: 'completed',
                completedDate: today,
                result: input.result,
                findings: input.notes.trim() || ins.findings,
                linkedReportId: createdReportId ?? ins.linkedReportId,
              }
            : ins
        ),
        notifications: [
          {
            id: `N-${Date.now()}`,
            title: `Inspection Completed: ${loc.id}`,
            message: `${actor} logged "${INSPECTION_RESULT_LABELS[input.result]}" at ${loc.name}${
              createdReportId ? ` → auto-created ${createdReportId}` : ''
            }`,
            department: loc.department,
            severity: shouldCreateReport ? 'high' : 'low',
            createdAt: now,
            read: false,
            targetRole: 'officer',
            linkSection: shouldCreateReport ? 'reports' : 'inspections',
            linkId: createdReportId ?? loc.id,
          },
          ...prev.notifications,
        ],
        lastUpdated: now,
      }));

      setSnoozedNearbyIds((prev) => prev.filter((id) => id !== loc.id));
      pushToast(
        createdReportId
          ? `Inspection saved & linked report ${createdReportId} created`
          : `Inspection saved — ${loc.id} is now Current`,
        'success'
      );
      return { createdReportId };
    },
    [accountId, actorName, pushToast, role, state.inspectionLocations, state.landParcels, state.reports, state.roadSegments]
  );

  const createInspection = useCallback(
    (input: NewInspectionInput): Inspection => {
      const maxIns = state.inspections.reduce((max, ins) => {
        const m = ins.id.match(/(\d+)$/);
        const n = m ? Number(m[1]) : 0;
        return n > max ? n : max;
      }, 40);
      const id = `INS-2026-${String(maxIns + 1).padStart(3, '0')}`;
      const inspection: Inspection = {
        id,
        title: input.title.trim(),
        department: input.department,
        ward: input.ward,
        locationLabel: input.locationLabel.trim(),
        segmentId: input.segmentId,
        parcelId: input.parcelId,
        linkedReportId: input.linkedReportId,
        coordinates: input.coordinates,
        inspector: input.inspector,
        scheduledDate: input.scheduledDate,
        status: 'scheduled',
        findings: '',
        checklist: input.checklistLabels.map((label, idx) => ({
          id: `c-${idx + 1}`,
          label,
          checked: false,
        })),
      };
      setState((prev) => ({
        ...prev,
        inspections: [inspection, ...prev.inspections],
        lastUpdated: new Date().toISOString(),
      }));
      pushToast(`Scheduled inspection ${id}`, 'success');
      return inspection;
    },
    [pushToast, state.inspections]
  );

  const toggleInspectionCheck = useCallback((inspectionId: string, checkId: string) => {
    setState((prev) => ({
      ...prev,
      inspections: prev.inspections.map((ins) =>
        ins.id === inspectionId
          ? {
              ...ins,
              checklist: ins.checklist.map((c) =>
                c.id === checkId ? { ...c, checked: !c.checked } : c
              ),
            }
          : ins
      ),
      lastUpdated: new Date().toISOString(),
    }));
  }, []);

  const updateInspectionStatus = useCallback(
    (inspectionId: string, status: InspectionStatus, findings?: string) => {
      const today = new Date().toISOString().slice(0, 10);
      setState((prev) => ({
        ...prev,
        inspections: prev.inspections.map((ins) =>
          ins.id === inspectionId
            ? {
                ...ins,
                status,
                findings: findings !== undefined ? findings : ins.findings,
                completedDate: status === 'completed' ? today : ins.completedDate,
              }
            : ins
        ),
        lastUpdated: new Date().toISOString(),
      }));
      pushToast(`${inspectionId} updated to ${status.replace('_', ' ')}`, 'success');
    },
    [pushToast]
  );

  const updateAssignmentStatus = useCallback(
    async (
      assignmentId: string,
      status: AssignmentStatus,
      opts?: { blockedReason?: string; notes?: string; proofPhotoName?: string; proofPhotoDataUrl?: string }
    ) => {
      if (!accountId || role === 'citizen') return;
      const order = state.assignments.find(a => a.id === assignmentId);
      if (!order || (role === 'field_worker' && order.workerId !== accountId)) return;
      try {
        await saveOrderProgress(assignmentId, status, opts?.notes, opts?.blockedReason);
        if (status === 'in_progress' || status === 'completed') {
          await updateRemoteReportStatus({
            caseId: order.reportId, status: status === 'completed' ? 'work_completed' : 'in_progress',
            actorId: accountId, actorRole: role, note: opts?.notes,
          });
        }
      } catch {
        return pushToast('Could not finish saving the task. Refresh to check its status.', 'warn');
      }
      const now = new Date().toISOString();
      const actor = actorName;
      setState((prev) => {
        const target = prev.assignments.find((a) => a.id === assignmentId);
        if (!target || (role === 'field_worker' && target.workerId !== accountId)) return prev;
        const nextAssignments = prev.assignments.map((a) =>
          a.id === assignmentId
            ? {
                ...a,
                status,
                blockedReason: status === 'blocked' ? opts?.blockedReason || a.blockedReason : undefined,
                notes: opts?.notes !== undefined ? opts.notes : a.notes,
                proofPhotoName: opts?.proofPhotoName ?? a.proofPhotoName,
                proofPhotoDataUrl: opts?.proofPhotoDataUrl ?? a.proofPhotoDataUrl,
                completedAt: status === 'completed' ? now : a.completedAt,
              }
            : a
        );
        const mappedReportStatus: ReportStatus | null =
          status === 'in_progress'
            ? 'in_progress'
            : status === 'completed'
            ? 'work_completed'
            : null;
        const nextReports = prev.reports.map((r) => {
          if (r.id !== target.reportId) return r;
          const entry: ActivityLogEntry = {
            id: `act-${Date.now()}`,
            timestamp: now,
            actor,
            actorRole: role,
            action:
              status === 'accepted'
                ? 'Assignment Accepted'
                : status === 'in_progress'
                ? 'Work Started'
                : status === 'completed'
                ? 'Work Completed'
                : status === 'blocked'
                ? 'Cannot Complete — Blocked'
                : `Work Order → ${status}`,
            note: opts?.blockedReason || opts?.notes || undefined,
          };
          const nextPhotos =
            opts?.proofPhotoName && opts?.proofPhotoDataUrl
              ? [
                  {
                    id: `ph-${Date.now()}`,
                    fileName: opts.proofPhotoName,
                    caption: opts.notes || 'Completion evidence photo',
                    takenAt: now,
                    dataUrl: opts.proofPhotoDataUrl,
                  },
                  ...(r.evidencePhotos || []),
                ]
              : r.evidencePhotos;
          return {
            ...r,
            status: mappedReportStatus ?? r.status,
            updatedAt: now,
            cannotCompleteReason: status === 'blocked' ? opts?.blockedReason : r.cannotCompleteReason,
            resolutionNote:
              status === 'completed' ? opts?.notes || 'Work order completed — awaiting officer verification.' : r.resolutionNote,
            resolutionProofName: opts?.proofPhotoName ?? r.resolutionProofName,
            resolutionProofDataUrl: opts?.proofPhotoDataUrl ?? r.resolutionProofDataUrl,
            evidencePhotos: nextPhotos,
            activityLog: [entry, ...(r.activityLog || [])],
          };
        });

        // If this work assignment was a Permanent Action Task linked to a hotspot and is now completed,
        // automatically transition the hotspot to 30-day Follow-Up Monitoring!
        const nextHotspotRecords: Record<string, HotspotRecord> = { ...prev.hotspotRecords };
        const extraNotifs = [];
        if (target.hotspotId && status === 'completed') {
          const hsExisting = nextHotspotRecords[target.hotspotId];
          const followUpDays = 30;
          const followUpUntil = new Date(Date.now() + followUpDays * 86400 * 1000).toISOString();
          const hsEntry: HotspotTimelineEntry = {
            id: `ht-${Date.now()}`,
            timestamp: now,
            actor,
            actorRole: role,
            action: `Permanent Action Task ${assignmentId} Completed — 30-Day Follow-Up Started`,
            note: opts?.notes || `Monitoring until ${followUpUntil.slice(0, 10)}.`,
          };
          nextHotspotRecords[target.hotspotId] = {
            ...hsExisting,
            hotspotId: target.hotspotId,
            status: 'monitoring',
            fixCompletedAt: now,
            followUpDays,
            followUpUntil,
            timeline: [hsEntry, ...(hsExisting?.timeline || [])],
          };
          extraNotifs.push({
            id: `N-HS-${Date.now()}`,
            title: `Permanent Fix Completed: ${target.hotspotId}`,
            message: `${actor} completed ${assignmentId}. 30-day follow-up monitoring started automatically.`,
            department: target.department,
            severity: 'low' as const,
            createdAt: now,
            read: false,
            targetRole: 'officer' as const,
            linkSection: 'recurring' as NavSection,
            linkId: target.hotspotId,
          });
        }

        return {
          ...prev,
          assignments: nextAssignments,
          reports: nextReports,
          hotspotRecords: nextHotspotRecords,
          notifications: [
            ...extraNotifs,
            {
              id: `N-${Date.now()}`,
              title: `${assignmentId}: ${status.replace('_', ' ')}`,
              message: `${actor} updated ${target.reportId}${
                opts?.blockedReason ? ` — ${opts.blockedReason}` : opts?.notes ? ` — ${opts.notes}` : ''
              }`,
              department: target.department,
              severity: status === 'blocked' ? 'high' : target.priority,
              createdAt: now,
              read: false,
              targetRole: 'officer',
              linkSection: status === 'completed' ? 'reports' : 'assignments',
              linkId: target.reportId,
            },
            ...prev.notifications,
          ],
          lastUpdated: now,
        };
      });
      pushToast(`${assignmentId} updated to ${status.replace('_', ' ')}`, 'success');
    },
    [accountId, actorName, pushToast, role, state.assignments]
  );

  const updateParcelStatus = useCallback(
    (parcelId: string, status: LandStatus, observation: string) => {
      const today = new Date().toISOString().slice(0, 10);
      setState((prev) => ({
        ...prev,
        landParcels: prev.landParcels.map((p) =>
          p.id === parcelId
            ? {
                ...p,
                status,
                currentObservation: observation,
                lastVerifiedDate: today,
              }
            : p
        ),
        lastUpdated: new Date().toISOString(),
      }));
      pushToast(`Parcel ${parcelId} updated to ${status.replace('_', ' ')}`, 'success');
    },
    [pushToast]
  );

  const scheduleLandVerification = useCallback(
    (input: { parcelId: string; worker: string; dueDate: string; instructions: string }) => {
      const parcel = state.landParcels.find((p) => p.id === input.parcelId);
      if (!parcel) return;
      const now = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        landParcels: prev.landParcels.map((p) =>
          p.id === input.parcelId
            ? {
                ...p,
                assignedWorker: input.worker,
                nextVerificationDueDate: input.dueDate,
                officerInstructions: input.instructions.trim() || p.officerInstructions,
                status: p.status === 'clear' ? 'under_verification' : p.status,
              }
            : p
        ),
        notifications: [
          {
            id: `N-LV-${Date.now()}`,
            title: `Land Verification Scheduled: ${parcel.id}`,
            message: `Assigned to ${input.worker} (${parcel.surveyNo}) due ${input.dueDate}.`,
            department: 'revenue',
            severity: 'medium',
            createdAt: now,
            read: false,
            targetRole: 'field_worker',
            linkSection: 'land',
            linkId: parcel.id,
          },
          ...prev.notifications,
        ],
        lastUpdated: now,
      }));
      pushToast(`Scheduled verification on ${parcel.surveyNo} for ${input.worker}`, 'success');
    },
    [pushToast, state.landParcels]
  );

  const recordLandVerification = useCallback(
    (input: {
      parcelId: string;
      result: LandVerificationResult;
      notes: string;
      evidencePhoto?: { fileName: string; dataUrl: string };
    }): { createdReportId?: string } => {
      const parcel = state.landParcels.find((p) => p.id === input.parcelId);
      if (!parcel) return {};
      const now = new Date().toISOString();
      const today = now.slice(0, 10);
      const actor = actorName;
      const nextDue = new Date(Date.now() + (parcel.verificationFrequencyDays ?? 30) * 86400 * 1000)
        .toISOString()
        .slice(0, 10);

      const nextStatus: LandStatus =
        input.result === 'encroachment_confirmed'
          ? 'encroached'
          : input.result === 'encroachment_suspected'
          ? 'flagged'
          : input.result === 'boundary_intact'
          ? 'clear'
          : 'under_verification';

      const shouldCreateReport =
        input.result === 'encroachment_suspected' || input.result === 'encroachment_confirmed';
      let createdReportId: string | undefined;
      let newReport: UrbanReport | undefined;

      if (shouldCreateReport) {
        const maxSeq = state.reports.reduce((max, r) => {
          const m = r.id.match(/(\d+)$/);
          const n = m ? Number(m[1]) : 0;
          return n > max ? n : max;
        }, 100);
        createdReportId = `TKL-2026-${String(maxSeq + 1).padStart(4, '0')}`;
        newReport = {
          id: createdReportId,
          title: `[Revenue Verification] ${LAND_VERIFICATION_LABELS[input.result]} — ${parcel.surveyNo}`,
          description:
            input.notes.trim() ||
            `Auto-created from field boundary verification on ${parcel.id} (${parcel.name}). Demo polygon only.`,
          department: 'revenue',
          category: 'Drain Margin Encroachment',
          severity: input.result === 'encroachment_confirmed' ? 'critical' : 'high',
          status: 'under_review',
          channel: 'field_log',
          ward: parcel.ward,
          landmark: `${parcel.name} (${parcel.surveyNo})`,
          parcelId: parcel.id,
          coordinates: parcel.center,
          reportedBy: `${actor} (Verification ${parcel.id})`,
          reportedAt: now,
          updatedAt: now,
          slaHours: input.result === 'encroachment_confirmed' ? 12 : 24,
          evidencePhotos: input.evidencePhoto
            ? [
                {
                  id: `ph-${Date.now()}`,
                  fileName: input.evidencePhoto.fileName,
                  caption: `Parcel verification — ${parcel.surveyNo}`,
                  takenAt: now,
                  dataUrl: input.evidencePhoto.dataUrl,
                },
              ]
            : [],
          activityLog: [
            {
              id: `act-${Date.now()}`,
              timestamp: now,
              actor,
              actorRole: role,
              action: 'Auto-created from Land Verification',
              note: `${parcel.id} · ${LAND_VERIFICATION_LABELS[input.result]}`,
            },
          ],
          isPublic: true,
          upvotes: 1,
        };
      }

      const entry: LandVerificationEntry = {
        id: `LV-${Date.now()}`,
        date: today,
        completedAt: now,
        inspector: actor,
        result: input.result,
        notes: input.notes.trim() || LAND_VERIFICATION_LABELS[input.result],
        evidenceDataUrl: input.evidencePhoto?.dataUrl,
        evidenceFileName: input.evidencePhoto?.fileName,
        linkedReportId: createdReportId,
      };

      setState((prev) => ({
        ...prev,
        reports: newReport ? [newReport, ...prev.reports] : prev.reports,
        landParcels: prev.landParcels.map((p) =>
          p.id === parcel.id
            ? {
                ...p,
                status: nextStatus,
                lastVerifiedDate: today,
                nextVerificationDueDate: nextDue,
                currentObservation: input.notes.trim() || LAND_VERIFICATION_LABELS[input.result],
                verificationHistory: [entry, ...(p.verificationHistory || [])],
              }
            : p
        ),
        notifications: [
          {
            id: `N-LV-${Date.now()}`,
            title: `Boundary Verified: ${parcel.surveyNo}`,
            message: `${actor}: ${LAND_VERIFICATION_LABELS[input.result]}${
              createdReportId ? ` → auto-created ${createdReportId}` : ''
            }`,
            department: 'revenue',
            severity: shouldCreateReport ? 'high' : 'low',
            createdAt: now,
            read: false,
            targetRole: 'officer',
            linkSection: shouldCreateReport ? 'reports' : 'land',
            linkId: createdReportId ?? parcel.id,
          },
          ...prev.notifications,
        ],
        lastUpdated: now,
      }));
      if (mode === 'connected') {
        void updateRemoteLandParcel({
          parcelId: parcel.id,
          status: nextStatus,
          result: input.result,
          notes: input.notes,
          workerId: profile?.id || null,
          nextDueDate: nextDue,
        }).catch(() => {});
      }
      pushToast(
        createdReportId
          ? `Verification saved & Revenue report ${createdReportId} created`
          : `Saved verification for ${parcel.surveyNo}`,
        'success'
      );
      return { createdReportId };
    },
    [mode, profile?.id, pushToast, role, state.landParcels, state.reports]
  );

  const setWorkerAvailability = useCallback(
    (staffId: string, availability: 'available' | 'busy' | 'off_duty') => {
      setState((prev) => ({
        ...prev,
        staff: prev.staff.map((s) => (s.id === staffId ? { ...s, availability } : s)),
        lastUpdated: new Date().toISOString(),
      }));
      if (mode === 'connected') {
        const earlier = state.staff.find(w => w.id === staffId)?.availability;
        void updateRemoteWorkerAvailability(staffId, availability).catch(() => {
          setState(prev => ({ ...prev, staff: prev.staff.map(w =>
            w.id === staffId && w.availability === availability ? { ...w, availability: earlier } : w) }));
          pushToast('Worker availability could not be saved.', 'warn');
        });
      }
      pushToast(`Worker availability updated to ${availability.replace('_', ' ')}`, 'info');
    },
    [mode, pushToast, state.staff]
  );

  const setHeavyRainMode = useCallback(
    (enabled: boolean, sourceLabel?: string) => {
      if (role !== 'officer') return;
      void Promise.all([
        upsertRemoteSetting('heavyRainExpected', enabled, accountId || null),
        upsertRemoteSetting('weatherSourceLabel', sourceLabel || 'Manual demonstration toggle', accountId || null),
      ])
        .catch(() => pushToast('Weather change is local. Unable to save the setting.', 'warn'));
      const now = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          heavyRainExpected: enabled,
          weatherSourceLabel: sourceLabel || prev.settings.weatherSourceLabel,
        },
        notifications: enabled
          ? [
              {
                id: `N-WX-${Date.now()}`,
                title: 'Weather Risk Active: Heavy Rainfall Expected',
                message: `Drainage & waterlogging priorities boosted (up to +15). Source: ${
                  sourceLabel || 'Manual demonstration toggle'
                }.`,
                department: 'drainage',
                severity: 'high',
                createdAt: now,
                read: false,
                targetRole: 'officer',
                linkSection: 'assignments',
              },
              ...prev.notifications,
            ]
          : prev.notifications,
        lastUpdated: now,
      }));
      pushToast(
        enabled ? 'Heavy rainfall boost ENABLED — dispatch recalculated' : 'Heavy rainfall boost OFF',
        enabled ? 'warn' : 'info'
      );
    },
    [accountId, role, pushToast]
  );

  const rememberRead = useCallback((ids: string[]) => {
    if (!accountId) return;
    const remembered = readReceiptIds(accountId);
    ids.forEach(id => remembered.add(id));
    try { localStorage.setItem('tekkali:read:' + accountId, JSON.stringify([...remembered].slice(-2000))); }
    catch { pushToast('Read status could not be saved on this device.', 'warn'); }
  }, [accountId, pushToast]);

  const markNotificationRead = useCallback((id: string) => {
    rememberRead([id]);
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  }, [rememberRead]);

  const markAllNotificationsRead = useCallback(() => {
    rememberRead(state.notifications.map(n => n.id));
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
    pushToast('All notifications marked read', 'info');
  }, [rememberRead, state.notifications, pushToast]);

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
        lastUpdated: new Date().toISOString(),
      }));
      if (patch.defaultLayers) {
        setLayers(patch.defaultLayers);
      }
      if (mode === 'connected') {
        try { savePreferences(preferencesKey, { ...state.settings, ...patch }); }
        catch { pushToast('Unable to save preferences on this device.', 'warn'); return; }
        Object.entries(patch).forEach(([k, v]) => {
          if (k === 'overlapRadiusMeters' || k === 'duplicateRadiusMeters' || k === 'nearbyIssueRadiusMeters' || k === 'overdueThresholdDays' || k === 'recurringHotspotThreshold' || k === 'heavyRainExpected' || k === 'weatherSourceLabel') {
            void upsertRemoteSetting(k, v, profile?.id || null).catch(() => pushToast('Could not sync ' + k + '.', 'warn'));
          }
        });
      }
      pushToast('Settings saved locally', 'success');
    },
    [mode, preferencesKey, state.settings, profile?.id, pushToast]
  );

  const resetDemoData = useCallback(() => {
    const fresh = localOpsRepository.reset();
    if (mode === 'connected') return pushToast('Demo reset. Connected records are unchanged.', 'info');
    setState(fresh);
    setLayers(fresh.settings.defaultLayers);
    setSelectedReportId(null);
    setSelectedParcelId(null);
    setSelectedInspectionId(null);
    pushToast('Sample Tekkali dataset restored to default', 'warn');
  }, [mode, pushToast]);

  const importStateJson = useCallback(
    (raw: string) => {
      const imported = localOpsRepository.importJson(raw);
      if (mode === 'connected') return pushToast('Demo backup restored. Connected records are unchanged.', 'info');
      setState(imported);
      setLayers(imported.settings.defaultLayers);
      pushToast('Imported dataset JSON successfully', 'success');
    },
    [mode, pushToast]
  );

  const exportStateJson = useCallback(() => localOpsRepository.exportJson(state), [state]);

  const value = useMemo<OpsContextValue>(
    () => ({
      loadingReports,
      syncFailed,
      state,
      role,
      accountId,
      actorName,
      activeSection,
      setActiveSection,
      sidebarCollapsed,
      setSidebarCollapsed,
      layers,
      setLayers,
      toggleLayer,
      selectedReportId,
      setSelectedReportId,
      selectedParcelId,
      setSelectedParcelId,
      selectedInspectionId,
      setSelectedInspectionId,
      selectedHotspotId,
      setSelectedHotspotId,
      acceptHotspotRecommendation,
      createPermanentActionTask,
      markPermanentFixCompleted,
      resolveHotspot,
      dismissHotspot,
      mapFocusTarget,
      focusMapOn,
      isNewReportOpen,
      newReportPreset,
      openNewReport,
      closeNewReport,
      mapPickMode,
      setMapPickMode,
      overlaps,
      hotspots,
      dispatch,
      unreadCount,
      toasts,
      dismissToast,
      pushToast,
      createReport,
      updateReportStatus,
      updateReportMeta,
      assignReport,
      addReportNote,
      reportCannotComplete,
      rateResolution,
      addReportEvidencePhoto,
      upvoteReport,
      supportPending,
      snoozedNearbyIds,
      snoozeNearbyLocation,
      activeInspectLocationId,
      setActiveInspectLocationId,
      scheduleLocationInspection,
      updateLocationFrequency,
      completeFieldInspection,
      createInspection,
      toggleInspectionCheck,
      updateInspectionStatus,
      updateAssignmentStatus,
      updateParcelStatus,
      scheduleLandVerification,
      recordLandVerification,
      setWorkerAvailability,
      setHeavyRainMode,
      markNotificationRead,
      markAllNotificationsRead,
      updateSettings,
      resetDemoData,
      importStateJson,
      exportStateJson,
    }),
    [
      loadingReports,
      syncFailed,
      state,
      role,
      accountId,
      actorName,
      activeSection,
      sidebarCollapsed,
      layers,
      toggleLayer,
      selectedReportId,
      selectedParcelId,
      selectedInspectionId,
      selectedHotspotId,
      acceptHotspotRecommendation,
      createPermanentActionTask,
      markPermanentFixCompleted,
      resolveHotspot,
      dismissHotspot,
      mapFocusTarget,
      focusMapOn,
      isNewReportOpen,
      newReportPreset,
      openNewReport,
      closeNewReport,
      mapPickMode,
      overlaps,
      hotspots,
      dispatch,
      unreadCount,
      toasts,
      dismissToast,
      pushToast,
      createReport,
      updateReportStatus,
      updateReportMeta,
      assignReport,
      addReportNote,
      reportCannotComplete,
      rateResolution,
      addReportEvidencePhoto,
      upvoteReport,
      supportPending,
      snoozedNearbyIds,
      snoozeNearbyLocation,
      activeInspectLocationId,
      setActiveInspectLocationId,
      scheduleLocationInspection,
      updateLocationFrequency,
      completeFieldInspection,
      createInspection,
      toggleInspectionCheck,
      updateInspectionStatus,
      updateAssignmentStatus,
      updateParcelStatus,
      scheduleLandVerification,
      recordLandVerification,
      setWorkerAvailability,
      setHeavyRainMode,
      markNotificationRead,
      markAllNotificationsRead,
      updateSettings,
      resetDemoData,
      importStateJson,
      exportStateJson,
    ]
  );

  return (
    <OpsContext.Provider value={value}>
      {children}
      <Modal open={!!pendingOverride} title="Use a reserved inspection slot?" onClose={() => setPendingOverride(null)}>
        <form className="space-y-4 p-5 text-sm" onSubmit={event => {
          event.preventDefault();
          if (!pendingOverride || !overrideReason.trim()) return;
          void assignReport(...pendingOverride, overrideReason.trim());
          setPendingOverride(null);
        }}>
          <p>{pendingOverride?.[0]} would use a worker reserved for overdue inspections today.
            Explain why the assignment cannot wait. Your decision will be recorded in the case history.</p>
          <label className="block">Override reason
            <Textarea required autoFocus maxLength={500} value={overrideReason}
              onChange={event => setOverrideReason(event.target.value)} />
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPendingOverride(null)}>Keep reserve</Button>
            <Button type="submit" variant="primary" disabled={!overrideReason.trim()}>Record and assign</Button>
          </div>
        </form>
      </Modal>
    </OpsContext.Provider>
  );
};

export function useOps(): OpsContextValue {
  const ctx = useContext(OpsContext);
  if (!ctx) throw new Error('useOps must be used inside OpsProvider');
  return ctx;
}
