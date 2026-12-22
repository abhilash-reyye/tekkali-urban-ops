import { isReportClosed, LatLng, UrbanReport } from '../types/domain';

export function formatCoord(coord: LatLng): string {
  return `${coord[0].toFixed(5)}° N, ${coord[1].toFixed(5)}° E`;
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function getSlaState(report: UrbanReport): {
  label: string;
  breached: boolean;
  hoursRemaining: number;
} {
  if (isReportClosed(report.status)) {
    return { label: report.status === 'rejected' ? 'Rejected' : 'Closed', breached: false, hoursRemaining: 0 };
  }
  const dueMs = new Date(report.reportedAt).getTime() + report.slaHours * 3600 * 1000;
  const remHours = (dueMs - Date.now()) / 3600000;
  if (remHours < 0) {
    return {
      label: `Overdue ${Math.abs(Math.round(remHours))}h`,
      breached: true,
      hoursRemaining: remHours,
    };
  }
  if (remHours < 6) {
    return {
      label: `${Math.max(1, Math.round(remHours))}h left`,
      breached: false,
      hoursRemaining: remHours,
    };
  }
  return {
    label: `${Math.round(remHours)}h left`,
    breached: false,
    hoursRemaining: remHours,
  };
}

export function formatArea(sqm: number): string {
  const acres = sqm / 4046.8564224;
  return `${sqm.toLocaleString('en-IN')} sq.m (${acres.toFixed(2)} ac)`;
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

export function exportReportsCsv(reports: UrbanReport[]): void {
  const headers = [
    'Report ID',
    'Title',
    'Department',
    'Category',
    'Severity',
    'Status',
    'Channel',
    'Ward',
    'Landmark',
    'Segment ID',
    'Parcel ID',
    'Latitude',
    'Longitude',
    'Reported By',
    'Reported At',
    'Assigned To',
    'SLA Hours',
  ];
  const escape = (v: string | number | undefined) => {
    const s = String(v ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const rows = reports.map((r) =>
    [
      r.id,
      r.title,
      r.department,
      r.category,
      r.severity,
      r.status,
      r.channel,
      r.ward,
      r.landmark,
      r.segmentId,
      r.parcelId,
      r.coordinates[0].toFixed(6),
      r.coordinates[1].toFixed(6),
      r.reportedBy,
      r.reportedAt,
      r.assignedTo,
      r.slaHours,
    ]
      .map(escape)
      .join(',')
  );

  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tekkali-urban-reports-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
