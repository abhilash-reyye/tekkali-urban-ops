// tests/ai.test.ts
import test from "node:test";
import assert from "node:assert/strict";

// src/types/domain.ts
var DEPARTMENT_META = {
  sanitation: {
    label: "Sanitation",
    shortLabel: "Sanitation",
    description: "Garbage accumulation & waste management",
    color: "#b45309",
    bg: "#fcf5e6",
    border: "#ebd29b",
    categories: [
      "Garbage Accumulation",
      "Overflowing Bin",
      "Missed Collection Route",
      "Construction Debris Dumping",
      "Drain-side Waste Dumping"
    ]
  },
  drainage: {
    label: "Drainage",
    shortLabel: "Drainage",
    description: "Blocked drains and waterlogging",
    color: "#1e5c7a",
    bg: "#edf4f7",
    border: "#bfd5df",
    categories: [
      "Blocked Stormwater Drain",
      "Waterlogging on Road",
      "Damaged Drain Slab / Grate",
      "Silted Outfall Channel",
      "Culvert Obstruction"
    ]
  },
  traffic: {
    label: "Traffic",
    shortLabel: "Traffic",
    description: "Road congestion and accessibility",
    color: "#b42318",
    bg: "#fdf0ee",
    border: "#f0c7c2",
    categories: [
      "Peak-hour Bottleneck",
      "Road Obstruction / Stalled Access",
      "Illegal Parking Blocking Lane",
      "Damaged Road Surface",
      "School / Hospital Access Issue"
    ]
  },
  revenue: {
    label: "Government Land",
    shortLabel: "Land",
    description: "Government land monitoring",
    color: "#3f6212",
    bg: "#f2f6eb",
    border: "#cfe0b4",
    categories: [
      "Unauthorized Structure",
      "Drain Margin Encroachment",
      "Boundary Fence Shift",
      "Illegal Commercial Stall",
      "Poramboke Dumping / Alteration"
    ]
  }
};
function isReportClosed(status) {
  return status === "verified_closed" || status === "rejected";
}
var ALL_CATEGORIES = ["sanitation", "drainage", "traffic", "revenue"].flatMap(
  (department) => DEPARTMENT_META[department].categories.map((category) => ({ department, category }))
);

