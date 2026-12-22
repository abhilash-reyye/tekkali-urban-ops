import {
  CasePriorityLevel,
  Department,
  GovernmentLandParcel,
  HotspotRecord,
  HotspotStatus,
  InspectionLocation,
  isReportClosed,
  LatLng,
  OverlapCluster,
  OverdueClassification,
  RecurringHotspot,
  RoadSegment,
  Severity,
  UrbanReport,
} from '../types/domain';

const EARTH_RADIUS_M = 6371000;

export function haversineMeters(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pointToSegmentDistance(p: LatLng, a: LatLng, b: LatLng): number {
  const [px, py] = p;
  const [ax, ay] = a;
  const [bx, by] = b;
  const dx = bx - ax;
  const dy = by - ay;
  if (dx === 0 && dy === 0) return haversineMeters(p, a);
  let t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy);
  t = Math.max(0, Math.min(1, t));
  return haversineMeters(p, [ax + t * dx, ay + t * dy]);
}

export function findNearestRoadSegment(
  coord: LatLng,
  segments: RoadSegment[]
): { segment: RoadSegment; distance: number } | null {
  let best: { segment: RoadSegment; distance: number } | null = null;
  for (const segment of segments) {
    let minD = Infinity;
    for (let i = 0; i < segment.path.length - 1; i++) {
      const d = pointToSegmentDistance(coord, segment.path[i], segment.path[i + 1]);
      if (d < minD) minD = d;
    }
    if (!best || minD < best.distance) {
      best = { segment, distance: minD };
    }
  }
  return best;
}

export function pointInPolygon(point: LatLng, polygon: LatLng[]): boolean {
  const [lat, lng] = point;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [lati, lngi] = polygon[i];
    const [latj, lngj] = polygon[j];
    const intersect =
      lngi > lng !== lngj > lng &&
      lat < ((latj - lati) * (lng - lngi)) / (lngj - lngi + 1e-12) + lati;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function findContainingParcel(
  coord: LatLng,
  parcels: GovernmentLandParcel[]
): GovernmentLandParcel | null {
  for (const parcel of parcels) {
    if (pointInPolygon(coord, parcel.boundary)) return parcel;
  }
  return null;
}

const SEVERITY_RANK: Record<Severity, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

export function higherSeverity(a: Severity, b: Severity): Severity {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}

function recommendedSequence(depts: Department[]): string {
  const has = (d: Department) => depts.includes(d);
  const steps: string[] = [];
  if (has('revenue')) steps.push('Verify/clear public boundary');
  if (has('sanitation')) steps.push('Clear waste accumulation');
  if (has('drainage')) steps.push('Desilt/unblock storm drain');
  if (has('traffic')) steps.push('Restore lane flow & signage');
  return steps.join(' → ');
}

/**
 * Dynamically detects cross-department spatial overlaps from active reports.
 * Groups reports sharing the same Segment/Parcel ID OR lying within radiusMeters
 * when at least two distinct departments are affected.
 */
export function detectOverlapClusters(
  reports: UrbanReport[],
  radiusMeters: number
): OverlapCluster[] {
  const active = reports.filter((r) => !isReportClosed(r.status));
  const visited = new Set<string>();
  const clusters: OverlapCluster[] = [];

  for (let i = 0; i < active.length; i++) {
    const seed = active[i];
    if (visited.has(seed.id)) continue;

    const group: UrbanReport[] = [seed];
    visited.add(seed.id);

    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const candidate of active) {
        if (visited.has(candidate.id)) continue;
        const matches = group.some((member) => {
          const sameSegment =
            member.segmentId && candidate.segmentId && member.segmentId === candidate.segmentId;
          const sameParcel =
            member.parcelId && candidate.parcelId && member.parcelId === candidate.parcelId;
          const close =
            haversineMeters(member.coordinates, candidate.coordinates) <= radiusMeters;
          return Boolean(sameSegment || sameParcel || close);
        });
        if (matches) {
          group.push(candidate);
          visited.add(candidate.id);
          expanded = true;
        }
      }
    }

    const depts = Array.from(new Set(group.map((r) => r.department)));
    if (depts.length >= 2) {
      const avgLat = group.reduce((s, r) => s + r.coordinates[0], 0) / group.length;
      const avgLng = group.reduce((s, r) => s + r.coordinates[1], 0) / group.length;
      const highest = group.reduce<Severity>(
        (acc, r) => higherSeverity(acc, r.severity),
        'low'
      );
      const locationKey =
        group.find((r) => r.segmentId)?.segmentId ||
        group.find((r) => r.parcelId)?.parcelId ||
        group[0].ward;
      const locationLabel = group[0].landmark || group[0].ward;

      clusters.push({
        id: `OVL-${locationKey}-${clusters.length + 1}`,
        locationKey,
        locationLabel,
        center: [avgLat, avgLng],
        reportIds: group.map((r) => r.id),
        departments: depts,
        recommendedOrder: recommendedSequence(depts),
        highestSeverity: highest,
      });
    }
  }

  return clusters.sort((a, b) => b.reportIds.length - a.reportIds.length);
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function getRecommendedFixes(category: string, department: Department): string[] {
  const cat = category.toLowerCase();
  if (department === 'sanitation' || cat.includes('garbage') || cat.includes('bin') || cat.includes('waste')) {
    return [
      'Place a covered secondary dustbin at this spot',
      'Increase morning/evening collection frequency',
      'Identify primary dumping source (market/shops/households)',
      'Schedule resident awareness & enforcement visit',
    ];
  }
  if (department === 'drainage' || cat.includes('drain') || cat.includes('waterlog') || cat.includes('culvert')) {
    return [
      'Fully desilt the stormwater drain section',
      'Repair damaged drain cover slab or grate',
      'Increase pre-monsoon inspection frequency',
      'Stop upstream solid waste from entering the drain inlet',
    ];
  }
  if (department === 'traffic' || cat.includes('traffic') || cat.includes('parking') || cat.includes('bottleneck') || cat.includes('access')) {
    return [
      'Review kerb parking and mark no-parking zones',
      'Deploy traffic personnel during peak morning/evening hours',
      'Clear permanent roadside obstructions on turning curve',
      'Repair waterlogged or eroded road shoulder section',
    ];
  }
  return [
    'Verify official cadastral boundary with survey stones',
    'Install government land boundary markers / signage',
    'Schedule formal Mandal Revenue inspection',
    'Record formal notice or enforcement action',
  ];
}

