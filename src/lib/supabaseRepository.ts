import { SUPPORT_ACTION, indexSupport } from './support';
import { localDay } from './dispatch';
import { classifyInspectionLocation } from './geo';
import { supabase, STORAGE_BUCKETS } from './supabase';
import {
  ActivityLogEntry,
  AppSettings,
  AssignmentStatus,
  Department,
  EvidencePhoto,
  GovernmentLandParcel,
  Inspection,
  InspectionLocation,
  LandStatus,
  LandVerificationResult,
  LatLng,
  OpsNotification,
  ReportStatus,
  Severity,
  StaffMember,
  UrbanReport,
  UserRole,
  WorkAssignment,
} from '../types/domain';
import { polygonCentroid } from './geo';

const DB_TO_APP_LAND_STATUS: Record<string, LandStatus> = {
  verified: 'clear',
  verification_due: 'under_verification',
  encroachment_suspected: 'flagged',
  encroachment_confirmed: 'encroached',
  disputed: 'disputed',
};

const APP_TO_DB_LAND_STATUS: Record<LandStatus, string> = {
  clear: 'verified',
  under_verification: 'verification_due',
  flagged: 'encroachment_suspected',
  encroached: 'encroachment_confirmed',
  disputed: 'disputed',
};

export interface RemoteOpsSnapshot {
  reports: UrbanReport[];
  reportIdToUuid: Record<string, string>;
  landParcels: GovernmentLandParcel[];
  inspectionLocations: InspectionLocation[];
  inspections: Inspection[];
  assignments: WorkAssignment[];
  staff: StaffMember[];
  notifications: OpsNotification[];
  settingsPatch: Partial<AppSettings>;
}

/**
 * Loads all operational records from Supabase (RLS automatically filters
 * what each signed-in role can see!).
 */