// src/lib/aiValidation.ts
var VALID_DEPARTMENTS = [
  "sanitation",
  "drainage",
  "traffic",
  "revenue"
];
var VALID_SEVERITIES = ["low", "medium", "high", "critical"];
var ALLOWED_ROLES_BY_ACTION = {
  analyze_issue: ["citizen", "field_worker", "officer"],
  duplicate_check: ["citizen", "field_worker", "officer"],
  worker_assist: ["field_worker", "officer"],
  compare_photos: ["field_worker", "officer"],
  analyze_case: ["officer"],
  analyze_hotspot: ["officer"]
};
function isActionAllowedForRole(action, role) {
  return ALLOWED_ROLES_BY_ACTION[action].includes(role);
}
function scrubPii(input) {
  return input.replace(/\b(?:\+?91[\s-]?)?[6-9]\d{9}\b/g, "[redacted-phone]").replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[redacted-email]").replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\b/g, "[redacted-token]").trim();
}
function isValidCategoryForDepartment(dept, category) {
  return DEPARTMENT_META[dept].categories.includes(category);
}
function asString(v, fallback = "", maxLen = 1e3) {
  if (typeof v !== "string") return fallback;
  return v.trim().slice(0, maxLen);
}
function asStringArray(v, maxItems = 8, maxLen = 280) {
  if (!Array.isArray(v)) return [];
  return v.filter((item) => typeof item === "string" && item.trim().length > 0).map((item) => item.trim().slice(0, maxLen)).slice(0, maxItems);
}
function validateAnalyzeIssueOutput(raw) {
  if (!raw || typeof raw !== "object") return null;
  const r = raw;
  const dept = asString(r.department);
  const sev = asString(r.severity);
  if (!VALID_DEPARTMENTS.includes(dept)) return null;
  if (!VALID_SEVERITIES.includes(sev)) return null;
  const rawCategory = asString(r.category);
  const category = isValidCategoryForDepartment(dept, rawCategory) ? rawCategory : DEPARTMENT_META[dept].categories[0];
  const lang = asString(r.detectedLanguage, "english");
  const detectedLanguage = lang === "telugu" || lang === "telugu_romanized" || lang === "mixed" || lang === "english" || lang === "unknown" ? lang : "unknown";
  const imgQ = asString(r.imageQuality, "none");
  const imageQuality = imgQ === "clear" || imgQ === "unclear" || imgQ === "unrelated" || imgQ === "none" ? imgQ : "none";
  const title = asString(r.title, "", 140);
  const description = asString(r.description, "", 800);
  if (!title && !Boolean(r.needsMoreInfo)) return null;
  return {
    title,
    department: dept,
    category,
    description,
    severity: sev,
    publicImpact: asString(r.publicImpact, "", 400),
    explanation: asString(r.explanation, "", 400),
    detectedLanguage,
    imageQuality,
    needsMoreInfo: Boolean(r.needsMoreInfo),
    missingInfoHint: asString(r.missingInfoHint, "", 360)
  };
}
function validateDuplicateCheckOutput(raw, allowedCandidateIds) {
  if (!raw || typeof raw !== "object") return null;
  const r = raw;
  const rawMatches = Array.isArray(r.matches) ? r.matches : [];
  const matches = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of rawMatches) {
    if (!item || typeof item !== "object") continue;
    const m = item;
    const reportId = asString(m.reportId, "", 80);
    if (!allowedCandidateIds.has(reportId) || seen.has(reportId)) continue;
    const lik = asString(m.likelihood);
    if (lik !== "high" && lik !== "medium" && lik !== "low") continue;
    seen.add(reportId);
    matches.push({
      reportId,
      likelihood: lik,
      reason: asString(m.reason, "Similar nearby issue.", 260)
    });
  }
  return {
    matches,
    summary: asString(r.summary, "", 360)
  };
}
function validateAnalyzeCaseOutput(raw) {
  if (!raw || typeof raw !== "object") return null;
  const r = raw;
  const summary = asString(r.summary, "", 500);
  if (!summary) return null;
  return {
    summary,
    safetyConcerns: asStringArray(r.safetyConcerns, 6),
    possibleRootCauses: asStringArray(r.possibleRootCauses, 6),
    inspectionChecklist: asStringArray(r.inspectionChecklist, 8),
    suggestedCorrectiveAction: asString(r.suggestedCorrectiveAction, "", 450),
    possiblePermanentSolution: asString(r.possiblePermanentSolution, "", 450),
    departmentCoordination: asStringArray(r.departmentCoordination, 5),
    priorityExplanation: asString(r.priorityExplanation, "", 400)
  };
}
function validateWorkerAssistOutput(raw) {
  if (!raw || typeof raw !== "object") return null;
  const r = raw;
  return {
    summary: asString(r.summary, "", 450),
    translatedText: asString(r.translatedText, "", 700),
    checklist: asStringArray(r.checklist, 8),
    polishedNote: asString(r.polishedNote, "", 600)
  };
}
function validateComparePhotosOutput(raw) {
  if (!raw || typeof raw !== "object") return null;
  const r = raw;
  const assess = asString(r.resolutionAssessment);
  const resolutionAssessment = assess === "appears_resolved" || assess === "partially_resolved" || assess === "unresolved" || assess === "unclear" ? assess : "unclear";
  return {
    resolutionAssessment,
    visibleUnresolvedIssues: asStringArray(r.visibleUnresolvedIssues, 6),
    comparisonSummary: asString(r.comparisonSummary, "", 480),
    recommendFurtherReview: Boolean(r.recommendFurtherReview),
    reviewReason: asString(r.reviewReason, "", 360)
  };
}
function validateAnalyzeHotspotOutput(raw) {
  if (!raw || typeof raw !== "object") return null;
  const r = raw;
  const officerSummary = asString(r.officerSummary, "", 450);
  if (!officerSummary) return null;
  return {
    observedFacts: asStringArray(r.observedFacts, 6),
    aiHypotheses: asStringArray(r.aiHypotheses, 6),
    temporaryMeasures: asStringArray(r.temporaryMeasures, 5),
    permanentMeasures: asStringArray(r.permanentMeasures, 5),
    preventiveLocations: asStringArray(r.preventiveLocations, 5),
    crossDepartmentDependencies: asStringArray(r.crossDepartmentDependencies, 5),
    officerSummary
  };
}
function getAiErrorMessage(code, fallback) {
  switch (code) {
    case "not_configured":
      return "AI assistance requires Connected Mode (Supabase). You can continue filling the form manually.";
    case "function_not_deployed":
      return 'Edge Function "gemini-assist" is not deployed on Supabase yet. Deploy it in Supabase \u2192 Edge Functions to enable AI.';
    case "missing_api_key":
      return "GEMINI_API_KEY is not configured in Supabase Edge Function Secrets yet. Continue manually.";
    case "unauthorized":
      return "Please log in to use AI assistance.";
    case "forbidden":
      return "Your role does not have permission for this AI action.";
    case "rate_limited":
      return "Daily AI usage limit reached. You can continue manually.";
    case "quota_exceeded":
      return "Gemini API quota is currently exhausted. Please try later or continue manually.";
    case "invalid_key":
      return "Gemini API key appears invalid. Contact the administrator.";
    case "model_unavailable":
      return "The configured Gemini model is temporarily unavailable. Please try later.";
    case "timeout":
      return "AI analysis timed out. Please try again or continue manually.";
    case "bad_input":
      return fallback || "Add a short description or clear photo before analyzing.";
    case "invalid_output":
      return "AI returned an unreadable response. Please retry or continue manually.";
    case "network_error":
    default:
      return fallback || "Unable to reach AI service right now. You can continue manually.";
  }
}
function hashRequestParts(parts) {
  let h = 2166136261;
  const text = parts.join("|");
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

// src/lib/geo.ts
var EARTH_RADIUS_M = 6371e3;
function haversineMeters(a, b) {
  const toRad = (deg) => deg * Math.PI / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}
var CRITICAL_PLACES = [
  { name: "Area Hospital", kind: "Hospital", coords: [18.6015, 84.2386] },
  { name: "Z.P. High School", kind: "School", coords: [18.6068, 84.2308] },
  { name: "Govt Junior College", kind: "School", coords: [18.6089, 84.2344] },
  { name: "MP Primary School", kind: "School", coords: [18.6022, 84.2412] },
  { name: "APSRTC Bus Station", kind: "Transit", coords: [18.6042, 84.2305] }
];
var places = [
  ...CRITICAL_PLACES,
  { name: "Tekkali Market Yard", kind: "Market", coords: [18.6051, 84.233] }
];
var placeWeights = { Hospital: 20, School: 16, Transit: 14, Market: 12 };
var riskWeights = { critical: 35, high: 26, medium: 16, low: 8 };
function computePriorityScore(item, ctx = {}) {
  const now = ctx.nowMs ?? Date.now();
  const report = "severity" in item ? item : void 0;
  const location = "frequencyDays" in item ? item : void 0;
  let nearCritical;
  let place = 0;
  for (const site of places) {
    const d = haversineMeters(item.coordinates, site.coords);
    const points = Math.round(placeWeights[site.kind] * Math.min(1, (400 - d) / 300));
    if (points > place || points === place && nearCritical && d < nearCritical.distanceMeters) {
      place = points;
      nearCritical = { name: site.name, kind: site.kind, distanceMeters: d };
    }
  }
  const related = (other) => other.department === item.department && haversineMeters(other.coordinates, item.coordinates) <= 100;
  const locations = location ? [location] : (ctx.inspectionLocations ?? []).filter(related);
  const overdue = locations.map((loc) => classifyInspectionLocation(loc, now));
  const never = overdue.some((o) => o.classification === "never_inspected");
  const days = Math.max(0, ...overdue.filter((o) => o.daysSinceLast !== null).map((o) => o.daysOverdue));
  const elapsedDays = (date) => Math.max(0, (now - Date.parse(date)) / 864e5 || 0);
  const reportDays = report ? elapsedDays(report.reportedAt) : 0;
  const late = report?.dueDate ? Math.max(0, (Date.parse(localDay(now)) - Date.parse(report.dueDate.slice(0, 10))) / 864e5 || 0) : 0;
  const age = Math.min(15, Math.floor(Math.max(reportDays, late, days, never ? 15 : 0)));
  const drainage = item.department === "drainage" || /drain|waterlog|culvert|flood/i.test(item.category);
  const risk = report ? riskWeights[report.severity] : place >= 14 ? 26 : drainage || place > 0 ? 16 : 8;
  const wasteNearDrain = item.department === "sanitation" && (/drain|culvert|waterlog/i.test([item.category, report?.title, report?.landmark, location?.name].join(" ")) || ctx.inspectionLocations?.some((l) => l.department === "drainage" && haversineMeters(l.coordinates, item.coordinates) <= 50));
  const weather = ctx.heavyRainExpected ? drainage ? 15 : wasteNearDrain ? 10 : 0 : 0;
  const nearby = (ctx.reports ?? []).filter((r) => r.id !== item.id && (location || r.category === item.category) && related(r));
  const hotspot = !!ctx.hotspotCaseIds?.has(item.id) || !!location && nearby.some((r) => ctx.hotspotCaseIds?.has(r.id));
  const reopened = report?.status === "reopened" || !!location && nearby.some((r) => r.status === "reopened");
  const repeats = Math.max(0, nearby.length - (location ? 1 : 0));
  const recurrence = hotspot ? 10 : Math.min(10, (reopened ? 6 : 0) + repeats * 3);
  const votes = Math.max(0, report?.upvotes ?? 0);
  const support = Math.min(5, Math.round(Math.log2(1 + votes)));
  const factors = { risk, place, age, weather, recurrence, support };
  const score = risk + place + age + weather + recurrence + support;
  const level = report?.priorityOverride ?? (score >= 70 ? "P1 Urgent" : score >= 45 ? "P2 High" : score >= 25 ? "P3 Normal" : "P4 Low");
  const riskLabel = report ? report.severity + " severity" : "Preventive inspection";
  const timing = [
    report && (reportDays < 1 ? "reported today" : Math.floor(reportDays) + "d old"),
    late >= 1 && Math.floor(late) + "d past due",
    days > 0 && "inspection " + days + "d overdue",
    never && "never inspected"
  ].filter(Boolean).join(", ");
  const reasons = [
    riskLabel + " (+" + risk + ")",
    (nearCritical ? nearCritical.name + " at " + Math.round(nearCritical.distanceMeters) + " m" : "Ordinary location") + " (+" + place + ")",
    (timing || "Age") + " (+" + age + ")",
    (weather ? "Heavy rain expected" : "Weather") + " (+" + weather + ")",
    (hotspot ? "Recurring hotspot" : reopened ? "Reopened" : "Repeat issues") + " (+" + recurrence + ")",
    votes + " citizen supports (+" + support + ")"
  ];
  if (ctx.workerAvailableCount === 0) reasons.push("No worker available (queued)");
  const summaryLine = [
    riskLabel,
    nearCritical && "near " + nearCritical.name,
    timing,
    weather && "heavy rain expected",
    hotspot ? "recurring hotspot" : reopened ? "reopened" : repeats && "repeat issues",
    report ? votes + " supporters" : "condition unconfirmed"
  ].filter(Boolean).join(", ") + ".";
  return { score, level, nearCritical, factors, reasons, summaryLine };
}
function findDuplicateCandidates(coords, category, allReports, radiusMeters = 150) {
  return allReports.filter((r) => !isReportClosed(r.status) && r.category === category).map((report) => ({
    report,
    distanceMeters: haversineMeters(coords, report.coordinates)
  })).filter((item) => item.distanceMeters <= radiusMeters).sort((a, b) => a.distanceMeters - b.distanceMeters);
}
function localDay(ms) {
  return new Date(ms + 330 * 6e4).toISOString().slice(0, 10);
}
function parseUtcMidnight(ymd) {
  const [y, m, d] = ymd.split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}
function classifyInspectionLocation(loc, nowMs = Date.now()) {
  if (!loc.lastInspectedDate) {
    return {
      classification: "never_inspected",
      daysSinceLast: null,
      nextDueDate: null,
      daysOverdue: 9999
    };
  }
  const todayStr = localDay(nowMs);
  const todayMs = parseUtcMidnight(todayStr);
  const lastMs = parseUtcMidnight(loc.lastInspectedDate);
  const daysSinceLast = Math.max(0, Math.round((todayMs - lastMs) / 864e5));
  const dueMs = lastMs + loc.frequencyDays * 864e5;
  const nextDueDate = new Date(dueMs).toISOString().slice(0, 10);
  const daysOverdue = Math.round((todayMs - dueMs) / 864e5);
  let classification = "current";
  if (daysOverdue > 30) classification = "critically_overdue";
  else if (daysOverdue >= 1) classification = "overdue";
  else if (daysOverdue >= -7) classification = "due_soon";
  return { classification, daysSinceLast, nextDueDate, daysOverdue };
}

// src/lib/support.ts
function canSupport(report, role, accountId) {
  return role === "citizen" && !!accountId && report.ownerKey !== accountId && !report.supportedByMe && !isReportClosed(report.status);
}

// src/lib/dispatch.ts
function buildDispatch(state, hotspotCaseIds, nowMs) {
  const today = localDay(nowMs);
  const context = {
    nowMs,
    reports: state.reports,
    inspectionLocations: state.inspectionLocations,
    heavyRainExpected: state.settings.heavyRainExpected,
    hotspotCaseIds
  };
  const scores = /* @__PURE__ */ new Map();
  const queue = [];
  for (const report of state.reports) {
    const priority = computePriorityScore(report, context);
    scores.set(report.id, priority);
    if (!isReportClosed(report.status) && !report.assignedWorkerId && !report.assignedTo) {
      queue.push({ id: report.id, title: report.title, department: report.department, coordinates: report.coordinates, priority });
    }
  }
  const available = new Set(state.staff.filter((w) => !w.availability || w.availability === "available").map((w) => w.profileId || w.id));
  const committed = /* @__PURE__ */ new Set();
  const covered = /* @__PURE__ */ new Set();
  for (const order of state.assignments) {
    const created = Date.parse(order.createdAt);
    const dispatchedToday = Number.isFinite(created) && localDay(created) === today;
    const due = order.status !== "completed" && order.dueDate <= today;
    if (order.workerId && (dispatchedToday || due)) committed.add(order.workerId);
  }
  for (const task of state.inspections) {
    if (!task.workerId || !task.locationId) continue;
    if (task.completedDate === today || task.status !== "completed" && task.scheduledDate === today) {
      committed.add(task.workerId);
      if (task.proactive && (task.completedDate === today || available.has(task.workerId))) covered.add(task.workerId);
    }
  }
  let outstanding = 0;
  for (const loc of state.inspectionLocations) {
    if (classifyInspectionLocation(loc, nowMs).daysOverdue <= 0) continue;
    const task = state.inspections.find((i) => i.locationId === loc.id && i.status !== "completed" && i.workerId);
    if (!task?.workerId || task.scheduledDate !== today || !available.has(task.workerId)) outstanding++;
    queue.push({
      id: loc.id,
      title: loc.name,
      department: loc.department,
      coordinates: loc.coordinates,
      inspection: loc,
      priority: computePriorityScore(loc, context)
    });
  }
  queue.sort((a, b) => b.priority.score - a.priority.score || b.priority.factors.risk - a.priority.factors.risk || a.id.localeCompare(b.id));
  const target = Math.min(Math.ceil(available.size / 5), outstanding + covered.size);
  const remaining = Math.max(0, target - covered.size);
  const free = [...available].filter((id) => !committed.has(id));
  const protectedWorkers = new Set(remaining ? free.slice(-remaining) : []);
  return {
    today,
    scores,
    queue,
    target,
    remaining,
    covered: covered.size,
    protectedWorkers,
    free,
    needsOverride(workerId) {
      return remaining > 0 && free.length <= remaining && free.includes(workerId);
    }
  };
}

// src/lib/evidence.ts
function xmlEscape(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
var DEPT_ACCENT = {
  sanitation: "#b45309",
  drainage: "#1e5c7a",
  traffic: "#b42318",
  revenue: "#3f6212"
};
function buildDemoEvidenceSvg(params) {
  const accent = DEPT_ACCENT[params.department];
  const coordText = `${params.coords[0].toFixed(5)}N, ${params.coords[1].toFixed(5)}E`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="240" viewBox="0 0 480 240">
    <rect width="480" height="240" fill="#f6f6f4"/>
    <defs>
      <pattern id="g" width="24" height="24" patternUnits="userSpaceOnUse">
        <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#e6e6e2" stroke-width="1"/>
      </pattern>
    </defs>
    <rect width="480" height="240" fill="url(#g)"/>
    <rect x="0" y="0" width="480" height="30" fill="#111214"/>
    <rect x="0" y="30" width="480" height="3" fill="${accent}"/>
    <text x="14" y="19" fill="#f6f6f4" font-family="monospace" font-size="11" font-weight="700">${xmlEscape(params.caseId)} \xB7 FIELD RECORD</text>
    <text x="466" y="19" text-anchor="end" fill="#e6cfa3" font-family="monospace" font-size="9" font-weight="700">DEMO SAMPLE ONLY</text>
    <rect x="18" y="54" width="444" height="122" fill="#ffffff" stroke="#d2d2cc" stroke-width="1"/>
    <line x1="240" y1="74" x2="240" y2="156" stroke="#e6e6e2" stroke-width="1" stroke-dasharray="4 3"/>
    <line x1="160" y1="115" x2="320" y2="115" stroke="#e6e6e2" stroke-width="1" stroke-dasharray="4 3"/>
    <circle cx="240" cy="115" r="22" fill="none" stroke="${accent}" stroke-width="2" stroke-dasharray="5 3"/>
    <circle cx="240" cy="115" r="4" fill="${accent}"/>
    <text x="240" y="164" text-anchor="middle" fill="#4e525a" font-family="sans-serif" font-size="11" font-weight="600">${xmlEscape(params.label)}</text>
    <rect x="0" y="196" width="480" height="44" fill="#111214" fill-opacity="0.92"/>
    <text x="14" y="214" fill="#f2f2ef" font-family="monospace" font-size="10">${xmlEscape(params.ward)} \xB7 ${xmlEscape(coordText)}</text>
    <text x="14" y="229" fill="#a8a095" font-family="monospace" font-size="9">CAPTURED ${xmlEscape(params.capturedDate)} \xB7 TEKKALI MUNICIPAL RECORDS (DEMO)</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// src/data/seedInspectionLocations.ts
function daysAgo(days) {
  return new Date(Date.now() - days * 86400 * 1e3).toISOString().slice(0, 10);
}
function isoDaysAgo(days) {
  return new Date(Date.now() - days * 86400 * 1e3).toISOString();
}
function createSeedInspectionLocations() {
  return [
    // === STREET A: Multiple complaints, inspected recently ===
    {
      id: "TKL-LOC-01",
      name: "Market Yard East Gate Drain & Waste Point (Street A)",
      ward: "Ward 5",
      category: "Market Drain",
      department: "drainage",
      coordinates: [18.6048, 84.2336],
      lastInspectedDate: daysAgo(2),
      frequencyDays: 14,
      lastResult: "issue_found",
      assignedWorker: "M. Ramesh",
      comparisonTag: "street_a",
      lastEvidenceFileName: "tkl_loc_01_demo.svg",
      lastEvidenceDataUrl: buildDemoEvidenceSvg({
        caseId: "TKL-LOC-01",
        department: "drainage",
        label: "Market Yard Box Drain Check (Demo)",
        ward: "Ward 5",
        coords: [18.6048, 84.2336],
        capturedDate: daysAgo(2)
      }),
      history: [
        {
          id: "H-01-2",
          date: daysAgo(2),
          completedAt: isoDaysAgo(2),
          inspector: "M. Ramesh",
          result: "issue_found",
          notes: "Frequent citizen complaints keep this gate on regular inspection cycle. Silt ~65%.",
          locationConfirmed: true
        },
        {
          id: "H-01-1",
          date: daysAgo(16),
          completedAt: isoDaysAgo(16),
          inspector: "P. Srinivasa Rao",
          result: "satisfactory",
          notes: "Cleared after previous rain; grate intact.",
          locationConfirmed: true
        }
      ]
    },
    // === STREET B: Zero complaints, NOT inspected for ~92 days ===
    {
      id: "TKL-LOC-07",
      name: "Subash Nagar Inner Lane Drain (Street B)",
      ward: "Ward 5",
      category: "Residential Drain",
      department: "drainage",
      coordinates: [18.6033, 84.2348],
      lastInspectedDate: daysAgo(92),
      frequencyDays: 30,
      lastResult: "satisfactory",
      assignedWorker: "P. Srinivasa Rao",
      comparisonTag: "street_b",
      officerInstructions: "Check covered side drain and rear garbage corner \u2014 zero recent complaints logged.",
      history: [
        {
          id: "H-07-1",
          date: daysAgo(92),
          completedAt: isoDaysAgo(92),
          inspector: "M. Ramesh",
          result: "satisfactory",
          notes: "Baseline inspection completed 3 months ago; no follow-up since.",
          locationConfirmed: true
        }
      ]
    },
    // === Bus Station, Hospital, Schools, Residential, Traffic, Revenue ===
    {
      id: "TKL-LOC-02",
      name: "APSRTC Bus Station Platform 3 Drain",
      ward: "Ward 3",
      category: "Transit Drain",
      department: "drainage",
      coordinates: [18.6041, 84.2306],
      lastInspectedDate: daysAgo(24),
      frequencyDays: 14,
      lastResult: "blocked",
      assignedWorker: "P. Srinivasa Rao",
      officerInstructions: "Verify grate clearance behind canteen exit walkway.",
      history: [
        {
          id: "H-02-1",
          date: daysAgo(24),
          completedAt: isoDaysAgo(24),
          inspector: "M. Ramesh",
          result: "blocked",
          notes: "Plastic bottles trapped along outflow grille.",
          locationConfirmed: true
        }
      ]
    },
    {
      id: "TKL-LOC-03",
      name: "Area Hospital Main Gate Drainage & Access",
      ward: "Ward 6",
      category: "Hospital Drain",
      department: "drainage",
      coordinates: [18.6015, 84.2386],
      lastInspectedDate: daysAgo(12),
      frequencyDays: 14,
      lastResult: "issue_found",
      assignedWorker: "M. Ramesh",
      lastEvidenceFileName: "tkl_loc_03_demo.svg",
      lastEvidenceDataUrl: buildDemoEvidenceSvg({
        caseId: "TKL-LOC-03",
        department: "drainage",
        label: "Area Hospital Gate Drain (Demo)",
        ward: "Ward 6",
        coords: [18.6015, 84.2386],
        capturedDate: daysAgo(12)
      }),
      history: [
        {
          id: "H-03-1",
          date: daysAgo(12),
          completedAt: isoDaysAgo(12),
          inspector: "M. Ramesh",
          result: "issue_found",
          notes: "Hairline crack noted on cover slab near pedestrian kerb.",
          locationConfirmed: true
        }
      ]
    },
    {
      id: "TKL-LOC-04",
      name: "Z.P. High School Front Drain & Safety Strip",
      ward: "Ward 2",
      category: "School Drain",
      department: "drainage",
      coordinates: [18.6068, 84.2308],
      lastInspectedDate: daysAgo(35),
      frequencyDays: 21,
      lastResult: "satisfactory",
      assignedWorker: "P. Srinivasa Rao",
      history: [
        {
          id: "H-04-1",
          date: daysAgo(35),
          completedAt: isoDaysAgo(35),
          inspector: "M. Ramesh",
          result: "satisfactory",
          notes: "Flow clear before dismissal rush.",
          locationConfirmed: true
        }
      ]
    },
    {
      id: "TKL-LOC-05",
      name: "MP Primary School Culvert (Ward 7)",
      ward: "Ward 7",
      category: "School Drain",
      department: "drainage",
      coordinates: [18.6022, 84.2412],
      lastInspectedDate: null,
      frequencyDays: 21,
      assignedWorker: "M. Ramesh",
      history: []
    },
    {
      id: "TKL-LOC-06",
      name: "Rotari Nagar Lane 3 Garbage Point",
      ward: "Ward 1",
      category: "Garbage Collection Point",
      department: "sanitation",
      coordinates: [18.6087, 84.2364],
      lastInspectedDate: daysAgo(5),
      frequencyDays: 14,
      lastResult: "satisfactory",
      assignedWorker: "P. Srinivasa Rao",
      history: [
        {
          id: "H-06-1",
          date: daysAgo(5),
          completedAt: isoDaysAgo(5),
          inspector: "P. Srinivasa Rao",
          result: "satisfactory",
          notes: "Collection point clean after morning route.",
          locationConfirmed: true
        }
      ]
    },
    {
      id: "TKL-LOC-08",
      name: "Indira Nagar Corner Garbage Transfer Spot",
      ward: "Ward 3",
      category: "Garbage Collection Point",
      department: "sanitation",
      coordinates: [18.6027, 84.2325],
      lastInspectedDate: daysAgo(29),
      frequencyDays: 14,
      lastResult: "issue_found",
      assignedWorker: "P. Srinivasa Rao",
      officerInstructions: "Near Bus Station loop \u2014 check secondary bin lid and overflow.",
      history: [
        {
          id: "H-08-1",
          date: daysAgo(29),
          completedAt: isoDaysAgo(29),
          inspector: "P. Srinivasa Rao",
          result: "issue_found",
          notes: "Minor overflow after weekend market.",
          locationConfirmed: true
        }
      ]
    },
    {
      id: "TKL-LOC-09",
      name: "Vidya Nagar Colony Bin Station",
      ward: "Ward 2",
      category: "Garbage Collection Point",
      department: "sanitation",
      coordinates: [18.6085, 84.2298],
      lastInspectedDate: daysAgo(48),
      frequencyDays: 14,
      lastResult: "satisfactory",
      assignedWorker: "S. Appa Rao",
      history: [
        {
          id: "H-09-1",
          date: daysAgo(48),
          completedAt: isoDaysAgo(48),
          inspector: "S. Appa Rao",
          result: "satisfactory",
          notes: "Routine bin wash done.",
          locationConfirmed: true
        }
      ]
    },
    {
      id: "TKL-LOC-10",
      name: "Sriram Nagar West Waste Corner",
      ward: "Ward 7",
      category: "Garbage Collection Point",
      department: "sanitation",
      coordinates: [18.6001, 84.2416],
      lastInspectedDate: null,
      frequencyDays: 14,
      history: []
    },
    {
      id: "TKL-LOC-11",
      name: "Sarwamangala Street Waterlogging Dip",
      ward: "Ward 5",
      category: "Waterlogging Road Section",
      department: "drainage",
      coordinates: [18.6038, 84.2362],
      lastInspectedDate: daysAgo(18),
      frequencyDays: 21,
      lastResult: "satisfactory",
      assignedWorker: "M. Ramesh",
      history: [
        {
          id: "H-11-1",
          date: daysAgo(18),
          completedAt: isoDaysAgo(18),
          inspector: "M. Ramesh",
          result: "satisfactory",
          notes: "Catch basin clear prior to shower forecast.",
          locationConfirmed: true
        }
      ]
    },
    {
      id: "TKL-LOC-12",
      name: "Tekkali\u2013Naupada Road Culvert Dip",
      ward: "Ward 7",
      category: "Waterlogging Road Section",
      department: "drainage",
      coordinates: [18.6004, 84.2427],
      lastInspectedDate: daysAgo(62),
      frequencyDays: 30,
      lastResult: "not_accessible",
      assignedWorker: "M. Ramesh",
      history: [
        {
          id: "H-12-1",
          date: daysAgo(62),
          completedAt: isoDaysAgo(62),
          inspector: "M. Ramesh",
          result: "not_accessible",
          notes: "Approach culvert overgrown with shrubs.",
          locationConfirmed: true
        }
      ]
    },
    {
      id: "TKL-LOC-13",
      name: "Indira Chowk Junction Bottleneck Check",
      ward: "Ward 4",
      category: "Traffic Congestion Point",
      department: "traffic",
      coordinates: [18.6057, 84.2355],
      lastInspectedDate: daysAgo(10),
      frequencyDays: 14,
      lastResult: "satisfactory",
      assignedWorker: "V. Satyanarayana",
      history: [
        {
          id: "H-13-1",
          date: daysAgo(10),
          completedAt: isoDaysAgo(10),
          inspector: "V. Satyanarayana",
          result: "satisfactory",
          notes: "Signal cones and zebra paint visible.",
          locationConfirmed: true
        }
      ]
    },
    {
      id: "TKL-LOC-14",
      name: "Tahsildar / MRO Office Turn",
      ward: "Ward 4",
      category: "Traffic Congestion Point",
      department: "traffic",
      coordinates: [18.6063, 84.235],
      lastInspectedDate: daysAgo(31),
      frequencyDays: 21,
      lastResult: "issue_found",
      assignedWorker: "V. Satyanarayana",
      history: [
        {
          id: "H-14-1",
          date: daysAgo(31),
          completedAt: isoDaysAgo(31),
          inspector: "V. Satyanarayana",
          result: "issue_found",
          notes: "Peak-hour two-wheeler spillover.",
          locationConfirmed: true
        }
      ]
    },
    {
      id: "TKL-LOC-15",
      name: "Sy.No. 118/4 Market Drain Reserve Boundary",
      ward: "Ward 5",
      category: "Government Land Parcel",
      department: "revenue",
      coordinates: [18.605, 84.2335],
      lastInspectedDate: daysAgo(40),
      frequencyDays: 30,
      lastResult: "encroachment_suspected",
      assignedWorker: "D. Prasad (VRO)",
      lastEvidenceFileName: "tkl_loc_15_demo.svg",
      lastEvidenceDataUrl: buildDemoEvidenceSvg({
        caseId: "TKL-LOC-15",
        department: "revenue",
        label: "Sy.No. 118/4 Boundary Check (Demo)",
        ward: "Ward 5",
        coords: [18.605, 84.2335],
        capturedDate: daysAgo(40)
      }),
      history: [
        {
          id: "H-15-1",
          date: daysAgo(40),
          completedAt: isoDaysAgo(40),
          inspector: "D. Prasad (VRO)",
          result: "encroachment_suspected",
          notes: "Metal shed frame measured ~2.8m inside setback.",
          locationConfirmed: true
        }
      ]
    },
    {
      id: "TKL-LOC-16",
      name: "Sy.No. 204/1 Old Bus Stand Tank Margin",
      ward: "Ward 6",
      category: "Government Land Parcel",
      department: "revenue",
      coordinates: [18.6012, 84.2396],
      lastInspectedDate: daysAgo(72),
      frequencyDays: 30,
      lastResult: "satisfactory",
      assignedWorker: "D. Prasad (VRO)",
      history: [
        {
          id: "H-16-1",
          date: daysAgo(72),
          completedAt: isoDaysAgo(72),
          inspector: "D. Prasad (VRO)",
          result: "satisfactory",
          notes: "Boundary stones visible along north edge.",
          locationConfirmed: true
        }
      ]
    }
  ];
}

// src/data/seedRecurringHistory.ts
function createRecurringHistoryReports() {
  const items = [
    // --- 1. Market Yard Garbage (Cleared Monday, returned Friday — 4 historical cycles) ---
    {
      id: "TKL-2026-0051",
      title: "Friday market waste dump beside Market Yard drain (Cycle 1)",
      description: "Vegetable crates & polythene returned on Friday evening after Monday clearance. [Demo History]",
      department: "sanitation",
      category: "Drain-side Waste Dumping",
      severity: "high",
      status: "verified_closed",
      channel: "field_log",
      ward: "Ward 5",
      landmark: "Tekkali Market Yard East Gate",
      segmentId: "TKL-RD-03",
      parcelId: "TKL-GL-02",
      drainId: "TKL-DR-01",
      coordinates: [18.60485, 84.23355],
      reportedBy: "Sanitary Inspector (Demo History)",
      reportedAt: "2026-11-13T16:15:00.000Z",
      // Friday
      updatedAt: "2026-11-16T10:30:00.000Z",
      // Monday
      slaHours: 24,
      assignedTo: "P. Srinivasa Rao",
      resolutionNote: "Cleared Monday morning with tipper AP-30-T-4412.",
      evidencePhotos: [
        {
          id: "ev-0051",
          fileName: "market_cycle1_demo.svg",
          caption: "Market Yard Cycle 1 \u2014 Demo History",
          takenAt: "2026-11-13T16:15:00.000Z",
          dataUrl: buildDemoEvidenceSvg({
            caseId: "TKL-2026-0051",
            department: "sanitation",
            label: "Market Yard Waste Cycle 1 (Demo)",
            ward: "Ward 5",
            coords: [18.60485, 84.23355],
            capturedDate: "2026-11-13"
          }),
          isDemo: true
        }
      ],
      activityLog: [
        { id: "h-51-3", timestamp: "2026-11-16T10:30:00.000Z", actor: "K. Venkateswara Rao", actorRole: "officer", action: "Verified and Closed", note: "Cleared on Monday morning." },
        { id: "h-51-2", timestamp: "2026-11-15T07:00:00.000Z", actor: "P. Srinivasa Rao", actorRole: "field_worker", action: "Work Completed", note: "Removed 1.2t organic waste." },
        { id: "h-51-1", timestamp: "2026-11-13T16:15:00.000Z", actor: "Sanitary Inspector", actorRole: "field_worker", action: "Case Reported", note: "Returned Friday evening." }
      ],
      isPublic: true,
      upvotes: 6
    },
    {
      id: "TKL-2026-0056",
      title: "Friday market waste dump beside Market Yard drain (Cycle 2)",
      description: "Same pile reappeared 4 days after Monday clearance. [Demo History]",
      department: "sanitation",
      category: "Drain-side Waste Dumping",
      severity: "high",
      status: "verified_closed",
      channel: "citizen_app",
      ward: "Ward 5",
      landmark: "Tekkali Market Yard East Gate",
      segmentId: "TKL-RD-03",
      parcelId: "TKL-GL-02",
      drainId: "TKL-DR-01",
      coordinates: [18.60475, 84.23368],
      reportedBy: "Market Trader (Demo History)",
      reportedAt: "2026-11-20T15:40:00.000Z",
      // Friday
      updatedAt: "2026-11-23T09:50:00.000Z",
      // Monday
      slaHours: 24,
      assignedTo: "P. Srinivasa Rao",
      resolutionNote: "Cleared Monday; recommended covered secondary bin.",
      activityLog: [
        { id: "h-56-4", timestamp: "2026-11-23T09:50:00.000Z", actor: "K. Venkateswara Rao", actorRole: "officer", action: "Verified and Closed", note: "Cleared on Monday." },
        { id: "h-56-3", timestamp: "2026-11-21T14:20:00.000Z", actor: "Market Trader", actorRole: "citizen", action: "Reopened Case", note: "Reopened after crates piled back up Saturday." },
        { id: "h-56-2", timestamp: "2026-11-21T08:30:00.000Z", actor: "P. Srinivasa Rao", actorRole: "field_worker", action: "Work Completed", note: "Initial pickup done." },
        { id: "h-56-1", timestamp: "2026-11-20T15:40:00.000Z", actor: "Market Trader", actorRole: "citizen", action: "Case Reported", note: "Returned Friday afternoon." }
      ],
      isPublic: true,
      upvotes: 8
    },
    {
      id: "TKL-2026-0062",
      title: "Friday market waste dump beside Market Yard drain (Cycle 3)",
      description: "Third consecutive Friday pile next to TKL-DR-01 inlet grate. [Demo History]",
      department: "sanitation",
      category: "Drain-side Waste Dumping",
      severity: "critical",
      status: "verified_closed",
      channel: "field_log",
      ward: "Ward 5",
      landmark: "Tekkali Market Yard East Gate",
      segmentId: "TKL-RD-03",
      parcelId: "TKL-GL-02",
      drainId: "TKL-DR-01",
      coordinates: [18.60482, 84.23358],
      reportedBy: "Route Supervisor (Demo History)",
      reportedAt: "2026-11-27T17:10:00.000Z",
      // Friday
      updatedAt: "2026-11-30T11:00:00.000Z",
      // Monday
      slaHours: 12,
      assignedTo: "P. Srinivasa Rao",
      resolutionNote: "Cleared Monday with extra tractor.",
      activityLog: [
        { id: "h-62-2", timestamp: "2026-11-30T11:00:00.000Z", actor: "K. Venkateswara Rao", actorRole: "officer", action: "Verified and Closed", note: "Cleared on Monday." },
        { id: "h-62-1", timestamp: "2026-11-27T17:10:00.000Z", actor: "Route Supervisor", actorRole: "field_worker", action: "Case Reported", note: "Friday recurrence #3." }
      ],
      isPublic: true,
      upvotes: 11
    },
    {
      id: "TKL-2026-0069",
      title: "Friday market waste dump beside Market Yard drain (Cycle 4)",
      description: "Fourth weekly recurrence blocking drain edge before weekend market. [Demo History]",
      department: "sanitation",
      category: "Drain-side Waste Dumping",
      severity: "critical",
      status: "verified_closed",
      channel: "call_desk",
      ward: "Ward 5",
      landmark: "Tekkali Market Yard East Gate",
      segmentId: "TKL-RD-03",
      parcelId: "TKL-GL-02",
      drainId: "TKL-DR-01",
      coordinates: [18.60478, 84.23364],
      reportedBy: "Helpline Desk (Demo History)",
      reportedAt: "2026-12-04T16:45:00.000Z",
      // Friday
      updatedAt: "2026-12-07T09:15:00.000Z",
      // Monday
      slaHours: 12,
      assignedTo: "P. Srinivasa Rao",
      resolutionNote: "Cleared Monday; escalated for permanent bin placement.",
      activityLog: [
        { id: "h-69-3", timestamp: "2026-12-07T09:15:00.000Z", actor: "K. Venkateswara Rao", actorRole: "officer", action: "Verified and Closed", note: "Cleared Monday." },
        { id: "h-69-2", timestamp: "2026-12-05T11:30:00.000Z", actor: "Resident Caller", actorRole: "citizen", action: "Reopened Case", note: "Waste left uncollected overnight." },
        { id: "h-69-1", timestamp: "2026-12-04T16:45:00.000Z", actor: "Helpline Desk", actorRole: "officer", action: "Case Reported", note: "Friday recurrence #4." }
      ],
      isPublic: true,
      upvotes: 13
    },
    // --- 2. APSRTC Bus Station Drain (Blocking after rainfall — 3 historical records) ---
    {
      id: "TKL-2026-0053",
      title: "Bus Station entrance drain blocked after evening rain (1)",
      description: "Bottles and plastic wrappers choked grate across boarding bay. [Demo History]",
      department: "drainage",
      category: "Blocked Stormwater Drain",
      severity: "high",
      status: "verified_closed",
      channel: "field_log",
      ward: "Ward 3",
      landmark: "APSRTC Bus Station Entrance",
      segmentId: "TKL-RD-02",
      coordinates: [18.60435, 84.23085],
      reportedBy: "Depot Liaison (Demo History)",
      reportedAt: "2026-11-18T19:00:00.000Z",
      updatedAt: "2026-11-19T11:20:00.000Z",
      slaHours: 24,
      assignedTo: "M. Ramesh",
      resolutionNote: "Manually raked inlet grille.",
      activityLog: [
        { id: "h-53-2", timestamp: "2026-11-19T11:20:00.000Z", actor: "K. Venkateswara Rao", actorRole: "officer", action: "Verified and Closed", note: "Flow restored." },
        { id: "h-53-1", timestamp: "2026-11-18T19:00:00.000Z", actor: "Depot Liaison", actorRole: "field_worker", action: "Case Reported", note: "After heavy shower." }
      ],
      isPublic: true,
      upvotes: 7
    },
    {
      id: "TKL-2026-0061",
      title: "Bus Station entrance drain blocked after rain (2)",
      description: "Water pooled across ticket counter exit within 25 minutes of rain. [Demo History]",
      department: "drainage",
      category: "Blocked Stormwater Drain",
      severity: "high",
      status: "verified_closed",
      channel: "citizen_app",
      ward: "Ward 3",
      landmark: "APSRTC Bus Station Entrance",
      segmentId: "TKL-RD-02",
      coordinates: [18.60442, 84.23092],
      reportedBy: "Commuter (Demo History)",
      reportedAt: "2026-11-26T18:30:00.000Z",
      updatedAt: "2026-11-27T10:15:00.000Z",
      slaHours: 24,
      assignedTo: "M. Ramesh",
      resolutionNote: "Cleared silt pocket; plastic re-entering from platform stalls.",
      activityLog: [
        { id: "h-61-2", timestamp: "2026-11-27T10:15:00.000Z", actor: "K. Venkateswara Rao", actorRole: "officer", action: "Verified and Closed", note: "Cleared again." },
        { id: "h-61-1", timestamp: "2026-11-26T18:30:00.000Z", actor: "Commuter", actorRole: "citizen", action: "Case Reported", note: "Blocked after rainfall." }
      ],
      isPublic: true,
      upvotes: 9
    },
    {
      id: "TKL-2026-0071",
      title: "Bus Station entrance drain blocked after rain (3)",
      description: "Recurring rain blockage at boarding bay grate. [Demo History]",
      department: "drainage",
      category: "Blocked Stormwater Drain",
      severity: "critical",
      status: "verified_closed",
      channel: "whatsapp_voice",
      ward: "Ward 3",
      landmark: "APSRTC Bus Station Entrance",
      segmentId: "TKL-RD-02",
      coordinates: [18.60438, 84.23088],
      reportedBy: "Voice Note Intake (Demo History)",
      reportedAt: "2026-12-06T20:10:00.000Z",
      updatedAt: "2026-12-07T09:40:00.000Z",
      slaHours: 12,
      assignedTo: "M. Ramesh",
      resolutionNote: "Temporary jetting cleared blockage.",
      activityLog: [
        { id: "h-71-2", timestamp: "2026-12-07T09:40:00.000Z", actor: "K. Venkateswara Rao", actorRole: "officer", action: "Verified and Closed", note: "Jetting done." },
        { id: "h-71-1", timestamp: "2026-12-06T20:10:00.000Z", actor: "Voice Note Intake", actorRole: "citizen", action: "Case Reported", note: "Third post-rainfall blockage." }
      ],
      isPublic: true,
      upvotes: 10
    },
    // --- 3. Z.P. High School Morning Traffic Congestion (3 historical weekday records) ---
    {
      id: "TKL-2026-0054",
      title: "Weekday morning traffic jam at Z.P. High School gate (1)",
      description: "Autos & parent two-wheelers double-parked during 08:45 assembly drop-off. [Demo History]",
      department: "traffic",
      category: "School / Hospital Access Issue",
      severity: "high",
      status: "verified_closed",
      channel: "call_desk",
      ward: "Ward 2",
      landmark: "Z.P. High School Main Gate",
      parcelId: "TKL-GL-06",
      coordinates: [18.60672, 84.23074],
      reportedBy: "School Desk (Demo History)",
      reportedAt: "2026-11-19T08:45:00.000Z",
      updatedAt: "2026-11-19T12:00:00.000Z",
      slaHours: 24,
      assignedTo: "V. Satyanarayana",
      resolutionNote: "Traffic constable cleared lane manually.",
      activityLog: [
        { id: "h-54-2", timestamp: "2026-11-19T12:00:00.000Z", actor: "K. Venkateswara Rao", actorRole: "officer", action: "Verified and Closed", note: "Morning rush cleared." },
        { id: "h-54-1", timestamp: "2026-11-19T08:45:00.000Z", actor: "School Desk", actorRole: "citizen", action: "Case Reported", note: "Weekday morning bottleneck." }
      ],
      isPublic: true,
      upvotes: 8
    },
    {
      id: "TKL-2026-0063",
      title: "Weekday morning traffic jam at Z.P. High School gate (2)",
      description: "Repeat kerbside parking gridlock on curve. [Demo History]",
      department: "traffic",
      category: "School / Hospital Access Issue",
      severity: "high",
      status: "verified_closed",
      channel: "citizen_app",
      ward: "Ward 2",
      landmark: "Z.P. High School Main Gate",
      parcelId: "TKL-GL-06",
      coordinates: [18.60668, 84.23068],
      reportedBy: "Parent Assoc (Demo History)",
      reportedAt: "2026-11-28T08:50:00.000Z",
      updatedAt: "2026-11-28T13:10:00.000Z",
      slaHours: 24,
      assignedTo: "V. Satyanarayana",
      resolutionNote: "Vehicles dispersed; permanent no-parking zone needed.",
      activityLog: [
        { id: "h-63-2", timestamp: "2026-11-28T13:10:00.000Z", actor: "K. Venkateswara Rao", actorRole: "officer", action: "Verified and Closed", note: "Dispersed." },
        { id: "h-63-1", timestamp: "2026-11-28T08:50:00.000Z", actor: "Parent Assoc", actorRole: "citizen", action: "Case Reported", note: "Second weekday morning jam." }
      ],
      isPublic: true,
      upvotes: 11
    },
    {
      id: "TKL-2026-0073",
      title: "Weekday morning traffic jam at Z.P. High School gate (3)",
      description: "Third weekday morning school-gate congestion complaint. [Demo History]",
      department: "traffic",
      category: "School / Hospital Access Issue",
      severity: "high",
      status: "verified_closed",
      channel: "field_log",
      ward: "Ward 2",
      landmark: "Z.P. High School Main Gate",
      parcelId: "TKL-GL-06",
      coordinates: [18.60674, 84.23071],
      reportedBy: "Patrol Log (Demo History)",
      reportedAt: "2026-12-08T08:40:00.000Z",
      updatedAt: "2026-12-08T11:30:00.000Z",
      slaHours: 24,
      assignedTo: "V. Satyanarayana",
      resolutionNote: "Cleared morning block; flagged for peak-hour posting.",
      activityLog: [
        { id: "h-73-2", timestamp: "2026-12-08T11:30:00.000Z", actor: "K. Venkateswara Rao", actorRole: "officer", action: "Verified and Closed", note: "Patrol dispersed traffic." },
        { id: "h-73-1", timestamp: "2026-12-08T08:40:00.000Z", actor: "Patrol Log", actorRole: "field_worker", action: "Case Reported", note: "Third morning jam." }
      ],
      isPublic: true,
      upvotes: 9
    },
    // --- 4. Sy.No. 118/4 Government Land Encroachment / Dumping (3 historical records) ---
    {
      id: "TKL-2026-0048",
      title: "Temporary crates placed on Sy.No. 118/4 drain margin (1)",
      description: "Unauthorized wooden crates encroaching 2.2m inside drain reserve. [Demo History]",
      department: "revenue",
      category: "Drain Margin Encroachment",
      severity: "medium",
      status: "verified_closed",
      channel: "field_log",
      ward: "Ward 5",
      landmark: "Market Yard Drain Reserve (Sy.No. 118/4)",
      segmentId: "TKL-RD-03",
      parcelId: "TKL-GL-02",
      coordinates: [18.60498, 84.23352],
      reportedBy: "Mandal Surveyor (Demo History)",
      reportedAt: "2026-11-10T10:20:00.000Z",
      updatedAt: "2026-11-12T15:00:00.000Z",
      slaHours: 72,
      assignedTo: "D. Prasad (VRO)",
      resolutionNote: "Verbal notice issued; crates moved temporarily.",
      activityLog: [
        { id: "h-48-2", timestamp: "2026-11-12T15:00:00.000Z", actor: "K. Venkateswara Rao", actorRole: "officer", action: "Verified and Closed", note: "Removed after verbal notice." },
        { id: "h-48-1", timestamp: "2026-11-10T10:20:00.000Z", actor: "Mandal Surveyor", actorRole: "field_worker", action: "Case Reported", note: "Drain reserve intrusion." }
      ],
      isPublic: true,
      upvotes: 5
    },
    {
      id: "TKL-2026-0059",
      title: "Tarpaulin frame erected inside Sy.No. 118/4 reserve (2)",
      description: "Same strip re-occupied with temporary frame within 12 days. [Demo History]",
      department: "revenue",
      category: "Drain Margin Encroachment",
      severity: "high",
      status: "verified_closed",
      channel: "satellite_check",
      ward: "Ward 5",
      landmark: "Market Yard Drain Reserve (Sy.No. 118/4)",
      segmentId: "TKL-RD-03",
      parcelId: "TKL-GL-02",
      coordinates: [18.60502, 84.23348],
      reportedBy: "Boundary Diff Check (Demo History)",
      reportedAt: "2026-11-24T09:10:00.000Z",
      updatedAt: "2026-11-26T16:40:00.000Z",
      slaHours: 72,
      assignedTo: "D. Prasad (VRO)",
      resolutionNote: "Dismantled frame; recommended permanent boundary stones.",
      activityLog: [
        { id: "h-59-3", timestamp: "2026-11-26T16:40:00.000Z", actor: "K. Venkateswara Rao", actorRole: "officer", action: "Verified and Closed", note: "Dismantled." },
        { id: "h-59-2", timestamp: "2026-11-25T11:00:00.000Z", actor: "D. Prasad (VRO)", actorRole: "field_worker", action: "Reopened Case", note: "Re-erected after warning." },
        { id: "h-59-1", timestamp: "2026-11-24T09:10:00.000Z", actor: "Boundary Diff Check", actorRole: "officer", action: "Case Reported", note: "Second encroachment record." }
      ],
      isPublic: true,
      upvotes: 6
    },
    {
      id: "TKL-2026-0075",
      title: "Building debris & storage back on Sy.No. 118/4 (3)",
      description: "Third encroachment entry blocking JCB ramp along TKL-DR-01. [Demo History]",
      department: "revenue",
      category: "Drain Margin Encroachment",
      severity: "high",
      status: "verified_closed",
      channel: "field_log",
      ward: "Ward 5",
      landmark: "Market Yard Drain Reserve (Sy.No. 118/4)",
      segmentId: "TKL-RD-03",
      parcelId: "TKL-GL-02",
      coordinates: [18.60496, 84.23354],
      reportedBy: "Ward Revenue Asst (Demo History)",
      reportedAt: "2026-12-09T11:00:00.000Z",
      updatedAt: "2026-12-10T17:15:00.000Z",
      slaHours: 72,
      assignedTo: "D. Prasad (VRO)",
      resolutionNote: "Cleared temporarily pending formal signage.",
      activityLog: [
        { id: "h-75-2", timestamp: "2026-12-10T17:15:00.000Z", actor: "K. Venkateswara Rao", actorRole: "officer", action: "Verified and Closed", note: "Cleared temporarily." },
        { id: "h-75-1", timestamp: "2026-12-09T11:00:00.000Z", actor: "Ward Revenue Asst", actorRole: "field_worker", action: "Case Reported", note: "Third encroachment." }
      ],
      isPublic: true,
      upvotes: 7
    }
  ];
  return items;
}

// src/data/seedTekkali.ts
function hoursAgoIso(hours) {
  return new Date(Date.now() - hours * 3600 * 1e3).toISOString();
}
function daysAgoDate(days) {
  return new Date(Date.now() - days * 86400 * 1e3).toISOString().slice(0, 10);
}
function daysFromNowDate(days) {
  return new Date(Date.now() + days * 86400 * 1e3).toISOString().slice(0, 10);
}
function createSeedState() {
  const roadSegments = [
    {
      id: "TKL-RD-01",
      name: "Main Road (RDO Office \u2013 Indira Chowk)",
      ward: "Ward 4",
      classification: "Arterial",
      lengthMeters: 520,
      widthMeters: 14,
      lastSweptDate: daysAgoDate(1),
      trafficStatus: "moderate",
      path: [
        [18.6085, 84.2319],
        [18.6072, 84.2335],
        [18.6057, 84.2355]
      ]
    },
    {
      id: "TKL-RD-02",
      name: "APSRTC Bus Stand Link Road",
      ward: "Ward 3",
      classification: "Arterial",
      lengthMeters: 640,
      widthMeters: 12.5,
      lastSweptDate: daysAgoDate(2),
      trafficStatus: "congested",
      path: [
        [18.6042, 84.2305],
        [18.6052, 84.2328],
        [18.6057, 84.2355]
      ]
    },
    {
      id: "TKL-RD-03",
      name: "Market Yard \u2013 Sarwamangala St",
      ward: "Ward 5",
      classification: "Collector",
      lengthMeters: 580,
      widthMeters: 9,
      lastSweptDate: daysAgoDate(4),
      trafficStatus: "obstructed",
      path: [
        [18.6055, 84.232],
        [18.6046, 84.2341],
        [18.6036, 84.2364]
      ]
    },
    {
      id: "TKL-RD-04",
      name: "Rotari Nagar Feeder Road",
      ward: "Ward 1",
      classification: "Local Street",
      lengthMeters: 490,
      widthMeters: 7.5,
      lastSweptDate: daysAgoDate(1),
      trafficStatus: "free",
      path: [
        [18.6098, 84.2365],
        [18.6078, 84.2364],
        [18.6057, 84.2355]
      ]
    },
    {
      id: "TKL-RD-05",
      name: "Tekkali \u2013 Naupada Corridor",
      ward: "Ward 7",
      classification: "Arterial",
      lengthMeters: 1180,
      widthMeters: 11,
      lastSweptDate: daysAgoDate(3),
      trafficStatus: "moderate",
      path: [
        [18.6036, 84.2364],
        [18.6016, 84.2408],
        [18.5988, 84.2454]
      ]
    },
    {
      id: "TKL-RD-06",
      name: "Gopinathapuram / Area Hospital Road",
      ward: "Ward 6",
      classification: "Collector",
      lengthMeters: 530,
      widthMeters: 9.5,
      lastSweptDate: daysAgoDate(2),
      trafficStatus: "congested",
      path: [
        [18.6036, 84.2364],
        [18.6015, 84.2386],
        [18.5998, 84.2371]
      ]
    },
    {
      id: "TKL-RD-07",
      name: "West Approach to NH-16 Bypass",
      ward: "Ward 8",
      classification: "NH-16 Corridor",
      lengthMeters: 1420,
      widthMeters: 18,
      lastSweptDate: daysAgoDate(1),
      trafficStatus: "moderate",
      path: [
        [18.6042, 84.2305],
        [18.6014, 84.2252],
        [18.5975, 84.2195]
      ]
    },
    {
      id: "TKL-RD-08",
      name: "AITAM Campus Approach (K. Kotturu)",
      ward: "K. Kotturu",
      classification: "NH-16 Corridor",
      lengthMeters: 920,
      widthMeters: 16,
      lastSweptDate: daysAgoDate(2),
      trafficStatus: "free",
      path: [
        [18.5715, 84.2015],
        [18.5678, 84.1982],
        [18.5656, 84.1958]
      ]
    }
  ];
  const drainLines = [
    {
      id: "TKL-DR-01",
      name: "Market Yard Primary Box Drain",
      ward: "Ward 5",
      catchment: "Central Low Basin",
      type: "Primary Box Drain",
      linkedSegmentId: "TKL-RD-03",
      lastDesiltedDate: daysAgoDate(48),
      condition: "blocked",
      path: [
        [18.6061, 84.2314],
        [18.6048, 84.2337],
        [18.6033, 84.2361],
        [18.6014, 84.2389]
      ]
    },
    {
      id: "TKL-DR-02",
      name: "Main Road West Side Drain",
      ward: "Ward 4",
      catchment: "Central Low Basin",
      type: "Covered Roadside",
      linkedSegmentId: "TKL-RD-01",
      lastDesiltedDate: daysAgoDate(21),
      condition: "silted",
      path: [
        [18.6087, 84.2323],
        [18.6068, 84.2342],
        [18.6054, 84.2356]
      ]
    },
    {
      id: "TKL-DR-03",
      name: "Hospital \u2013 Old Bus Stand Outfall",
      ward: "Ward 6",
      catchment: "South East Outfall",
      type: "Open Stormwater",
      linkedSegmentId: "TKL-RD-06",
      lastDesiltedDate: daysAgoDate(64),
      condition: "overflowing",
      path: [
        [18.6034, 84.2368],
        [18.6017, 84.2389],
        [18.5994, 84.2398]
      ]
    },
    {
      id: "TKL-DR-04",
      name: "Rotari Nagar North Channel",
      ward: "Ward 1",
      catchment: "North Ridge",
      type: "Covered Roadside",
      linkedSegmentId: "TKL-RD-04",
      lastDesiltedDate: daysAgoDate(12),
      condition: "clear",
      path: [
        [18.6101, 84.2369],
        [18.608, 84.2368],
        [18.6059, 84.2359]
      ]
    },
    {
      id: "TKL-DR-05",
      name: "Naupada Road Eastern Channel",
      ward: "Ward 7",
      catchment: "South East Outfall",
      type: "Open Stormwater",
      linkedSegmentId: "TKL-RD-05",
      lastDesiltedDate: daysAgoDate(39),
      condition: "silted",
      path: [
        [18.6031, 84.2374],
        [18.6011, 84.2414],
        [18.5983, 84.2456]
      ]
    }
  ];
  const landParcels = [
    {
      id: "TKL-GL-01",
      surveyNo: "Sy.No. 142/2B",
      name: "Indira Chowk Road Margin Reserve",
      ward: "Ward 4",
      classification: "Road Margin",
      areaSqm: 1480,
      status: "flagged",
      lastVerifiedDate: daysAgoDate(9),
      authorizedUse: "Public footpath, bus bay, and utility corridor",
      currentObservation: "Two unapproved metal kiosks and fixed frame extending ~2.1m beyond margin line.",
      baselineNote: "2025 revenue survey confirmed clear 4.5m setback from carriageway edge.",
      center: [18.6059, 84.2359],
      boundary: [
        [18.6062, 84.2354],
        [18.6063, 84.2362],
        [18.6056, 84.2364],
        [18.6055, 84.2356]
      ]
    },
    {
      id: "TKL-GL-02",
      surveyNo: "Sy.No. 118/4",
      name: "Market Yard Storm Drain Reserve",
      ward: "Ward 5",
      classification: "Drain Reserve",
      areaSqm: 2240,
      status: "encroached",
      lastVerifiedDate: daysAgoDate(3),
      authorizedUse: "Open maintenance access along Primary Box Drain TKL-DR-01",
      currentObservation: "Temporary tin-shed storage and dumped crates obstructing desilting equipment entry.",
      baselineNote: "Previous inspection (Oct 2025) marked east half clear for JCB entry.",
      center: [18.6046, 84.2336],
      boundary: [
        [18.6051, 84.2329],
        [18.6053, 84.2339],
        [18.6043, 84.2344],
        [18.6041, 84.2333]
      ]
    },
    {
      id: "TKL-GL-03",
      surveyNo: "Sy.No. 204/1",
      name: "Old Bus Stand Tank Margin",
      ward: "Ward 6",
      classification: "Tank Bed / Canal",
      areaSqm: 5800,
      status: "under_verification",
      lastVerifiedDate: daysAgoDate(18),
      authorizedUse: "Seasonal rainwater retention & municipal buffer zone",
      currentObservation: "Satellite diff suggests fresh earth-filling along north-west corner; field survey scheduled.",
      baselineNote: "Boundary stones placed in 2024 cadastral digitization.",
      center: [18.6008, 84.2398],
      boundary: [
        [18.6015, 84.2392],
        [18.6016, 84.2405],
        [18.6001, 84.2406],
        [18.6, 84.2393]
      ]
    },
    {
      id: "TKL-GL-04",
      surveyNo: "Sy.No. 88/3A",
      name: "Rotari Nagar Community Reserve",
      ward: "Ward 1",
      classification: "Civic Facility",
      areaSqm: 3120,
      status: "clear",
      lastVerifiedDate: daysAgoDate(5),
      authorizedUse: "Public park and rainwater harvesting pit",
      currentObservation: "Boundary fence intact. No unauthorized structures detected.",
      baselineNote: "Verified quarterly with ward secretariat surveyor.",
      center: [18.6094, 84.2374],
      boundary: [
        [18.6099, 84.2369],
        [18.6099, 84.238],
        [18.6089, 84.238],
        [18.6089, 84.2369]
      ]
    },
    {
      id: "TKL-GL-05",
      surveyNo: "Sy.No. 311/6",
      name: "West Bypass Poramboke Parcel",
      ward: "Ward 8",
      classification: "Municipal Poramboke",
      areaSqm: 4460,
      status: "flagged",
      lastVerifiedDate: daysAgoDate(14),
      authorizedUse: "Unallotted government land held for future utility yard",
      currentObservation: "Informal construction debris dumping and temporary vehicle parking reported.",
      baselineNote: "No lease or allotment order active under Mandal Revenue Office.",
      center: [18.5992, 84.2225],
      boundary: [
        [18.5998, 84.2216],
        [18.6, 84.2233],
        [18.5985, 84.2234],
        [18.5984, 84.2218]
      ]
    },
    {
      id: "TKL-GL-06",
      surveyNo: "Sy.No. 96/2",
      name: "Z.P. High School Playground Margin",
      ward: "Ward 2",
      classification: "Civic Facility",
      areaSqm: 3890,
      status: "under_verification",
      lastVerifiedDate: daysAgoDate(26),
      authorizedUse: "School sports ground and student pick-up buffer (Demo Boundary)",
      currentObservation: "Temporary vendor carts parked inside western gate corner during school dismissal.",
      baselineNote: "Fenced under education department record; demo polygon for hackathon review.",
      center: [18.6071, 84.2305],
      boundary: [
        [18.6076, 84.2299],
        [18.6076, 84.2312],
        [18.6066, 84.2312],
        [18.6066, 84.2299]
      ]
    },
    {
      id: "TKL-GL-07",
      surveyNo: "Sy.No. 172/5 (Demo)",
      name: "Sriram Nagar Water Channel Buffer",
      ward: "Ward 7",
      classification: "Tank Bed / Canal",
      areaSqm: 2680,
      status: "disputed",
      lastVerifiedDate: daysAgoDate(32),
      verificationFrequencyDays: 30,
      nextVerificationDueDate: daysAgoDate(2),
      assignedWorker: "D. Prasad (VRO)",
      authorizedUse: "Stormwater retention buffer beside residential lane (Demo Boundary)",
      currentObservation: "Adjoining plot boundary claim under review; survey stones pending joint check.",
      baselineNote: "Demonstration polygon only \u2014 not an official survey record.",
      center: [18.6002, 84.2422],
      boundary: [
        [18.6007, 84.2417],
        [18.6007, 84.2427],
        [18.5997, 84.2428],
        [18.5996, 84.2417]
      ]
    },
    {
      id: "TKL-GL-08",
      surveyNo: "Sy.No. 54/1 (Demo)",
      name: "APSRTC Bus Station Front Margin",
      ward: "Ward 3",
      classification: "Road Margin",
      areaSqm: 1920,
      status: "clear",
      lastVerifiedDate: daysAgoDate(4),
      verificationFrequencyDays: 30,
      nextVerificationDueDate: daysFromNowDate(26),
      assignedWorker: "D. Prasad (VRO)",
      authorizedUse: "Passenger boarding bay and public footpath setback (Demo Boundary)",
      currentObservation: "Boundary verified intact with clear bus turning radius.",
      baselineNote: "Demonstration polygon only \u2014 not an official survey record.",
      center: [18.6042, 84.23],
      boundary: [
        [18.6046, 84.2295],
        [18.6046, 84.2305],
        [18.6038, 84.2305],
        [18.6038, 84.2295]
      ]
    }
  ];
  const enrichedParcels = landParcels.map((p, idx) => ({
    ...p,
    verificationFrequencyDays: p.verificationFrequencyDays ?? 30,
    nextVerificationDueDate: p.nextVerificationDueDate ?? (p.status === "under_verification" ? daysAgoDate(3) : daysFromNowDate(12 + idx * 2)),
    assignedWorker: p.assignedWorker ?? "D. Prasad (VRO)",
    verificationHistory: p.verificationHistory ?? [
      {
        id: `LV-${p.id}-1`,
        date: p.lastVerifiedDate,
        completedAt: `${p.lastVerifiedDate}T10:30:00.000Z`,
        inspector: "D. Prasad (VRO)",
        result: p.status === "encroached" ? "encroachment_confirmed" : p.status === "flagged" ? "encroachment_suspected" : "boundary_intact",
        notes: p.currentObservation
      }
    ]
  }));
  const reports = [
    // Overlap Cluster 1: Market Yard / Sarwamangala St (4 depts connected!)
    {
      id: "TKL-2026-0101",
      title: "Organic & plastic waste mound beside Market Yard drain",
      description: "Uncollected vegetable crates and polythene waste piled directly along the inlet grate of Primary Box Drain TKL-DR-01. Washing into drain during evening showers.",
      department: "sanitation",
      category: "Drain-side Waste Dumping",
      severity: "critical",
      status: "assigned",
      channel: "field_log",
      ward: "Ward 5",
      landmark: "Tekkali Market Yard East Gate",
      segmentId: "TKL-RD-03",
      parcelId: "TKL-GL-02",
      drainId: "TKL-DR-01",
      coordinates: [18.6048, 84.2336],
      reportedBy: "R. Naidu (Route Truck AP-30-T-4412)",
      reportedAt: hoursAgoIso(18),
      updatedAt: hoursAgoIso(12),
      slaHours: 12,
      assignedTo: "P. Srinivasa Rao",
      evidenceNote: "Logged during 06:30 morning waste collection pass.",
      isPublic: true,
      upvotes: 14
    },
    {
      id: "TKL-2026-0102",
      title: "Box drain blocked with silt and plastic waste",
      description: "Runoff backing up onto Market Yard\u2013Sarwamangala carriageway. Cannot deploy desilting grab until waste pile (TKL-2026-0101) and tin shed margin are cleared.",
      department: "drainage",
      category: "Blocked Stormwater Drain",
      severity: "critical",
      status: "under_review",
      channel: "citizen_app",
      ward: "Ward 5",
      landmark: "Tekkali Market Yard East Gate",
      segmentId: "TKL-RD-03",
      parcelId: "TKL-GL-02",
      drainId: "TKL-DR-01",
      coordinates: [18.6046, 84.2339],
      reportedBy: "S. Lakshmi",
      reporterPhone: "98XXXXXX21",
      reportedAt: hoursAgoIso(16),
      updatedAt: hoursAgoIso(10),
      slaHours: 18,
      assignedTo: "M. Ramesh",
      isPublic: true,
      upvotes: 22
    },
    {
      id: "TKL-2026-0103",
      title: "Half-lane bottleneck due to pooled drain water",
      description: "Two-wheelers and autos forced into single lane between Market Yard and Sarwamangala Street turn, causing morning market backups.",
      department: "traffic",
      category: "Road Obstruction / Stalled Access",
      severity: "high",
      status: "reported",
      channel: "call_desk",
      ward: "Ward 5",
      landmark: "Market Yard \u2013 Sarwamangala Junction",
      segmentId: "TKL-RD-03",
      coordinates: [18.6045, 84.2342],
      reportedBy: "N. Subba Rao (Senior Helpline 1913 Demo)",
      reporterPhone: "94XXXXXX08",
      reportedAt: hoursAgoIso(9),
      updatedAt: hoursAgoIso(9),
      slaHours: 24,
      evidenceNote: "Logged via toll-free call desk in Telugu; caller requested SMS update.",
      isPublic: true,
      upvotes: 9
    },
    {
      id: "TKL-2026-0104",
      title: "Tin-shed storage encroaching 2.8m on drain reserve",
      description: "Temporary commercial storage erected inside Sy.No. 118/4 margin blocking tractor/JCB access to TKL-DR-01 inspection chamber.",
      department: "revenue",
      category: "Drain Margin Encroachment",
      severity: "high",
      status: "in_progress",
      channel: "satellite_check",
      ward: "Ward 5",
      landmark: "Market Yard Drain Reserve (Sy.No. 118/4)",
      segmentId: "TKL-RD-03",
      parcelId: "TKL-GL-02",
      coordinates: [18.605, 84.2335],
      reportedBy: "Mandal Surveyor Check",
      reportedAt: hoursAgoIso(52),
      updatedAt: hoursAgoIso(6),
      slaHours: 72,
      assignedTo: "D. Prasad (VRO)",
      evidenceNote: "Boundary mismatch flagged vs. 2025 baseline polygon.",
      isPublic: true,
      upvotes: 6
    },
    // Overlap Cluster 2: Area Hospital / Gopinathapuram Road
    {
      id: "TKL-2026-0105",
      title: "Damaged roadside drain slab & greywater overflow",
      description: "Cover slab cracked near Area Hospital approach gate; stagnant water accumulating across pedestrian strip.",
      department: "drainage",
      category: "Damaged Drain Slab / Grate",
      severity: "high",
      status: "assigned",
      channel: "whatsapp_voice",
      ward: "Ward 6",
      landmark: "Area Hospital Main Gate",
      segmentId: "TKL-RD-06",
      drainId: "TKL-DR-03",
      coordinates: [18.6016, 84.2387],
      reportedBy: "B. Padmavathi (Voice note intake)",
      reportedAt: hoursAgoIso(22),
      updatedAt: hoursAgoIso(14),
      slaHours: 24,
      assignedTo: "P. Srinivasa Rao",
      isPublic: true,
      upvotes: 17
    },
    {
      id: "TKL-2026-0106",
      title: "Ambulance bay access slowed by waterlogging & kerb parking",
      description: "Patients and autos double-parked avoiding overflow outside the Area Hospital entrance.",
      department: "traffic",
      category: "School / Hospital Access Issue",
      severity: "critical",
      status: "under_review",
      channel: "field_log",
      ward: "Ward 6",
      landmark: "Area Hospital Main Gate",
      segmentId: "TKL-RD-06",
      coordinates: [18.6014, 84.2384],
      reportedBy: "Traffic Patrol Constable K. Mohan",
      reportedAt: hoursAgoIso(11),
      updatedAt: hoursAgoIso(8),
      slaHours: 12,
      assignedTo: "V. Satyanarayana",
      isPublic: true,
      upvotes: 19
    },
    // Overlap Cluster 3: Indira Chowk / Ambedkar Statue
    {
      id: "TKL-2026-0107",
      title: "Overflowing commercial litter bin at Indira Chowk",
      description: "Secondary transfer bin full since previous evening; stray cattle scattering plastic across Main Road.",
      department: "sanitation",
      category: "Overflowing Bin",
      severity: "medium",
      status: "in_progress",
      channel: "citizen_app",
      ward: "Ward 4",
      landmark: "Indira Chowk / Ambedkar Statue",
      segmentId: "TKL-RD-01",
      parcelId: "TKL-GL-01",
      coordinates: [18.6058, 84.2356],
      reportedBy: "A. Lakshmi Narayana (Demo Citizen)",
      ownerKey: "demo_citizen",
      reportedAt: hoursAgoIso(14),
      updatedAt: hoursAgoIso(3),
      slaHours: 24,
      assignedTo: "P. Srinivasa Rao",
      isPublic: true,
      upvotes: 8
    },
    {
      id: "TKL-2026-0108",
      title: "Unauthorized metal kiosk on road margin",
      description: "Two semi-permanent vending kiosks placed inside Sy.No. 142/2B setback reducing footpath clearance.",
      department: "revenue",
      category: "Illegal Commercial Stall",
      severity: "medium",
      status: "under_review",
      channel: "field_log",
      ward: "Ward 4",
      landmark: "Indira Chowk Bus Bay",
      segmentId: "TKL-RD-01",
      parcelId: "TKL-GL-01",
      coordinates: [18.606, 84.2359],
      reportedBy: "Ward Revenue Assistant",
      reportedAt: hoursAgoIso(68),
      updatedAt: hoursAgoIso(20),
      slaHours: 96,
      assignedTo: "D. Prasad (VRO)",
      isPublic: true,
      upvotes: 5
    },
    // Standalone active incidents around Tekkali
    {
      id: "TKL-2026-0109",
      title: "APSRTC Bus Station exit lane blocked by parked vans",
      description: "Private cargo vans parked on outbound turning curve delay Palasa and Srikakulam buses during 08:30\u201310:30 peak.",
      department: "traffic",
      category: "Illegal Parking Blocking Lane",
      severity: "high",
      status: "assigned",
      channel: "citizen_app",
      ward: "Ward 3",
      landmark: "APSRTC Bus Station Out-Gate",
      segmentId: "TKL-RD-02",
      coordinates: [18.6043, 84.2307],
      reportedBy: "G. Kranthi",
      reportedAt: hoursAgoIso(7),
      updatedAt: hoursAgoIso(5),
      slaHours: 16,
      assignedTo: "V. Satyanarayana",
      isPublic: true,
      upvotes: 11
    },
    {
      id: "TKL-2026-0110",
      title: "Earth-filling noticed on Old Bus Stand tank corner",
      description: "Fresh gravel/soil heap observed on north-west corner of Sy.No. 204/1 buffer; needs physical boundary chain check.",
      department: "revenue",
      category: "Boundary Fence Shift",
      severity: "high",
      status: "reported",
      channel: "satellite_check",
      ward: "Ward 6",
      landmark: "Old Bus Stand Tank Margin",
      parcelId: "TKL-GL-03",
      coordinates: [18.6012, 84.2396],
      reportedBy: "Periodic Imagery Comparison",
      reportedAt: hoursAgoIso(36),
      updatedAt: hoursAgoIso(36),
      slaHours: 72,
      isPublic: true,
      upvotes: 4
    },
    {
      id: "TKL-2026-0111",
      title: "Missed door-to-door garbage pickup in Rotari Nagar Lane 3",
      description: "Collection auto did not enter inner lane for two consecutive mornings; households placing bags at corner.",
      department: "sanitation",
      category: "Missed Collection Route",
      severity: "low",
      status: "reported",
      channel: "call_desk",
      ward: "Ward 1",
      landmark: "Rotari Nagar Lane 3",
      segmentId: "TKL-RD-04",
      coordinates: [18.6087, 84.2364],
      reportedBy: "A. Suryanarayana (Senior Helpline)",
      reportedAt: hoursAgoIso(19),
      updatedAt: hoursAgoIso(19),
      slaHours: 24,
      evidenceNote: "Preferred callback number noted for SMS/voice confirmation.",
      isPublic: true,
      upvotes: 3
    },
    {
      id: "TKL-2026-0112",
      title: "Silted open stormwater channel along Naupada Road",
      description: "Weed growth and silt narrowed eastern channel cross-section by roughly 40% ahead of monsoon checks.",
      department: "drainage",
      category: "Silted Outfall Channel",
      severity: "medium",
      status: "in_progress",
      channel: "field_log",
      ward: "Ward 7",
      landmark: "Tekkali\u2013Naupada Road Culvert",
      segmentId: "TKL-RD-05",
      drainId: "TKL-DR-05",
      coordinates: [18.6004, 84.2427],
      reportedBy: "Ward Engineering Assistant",
      reportedAt: hoursAgoIso(44),
      updatedAt: hoursAgoIso(10),
      slaHours: 48,
      assignedTo: "M. Ramesh",
      isPublic: true,
      upvotes: 7
    },
    {
      id: "TKL-2026-0113",
      title: "Construction debris dumped on West Bypass poramboke",
      description: "Two tractor loads of broken masonry unloaded on unallotted government land Sy.No. 311/6.",
      department: "revenue",
      category: "Poramboke Dumping / Alteration",
      severity: "medium",
      status: "under_review",
      channel: "citizen_app",
      ward: "Ward 8",
      landmark: "West Bypass Poramboke (Sy.No. 311/6)",
      parcelId: "TKL-GL-05",
      segmentId: "TKL-RD-07",
      coordinates: [18.5993, 84.2226],
      reportedBy: "K. Mahesh",
      reportedAt: hoursAgoIso(30),
      updatedAt: hoursAgoIso(15),
      slaHours: 72,
      assignedTo: "D. Prasad (VRO)",
      isPublic: true,
      upvotes: 2
    },
    {
      id: "TKL-2026-0114",
      title: "Road edge subsidence near NH-16 West Bypass turn",
      description: "Shoulder erosion along heavy-vehicle curve causing evening slowdowns.",
      department: "traffic",
      category: "Damaged Road Surface",
      severity: "medium",
      status: "reported",
      channel: "field_log",
      ward: "Ward 8",
      landmark: "NH-16 West Bypass Junction",
      segmentId: "TKL-RD-07",
      coordinates: [18.5979, 84.2202],
      reportedBy: "Highway Liaison Log",
      reportedAt: hoursAgoIso(28),
      updatedAt: hoursAgoIso(28),
      slaHours: 48,
      isPublic: true,
      upvotes: 5
    },
    {
      id: "TKL-2026-0115",
      title: "Overflowing bin near AITAM bus bay entrance",
      description: "Student peak-hour waste bin overflow along K. Kotturu approach road.",
      department: "sanitation",
      category: "Overflowing Bin",
      severity: "low",
      status: "assigned",
      channel: "citizen_app",
      ward: "K. Kotturu",
      landmark: "AITAM Campus Approach Road",
      segmentId: "TKL-RD-08",
      coordinates: [18.5674, 84.1978],
      reportedBy: "Hack Nova Field Check",
      reportedAt: hoursAgoIso(15),
      updatedAt: hoursAgoIso(6),
      slaHours: 24,
      assignedTo: "P. Srinivasa Rao",
      isPublic: true,
      upvotes: 6
    },
    // Historical resolved/closed records (drive genuine Recurring & Analytics counts)
    {
      id: "TKL-2026-0092",
      title: "Recurring market waste choke at TKL-DR-01 grate",
      description: "Cleared 1.4 tonnes of mixed vegetable waste before previous rainfall.",
      department: "sanitation",
      category: "Garbage Accumulation",
      severity: "high",
      status: "verified_closed",
      channel: "field_log",
      ward: "Ward 5",
      landmark: "Tekkali Market Yard East Gate",
      segmentId: "TKL-RD-03",
      parcelId: "TKL-GL-02",
      drainId: "TKL-DR-01",
      coordinates: [18.6049, 84.2334],
      reportedBy: "A. Lakshmi Narayana (Demo Citizen)",
      ownerKey: "demo_citizen",
      reportedAt: hoursAgoIso(240),
      updatedAt: hoursAgoIso(222),
      slaHours: 24,
      assignedTo: "P. Srinivasa Rao",
      resolutionNote: "Cleared with tipper AP-30-T-4412 and lime dusted.",
      resolutionProofName: "market_yard_cleared_092.jpg",
      isPublic: true,
      upvotes: 9
    },
    {
      id: "TKL-2026-0089",
      title: "Waterlogging after sudden evening downpour",
      description: "Temporary pump deployed and inlet grate manually raked.",
      department: "drainage",
      category: "Waterlogging on Road",
      severity: "high",
      status: "work_completed",
      channel: "citizen_app",
      ward: "Ward 5",
      landmark: "Tekkali Market Yard East Gate",
      segmentId: "TKL-RD-03",
      drainId: "TKL-DR-01",
      coordinates: [18.6044, 84.234],
      reportedBy: "R. Anjali",
      reportedAt: hoursAgoIso(312),
      updatedAt: hoursAgoIso(298),
      slaHours: 18,
      assignedTo: "M. Ramesh",
      resolutionNote: "Water cleared in 3 hours; flagged for scheduled full desilting.",
      resolutionProofName: "drain_raked_089.jpg",
      isPublic: true,
      upvotes: 13
    },
    {
      id: "TKL-2026-0084",
      title: "Banner pole obstructing Indira Chowk turn sightline",
      description: "Removed metal hoarding frame blocking left turn from RDO road.",
      department: "traffic",
      category: "Road Obstruction / Stalled Access",
      severity: "medium",
      status: "verified_closed",
      channel: "field_log",
      ward: "Ward 4",
      landmark: "Indira Chowk / Ambedkar Statue",
      segmentId: "TKL-RD-01",
      coordinates: [18.6061, 84.2351],
      reportedBy: "Traffic Wing",
      reportedAt: hoursAgoIso(400),
      updatedAt: hoursAgoIso(388),
      slaHours: 24,
      assignedTo: "V. Satyanarayana",
      resolutionNote: "Dismantled jointly with Revenue margin notice.",
      resolutionProofName: "indira_chowk_clear_084.jpg",
      isPublic: true,
      upvotes: 4
    },
    // Additional Tekkali-wide demonstration records (Bus Station, Schools, Hospital, Residential)
    {
      id: "TKL-2026-0116",
      title: "Wet waste spill behind APSRTC Bus Station platform 3",
      description: "Food stall bins overflowing along passenger exit walkway beside drain grate.",
      department: "sanitation",
      category: "Overflowing Bin",
      severity: "high",
      status: "reported",
      channel: "citizen_app",
      ward: "Ward 3",
      landmark: "APSRTC Bus Station, Tekkali",
      segmentId: "TKL-RD-02",
      coordinates: [18.604, 84.2302],
      reportedBy: "A. Lakshmi Narayana (Demo Citizen)",
      ownerKey: "demo_citizen",
      reportedAt: hoursAgoIso(6),
      updatedAt: hoursAgoIso(6),
      slaHours: 16,
      isPublic: true,
      upvotes: 12
    },
    {
      id: "TKL-2026-0117",
      title: "Clogged inlet grate outside Bus Station ticket counter",
      description: "Bottles and leaf litter trapping rainwater across passenger boarding bay.",
      department: "drainage",
      category: "Blocked Stormwater Drain",
      severity: "high",
      status: "assigned",
      channel: "field_log",
      ward: "Ward 3",
      landmark: "APSRTC Bus Station Entrance",
      segmentId: "TKL-RD-02",
      coordinates: [18.6044, 84.2309],
      reportedBy: "Bus Depot Supervisor (Demo)",
      reportedAt: hoursAgoIso(13),
      updatedAt: hoursAgoIso(7),
      slaHours: 24,
      assignedTo: "M. Ramesh",
      isPublic: true,
      upvotes: 8
    },
    {
      id: "TKL-2026-0118",
      title: "School-zone congestion at Z.P. High School dismissal",
      description: "Autos and parent two-wheelers double-parked across narrow curve at 15:45\u201316:30.",
      department: "traffic",
      category: "School / Hospital Access Issue",
      severity: "high",
      status: "under_review",
      channel: "call_desk",
      ward: "Ward 2",
      landmark: "Z.P. High School Main Gate",
      parcelId: "TKL-GL-06",
      coordinates: [18.6067, 84.2307],
      reportedBy: "Headmaster Desk (Helpline Demo)",
      reportedAt: hoursAgoIso(20),
      updatedAt: hoursAgoIso(11),
      slaHours: 24,
      assignedTo: "V. Satyanarayana",
      isPublic: true,
      upvotes: 15
    },
    {
      id: "TKL-2026-0119",
      title: "Uncollected garbage bags near Z.P. High School west wall",
      description: "Household waste mixed with plastic sheets piled along school perimeter lane.",
      department: "sanitation",
      category: "Garbage Accumulation",
      severity: "medium",
      status: "reported",
      channel: "whatsapp_voice",
      ward: "Ward 2",
      landmark: "Z.P. High School West Wall",
      parcelId: "TKL-GL-06",
      coordinates: [18.6071, 84.23],
      reportedBy: "L. Narayana (Voice note)",
      reportedAt: hoursAgoIso(10),
      updatedAt: hoursAgoIso(10),
      slaHours: 24,
      isPublic: true,
      upvotes: 7
    },
    {
      id: "TKL-2026-0120",
      title: "Side drain waterlogging along Govt Junior College Road",
      description: "Stagnant runoff covering half of footpath used by morning college students.",
      department: "drainage",
      category: "Waterlogging on Road",
      severity: "medium",
      status: "assigned",
      channel: "citizen_app",
      ward: "Ward 1",
      landmark: "Govt Junior College Road",
      segmentId: "TKL-RD-04",
      coordinates: [18.6088, 84.2345],
      reportedBy: "P. Divya",
      reportedAt: hoursAgoIso(17),
      updatedAt: hoursAgoIso(9),
      slaHours: 36,
      assignedTo: "M. Ramesh",
      isPublic: true,
      upvotes: 6
    },
    {
      id: "TKL-2026-0121",
      title: "Vendor carts encroaching school gate setback",
      description: "Three mobile pushcarts stationed permanently on Z.P. High School margin Sy.No. 96/2.",
      department: "revenue",
      category: "Illegal Commercial Stall",
      severity: "medium",
      status: "reported",
      channel: "field_log",
      ward: "Ward 2",
      landmark: "Z.P. High School Playground Margin",
      parcelId: "TKL-GL-06",
      coordinates: [18.6073, 84.2309],
      reportedBy: "Ward Revenue Assistant",
      reportedAt: hoursAgoIso(25),
      updatedAt: hoursAgoIso(25),
      slaHours: 72,
      isPublic: true,
      upvotes: 5
    },
    {
      id: "TKL-2026-0122",
      title: "Biomedical-free general waste pile near Area Hospital back gate",
      description: "Tea cups, cardboard cartons, and sweepings awaiting evening clearance behind ward block.",
      department: "sanitation",
      category: "Garbage Accumulation",
      severity: "high",
      status: "in_progress",
      channel: "field_log",
      ward: "Ward 6",
      landmark: "Area Hospital Back Gate",
      segmentId: "TKL-RD-06",
      coordinates: [18.6019, 84.2391],
      reportedBy: "Hospital Sanitation Liaison",
      reportedAt: hoursAgoIso(8),
      updatedAt: hoursAgoIso(3),
      slaHours: 16,
      assignedTo: "P. Srinivasa Rao",
      isPublic: true,
      upvotes: 10
    },
    {
      id: "TKL-2026-0123",
      title: "Open drain slab missing near Indira Nagar Lane 2",
      description: "Pedestrian hazard outside residential homes; residents placed wooden marker as warning.",
      department: "drainage",
      category: "Damaged Drain Slab / Grate",
      severity: "critical",
      status: "under_review",
      channel: "call_desk",
      ward: "Ward 3",
      landmark: "Indira Nagar Residential Lanes",
      coordinates: [18.6027, 84.2323],
      reportedBy: "M. Kamala (Helpline 1913 Demo)",
      reportedAt: hoursAgoIso(14),
      updatedAt: hoursAgoIso(8),
      slaHours: 12,
      assignedTo: "M. Ramesh",
      isPublic: true,
      upvotes: 16
    },
    {
      id: "TKL-2026-0124",
      title: "Narrow street blocked by parked tractor in Indira Nagar",
      description: "Construction sand unloaded on carriageway preventing emergency vehicle access.",
      department: "traffic",
      category: "Road Obstruction / Stalled Access",
      severity: "medium",
      status: "reported",
      channel: "citizen_app",
      ward: "Ward 3",
      landmark: "Indira Nagar Lane 1",
      coordinates: [18.6024, 84.2319],
      reportedBy: "S. Venkat",
      reportedAt: hoursAgoIso(5),
      updatedAt: hoursAgoIso(5),
      slaHours: 24,
      isPublic: true,
      upvotes: 4
    },
    {
      id: "TKL-2026-0125",
      title: "Drainage backflow near MP Primary School entrance",
      description: "Small culvert choked with plastic wrappers pooling water outside school steps.",
      department: "drainage",
      category: "Culvert Obstruction",
      severity: "high",
      status: "reported",
      channel: "whatsapp_voice",
      ward: "Ward 7",
      landmark: "MP Primary School, Ward 7",
      segmentId: "TKL-RD-05",
      drainId: "TKL-DR-05",
      coordinates: [18.6022, 84.2412],
      reportedBy: "R. Padma (Voice note)",
      reportedAt: hoursAgoIso(11),
      updatedAt: hoursAgoIso(11),
      slaHours: 24,
      isPublic: true,
      upvotes: 11
    },
    {
      id: "TKL-2026-0126",
      title: "Missed evening sweep in Vidya Nagar Colony",
      description: "Dry leaves and plastic wrappers accumulating along corner plot drain.",
      department: "sanitation",
      category: "Missed Collection Route",
      severity: "low",
      status: "assigned",
      channel: "citizen_app",
      ward: "Ward 2",
      landmark: "Vidya Nagar Colony",
      coordinates: [18.6085, 84.2298],
      reportedBy: "V. Madhavi",
      reportedAt: hoursAgoIso(15),
      updatedAt: hoursAgoIso(9),
      slaHours: 48,
      assignedTo: "P. Srinivasa Rao",
      isPublic: true,
      upvotes: 3
    },
    {
      id: "TKL-2026-0127",
      title: "Illegal evening auto-stand bottleneck at RDO turn",
      description: "Six autos lined on main turn reducing lane width during office closing hours.",
      department: "traffic",
      category: "Peak-hour Bottleneck",
      severity: "medium",
      status: "in_progress",
      channel: "field_log",
      ward: "Ward 2",
      landmark: "RDO Office Turn",
      segmentId: "TKL-RD-01",
      coordinates: [18.6079, 84.2329],
      reportedBy: "Traffic Patrol Check",
      reportedAt: hoursAgoIso(10),
      updatedAt: hoursAgoIso(4),
      slaHours: 24,
      assignedTo: "V. Satyanarayana",
      isPublic: true,
      upvotes: 8
    },
    {
      id: "TKL-2026-0128",
      title: "Waste dumping beside Sriram Nagar transformer",
      description: "Recurring mixed domestic waste spot on empty corner beside residential lane.",
      department: "sanitation",
      category: "Garbage Accumulation",
      severity: "medium",
      status: "reported",
      channel: "citizen_app",
      ward: "Ward 7",
      landmark: "Sriram Nagar Cross",
      coordinates: [18.6001, 84.2416],
      reportedBy: "N. Srinivas",
      reportedAt: hoursAgoIso(12),
      updatedAt: hoursAgoIso(12),
      slaHours: 36,
      isPublic: true,
      upvotes: 5
    },
    {
      id: "TKL-2026-0129",
      title: "Storm drain silting in Sarwamangala Street curve",
      description: "Sediment deposit from nearby road repair narrowing side channel.",
      department: "drainage",
      category: "Silted Outfall Channel",
      severity: "low",
      status: "work_completed",
      channel: "field_log",
      ward: "Ward 5",
      landmark: "Sarwamangala Street",
      segmentId: "TKL-RD-03",
      coordinates: [18.6037, 84.2363],
      reportedBy: "A. Lakshmi Narayana (Demo Citizen)",
      ownerKey: "demo_citizen",
      reportedAt: hoursAgoIso(96),
      updatedAt: hoursAgoIso(72),
      slaHours: 48,
      assignedTo: "M. Ramesh",
      resolutionNote: "Manually cleared and flushed; monitoring after next rain.",
      isPublic: true,
      upvotes: 4
    },
    {
      id: "TKL-2026-0130",
      title: "Peak-hour congestion at Tahsildar / MRO junction",
      description: "Two-wheeler overflow around document-writer kiosks narrows NH feeder road.",
      department: "traffic",
      category: "Peak-hour Bottleneck",
      severity: "high",
      status: "reported",
      channel: "citizen_app",
      ward: "Ward 4",
      landmark: "Tahsildar / MRO Office",
      segmentId: "TKL-RD-01",
      coordinates: [18.6063, 84.235],
      reportedBy: "K. Suresh",
      reportedAt: hoursAgoIso(4),
      updatedAt: hoursAgoIso(4),
      slaHours: 16,
      isPublic: true,
      upvotes: 9
    }
  ];
  const inspections = [
    {
      id: "INS-2026-041",
      title: "Joint Drain & Reserve Verification \u2014 Market Yard",
      department: "drainage",
      ward: "Ward 5",
      locationLabel: "Tekkali Market Yard East Gate (TKL-DR-01)",
      segmentId: "TKL-RD-03",
      parcelId: "TKL-GL-02",
      coordinates: [18.6047, 84.2337],
      inspector: "M. Ramesh",
      scheduledDate: daysFromNowDate(0),
      status: "in_progress",
      linkedReportId: "TKL-2026-0102",
      findings: "Silt level above 65%. Desilting tractor cannot enter until tin shed corner is cleared.",
      checklist: [
        { id: "c1", label: "Measure silt depth at inspection chamber", checked: true },
        { id: "c2", label: "Confirm waste dump cleared upstream", checked: false },
        { id: "c3", label: "Verify clear 3m equipment access on Sy.No. 118/4", checked: false },
        { id: "c4", label: "Record geotagged before/after photograph", checked: false }
      ]
    },
    {
      id: "INS-2026-042",
      title: "Cadastral Boundary Walk \u2014 Old Bus Stand Tank",
      department: "revenue",
      ward: "Ward 6",
      locationLabel: "Sy.No. 204/1 North-West Corner",
      parcelId: "TKL-GL-03",
      coordinates: [18.6012, 84.2396],
      inspector: "D. Prasad (VRO)",
      scheduledDate: daysFromNowDate(1),
      status: "scheduled",
      linkedReportId: "TKL-2026-0110",
      findings: "",
      checklist: [
        { id: "c1", label: "Match GPS reading with 2024 boundary stone coordinates", checked: false },
        { id: "c2", label: "Check whether soil heap lies inside FTL/buffer line", checked: false },
        { id: "c3", label: "Document notice requirement if unauthorized", checked: false }
      ]
    },
    {
      id: "INS-2026-043",
      title: "Hospital Emergency Corridor Access Audit",
      department: "traffic",
      ward: "Ward 6",
      locationLabel: "Area Hospital Main Gate (TKL-RD-06)",
      segmentId: "TKL-RD-06",
      coordinates: [18.6015, 84.2385],
      inspector: "V. Satyanarayana",
      scheduledDate: daysFromNowDate(0),
      status: "flagged",
      linkedReportId: "TKL-2026-0106",
      findings: "Drain overflow narrows usable carriageway by 2.4m during ambulance entry.",
      checklist: [
        { id: "c1", label: "Check no-parking signage visibility", checked: true },
        { id: "c2", label: "Measure clear width for ambulance turning radius", checked: true },
        { id: "c3", label: "Coordinate slab repair priority with Drainage", checked: false }
      ]
    },
    {
      id: "INS-2026-044",
      title: "Weekly Route Audit \u2014 Rotari Nagar",
      department: "sanitation",
      ward: "Ward 1",
      locationLabel: "Rotari Nagar Community Reserve & Lane 3",
      segmentId: "TKL-RD-04",
      parcelId: "TKL-GL-04",
      coordinates: [18.6094, 84.2374],
      inspector: "P. Srinivasa Rao",
      scheduledDate: daysAgoDate(2),
      completedDate: daysAgoDate(2),
      status: "completed",
      findings: "Park margin clean; Lane 3 narrow turn requires smaller electric collection cart.",
      checklist: [
        { id: "c1", label: "Inspect corner blackspots", checked: true },
        { id: "c2", label: "Confirm collection vehicle timestamp log", checked: true },
        { id: "c3", label: "Verify park fence integrity", checked: true }
      ]
    },
    // Overdue Inspections (displayed on dedicated Amber Outlined map layer)
    {
      id: "INS-2026-045",
      title: "OVERDUE: Market Yard Drain Reserve Desilt Check",
      department: "drainage",
      ward: "Ward 5",
      locationLabel: "Tekkali Market Yard East Gate (TKL-DR-01)",
      segmentId: "TKL-RD-03",
      parcelId: "TKL-GL-02",
      coordinates: [18.6052, 84.2332],
      inspector: "M. Ramesh",
      scheduledDate: daysAgoDate(5),
      status: "flagged",
      linkedReportId: "TKL-2026-0102",
      findings: "Deferred twice pending tin-shed clearance and garbage removal on east gate.",
      checklist: [
        { id: "c1", label: "Verify inlet screen clearance", checked: false },
        { id: "c2", label: "Confirm JCB ramp width >= 3m", checked: false },
        { id: "c3", label: "Log updated silt depth reading", checked: true }
      ]
    },
    {
      id: "INS-2026-046",
      title: "OVERDUE: APSRTC Bus Station Sanitation Audit",
      department: "sanitation",
      ward: "Ward 3",
      locationLabel: "APSRTC Bus Station, Tekkali",
      segmentId: "TKL-RD-02",
      coordinates: [18.6041, 84.2312],
      inspector: "P. Srinivasa Rao",
      scheduledDate: daysAgoDate(3),
      status: "scheduled",
      linkedReportId: "TKL-2026-0116",
      findings: "Routine platform waste audit past due date.",
      checklist: [
        { id: "c1", label: "Check platform bin lid condition", checked: false },
        { id: "c2", label: "Verify twice-daily tipper timestamp", checked: false }
      ]
    },
    {
      id: "INS-2026-047",
      title: "OVERDUE: Z.P. High School Setback & Safety Walk",
      department: "revenue",
      ward: "Ward 2",
      locationLabel: "Z.P. High School Margin (Sy.No. 96/2)",
      parcelId: "TKL-GL-06",
      coordinates: [18.6069, 84.2311],
      inspector: "D. Prasad (VRO)",
      scheduledDate: daysAgoDate(6),
      status: "flagged",
      linkedReportId: "TKL-2026-0121",
      findings: "Vendor pushcarts still operating inside gate setback during morning hours.",
      checklist: [
        { id: "c1", label: "Measure encroachment width from compound wall", checked: true },
        { id: "c2", label: "Issue verbal warning & photograph carts", checked: false }
      ]
    },
    {
      id: "INS-2026-048",
      title: "OVERDUE: Area Hospital Gate Slab & Access Audit",
      department: "traffic",
      ward: "Ward 6",
      locationLabel: "Area Hospital Main Gate (TKL-RD-06)",
      segmentId: "TKL-RD-06",
      coordinates: [18.6012, 84.2382],
      inspector: "V. Satyanarayana",
      scheduledDate: daysAgoDate(4),
      status: "in_progress",
      linkedReportId: "TKL-2026-0106",
      findings: "Ambulance turning bay still obstructed during afternoon outpatient rush.",
      checklist: [
        { id: "c1", label: "Confirm ambulance lane markings visible", checked: true },
        { id: "c2", label: "Verify cracked slab barricaded safely", checked: false }
      ]
    },
    {
      id: "INS-2026-049",
      title: "OVERDUE: Indira Nagar Open Drain Slab Safety Check",
      department: "drainage",
      ward: "Ward 3",
      locationLabel: "Indira Nagar Lane 2",
      coordinates: [18.6029, 84.2326],
      inspector: "M. Ramesh",
      scheduledDate: daysAgoDate(2),
      status: "scheduled",
      linkedReportId: "TKL-2026-0123",
      findings: "Priority slab replacement measurement overdue.",
      checklist: [
        { id: "c1", label: "Record slab span dimension for precast order", checked: false },
        { id: "c2", label: "Place reflective caution barrier", checked: false }
      ]
    }
  ];
  const assignments = [
    {
      id: "WO-2026-301",
      reportId: "TKL-2026-0101",
      title: "Clear Market Yard drain-side waste dump",
      department: "sanitation",
      ward: "Ward 5",
      locationId: "TKL-RD-03 / TKL-GL-02",
      assignee: "P. Srinivasa Rao",
      teamName: "Ward Field Team B",
      priority: "critical",
      status: "in_progress",
      dueDate: daysFromNowDate(0),
      createdAt: hoursAgoIso(12),
      notes: "Use tipper AP-30-T-4412; clear grate inlet before Drainage JCB arrival."
    },
    {
      id: "WO-2026-302",
      reportId: "TKL-2026-0102",
      title: "Mechanical desilting of Primary Box Drain TKL-DR-01",
      department: "drainage",
      ward: "Ward 5",
      locationId: "TKL-RD-03 / TKL-DR-01",
      assignee: "M. Ramesh",
      teamName: "Stormwater Maintenance Unit 1",
      priority: "critical",
      status: "blocked",
      dueDate: daysFromNowDate(1),
      createdAt: hoursAgoIso(10),
      sequenceDependency: "Depends on WO-2026-301 (Sanitation) and TKL-2026-0104 (Revenue clearance)",
      blockedReason: "Waiting for upstream waste removal and tin-shed setback clearance.",
      notes: "Do not close work order until outlet flow is photographed."
    },
    {
      id: "WO-2026-303",
      reportId: "TKL-2026-0104",
      title: "Serve setback notice & clear Sy.No. 118/4 margin",
      department: "revenue",
      ward: "Ward 5",
      locationId: "TKL-GL-02",
      assignee: "D. Prasad (VRO)",
      teamName: "Mandal Revenue Enforcement",
      priority: "high",
      status: "in_progress",
      dueDate: daysFromNowDate(2),
      createdAt: hoursAgoIso(24),
      notes: "Survey sketch attached in Revenue register; joint verification with ward officer."
    },
    {
      id: "WO-2026-304",
      reportId: "TKL-2026-0105",
      title: "Replace cracked drain slab outside Area Hospital",
      department: "drainage",
      ward: "Ward 6",
      locationId: "TKL-RD-06",
      assignee: "P. Srinivasa Rao",
      teamName: "Ward Field Team B",
      priority: "high",
      status: "pending",
      dueDate: daysFromNowDate(1),
      createdAt: hoursAgoIso(8),
      notes: "Coordinate temporary cone diversion with Traffic Constable during slab lift."
    },
    {
      id: "WO-2026-305",
      reportId: "TKL-2026-0109",
      title: "Clear cargo vans & mark no-parking at Bus Station gate",
      department: "traffic",
      ward: "Ward 3",
      locationId: "TKL-RD-02",
      assignee: "V. Satyanarayana",
      teamName: "Traffic Regulation Desk",
      priority: "high",
      status: "accepted",
      dueDate: daysFromNowDate(0),
      createdAt: hoursAgoIso(5),
      notes: "Focus peak window 08:30\u201310:30 and 17:00\u201319:30."
    },
    {
      id: "WO-2026-306",
      reportId: "TKL-2026-0107",
      title: "Empty & disinfect Indira Chowk transfer bin",
      department: "sanitation",
      ward: "Ward 4",
      locationId: "TKL-RD-01 / TKL-GL-01",
      assignee: "P. Srinivasa Rao",
      teamName: "Ward Field Team B",
      priority: "medium",
      status: "in_progress",
      dueDate: daysFromNowDate(0),
      createdAt: hoursAgoIso(4),
      notes: "Second afternoon pickup added temporarily for commercial lane."
    },
    {
      id: "WO-2026-307",
      reportId: "TKL-2026-0115",
      title: "Service bus bay bin along AITAM approach road",
      department: "sanitation",
      ward: "K. Kotturu",
      locationId: "TKL-RD-08",
      assignee: "P. Srinivasa Rao",
      teamName: "Ward Field Team B",
      priority: "low",
      status: "pending",
      dueDate: daysFromNowDate(1),
      createdAt: hoursAgoIso(3),
      notes: "Check bin lid hinge during pickup."
    }
  ];
  const notifications = [
    {
      id: "N-01",
      title: "4-Department Overlap: Market Yard (TKL-RD-03)",
      message: "Active Sanitation, Drainage, Traffic, and Revenue incidents converge within 90m on Sy.No. 118/4. Sequence work orders to avoid duplicate dispatch.",
      severity: "critical",
      createdAt: hoursAgoIso(2),
      read: false,
      linkSection: "map",
      linkId: "TKL-2026-0101"
    },
    {
      id: "N-02",
      title: "Work Order WO-2026-302 Blocked",
      message: "Drainage desilting at TKL-DR-01 is waiting on upstream waste pickup and margin clearance.",
      department: "drainage",
      severity: "high",
      createdAt: hoursAgoIso(5),
      read: false,
      linkSection: "assignments",
      linkId: "WO-2026-302"
    },
    {
      id: "N-03",
      title: "Senior Call Desk Ticket Logged (TKL-2026-0103)",
      message: "New traffic/waterlogging report received via helpline for Market Yard junction. SMS callback requested.",
      department: "traffic",
      severity: "high",
      createdAt: hoursAgoIso(9),
      read: false,
      linkSection: "reports",
      linkId: "TKL-2026-0103"
    },
    {
      id: "N-04",
      title: "Boundary Change Flagged: Sy.No. 204/1",
      message: "Periodic comparison flagged possible earth-filling on Old Bus Stand Tank Margin.",
      department: "revenue",
      severity: "medium",
      createdAt: hoursAgoIso(18),
      read: true,
      linkSection: "land",
      linkId: "TKL-GL-03"
    }
  ];
  const staff = [
    { id: "ST-01", name: "P. Srinivasa Rao", roleTitle: "Field Supervisor (Team B)", department: "sanitation", phone: "98480-01204", availability: "busy" },
    { id: "ST-02", name: "M. Ramesh", roleTitle: "Assistant Engineer (Drains)", department: "drainage", phone: "98480-01219", availability: "available" },
    { id: "ST-03", name: "V. Satyanarayana", roleTitle: "Traffic Regulation Officer", department: "traffic", phone: "98480-01233", availability: "available" },
    { id: "ST-04", name: "D. Prasad (VRO)", roleTitle: "Village Revenue Officer", department: "revenue", phone: "98480-01247", availability: "available" },
    { id: "ST-05", name: "K. Venkateswara Rao", roleTitle: "Municipal Operations Officer", department: "sanitation", phone: "98480-01200", availability: "available" },
    { id: "ST-06", name: "S. Appa Rao", roleTitle: "Sanitation Crew Lead (Team A)", department: "sanitation", phone: "98480-01255", availability: "available" }
  ];
  const featuredEvidenceIds = /* @__PURE__ */ new Set([
    "TKL-2026-0101",
    "TKL-2026-0102",
    "TKL-2026-0104",
    "TKL-2026-0105",
    "TKL-2026-0106",
    "TKL-2026-0109",
    "TKL-2026-0116",
    "TKL-2026-0118",
    "TKL-2026-0123"
  ]);
  const enrichedReports = reports.map((r) => {
    const timeline = [
      {
        id: `${r.id}-a1`,
        timestamp: r.reportedAt,
        actor: r.reportedBy,
        action: "Case Logged",
        note: `Intake via ${r.channel.replace("_", " ")} at ${r.landmark}`
      }
    ];
    if (r.status !== "reported") {
      timeline.push({
        id: `${r.id}-a2`,
        timestamp: new Date(new Date(r.reportedAt).getTime() + 90 * 6e4).toISOString(),
        actor: "K. Venkateswara Rao (Desk)",
        action: "Verified & Triaged",
        note: `Severity confirmed ${r.severity.toUpperCase()} \xB7 SLA ${r.slaHours}h`
      });
    }
    if (r.assignedTo) {
      timeline.push({
        id: `${r.id}-a3`,
        timestamp: new Date(new Date(r.reportedAt).getTime() + 180 * 6e4).toISOString(),
        actor: "K. Venkateswara Rao (Desk)",
        action: `Assigned to ${r.assignedTo}`,
        note: r.segmentId ? `Tagged shared segment ${r.segmentId}` : `Assigned in ${r.ward}`
      });
    }
    if (r.status === "verified_closed" || r.status === "work_completed") {
      timeline.push({
        id: `${r.id}-a4`,
        timestamp: r.updatedAt,
        actor: r.assignedTo || "Field Supervisor",
        actorRole: r.status === "verified_closed" ? "officer" : "field_worker",
        action: r.status === "verified_closed" ? "Verified and Closed" : "Work Completed",
        note: r.resolutionNote || "Verified clear on site."
      });
    }
    const evidencePhotos = featuredEvidenceIds.has(r.id) ? [
      {
        id: `${r.id}-ev1`,
        fileName: `${r.id.toLowerCase()}_site_demo.svg`,
        caption: `${r.category} \u2014 ${r.landmark} (Sample placeholder)`,
        takenAt: r.reportedAt,
        dataUrl: buildDemoEvidenceSvg({
          caseId: r.id,
          department: r.department,
          label: `${r.category} \xB7 ${r.landmark}`,
          ward: r.ward,
          coords: r.coordinates,
          capturedDate: r.reportedAt.slice(0, 10)
        }),
        isDemo: true
      }
    ] : [];
    return {
      ...r,
      activityLog: timeline.reverse(),
      dueDate: r.assignedTo ? daysFromNowDate(r.severity === "critical" ? 0 : 1) : void 0,
      evidencePhotos
    };
  });
  return {
    roadSegments,
    drainLines,
    landParcels: enrichedParcels,
    reports: [...enrichedReports, ...createRecurringHistoryReports()],
    inspectionLocations: createSeedInspectionLocations(),
    inspections,
    assignments,
    hotspotRecords: {},
    notifications,
    staff,
    settings: {
      baseLayer: "osm",
      defaultLayers: {
        sanitation: true,
        drainage: true,
        traffic: true,
        revenue: true,
        overdueInspections: false,
        recurringHotspots: false,
        roadSegments: false,
        drainLines: false,
        landParcels: true,
        overlaps: false
      },
      overlapRadiusMeters: 120,
      duplicateRadiusMeters: 150,
      nearbyIssueRadiusMeters: 350,
      overdueThresholdDays: 1,
      recurringHotspotThreshold: 3,
      heavyRainExpected: false,
      weatherSourceLabel: "Manual demo mode",
      defaultRoleOnStartup: "officer",
      seniorMode: false,
      supabaseUrl: "",
      supabaseAnonKeyConfigured: false,
      showSampleBadge: true
    },
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  };
}

// tests/ai.test.ts
var seed = createSeedState();
var TEKKALI_REPORTS = seed.reports;
test("Gemini AI integration \u2014 mocked schema, security, RBAC & workflow tests", async (t) => {
  await t.test("1. validates garbage image classification output strictly", () => {
    const out = validateAnalyzeIssueOutput({
      title: "Overflowing garbage pile near Market Yard",
      department: "sanitation",
      category: "Garbage Accumulation",
      description: "Mixed domestic and vegetable waste spilling onto the road shoulder.",
      severity: "high",
      publicImpact: "Odour, hygiene hazard, and narrowed pedestrian lane.",
      explanation: "Visible heaped waste beside market entrance.",
      detectedLanguage: "english",
      imageQuality: "clear",
      needsMoreInfo: false,
      missingInfoHint: ""
    });
    assert.ok(out);
    assert.equal(out.department, "sanitation");
    assert.equal(out.category, "Garbage Accumulation");
    assert.equal(out.severity, "high");
    assert.equal(out.needsMoreInfo, false);
  });
  await t.test("2. validates blocked drainage classification and rejects invalid department", () => {
    const ok = validateAnalyzeIssueOutput({
      title: "Blocked drainage causing wastewater overflow onto the road",
      department: "drainage",
      category: "Blocked Stormwater Drain",
      description: "Standing wastewater overflowing across the street surface.",
      severity: "critical",
      publicImpact: "Slip hazard and mosquito breeding near residences.",
      explanation: "Stagnant dark water and blocked grate reported.",
      detectedLanguage: "telugu_romanized",
      imageQuality: "clear",
      needsMoreInfo: false,
      missingInfoHint: ""
    });
    assert.ok(ok);
    assert.equal(ok.department, "drainage");
    assert.equal(
      validateAnalyzeIssueOutput({
        title: "Fake dept",
        department: "electricity",
        category: "Other",
        description: "x",
        severity: "high"
      }),
      null
    );
    assert.equal(
      validateAnalyzeIssueOutput({
        title: "Invalid sev",
        department: "drainage",
        category: "Blocked Stormwater Drain",
        description: "x",
        severity: "extreme"
      }),
      null
    );
    const safeCat = validateAnalyzeIssueOutput({
      title: "Culvert debris",
      department: "drainage",
      category: "Invented Non-Existent Category",
      description: "Debris blocking flow.",
      severity: "medium",
      needsMoreInfo: false
    });
    assert.equal(safeCat?.category, "Blocked Stormwater Drain");
  });
  await t.test("3. accepts Telugu script complaint analysis output", () => {
    const out = validateAnalyzeIssueOutput({
      title: "Blocked drain overflowing on main road",
      department: "drainage",
      category: "Waterlogging on Road",
      description: "Resident reported in Telugu that rainwater is stagnating after drain blockage.",
      severity: "high",
      publicImpact: "Difficult access for pedestrians and two-wheelers.",
      explanation: "Matched Telugu phrasing about blocked drain and road flooding.",
      detectedLanguage: "telugu",
      imageQuality: "none",
      needsMoreInfo: false,
      missingInfoHint: ""
    });
    assert.ok(out);
    assert.equal(out.detectedLanguage, "telugu");
  });
  await t.test("4. accepts mixed Romanized Telugu-English complaint output", () => {
    const rawText = "Maa street lo drainage block ayyindi, water road meeda vastundi.";
    const out = validateAnalyzeIssueOutput({
      title: "Blocked drainage causing wastewater overflow onto the road",
      department: "drainage",
      category: "Blocked Stormwater Drain",
      description: `Clear summary derived from: ${rawText}`,
      severity: "high",
      publicImpact: "Wastewater spill across residential street.",
      explanation: "Recognized Romanized Telugu phrase describing blocked drain and overflowing water.",
      detectedLanguage: "mixed",
      imageQuality: "none",
      needsMoreInfo: false,
      missingInfoHint: ""
    });
    assert.ok(out);
    assert.equal(out.department, "drainage");
    assert.equal(out.detectedLanguage, "mixed");
  });
  await t.test("5. handles unclear or unrelated photos without inventing problems", () => {
    const out = validateAnalyzeIssueOutput({
      title: "",
      department: "sanitation",
      category: "Garbage Accumulation",
      description: "",
      severity: "low",
      publicImpact: "",
      explanation: "Uploaded image does not show a municipal issue.",
      detectedLanguage: "unknown",
      imageQuality: "unrelated",
      needsMoreInfo: true,
      missingInfoHint: "Please upload a clear photo of the street, drain, or garbage spot."
    });
    assert.ok(out);
    assert.equal(out.needsMoreInfo, true);
    assert.equal(out.imageQuality, "unrelated");
    assert.ok(out.missingInfoHint.includes("clear photo"));
  });
  await t.test("6. duplicate detection combines Haversine lookup with strict ID allowlist", () => {
    const sample = TEKKALI_REPORTS.find((r) => r.department === "sanitation");
    const nearby = findDuplicateCandidates(
      sample.coordinates,
      sample.category,
      TEKKALI_REPORTS,
      150
    );
    assert.ok(nearby.length >= 1);
    const allowedIds = new Set(nearby.map((n) => n.report.id));
    const result = validateDuplicateCheckOutput(
      {
        matches: [
          { reportId: nearby[0].report.id, likelihood: "high", reason: "Same gate and overflowing waste." },
          { reportId: "HALLUCINATED-ID-999", likelihood: "high", reason: "Should be filtered out." }
        ],
        summary: "One likely duplicate nearby."
      },
      allowedIds
    );
    assert.ok(result);
    assert.equal(result.matches.length, 1);
    assert.equal(result.matches[0].reportId, nearby[0].report.id);
  });
  await t.test("7. preserves one-support-per-citizen restriction", () => {
    const baseReport = {
      ...TEKKALI_REPORTS[0],
      ownerKey: "citizen-owner",
      status: "reported",
      supportedByMe: false
    };
    assert.equal(canSupport({ ...baseReport, supportedByMe: true }, "citizen", "citizen-a"), false);
    assert.equal(canSupport(baseReport, "citizen", "citizen-owner"), false);
    assert.equal(canSupport(baseReport, "citizen", "citizen-b"), true);
    assert.equal(canSupport(baseReport, "officer", "officer-1"), false);
  });
  await t.test("8-12. maps unauthorized, invalid key, quota, network, and missing key errors cleanly", () => {
    assert.match(getAiErrorMessage("unauthorized"), /log in/i);
    assert.match(getAiErrorMessage("invalid_key"), /invalid/i);
    assert.match(getAiErrorMessage("quota_exceeded"), /quota/i);
    assert.match(getAiErrorMessage("network_error"), /manually/i);
    assert.match(getAiErrorMessage("missing_api_key"), /GEMINI_API_KEY/);
    assert.match(getAiErrorMessage("not_configured"), /manually/i);
  });
  await t.test("13. enforces citizen, field worker, and officer AI permission separation", () => {
    assert.equal(isActionAllowedForRole("analyze_issue", "citizen"), true);
    assert.equal(isActionAllowedForRole("duplicate_check", "citizen"), true);
    assert.equal(isActionAllowedForRole("worker_assist", "citizen"), false);
    assert.equal(isActionAllowedForRole("compare_photos", "citizen"), false);
    assert.equal(isActionAllowedForRole("analyze_case", "citizen"), false);
    assert.equal(isActionAllowedForRole("analyze_hotspot", "citizen"), false);
    assert.equal(isActionAllowedForRole("worker_assist", "field_worker"), true);
    assert.equal(isActionAllowedForRole("compare_photos", "field_worker"), true);
    assert.equal(isActionAllowedForRole("analyze_case", "field_worker"), false);
    assert.equal(isActionAllowedForRole("analyze_hotspot", "field_worker"), false);
    assert.equal(isActionAllowedForRole("analyze_case", "officer"), true);
    assert.equal(isActionAllowedForRole("analyze_hotspot", "officer"), true);
  });
  await t.test("14. deterministic priority scoring & inspection reservation remain authoritative", () => {
    const dispatch = buildDispatch(
      {
        ...seed,
        assignments: [],
        inspections: [],
        staff: [
          { id: "s1", profileId: "w1", name: "Crew 1", department: "drainage", roleTitle: "Tech", phone: "", availability: "available" },
          { id: "s2", profileId: "w2", name: "Crew 2", department: "sanitation", roleTitle: "Tech", phone: "", availability: "available" }
        ],
        settings: { ...seed.settings, heavyRainExpected: true }
      },
      /* @__PURE__ */ new Set(),
      Date.now()
    );
    assert.ok(dispatch.target >= 1);
    assert.ok(dispatch.queue.length >= 1);
    dispatch.queue.forEach((item) => {
      assert.ok(item.priority.score >= 0 && item.priority.score <= 100);
    });
  });
  await t.test("15. validates before-and-after comparison, officer case, worker Telugu translate & hotspot separation", () => {
    const cmp = validateComparePhotosOutput({
      resolutionAssessment: "partially_resolved",
      visibleUnresolvedIssues: ["Silt still visible near left drain edge"],
      comparisonSummary: "Surface debris cleared, residual silt remains.",
      recommendFurtherReview: true,
      reviewReason: "Officer should verify full water flow before closing."
    });
    assert.ok(cmp);
    assert.equal(cmp.recommendFurtherReview, true);
    const caseOut = validateAnalyzeCaseOutput({
      summary: "Critical blocked drain near hospital gate.",
      safetyConcerns: ["Emergency ambulance slowdown"],
      possibleRootCauses: ["Plastic litter from roadside stalls"],
      inspectionChecklist: ["Check grate integrity", "Confirm downstream flow"],
      suggestedCorrectiveAction: "Desilt immediately.",
      possiblePermanentSolution: "Install silt trap screen.",
      departmentCoordination: ["Sanitation", "Drainage"],
      priorityExplanation: "Driven by critical severity, hospital proximity, and rain alert."
    });
    assert.ok(caseOut);
    const workerOut = validateWorkerAssistOutput({
      summary: "Inspect grate and photograph flow.",
      translatedText: "\u0C17\u0C4D\u0C30\u0C47\u0C1F\u0C4D\u200C\u0C28\u0C41 \u0C24\u0C28\u0C3F\u0C16\u0C40 \u0C1A\u0C47\u0C38\u0C3F \u0C2B\u0C4B\u0C1F\u0C4B \u0C24\u0C40\u0C2F\u0C02\u0C21\u0C3F.",
      checklist: ["Check water level", "Clear plastic waste"],
      polishedNote: "Cleared surface debris and photographed clear drain."
    });
    assert.ok(workerOut);
    assert.ok(workerOut.translatedText.length > 0);
    const hsOut = validateAnalyzeHotspotOutput({
      observedFacts: ["4 reports recorded within 100m"],
      aiHypotheses: ["Market waste enters drain before peak rain"],
      temporaryMeasures: ["Increase bin pickup frequency"],
      permanentMeasures: ["Install covered concrete bin bay"],
      preventiveLocations: ["Market east lane drain"],
      crossDepartmentDependencies: ["Sanitation and Drainage"],
      officerSummary: "Recurring waste point driving repeat blockages."
    });
    assert.ok(hsOut);
    assert.equal(hsOut.observedFacts.length, 1);
    assert.equal(hsOut.aiHypotheses.length, 1);
  });
  await t.test("16. scrubs citizen PII before Gemini requests & produces stable dedupe hashes", () => {
    const clean = scrubPii("Call me at +91 9876543210 or mail test@example.com about drain");
    assert.ok(!clean.includes("9876543210"));
    assert.ok(!clean.includes("test@example.com"));
    assert.ok(clean.includes("[redacted-phone]"));
    assert.ok(clean.includes("[redacted-email]"));
    const h1 = hashRequestParts(["a", "b", "c"]);
    const h2 = hashRequestParts(["a", "b", "c"]);
    const h3 = hashRequestParts(["a", "b", "d"]);
    assert.equal(h1, h2);
    assert.notEqual(h1, h3);
  });
});
