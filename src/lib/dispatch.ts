import { isReportClosed, type InspectionLocation, type UrbanOpsState, type UrbanReport } from '../types/domain';
import { localDay, classifyInspectionLocation, computePriorityScore, type PriorityResult } from './geo';

export { localDay } from './geo';

export type DispatchItem = {
  id: string;
  title: string;
  department: UrbanReport['department'];
  coordinates: UrbanReport['coordinates'];
  inspection?: InspectionLocation;
  priority: PriorityResult;
};

export function buildDispatch(state: UrbanOpsState, hotspotCaseIds: Set<string>, nowMs: number) {
  const today = localDay(nowMs);
  const context = { nowMs, reports: state.reports, inspectionLocations: state.inspectionLocations,
    heavyRainExpected: state.settings.heavyRainExpected, hotspotCaseIds };
  const scores = new Map<string, PriorityResult>();
  const queue: DispatchItem[] = [];
  for (const report of state.reports) {
    const priority = computePriorityScore(report, context);
    scores.set(report.id, priority);
    if (!isReportClosed(report.status) && !report.assignedWorkerId && !report.assignedTo) {
      queue.push({ id: report.id, title: report.title, department: report.department, coordinates: report.coordinates, priority });
    }
  }

  const available = new Set(state.staff.filter(w => !w.availability || w.availability === 'available')
    .map(w => w.profileId || w.id));
  const committed = new Set<string>();
  const covered = new Set<string>();
  for (const order of state.assignments) {
    const created = Date.parse(order.createdAt);
    const dispatchedToday = Number.isFinite(created) && localDay(created) === today;
    const due = order.status !== 'completed' && order.dueDate <= today;
    if (order.workerId && (dispatchedToday || due)) committed.add(order.workerId);
  }
  for (const task of state.inspections) {
    if (!task.workerId || !task.locationId) continue;
    if (task.completedDate === today || (task.status !== 'completed' && task.scheduledDate === today)) {
      committed.add(task.workerId);
      if (task.proactive && (task.completedDate === today || available.has(task.workerId))) covered.add(task.workerId);
    }
  }
  let outstanding = 0;
  for (const loc of state.inspectionLocations) {
    if (classifyInspectionLocation(loc, nowMs).daysOverdue <= 0) continue;
    const task = state.inspections.find(i => i.locationId === loc.id && i.status !== 'completed' && i.workerId);
    if (!task?.workerId || task.scheduledDate !== today || !available.has(task.workerId)) outstanding++;
    queue.push({ id: loc.id, title: loc.name, department: loc.department, coordinates: loc.coordinates,
      inspection: loc, priority: computePriorityScore(loc, context) });
  }
  queue.sort((a,b) => b.priority.score - a.priority.score || b.priority.factors.risk - a.priority.factors.risk ||
    a.id.localeCompare(b.id));
  const target = Math.min(Math.ceil(available.size / 5), outstanding + covered.size);
  const remaining = Math.max(0, target - covered.size);
  const free = [...available].filter(id => !committed.has(id));
  const protectedWorkers = new Set(remaining ? free.slice(-remaining) : []);
  return { today, scores, queue, target, remaining, covered: covered.size, protectedWorkers, free,
    needsOverride(workerId: string) {
      return remaining > 0 && free.length <= remaining && free.includes(workerId);
    },
  };
}