export async function fetchRemoteOpsSnapshot(accountId?: string): Promise<RemoteOpsSnapshot | null> {
  if (!supabase) return null;

  const [
    reportsRes,
    activityRes,
    evidenceRes,
    parcelsRes,
    inspLocsRes,
    inspectionsRes,
    workOrdersRes,
    workersRes,
    notifsRes,
    settingsRes,
  ] = await Promise.all([
    supabase.from('reports').select('*').order('created_at', { ascending: false }),
    supabase.from('activity_log').select('*', {count:'exact'}).order('created_at', { ascending: false }),
    supabase.from('report_evidence').select('*').order('created_at', { ascending: false }),
    supabase.from('land_parcels').select('*').order('id'),
    supabase.from('inspection_locations').select('*').order('id'),
    supabase.from('inspections').select('*').order('inspected_at', { ascending: false }),
    supabase.from('work_orders').select('*').order('created_at', { ascending: false }),
    supabase.from('workers').select('*').order('id'),
    supabase.from('notifications').select('*').order('created_at', { ascending: false }),
    supabase.from('settings').select('*'),
  ]);

  if (activityRes.error && accountId) throw activityRes.error;
  if (reportsRes.error) {
    throw new Error(`Failed loading reports: ${reportsRes.error.message}`);
  }

  const reportIdToUuid: Record<string, string> = {};
  const uuidToCaseId: Record<string, string> = {};
  for (const r of reportsRes.data || []) {
    reportIdToUuid[r.case_id] = r.id;
    uuidToCaseId[r.id] = r.case_id;
  }

  // Fetch the full support history, even beyond PostgREST's default page size.
  const activity = activityRes.data || [];
  const supporters = indexSupport((activityRes.count ?? activity.length) > activity.length
    ? await readSupportHistory() : activity);
  // Group activity logs by report UUID
  const logsByUuid = new Map<string, ActivityLogEntry[]>();
  for (const row of activity) {
    const list = logsByUuid.get(row.report_id) || [];
    list.push({
      id: row.id,
      timestamp: row.created_at,
      actor: row.actor_role,
      actorRole: row.actor_role as UserRole | 'system',
      action: row.action,
      note: row.note || undefined,
    });
    logsByUuid.set(row.report_id, list);
  }

  // Group evidence photos + create signed URLs for private buckets
  const evidenceByUuid = new Map<string, EvidencePhoto[]>();
  for (const ev of evidenceRes.data || []) {
    const bucket =
      ev.evidence_type === 'completion_proof'
        ? STORAGE_BUCKETS.completionProof
        : ev.evidence_type === 'inspection_photo'
        ? STORAGE_BUCKETS.inspectionEvidence
        : STORAGE_BUCKETS.reportEvidence;
    let url = '';
    try {
      const { data: signed } = await supabase.storage.from(bucket).createSignedUrl(ev.storage_path, 3600);
      url = signed?.signedUrl || '';
    } catch {
      url = '';
    }
    if (!url) continue;
    const list = evidenceByUuid.get(ev.report_id) || [];
    list.push({
      id: ev.id,
      fileName: ev.storage_path.split('/').pop() || 'evidence.jpg',
      caption: ev.evidence_type.replace('_', ' '),
      takenAt: ev.created_at,
      dataUrl: url,
    });
    evidenceByUuid.set(ev.report_id, list);
  }

  const reports: UrbanReport[] = (reportsRes.data || []).map((row) => ({
    id: row.case_id,
    title: row.title,
    description: row.description || '',
    department: row.department as Department,
    category: row.category,
    severity: row.severity as Severity,
    status: row.status as ReportStatus,
    channel: 'citizen_app',
    ward: row.ward,
    landmark: row.location_name,
    coordinates: [Number(row.latitude), Number(row.longitude)] as LatLng,
    reportedBy: row.reporter_label || 'Registered User',
    ownerKey: row.reported_by || undefined,
    assignedWorkerId: row.assigned_worker || undefined,
    assignedTo: row.assigned_worker_name || undefined,
    dueDate: row.due_at ? String(row.due_at).slice(0, 10) : undefined,
    rejectionReason: row.rejection_reason || undefined,
    citizenRating: row.citizen_rating || undefined,
    reportedAt: row.created_at,
    updatedAt: row.updated_at,
    slaHours: row.severity === 'critical' ? 12 : row.severity === 'high' ? 24 : 48,
    evidencePhotos: evidenceByUuid.get(row.id) || [],
    activityLog: logsByUuid.get(row.id) || [],
    isPublic: Boolean(row.is_public),
    isDemonstration: Boolean(row.is_demonstration),
    remoteId: row.id,
    supportedByMe: !!accountId && (row.reported_by === accountId || supporters.get(row.id)?.has(accountId) === true),
    upvotes: Number(row.upvotes ?? 0) + (supporters.get(row.id)?.size ?? 0),
  }));

  const landParcels: GovernmentLandParcel[] = (parcelsRes.data || []).map((p) => {
    const boundary = Array.isArray(p.boundary_geojson)
      ? (p.boundary_geojson as LatLng[])
      : ([[18.605, 84.234], [18.6055, 84.2345], [18.6045, 84.2345]] as LatLng[]);
    return {
      id: p.id,
      surveyNo: p.parcel_code,
      name: p.location_name,
      ward: p.ward,
      classification: 'Municipal Poramboke',
      areaSqm: Number(p.approximate_area || 0),
      status: DB_TO_APP_LAND_STATUS[p.boundary_status] || 'under_verification',
      lastVerifiedDate: p.last_verified_at
        ? String(p.last_verified_at).slice(0, 10)
        : new Date().toISOString().slice(0, 10),
      nextVerificationDueDate: p.next_verification_at
        ? String(p.next_verification_at).slice(0, 10)
        : undefined,
      officerInstructions: p.officer_instructions || undefined,
      authorizedUse: p.land_use,
      currentObservation: p.is_demonstration
        ? 'Demonstration polygon loaded from Supabase.'
        : p.land_use,
      baselineNote: p.is_demonstration
        ? 'Demo boundary — NOT an official revenue survey.'
        : 'Supabase boundary record',
      boundary,
      center: polygonCentroid(boundary),
      verificationHistory: [],
    };
  });

  const inspectionLocations: InspectionLocation[] = (inspLocsRes.data || []).map((loc) => ({
    id: loc.id,
    name: loc.name,
    ward: loc.ward,
    category: loc.category,
    department: loc.department as Department,
    coordinates: [Number(loc.latitude), Number(loc.longitude)] as LatLng,
    lastInspectedDate: loc.last_inspected_at ? localDay(Date.parse(loc.last_inspected_at)) : null,
    frequencyDays: Number(loc.frequency_days || 14),
    officerInstructions: loc.officer_instructions || undefined,
    history: [],
  }));

  const byId = new Map(reports.map(report => [report.id, report]));
  const assignments: WorkAssignment[] = (workOrdersRes.data || []).map((wo) => {
    const linked = byId.get(uuidToCaseId[wo.report_id]);
    return {
      id: wo.id,
      reportId: uuidToCaseId[wo.report_id] || wo.report_id,
      hotspotId: wo.hotspot_id || undefined,
      isPermanentAction: Boolean(wo.is_permanent_action),
      title: linked?.title || wo.notes || `Work order ${wo.id}`,
      department: linked?.department ?? 'sanitation',
      ward: linked?.ward || 'Tekkali',
      locationId: wo.hotspot_id || uuidToCaseId[wo.report_id] || wo.id,
      workerId: wo.worker_id || undefined,
      assignee: wo.worker_name || 'Assigned Worker',
      teamName: 'Field Crew',
      priority: wo.priority as Severity,
      status: wo.status as AssignmentStatus,
      dueDate: String(wo.due_at).slice(0, 10),
      createdAt: wo.created_at,
      notes: wo.notes || '',
      blockedReason: wo.blocked_reason || undefined,
    };
  });

  const staff: StaffMember[] = (workersRes.data || []).map((w) => ({
    id: w.id,
    profileId: w.profile_id || undefined,
    name: w.full_name,
    roleTitle: `${w.department.toUpperCase()} Field Team`,
    department: w.department as Department,
    phone: '—',
    availability: (w.availability_status as 'available' | 'busy' | 'off_duty') || 'available',
  }));

  // The visit cadence stays tied to the last actual inspection, even after dispatch.
  const inspections: Inspection[] = [];
  for (const loc of inspectionLocations) {
    const row = inspLocsRes.data?.find(r => r.id === loc.id);
    const visit = inspectionsRes.data?.find(v => v.location_id === loc.id);
    const completed = visit ? localDay(Date.parse(visit.inspected_at)) : undefined;
    const proactive = classifyInspectionLocation(loc).daysOverdue > 0;
    if (visit && completed && (!loc.lastInspectedDate || completed >= loc.lastInspectedDate)) {
      loc.lastInspectedDate = completed;
      loc.lastResult = visit.result;
      loc.history.push({ id: visit.id, date: completed, completedAt: visit.inspected_at, result: visit.result,
        inspector: staff.find(w => w.profileId === visit.worker_id)?.name || 'Field worker',
        notes: visit.notes || '', locationConfirmed: true, linkedReportId: uuidToCaseId[visit.linked_report_id] });
    }
    if (!row?.assigned_worker || !row.next_due_at) continue;
    const scheduledDate = localDay(Date.parse(row.next_due_at));
    const done = completed && completed >= scheduledDate;
    const inspector = staff.find(w => w.profileId === row.assigned_worker)?.name || 'Field worker';
    if (!done) loc.assignedWorker = inspector;
    inspections.push({
      id: 'visit-' + loc.id, locationId: loc.id, title: 'Scheduled inspection — ' + loc.name,
      locationLabel: loc.name, coordinates: loc.coordinates, department: loc.department, ward: loc.ward,
      workerId: row.assigned_worker, inspector, scheduledDate, proactive, instructions: loc.officerInstructions,
      status: done ? 'completed' : 'scheduled', completedDate: done ? completed : undefined,
      checklist: [], findings: done ? visit?.notes || '' : '',
    });
  }

  const notifications: OpsNotification[] = (notifsRes.data || []).map((n) => ({
    id: n.id,
    title: n.title,
    message: n.message,
    severity: 'medium',
    createdAt: n.created_at,
    read: Boolean(n.is_read),
    targetRole: (n.recipient_role as UserRole) || undefined,
    linkSection:
      n.related_entity_type === 'land'
        ? 'land'
        : n.related_entity_type === 'inspection'
        ? 'inspections'
        : n.related_entity_type === 'hotspot'
        ? 'recurring'
        : n.related_entity_type === 'assignment'
        ? 'assignments'
        : 'reports',
    linkId: n.related_entity_id || undefined,
  }));

  const settingsPatch: Partial<AppSettings> = {};
  for (const s of settingsRes.data || []) {
    if (s.key === 'overlapRadiusMeters') settingsPatch.overlapRadiusMeters = Number(s.value);
    if (s.key === 'duplicateRadiusMeters') settingsPatch.duplicateRadiusMeters = Number(s.value);
    if (s.key === 'nearbyIssueRadiusMeters') settingsPatch.nearbyIssueRadiusMeters = Number(s.value);
    if (s.key === 'overdueThresholdDays') settingsPatch.overdueThresholdDays = Number(s.value);
    if (s.key === 'recurringHotspotThreshold') settingsPatch.recurringHotspotThreshold = Number(s.value);
    if (s.key === 'heavyRainExpected') settingsPatch.heavyRainExpected = s.value === true || s.value === 'true';
    if (s.key === 'weatherSourceLabel' && typeof s.value === 'string') settingsPatch.weatherSourceLabel = s.value;
  }

  return {
    reports,
    reportIdToUuid,
    landParcels,
    inspectionLocations,
    inspections,
    assignments,
    staff,
    notifications,
    settingsPatch,
  };
}

