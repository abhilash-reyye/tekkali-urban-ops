import { isReportClosed, type UrbanReport, type UserRole } from '../types/domain';

export const SUPPORT_ACTION = 'Citizen supported report';

export function canSupport(report: UrbanReport, role: UserRole, accountId?: string) {
  return role === 'citizen' && !!accountId && report.ownerKey !== accountId &&
    !report.supportedByMe && !isReportClosed(report.status);
}

// Older installations may have duplicate activity rows. Never count a person twice.
export function indexSupport(rows: {report_id: string; actor_id: string | null; action: string}[]) {
  const voters = new Map<string, Set<string>>();
  for (const row of rows) {
    if (row.action !== SUPPORT_ACTION || !row.actor_id) continue;
    const ids = voters.get(row.report_id) ?? new Set<string>();
    ids.add(row.actor_id);
    voters.set(row.report_id, ids);
  }
  return voters;
}
