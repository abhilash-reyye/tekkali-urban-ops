export type Department = 'sanitation' | 'drainage' | 'traffic' | 'revenue';

export type UserRole = 'officer' | 'field_worker' | 'citizen';

export type Severity = 'low' | 'medium' | 'high' | 'critical';

export type ReportStatus =
  | 'reported'
  | 'under_review'
  | 'assigned'
  | 'in_progress'
  | 'work_completed'
  | 'verified_closed'
  | 'rejected'
  | 'reopened';

export type CasePriorityLevel = 'P1 Urgent' | 'P2 High' | 'P3 Normal' | 'P4 Low';

export type IntakeChannel =
  | 'citizen_app'
  | 'call_desk'
  | 'whatsapp_voice'
  | 'field_log'
  | 'satellite_check';

export type InspectionStatus = 'scheduled' | 'in_progress' | 'completed' | 'flagged';

export type OverdueClassification =
  | 'current'
  | 'due_soon'
  | 'overdue'
  | 'critically_overdue'
  | 'never_inspected';

export type InspectionResult =
  | 'satisfactory'
  | 'issue_found'
  | 'blocked'
  | 'encroachment_suspected'
  | 'not_accessible'
  | 'unsafe_to_inspect';

export interface InspectionHistoryRecord {
  id: string;
  date: string; // YYYY-MM-DD
  completedAt: string; // ISO
  inspector: string;
  result: InspectionResult;
  notes: string;
  evidenceDataUrl?: string;
  evidenceFileName?: string;
  linkedReportId?: string;
  locationConfirmed: boolean;
}

export interface InspectionLocation {
  id: string; // e.g. TKL-LOC-01
  name: string;
  ward: string;
  category: string;
  department: Department;
  coordinates: LatLng;
  lastInspectedDate: string | null; // null = Never Inspected
  frequencyDays: number;
  lastResult?: InspectionResult;
  assignedWorker?: string;
  lastEvidenceDataUrl?: string;
  lastEvidenceFileName?: string;
  officerInstructions?: string;
  comparisonTag?: 'street_a' | 'street_b';
  history: InspectionHistoryRecord[];
}

export type AssignmentStatus = 'pending' | 'accepted' | 'in_progress' | 'blocked' | 'completed';

export type LandStatus =
  | 'clear'
  | 'under_verification'
  | 'flagged'
  | 'encroached'
  | 'disputed';

export type LandVerificationResult =
  | 'boundary_intact'
  | 'encroachment_suspected'
  | 'encroachment_confirmed'
  | 'markers_missing'
  | 'not_accessible';

export interface LandVerificationEntry {
  id: string;
  date: string;
  completedAt: string;
  inspector: string;
  result: LandVerificationResult;
  notes: string;
  evidenceDataUrl?: string;
  evidenceFileName?: string;
  linkedReportId?: string;
}

export type NavSection =
  | 'map'
  | 'reports'
  | 'inspections'
  | 'assignments'
  | 'recurring'
  | 'land'
  | 'analytics'
  | 'settings';

export type LatLng = [number, number];

export interface RoadSegment {
  id: string; // e.g., TKL-RD-01
  name: string;
  ward: string;
  classification: 'NH-16 Corridor' | 'Arterial' | 'Collector' | 'Local Street';
  lengthMeters: number;
  widthMeters: number;
  path: LatLng[];
  lastSweptDate: string;
  trafficStatus: 'free' | 'moderate' | 'congested' | 'obstructed';
}

export interface DrainLine {
  id: string; // e.g., TKL-DR-01
  name: string;
  ward: string;
  catchment: string;
  type: 'Primary Box Drain' | 'Covered Roadside' | 'Open Stormwater';
  linkedSegmentId?: string;
  path: LatLng[];
  lastDesiltedDate: string;
  condition: 'clear' | 'silted' | 'blocked' | 'overflowing';
}

export interface GovernmentLandParcel {
  id: string; // e.g., TKL-GL-01
  surveyNo: string; // e.g., Sy.No. 142/2B
  name: string;
  ward: string;
  classification:
    | 'Drain Reserve'
    | 'Road Margin'
    | 'Municipal Poramboke'
    | 'Civic Facility'
    | 'Tank Bed / Canal';
  areaSqm: number;
  status: LandStatus;
  lastVerifiedDate: string;
  verificationFrequencyDays?: number;
  nextVerificationDueDate?: string;
  assignedWorker?: string;
  officerInstructions?: string;
  authorizedUse: string;
  currentObservation: string;
  boundary: LatLng[];
  center: LatLng;
  baselineNote: string;
  verificationHistory?: LandVerificationEntry[];
}

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  actorRole?: UserRole | 'system';
  action: string;
  note?: string;
}