async function readSupportHistory() {
  if (!supabase) throw new Error('Unable to read support.');
  const rows = [];
  const size = 500;
  for (;;) {
    const { data, error, count } = await supabase.from('activity_log')
      .select('id,report_id,actor_id,action', {count:'exact'}).eq('action', SUPPORT_ACTION)
      .order('id').range(rows.length, rows.length + size - 1);
    if (error) throw error;
    rows.push(...data);
    if (!data.length || (count === null ? data.length < size : rows.length >= count)) return rows;
  }
}

export async function recordSupport(reportId: string, actorId: string) {
  if (!supabase) throw new Error('Unable to connect.');
  const { error } = await supabase.from('activity_log').insert({
    report_id: reportId, actor_id: actorId, actor_role: 'citizen', action: SUPPORT_ACTION,
  });
  if (error && error.code !== '23505') throw error;
  return !error;
}

export async function insertRemoteReport(params: {
  report: UrbanReport;
  userId: string | null;
  actorRole: UserRole;
  isDemo?: boolean;
}): Promise<string> {
  if (!supabase || !params.userId) throw new Error('Log in to submit a report.');
  const { data, error } = await supabase
    .from('reports')
    .insert({
      case_id: params.report.id,
      title: params.report.title,
      category: params.report.category,
      department: params.report.department,
      description: params.report.description,
      location_name: params.report.landmark,
      ward: params.report.ward,
      latitude: params.report.coordinates[0],
      longitude: params.report.coordinates[1],
      severity: params.report.severity,
      status: params.report.status,
      reported_by: params.userId,
      reporter_label: params.report.reportedBy,
      is_public: true,
      is_demonstration: Boolean(params.isDemo),
      upvotes: params.report.upvotes,
    })
    .select('id')
    .single();

  if (error || !data) throw new Error(error?.message || 'Could not insert report.');

  await supabase.from('activity_log').insert({
    report_id: data.id,
    actor_id: params.userId,
    actor_role: params.actorRole,
    action: 'Case Reported',
    new_status: params.report.status,
    note: `Submitted at ${params.report.landmark}`,
  });

  await supabase.from('notifications').insert({
    recipient_role: 'officer',
    type: 'report_created',
    title: `New Report: ${params.report.id}`,
    message: `${params.report.title} — ${params.report.landmark}`,
    related_entity_type: 'report',
    related_entity_id: params.report.id,
  });

  return data.id;
}