function makeHotspotId(dept: Department, lat: number, lng: number, category: string): string {
  const prefix = dept.slice(0, 3).toUpperCase();
  const catCode = category
    .replace(/[^A-Za-z]/g, '')
    .slice(0, 3)
    .toUpperCase();
  const latCode = Math.round(lat * 1000);
  const lngCode = Math.round(lng * 1000);
  return `HS-${prefix}-${catCode}-${latCode}-${lngCode}`;
}

/**
 * Counts how many reopenings occurred across a cluster of reports
 * (checks current status === 'reopened' plus activity log reopen entries).
 */
export function countReportReopenings(r: UrbanReport): number {
  const logReopens = (r.activityLog || []).filter((a) =>
    a.action.toLowerCase().includes('reopen')
  ).length;
  return Math.max(logReopens, r.status === 'reopened' ? 1 : 0);
}

/**
 * Phase 5 Recurring Hotspot Detection (100% live from stored report records):
 * Groups reports of the SAME category within a 100m Haversine radius.
 * Qualifies as a hotspot when:
 *  - 3+ reports share the category within 100m, OR
 *  - 2+ reopenings occurred at that location after closure.
 */
export function computeRecurringHotspots(
  reports: UrbanReport[],
  hotspotRecords: Record<string, HotspotRecord> = {},
  radiusMeters = 100,
  minCountThreshold = 3
): RecurringHotspot[] {
  const byCategory = new Map<string, UrbanReport[]>();
  for (const r of reports) {
    const list = byCategory.get(r.category) || [];
    list.push(r);
    byCategory.set(r.category, list);
  }

  const hotspots: RecurringHotspot[] = [];

  for (const [category, catReports] of byCategory.entries()) {
    const visited = new Set<string>();

    for (let i = 0; i < catReports.length; i++) {
      const seed = catReports[i];
      if (visited.has(seed.id)) continue;

      const cluster: UrbanReport[] = [seed];
      visited.add(seed.id);

      let expanded = true;
      while (expanded) {
        expanded = false;
        for (const candidate of catReports) {
          if (visited.has(candidate.id)) continue;
          const within = cluster.some(
            (m) => haversineMeters(m.coordinates, candidate.coordinates) <= radiusMeters
          );
          if (within) {
            cluster.push(candidate);
            visited.add(candidate.id);
            expanded = true;
          }
        }
      }

      const reopenedCount = cluster.reduce((sum, r) => sum + countReportReopenings(r), 0);
      if (cluster.length < minCountThreshold && reopenedCount < 2) continue;

      const sortedAsc = [...cluster].sort(
        (a, b) => new Date(a.reportedAt).getTime() - new Date(b.reportedAt).getTime()
      );
      const sortedDesc = [...sortedAsc].reverse();

      const avgLat = cluster.reduce((s, r) => s + r.coordinates[0], 0) / cluster.length;
      const avgLng = cluster.reduce((s, r) => s + r.coordinates[1], 0) / cluster.length;

      // Average days between consecutive reports
      let avgDaysBetween = 0;
      if (sortedAsc.length >= 2) {
        const gaps: number[] = [];
        for (let k = 1; k < sortedAsc.length; k++) {
          const diffMs =
            new Date(sortedAsc[k].reportedAt).getTime() -
            new Date(sortedAsc[k - 1].reportedAt).getTime();
          gaps.push(Math.max(1, diffMs / 86400000));
        }
        avgDaysBetween = Number((gaps.reduce((s, g) => s + g, 0) / gaps.length).toFixed(1));
      }

      // Most common day of week
      const dayFreq = new Map<string, number>();
      for (const r of cluster) {
        const day = DAY_NAMES[new Date(r.reportedAt).getDay()];
        dayFreq.set(day, (dayFreq.get(day) || 0) + 1);
      }
      const mostCommonDayOfWeek = Array.from(dayFreq.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Monday';

      const openCount = cluster.filter((r) => !isReportClosed(r.status)).length;
      const resolvedCount = cluster.length - openCount;
      const primary = sortedDesc[0];
      const dept = primary.department;
      const depts = Array.from(new Set(cluster.map((r) => r.department)));
      const highest = cluster.reduce<Severity>((acc, r) => higherSeverity(acc, r.severity), 'low');

      const id = makeHotspotId(dept, avgLat, avgLng, category);
      const saved = hotspotRecords[id];
      const status: HotspotStatus = saved?.status || 'detected';

      const patternSummary =
        avgDaysBetween > 0
          ? `${category} was reported ${cluster.length} times at ${primary.landmark}. It returned within ${avgDaysBetween} days on average, usually on ${mostCommonDayOfWeek}${
              reopenedCount > 0 ? ` (${reopenedCount} reopened)` : ''
            }.`
          : `${category} recurred ${cluster.length} times at ${primary.landmark}${
              reopenedCount > 0 ? ` with ${reopenedCount} reopenings after closure` : ''
            }.`;

      const defaultTimeline = [
        {
          id: `${id}-det`,
          timestamp: sortedDesc[0].reportedAt,
          actor: 'Root-Cause Detection Engine',
          actorRole: 'system' as const,
          action: 'Recurring Hotspot Detected',
          note: `${cluster.length} reports of "${category}" within 100 m radius.`,
        },
      ];

      hotspots.push({
        id,
        key: primary.parcelId || primary.segmentId || id,
        category,
        department: dept,
        locationLabel: primary.landmark,
        ward: primary.ward,
        coordinates: [avgLat, avgLng],
        segmentId: primary.segmentId,
        parcelId: primary.parcelId,
        reports: sortedDesc,
        linkedCaseIds: sortedDesc.map((r) => r.id),
        openCount,
        resolvedCount,
        reopenedCount,
        firstReportedAt: sortedAsc[0].reportedAt,
        lastReportedAt: sortedDesc[0].reportedAt,
        avgDaysBetween,
        mostCommonDayOfWeek,
        status,
        patternSummary,
        recommendations: getRecommendedFixes(category, dept),
        departments: depts,
        highestSeverity: highest,
        acceptedRecommendation: saved?.acceptedRecommendation,
        assignedDept: saved?.assignedDept,
        assignedWorker: saved?.assignedWorker,
        targetDate: saved?.targetDate,
        permanentActionWoId: saved?.permanentActionWoId,
        fixCompletedAt: saved?.fixCompletedAt,
        followUpDays: saved?.followUpDays ?? 30,
        followUpUntil: saved?.followUpUntil,
        dismissReason: saved?.dismissReason,
        timeline: saved?.timeline && saved.timeline.length > 0 ? saved.timeline : defaultTimeline,
      });
    }
  }

  return hotspots.sort((a, b) => {
    if (b.reports.length !== a.reports.length) return b.reports.length - a.reports.length;
    return new Date(b.lastReportedAt).getTime() - new Date(a.lastReportedAt).getTime();
  });
}

export interface NearbyIncident {
  report: UrbanReport;
  distanceMeters: number;
}

/**
 * Returns geographically nearby reports sorted by Haversine distance.
 */
export function findNearbyReports(
  target: UrbanReport,
  allReports: UrbanReport[],
  maxDistanceMeters = 350,
  limit = 6
): NearbyIncident[] {
  return allReports
    .filter((r) => r.id !== target.id)
    .map((report) => ({
      report,
      distanceMeters: haversineMeters(target.coordinates, report.coordinates),
    }))
    .filter((item) => item.distanceMeters <= maxDistanceMeters)
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, limit);
}