export interface ResolutionRating {
  stars: number; // 1-5
  comment?: string;
  ratedAt: string;
}

export interface EvidencePhoto {
  id: string;
  fileName: string;
  caption: string;
  takenAt: string;
  dataUrl: string;
  isDemo?: boolean;
}

export interface UrbanReport {
  id: string; // e.g., TKL-2026-0101
  title: string;
  description: string;
  department: Department;
  category: string;
  severity: Severity;
  status: ReportStatus;
  channel: IntakeChannel;
  ward: string;
  landmark: string;
  segmentId?: string;
  parcelId?: string;
  drainId?: string;
  coordinates: LatLng;
  reportedBy: string;
  reporterPhone?: string;
  reportedAt: string; // ISO string
  updatedAt: string;
  slaHours: number;
  assignedWorkerId?: string;
  assignedTo?: string;
  dueDate?: string;
  priorityOverride?: CasePriorityLevel;
  rejectionReason?: string;
  cannotCompleteReason?: string;
  ownerKey?: string; // e.g. 'demo_citizen' for Citizen "My Reports"
  citizenRating?: ResolutionRating;
  resolutionNote?: string;
  resolutionProofName?: string;
  resolutionProofDataUrl?: string;
  evidenceNote?: string;
  evidencePhotos?: EvidencePhoto[];
  activityLog?: ActivityLogEntry[];
  isDemonstration?: boolean;
  isPublic: boolean;
  upvotes: number;
  supportedByMe?: boolean;
  remoteId?: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  checked: boolean;
}

export interface Inspection {
  id: string; // e.g., INS-2026-041
  title: string;
  department: Department;
  ward: string;
  locationLabel: string;
  locationId?: string;
  priority?: Severity;
  instructions?: string;
  result?: InspectionResult;
  segmentId?: string;
  parcelId?: string;
  coordinates: LatLng;
  inspector: string;
  workerId?: string;
  proactive?: boolean;
  scheduledDate: string;
  completedDate?: string;
  status: InspectionStatus;
  linkedReportId?: string;
  findings: string;
  checklist: ChecklistItem[];
}

export interface WorkAssignment {
  id: string; // e.g., WO-2026-301
  reportId: string;
  hotspotId?: string;
  isPermanentAction?: boolean;
  title: string;
  department: Department;
  ward: string;
  locationId: string; // Segment or Parcel ID
  workerId?: string;
  assignee: string;
  teamName: string;
  priority: Severity;
  status: AssignmentStatus;
  dueDate: string;
  createdAt: string;
  sequenceDependency?: string; // e.g., Wait for Sanitation clearance on TKL-RD-02
  blockedReason?: string;
  notes: string;
  proofPhotoName?: string;
  proofPhotoDataUrl?: string;
  completedAt?: string;
}

export interface OpsNotification {
  id: string;
  title: string;
  message: string;
  department?: Department;
  severity: Severity;
  createdAt: string;
  read: boolean;
  targetRole?: UserRole | 'all';
  linkSection: NavSection;
  linkId?: string;
}

export interface StaffMember {
  profileId?: string;
  id: string;
  name: string;
  roleTitle: string;
  department: Department;
  phone: string;
  availability?: 'available' | 'busy' | 'off_duty';
}

export interface LayerVisibility {
  sanitation: boolean;
  drainage: boolean;
  traffic: boolean;
  revenue: boolean;
  overdueInspections: boolean;
  recurringHotspots: boolean;
  roadSegments: boolean;
  drainLines: boolean;
  landParcels: boolean;
  overlaps: boolean;
}

export interface AppSettings {
  baseLayer: 'osm' | 'carto_light';
  defaultLayers: LayerVisibility;
  overlapRadiusMeters: number;
  duplicateRadiusMeters: number;
  nearbyIssueRadiusMeters: number;
  overdueThresholdDays: number;
  recurringHotspotThreshold: number;
  heavyRainExpected: boolean;
  weatherSourceLabel: string;
  defaultRoleOnStartup: UserRole;
  seniorMode: boolean;
  supabaseUrl: string;
  supabaseAnonKeyConfigured: boolean;
  showSampleBadge: boolean;
}

export type HotspotStatus =
  | 'detected'
  | 'accepted'
  | 'action_in_progress'
  | 'monitoring'
  | 'reopened'
  | 'resolved'
  | 'dismissed';

export interface HotspotTimelineEntry {
  id: string;
  timestamp: string;
  actor: string;
  actorRole?: UserRole | 'system';
  action: string;
  note?: string;
}