export async function saveReportDetails(caseId: string, patch: {department?: Department; severity?: Severity}) {
  if (!supabase) throw new Error('Unable to connect.');
  const { error } = await supabase.from('reports').update({
    department: patch.department, severity: patch.severity, updated_at: new Date().toISOString(),
  }).eq('case_id', caseId).select('id').single();
  if (error) throw error;
}

export async function updateRemoteReportStatus(params: {
  caseId: string;
  status: ReportStatus;
  oldStatus?: string;
  note?: string;
  actorId: string | null;
  actorRole: UserRole;
}): Promise<void> {
  if (!supabase) return;
  const updatePayload: Record<string, unknown> = {
    status: params.status,
    updated_at: new Date().toISOString(),
  };
  if (params.status === 'verified_closed') updatePayload.closed_at = new Date().toISOString();
  if (params.status === 'rejected' && params.note) updatePayload.rejection_reason = params.note;

  const { data: rep, error } = await supabase
    .from('reports')
    .update(updatePayload)
    .eq('case_id', params.caseId)
    .select('id')
    .single();

  if (error || !rep) throw new Error(error?.message || 'Report update denied.');

  await supabase.from('activity_log').insert({
    report_id: rep.id,
    actor_id: params.actorId,
    actor_role: params.actorRole,
    action: `Status → ${params.status}`,
    old_status: params.oldStatus || null,
    new_status: params.status,
    note: params.note || null,
  });
}

export async function scheduleVisit(task: Inspection) {
  if (!supabase || !task.workerId) throw new Error('Missing staff account.');
  const { error } = await supabase.from('inspection_locations').update({
    assigned_worker: task.workerId, next_due_at: task.scheduledDate + 'T00:00:00+05:30',
    officer_instructions: task.instructions || null,
  }).eq('id', task.locationId).select('id').single();
  if (error) throw error;
  await supabase.from('notifications').insert({
    recipient_id: task.workerId, type: 'inspection_scheduled', title: task.title,
    message: 'Scheduled for ' + task.scheduledDate, related_entity_type: 'assignment', related_entity_id: task.id,
  });
}