/**
 * Returns overdue inspections (incomplete and scheduledDate strictly before today).
 */
export function isInspectionOverdue(scheduledDate: string, status: string): boolean {
  if (status === 'completed') return false;
  const today = new Date().toISOString().slice(0, 10);
  return scheduledDate < today;
}

/**
 * Key critical civic places around Tekkali used strictly for transparent,
 * deterministic priority scoring.
 */
export const CRITICAL_PLACES: { name: string; kind: string; coords: LatLng }[] = [
  { name: 'Area Hospital', kind: 'Hospital', coords: [18.6015, 84.2386] },
  { name: 'Z.P. High School', kind: 'School', coords: [18.6068, 84.2308] },
  { name: 'Govt Junior College', kind: 'School', coords: [18.6089, 84.2344] },
  { name: 'MP Primary School', kind: 'School', coords: [18.6022, 84.2412] },
  { name: 'APSRTC Bus Station', kind: 'Transit', coords: [18.6042, 84.2305] },
];

export interface PriorityContext {
  heavyRainExpected?: boolean;
  hotspotCaseIds?: Set<string>;
  nowMs?: number;
  inspectionLocations?: InspectionLocation[];
  reports?: UrbanReport[];
  workerAvailableCount?: number;
}

export interface PriorityResult {
  score: number;
  level: CasePriorityLevel;
  nearCritical?: { name: string; kind: string; distanceMeters: number };
  factors: { risk: number; place: number; age: number; weather: number; recurrence: number; support: number };
  reasons: string[];
  summaryLine: string;
}