export interface HotspotRecord {
  hotspotId: string;
  status: HotspotStatus;
  acceptedRecommendation?: string;
  assignedDept?: Department;
  assignedWorker?: string;
  targetDate?: string;
  permanentActionWoId?: string;
  fixCompletedAt?: string;
  followUpDays: number;
  followUpUntil?: string;
  dismissReason?: string;
  timeline: HotspotTimelineEntry[];
}

export interface UrbanOpsState {
  roadSegments: RoadSegment[];
  drainLines: DrainLine[];
  landParcels: GovernmentLandParcel[];
  reports: UrbanReport[];
  inspectionLocations: InspectionLocation[];
  inspections: Inspection[];
  assignments: WorkAssignment[];
  hotspotRecords: Record<string, HotspotRecord>;
  notifications: OpsNotification[];
  staff: StaffMember[];
  settings: AppSettings;
  lastUpdated: string;
}

export interface OverlapCluster {
  id: string;
  locationKey: string;
  locationLabel: string;
  center: LatLng;
  reportIds: string[];
  departments: Department[];
  recommendedOrder: string;
  highestSeverity: Severity;
}

export interface RecurringHotspot {
  id: string; // Deterministic ID e.g. HS-SAN-18605-84234
  key: string;
  category: string;
  department: Department;
  locationLabel: string;
  ward: string;
  coordinates: LatLng;
  segmentId?: string;
  parcelId?: string;
  reports: UrbanReport[];
  linkedCaseIds: string[];
  openCount: number;
  resolvedCount: number;
  reopenedCount: number;
  firstReportedAt: string;
  lastReportedAt: string;
  avgDaysBetween: number;
  mostCommonDayOfWeek: string;
  status: HotspotStatus;
  patternSummary: string;
  recommendations: string[];
  departments: Department[];
  highestSeverity: Severity;
  acceptedRecommendation?: string;
  assignedDept?: Department;
  assignedWorker?: string;
  targetDate?: string;
  permanentActionWoId?: string;
  fixCompletedAt?: string;
  followUpDays: number;
  followUpUntil?: string;
  dismissReason?: string;
  timeline: HotspotTimelineEntry[];
}

export const HOTSPOT_STATUS_META: Record<
  HotspotStatus,
  { label: string; bg: string; border: string; color: string }
> = {
  detected: { label: 'Detected', bg: '#fdf1ee', border: '#ebc2b7', color: '#a32e19' },
  accepted: { label: 'Accepted', bg: '#edf4f7', border: '#bfd5df', color: '#1e5c7a' },
  action_in_progress: {
    label: 'Action In Progress',
    bg: '#fcf5e6',
    border: '#ebd29b',
    color: '#92400e',
  },
  monitoring: { label: 'Follow-Up Monitoring', bg: '#eef5ee', border: '#c4dcc5', color: '#166534' },
  reopened: { label: 'Reopened (Fix Failed)', bg: '#fdf0ee', border: '#f0c7c2', color: '#b42318' },
  resolved: { label: 'Resolved', bg: '#eef5ee', border: '#c4dcc5', color: '#166534' },
  dismissed: { label: 'Dismissed', bg: '#f2f2ef', border: '#d6cfc1', color: '#4e525a' },
};

export const DEPARTMENT_META: Record<
  Department,
  {
    label: string;
    shortLabel: string;
    description: string;
    color: string;
    bg: string;
    border: string;
    categories: string[];
  }
> = {
  sanitation: {
    label: 'Sanitation',
    shortLabel: 'Sanitation',
    description: 'Garbage accumulation & waste management',
    color: '#b45309',
    bg: '#fcf5e6',
    border: '#ebd29b',
    categories: [
      'Garbage Accumulation',
      'Overflowing Bin',
      'Missed Collection Route',
      'Construction Debris Dumping',
      'Drain-side Waste Dumping',
    ],
  },
  drainage: {
    label: 'Drainage',
    shortLabel: 'Drainage',
    description: 'Blocked drains and waterlogging',
    color: '#1e5c7a',
    bg: '#edf4f7',
    border: '#bfd5df',
    categories: [
      'Blocked Stormwater Drain',
      'Waterlogging on Road',
      'Damaged Drain Slab / Grate',
      'Silted Outfall Channel',
      'Culvert Obstruction',
    ],
  },
  traffic: {
    label: 'Traffic',
    shortLabel: 'Traffic',
    description: 'Road congestion and accessibility',
    color: '#b42318',
    bg: '#fdf0ee',
    border: '#f0c7c2',
    categories: [
      'Peak-hour Bottleneck',
      'Road Obstruction / Stalled Access',
      'Illegal Parking Blocking Lane',
      'Damaged Road Surface',
      'School / Hospital Access Issue',
    ],
  },
  revenue: {
    label: 'Government Land',
    shortLabel: 'Land',
    description: 'Government land monitoring',
    color: '#3f6212',
    bg: '#f2f6eb',
    border: '#cfe0b4',
    categories: [
      'Unauthorized Structure',
      'Drain Margin Encroachment',
      'Boundary Fence Shift',
      'Illegal Commercial Stall',
      'Poramboke Dumping / Alteration',
    ],
  },
};