export async function saveVisit(locationId: string, workerId: string, result: string, notes: string, reportId?: string) {
  if (!supabase) throw new Error('Unable to connect.');
  const { error } = await supabase.from('inspections').insert({
    location_id: locationId, worker_id: workerId, result, notes, linked_report_id: reportId ?? null,
  });
  if (error) throw error;
  await supabase.from('notifications').insert({
    recipient_role: 'officer', type: 'inspection_completed', title: 'Inspection completed',
    message: locationId + ' · ' + result.replace(/_/g, ' '), related_entity_type: 'inspection', related_entity_id: locationId,
  });
}

export async function insertRemoteWorkOrder(params: {
  caseId: string;
  woId: string;
  overrideReason?: string;
  workerName: string;
  workerId: string;
  dueDate: string;
  priority: Severity;
  notes: string;
  actorId: string | null;
  hotspotId?: string;
  isPermanentAction?: boolean;
}): Promise<void> {
  if (!supabase) return;
  const { data: rep } = await supabase
    .from('reports')
    .select('id')
    .eq('case_id', params.caseId)
    .single();
  if (!rep) throw new Error('Report unavailable.');
  if (params.overrideReason) {
    const { error } = await supabase.from('activity_log').insert({
      report_id: rep.id, actor_id: params.actorId, actor_role: 'officer',
      action: 'Inspection reserve override authorized',
      note: params.workerName + ' · ' + params.overrideReason,
    });
    if (error) throw error;
  }
  const { error: assignmentError } = await supabase.from('reports').update({
    assigned_worker: params.workerId ?? null,
    assigned_worker_name: params.workerName,
    due_at: `${params.dueDate}T18:00:00Z`,
    status: 'assigned',
    updated_at: new Date().toISOString(),
  }).eq('id', rep.id).select('id').single();
  if (assignmentError) throw assignmentError;

  const { error } = await supabase.from('work_orders').upsert({
    id: params.woId,
    report_id: rep.id,
    worker_id: params.workerId ?? null,
    worker_name: params.workerName,
    assigned_by: params.actorId,
    hotspot_id: params.hotspotId || null,
    is_permanent_action: Boolean(params.isPermanentAction),
    priority: params.priority,
    due_at: params.dueDate,
    status: 'pending',
    blocked_reason: null,
    notes: params.notes,
  });
  if (error) throw error;
}

export async function saveOrderProgress(id: string, status: AssignmentStatus, notes?: string, blockedReason?: string) {
  if (!supabase) throw new Error('Unable to connect.');
  const { error } = await supabase.from('work_orders').update({
    status, notes, blocked_reason: blockedReason || null, updated_at: new Date().toISOString(),
  }).eq('id', id).select('id').single();
  if (error) throw error;
}

export async function updateRemoteLandParcel(params: {
  parcelId: string;
  status: LandStatus;
  result: LandVerificationResult;
  notes: string;
  workerId: string | null;
  nextDueDate: string;
}): Promise<void> {
  if (!supabase) return;
  await supabase
    .from('land_parcels')
    .update({
      boundary_status: APP_TO_DB_LAND_STATUS[params.status] || 'verification_due',
      last_verified_at: new Date().toISOString(),
      next_verification_at: `${params.nextDueDate}T00:00:00Z`,
    })
    .eq('id', params.parcelId);

  await supabase.from('land_verifications').insert({
    parcel_id: params.parcelId,
    worker_id: params.workerId,
    result: params.result,
    notes: params.notes,
  });
}

export async function upsertRemoteSetting(
  key: string,
  value: unknown,
  userId: string | null
): Promise<void> {
  if (!supabase) return;
  const {error} = await supabase.from('settings').upsert({
    key,
    value,
    updated_by: userId,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

export async function updateRemoteWorkerAvailability(
  workerId: string,
  availability: 'available' | 'busy' | 'off_duty'
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('workers')
    .update({ availability_status: availability, updated_at: new Date().toISOString() })
    .eq('id', workerId).select('id').single();
  if (error) throw error;
}

/**
 * Subscribes to live Postgres row changes across operational tables so
 * Officer, Field Worker, and Citizen tabs stay synchronized automatically.
 */
export function subscribeToOpsChanges(onChange: () => void): () => void {
  if (!supabase) return () => {};
  const channel = supabase
    .channel('tekkali-ops-realtime')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'reports' }, onChange)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_log' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'work_orders' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'land_parcels' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'inspection_locations' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'inspections' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'workers' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, onChange)
    .subscribe();

  return () => {
    supabase?.removeChannel(channel);
  };
}