const places = [
  ...CRITICAL_PLACES,
  { name: 'Tekkali Market Yard', kind: 'Market', coords: [18.6051, 84.2330] as LatLng },
];
const placeWeights: Record<string, number> = { Hospital: 20, School: 16, Transit: 14, Market: 12 };
const riskWeights = { critical: 35, high: 26, medium: 16, low: 8 };

type ScoredReport = Pick<UrbanReport, 'id' | 'department' | 'category' | 'severity' | 'coordinates' | 'status' | 'reportedAt' | 'upvotes'> & Partial<UrbanReport>;

export function computePriorityScore(item: ScoredReport | InspectionLocation, ctx: PriorityContext = {}): PriorityResult {
  const now = ctx.nowMs ?? Date.now();
  const report = 'severity' in item ? item : undefined;
  const location = 'frequencyDays' in item ? item : undefined;
  let nearCritical: PriorityResult['nearCritical'];
  let place = 0;
  for (const site of places) {
    const d = haversineMeters(item.coordinates, site.coords);
    // Full impact within 100 m, fading linearly to zero at 400 m.
    const points = Math.round(placeWeights[site.kind] * Math.min(1, (400 - d) / 300));
    if (points > place || (points === place && nearCritical && d < nearCritical.distanceMeters)) {
      place = points;
      nearCritical = { name: site.name, kind: site.kind, distanceMeters: d };
    }
  }
  const related = (other: InspectionLocation | UrbanReport) =>
    other.department === item.department && haversineMeters(other.coordinates, item.coordinates) <= 100;
  const locations = location ? [location] : (ctx.inspectionLocations ?? []).filter(related);
  const overdue = locations.map(loc => classifyInspectionLocation(loc, now));
  const never = overdue.some(o => o.classification === 'never_inspected');
  const days = Math.max(0, ...overdue.filter(o => o.daysSinceLast !== null).map(o => o.daysOverdue));
  const elapsedDays = (date: string) => Math.max(0, (now - Date.parse(date)) / 86400000 || 0);
  const reportDays = report ? elapsedDays(report.reportedAt) : 0;
  const late = report?.dueDate ? Math.max(0, (Date.parse(localDay(now)) - Date.parse(report.dueDate.slice(0, 10))) / 86400000 || 0) : 0;
  // One time budget. Never count the same delay once for age and again for overdue time.
  const age = Math.min(15, Math.floor(Math.max(reportDays, late, days, never ? 15 : 0)));
  const drainage = item.department === 'drainage' || /drain|waterlog|culvert|flood/i.test(item.category);
  const risk = report ? riskWeights[report.severity] : place >= 14 ? 26 : drainage || place > 0 ? 16 : 8;
  const wasteNearDrain = item.department === 'sanitation' &&
    (/drain|culvert|waterlog/i.test([item.category, report?.title, report?.landmark, location?.name].join(' ')) ||
     ctx.inspectionLocations?.some(l => l.department === 'drainage' && haversineMeters(l.coordinates, item.coordinates) <= 50));
  const weather = ctx.heavyRainExpected ? (drainage ? 15 : wasteNearDrain ? 10 : 0) : 0;
  const nearby = (ctx.reports ?? []).filter(r => r.id !== item.id &&
    (location || r.category === item.category) && related(r));
  const hotspot = !!ctx.hotspotCaseIds?.has(item.id) ||
    (!!location && nearby.some(r => ctx.hotspotCaseIds?.has(r.id)));
  const reopened = report?.status === 'reopened' || (!!location && nearby.some(r => r.status === 'reopened'));
  const repeats = Math.max(0, nearby.length - (location ? 1 : 0));
  const recurrence = hotspot ? 10 : Math.min(10, (reopened ? 6 : 0) + repeats * 3);
  const votes = Math.max(0, report?.upvotes ?? 0);
  const support = Math.min(5, Math.round(Math.log2(1 + votes)));
  const factors = { risk, place, age, weather, recurrence, support };
  const score = risk + place + age + weather + recurrence + support;
  const level = report?.priorityOverride ??
    (score >= 70 ? 'P1 Urgent' : score >= 45 ? 'P2 High' : score >= 25 ? 'P3 Normal' : 'P4 Low');
  const riskLabel = report ? report.severity + ' severity' : 'Preventive inspection';
  const timing = [report && (reportDays < 1 ? 'reported today' : Math.floor(reportDays) + 'd old'), late >= 1 && Math.floor(late) + 'd past due',
    days > 0 && 'inspection ' + days + 'd overdue', never && 'never inspected'].filter(Boolean).join(', ');
  const reasons = [
    riskLabel + ' (+' + risk + ')',
    (nearCritical ? nearCritical.name + ' at ' + Math.round(nearCritical.distanceMeters) + ' m' : 'Ordinary location') + ' (+' + place + ')',
    (timing || 'Age') + ' (+' + age + ')',
    (weather ? 'Heavy rain expected' : 'Weather') + ' (+' + weather + ')',
    (hotspot ? 'Recurring hotspot' : reopened ? 'Reopened' : 'Repeat issues') + ' (+' + recurrence + ')',
    votes + ' citizen supports (+' + support + ')',
  ];
  if (ctx.workerAvailableCount === 0) reasons.push('No worker available (queued)');
  const summaryLine = [riskLabel, nearCritical && 'near ' + nearCritical.name, timing,
    weather && 'heavy rain expected', hotspot ? 'recurring hotspot' : reopened ? 'reopened' : repeats && 'repeat issues',
    report ? votes + ' supporters' : 'condition unconfirmed'].filter(Boolean).join(', ') + '.';
  return { score, level, nearCritical, factors, reasons, summaryLine };
}

