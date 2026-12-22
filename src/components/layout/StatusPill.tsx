import React from 'react';
import {
  AssignmentStatus,
  CasePriorityLevel,
  Department,
  DEPARTMENT_META,
  HOTSPOT_STATUS_META,
  HotspotStatus,
  InspectionStatus,
  LandStatus,
  OVERDUE_CLASS_META,
  OverdueClassification,
  ReportStatus,
  Severity,
  STATUS_LABELS,
} from '../../types/domain';

/**
 * Restrained marker/chart colors — one calm semantic cue per department,
 * never plastered as rainbow UI pills across every row.
 */
export const DEPT_COLORS: Record<Department, string> = {
  sanitation: '#b45309',
  drainage: '#1e5c7a',
  traffic: '#c23b22',
  revenue: '#3f6212',
};

export const DEPT_LABELS: Record<Department, string> = {
  sanitation: 'Sanitation',
  drainage: 'Drainage',
  traffic: 'Traffic',
  revenue: 'Land',
};

const DotLabel: React.FC<{ color: string; children: React.ReactNode; className?: string }> = ({
  color,
  children,
  className = '',
}) => (
  <span className={`inline-flex items-center gap-1.5 text-[12px] font-medium whitespace-nowrap ${className}`}>
    <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
    <span>{children}</span>
  </span>
);

export const DeptBadge: React.FC<{ department: Department; compact?: boolean }> = ({
  department,
  compact = false,
}) => (
  <DotLabel color={DEPT_COLORS[department]} className="text-[#4e525a]">
    {compact ? DEPT_LABELS[department] : DEPARTMENT_META[department].label}
  </DotLabel>
);

const SEVERITY_STYLE: Record<Severity, { color: string; text: string; label: string }> = {
  critical: { color: '#b42318', text: 'text-[#b42318]', label: 'Critical' },
  high: { color: '#b45309', text: 'text-[#9a5204]', label: 'High' },
  medium: { color: '#6e737d', text: 'text-[#4e525a]', label: 'Medium' },
  low: { color: '#9ca3af', text: 'text-[#6e737d]', label: 'Low' },
};

export const SeverityBadge: React.FC<{ severity: Severity }> = ({ severity }) => {
  const s = SEVERITY_STYLE[severity];
  return (
    <span className={`text-[12px] font-medium whitespace-nowrap ${s.text}`}>
      {s.label}
    </span>
  );
};

const STATUS_DOT: Record<ReportStatus, string> = {
  reported: '#6e737d',
  under_review: '#1e5c7a',
  assigned: '#b45309',
  in_progress: '#c23b22',
  work_completed: '#166534',
  verified_closed: '#111214',
  rejected: '#b42318',
  reopened: '#b45309',
};

const STATUS_TEXT: Record<ReportStatus, string> = {
  reported: 'text-[#4e525a]',
  under_review: 'text-[#1e5c7a]',
  assigned: 'text-[#9a5204]',
  in_progress: 'text-[#a32e19]',
  work_completed: 'text-[#166534]',
  verified_closed: 'text-[#4e525a]',
  rejected: 'text-[#b42318]',
  reopened: 'text-[#9a5204]',
};

export const ReportStatusBadge: React.FC<{ status: ReportStatus }> = ({ status }) => (
  <DotLabel color={STATUS_DOT[status]} className={STATUS_TEXT[status]}>
    {STATUS_LABELS[status]}
  </DotLabel>
);

const PRIORITY_TEXT: Record<CasePriorityLevel, string> = {
  'P1 Urgent': 'text-[#b42318] font-semibold',
  'P2 High': 'text-[#9a5204] font-medium',
  'P3 Normal': 'text-[#4e525a]',
  'P4 Low': 'text-[#6e737d]',
};

export const PriorityBadge: React.FC<{ level: CasePriorityLevel }> = ({ level }) => (
  <span className={`text-[12px] whitespace-nowrap tabular-nums ${PRIORITY_TEXT[level]}`}>
    {level}
  </span>
);

const ASSIGNMENT_META: Record<AssignmentStatus, { color: string; text: string; label: string }> = {
  pending: { color: '#6e737d', text: 'text-[#4e525a]', label: 'Pending' },
  accepted: { color: '#1e5c7a', text: 'text-[#1e5c7a]', label: 'Accepted' },
  in_progress: { color: '#c23b22', text: 'text-[#a32e19]', label: 'In progress' },
  blocked: { color: '#b42318', text: 'text-[#b42318]', label: 'Blocked' },
  completed: { color: '#166534', text: 'text-[#166534]', label: 'Completed' },
};

export const AssignmentStatusBadge: React.FC<{ status: AssignmentStatus }> = ({ status }) => {
  const s = ASSIGNMENT_META[status];
  return (
    <DotLabel color={s.color} className={s.text}>
      {s.label}
    </DotLabel>
  );
};

const INSPECTION_META: Record<InspectionStatus, { color: string; text: string; label: string }> = {
  scheduled: { color: '#6e737d', text: 'text-[#4e525a]', label: 'Scheduled' },
  in_progress: { color: '#1e5c7a', text: 'text-[#1e5c7a]', label: 'In progress' },
  flagged: { color: '#b42318', text: 'text-[#b42318]', label: 'Flagged' },
  completed: { color: '#166534', text: 'text-[#166534]', label: 'Completed' },
};

export const InspectionStatusBadge: React.FC<{ status: InspectionStatus }> = ({ status }) => {
  const s = INSPECTION_META[status];
  return (
    <DotLabel color={s.color} className={s.text}>
      {s.label}
    </DotLabel>
  );
};

const LAND_META: Record<LandStatus, { color: string; text: string; label: string }> = {
  clear: { color: '#166534', text: 'text-[#166534]', label: 'Verified' },
  under_verification: { color: '#1e5c7a', text: 'text-[#1e5c7a]', label: 'Due soon' },
  flagged: { color: '#b45309', text: 'text-[#9a5204]', label: 'Suspected' },
  encroached: { color: '#b42318', text: 'text-[#b42318]', label: 'Confirmed' },
  disputed: { color: '#6e737d', text: 'text-[#4e525a]', label: 'Disputed' },
};

export const LandStatusBadge: React.FC<{ status: LandStatus }> = ({ status }) => {
  const s = LAND_META[status];
  return (
    <DotLabel color={s.color} className={s.text}>
      {s.label}
    </DotLabel>
  );
};

export const OverdueClassBadge: React.FC<{ classification: OverdueClassification }> = ({
  classification,
}) => {
  const m = OVERDUE_CLASS_META[classification];
  const color =
    classification === 'critically_overdue'
      ? '#b42318'
      : classification === 'overdue' || classification === 'never_inspected'
      ? '#b45309'
      : classification === 'due_soon'
      ? '#1e5c7a'
      : '#166534';
  return (
    <DotLabel color={color} className="text-[#4e525a]">
      {m.label}
    </DotLabel>
  );
};

export const HotspotStatusBadge: React.FC<{ status: HotspotStatus }> = ({ status }) => {
  const m = HOTSPOT_STATUS_META[status];
  return (
    <DotLabel color={m.color} className="text-[#4e525a]">
      {m.label}
    </DotLabel>
  );
};