export const ROLE_META: Record<
  UserRole,
  { label: string; shortLabel: string; description: string; demoActor: string }
> = {
  officer: {
    label: 'Municipal Officer',
    shortLabel: 'Officer',
    description: 'Full operational control, assignments, verification, land register, and analytics',
    demoActor: 'K. Venkateswara Rao (Commissioner Desk)',
  },
  field_worker: {
    label: 'Field Worker',
    shortLabel: 'Field',
    description: 'Assigned work queue, street inspections, quick field logging, and proof upload',
    demoActor: 'P. Srinivasa Rao (Ward Field Team B)',
  },
  citizen: {
    label: 'Citizen',
    shortLabel: 'Citizen',
    description: 'Report civic issues via map or call-desk mode, track status, and inspect public boundaries',
    demoActor: 'Public Resident View (No login required)',
  },
};

export const STATUS_ORDER: ReportStatus[] = [
  'reported',
  'under_review',
  'assigned',
  'in_progress',
  'work_completed',
  'verified_closed',
  'rejected',
  'reopened',
];

export const STATUS_LABELS: Record<ReportStatus, string> = {
  reported: 'Reported',
  under_review: 'Under Review',
  assigned: 'Assigned',
  in_progress: 'In Progress',
  work_completed: 'Work Completed',
  verified_closed: 'Verified and Closed',
  rejected: 'Rejected',
  reopened: 'Reopened',
};

export function isReportClosed(status: ReportStatus): boolean {
  return status === 'verified_closed' || status === 'rejected';
}

export const CURRENT_DEMO_CITIZEN_KEY = 'demo_citizen';
export const CURRENT_DEMO_CITIZEN_NAME = 'A. Lakshmi Narayana (Demo Citizen)';
export const CURRENT_DEMO_WORKER_NAME = 'P. Srinivasa Rao';

export const INSPECTION_RESULT_LABELS: Record<InspectionResult, string> = {
  satisfactory: 'Satisfactory',
  issue_found: 'Issue Found',
  blocked: 'Blocked',
  encroachment_suspected: 'Encroachment Suspected',
  not_accessible: 'Not Accessible',
  unsafe_to_inspect: 'Unsafe to Inspect',
};

export const OVERDUE_CLASS_META: Record<
  OverdueClassification,
  { label: string; bg: string; border: string; color: string }
> = {
  current: { label: 'Current', bg: '#eef5ee', border: '#c4dcc5', color: '#166534' },
  due_soon: { label: 'Due Soon', bg: '#edf4f7', border: '#bfd5df', color: '#1e5c7a' },
  overdue: { label: 'Overdue', bg: '#fcf5e6', border: '#ebd29b', color: '#92400e' },
  critically_overdue: {
    label: 'Critically Overdue',
    bg: '#fdf0ee',
    border: '#f0c7c2',
    color: '#b42318',
  },
  never_inspected: {
    label: 'Never Inspected',
    bg: '#f6f6f4',
    border: '#d2d2cc',
    color: '#4e525a',
  },
};

export const LAND_VERIFICATION_LABELS: Record<LandVerificationResult, string> = {
  boundary_intact: 'Boundary Intact',
  encroachment_suspected: 'Encroachment Suspected',
  encroachment_confirmed: 'Encroachment Confirmed',
  markers_missing: 'Boundary Markers Missing',
  not_accessible: 'Not Accessible',
};

export const LAND_STATUS_LABELS: Record<LandStatus, string> = {
  clear: 'Verified',
  under_verification: 'Verification Due',
  flagged: 'Encroachment Suspected',
  encroached: 'Encroachment Confirmed',
  disputed: 'Disputed',
};

export const ALL_CATEGORIES: { department: Department; category: string }[] = (
  ['sanitation', 'drainage', 'traffic', 'revenue'] as Department[]
).flatMap((department) =>
  DEPARTMENT_META[department].categories.map((category) => ({ department, category }))
);

export const CHANNEL_LABELS: Record<IntakeChannel, string> = {
  citizen_app: 'Web / Mobile App',
  call_desk: 'Helpline Call Desk',
  whatsapp_voice: 'WhatsApp / Voice Note',
  field_log: 'Field Staff Log',
  satellite_check: 'Satellite / Boundary Diff',
};