/**
 * Finds potential duplicate reports of the same category within radiusMeters.
 */
export function findDuplicateCandidates(
  coords: LatLng,
  category: string,
  allReports: UrbanReport[],
  radiusMeters = 150
): NearbyIncident[] {
  return allReports
    .filter((r) => !isReportClosed(r.status) && r.category === category)
    .map((report) => ({
      report,
      distanceMeters: haversineMeters(coords, report.coordinates),
    }))
    .filter((item) => item.distanceMeters <= radiusMeters)
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
}

export interface LocationOverdueState {
  classification: OverdueClassification;
  daysSinceLast: number | null;
  nextDueDate: string | null;
  daysOverdue: number; // positive = overdue, negative = days remaining, 9999 = never
}

// Use the Tekkali calendar day regardless of the browser's local timezone.
export function localDay(ms: number) {
  return new Date(ms + 330 * 60000).toISOString().slice(0, 10);
}

function parseUtcMidnight(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

/**
 * Automatically classifies an inspection location using lastInspectedDate + frequencyDays.
 */
export function classifyInspectionLocation(loc: InspectionLocation, nowMs = Date.now()): LocationOverdueState {
  if (!loc.lastInspectedDate) {
    return {
      classification: 'never_inspected',
      daysSinceLast: null,
      nextDueDate: null,
      daysOverdue: 9999,
    };
  }
  const todayStr = localDay(nowMs);
  const todayMs = parseUtcMidnight(todayStr);
  const lastMs = parseUtcMidnight(loc.lastInspectedDate);
  const daysSinceLast = Math.max(0, Math.round((todayMs - lastMs) / 86400000));
  const dueMs = lastMs + loc.frequencyDays * 86400000;
  const nextDueDate = new Date(dueMs).toISOString().slice(0, 10);
  const daysOverdue = Math.round((todayMs - dueMs) / 86400000);

  let classification: OverdueClassification = 'current';
  if (daysOverdue > 30) classification = 'critically_overdue';
  else if (daysOverdue >= 1) classification = 'overdue';
  else if (daysOverdue >= -7) classification = 'due_soon';

  return { classification, daysSinceLast, nextDueDate, daysOverdue };
}

export interface NearbyOverdueLocation {
  location: InspectionLocation;
  state: LocationOverdueState;
  distanceMeters: number;
}

/**
 * Finds overdue, critically overdue, or never-inspected locations within maxMeters
 * of a worker's live position or route waypoints using Haversine distance.
 */
export function findNearbyOverdueLocations(
  waypoints: LatLng[],
  locations: InspectionLocation[],
  maxMeters = 500,
  excludeIds: string[] = []
): NearbyOverdueLocation[] {
  const excluded = new Set(excludeIds);
  const results: NearbyOverdueLocation[] = [];
  for (const loc of locations) {
    if (excluded.has(loc.id)) continue;
    const state = classifyInspectionLocation(loc);
    if (
      state.classification !== 'overdue' &&
      state.classification !== 'critically_overdue' &&
      state.classification !== 'never_inspected'
    ) {
      continue;
    }
    let minD = Infinity;
    for (const wp of waypoints) {
      const d = haversineMeters(wp, loc.coordinates);
      if (d < minD) minD = d;
    }
    if (minD <= maxMeters) {
      results.push({ location: loc, state, distanceMeters: minD });
    }
  }
  return results.sort((a, b) => a.distanceMeters - b.distanceMeters);
}

export function findNearestLandParcel(
  coord: LatLng,
  parcels: GovernmentLandParcel[],
  maxMeters = 180
): { parcel: GovernmentLandParcel; distance: number } | null {
  let best: { parcel: GovernmentLandParcel; distance: number } | null = null;
  for (const parcel of parcels) {
    if (pointInPolygon(coord, parcel.boundary)) {
      return { parcel, distance: 0 };
    }
    const d = haversineMeters(coord, parcel.center);
    if (d <= maxMeters && (!best || d < best.distance)) {
      best = { parcel, distance: d };
    }
  }
  return best;
}

export function polygonCentroid(points: LatLng[]): LatLng {
  const lat = points.reduce((s, p) => s + p[0], 0) / points.length;
  const lng = points.reduce((s, p) => s + p[1], 0) / points.length;
  return [lat, lng];
}
