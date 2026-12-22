import { Department, DEPARTMENT_META, Severity, UserRole } from '../types/domain';

export type AiAction =
  | 'analyze_issue'
  | 'duplicate_check'
  | 'analyze_case'
  | 'worker_assist'
  | 'compare_photos'
  | 'analyze_hotspot';

export type WorkerAssistMode = 'checklist' | 'summarize' | 'translate_te' | 'polish_note';

export interface AiImageInput {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataBase64: string;
}

export interface AnalyzeIssueOutput {
  title: string;
  department: Department;
  category: string;
  description: string;
  severity: Severity;
  publicImpact: string;
  explanation: string;
  detectedLanguage: 'english' | 'telugu' | 'telugu_romanized' | 'mixed' | 'unknown';
  imageQuality: 'clear' | 'unclear' | 'unrelated' | 'none';
  needsMoreInfo: boolean;
  missingInfoHint: string;
}

export interface DuplicateMatchItem {
  reportId: string;
  likelihood: 'high' | 'medium' | 'low';
  reason: string;
}

export interface DuplicateCheckOutput {
  matches: DuplicateMatchItem[];
  summary: string;
}

export interface AnalyzeCaseOutput {
  summary: string;
  safetyConcerns: string[];
  possibleRootCauses: string[];
  inspectionChecklist: string[];
  suggestedCorrectiveAction: string;
  possiblePermanentSolution: string;
  departmentCoordination: string[];
  priorityExplanation: string;
}

export interface WorkerAssistOutput {
  summary: string;
  translatedText: string;
  checklist: string[];
  polishedNote: string;
}

export interface ComparePhotosOutput {
  resolutionAssessment: 'appears_resolved' | 'partially_resolved' | 'unresolved' | 'unclear';
  visibleUnresolvedIssues: string[];
  comparisonSummary: string;
  recommendFurtherReview: boolean;
  reviewReason: string;
}

export interface AnalyzeHotspotOutput {
  observedFacts: string[];
  aiHypotheses: string[];
  temporaryMeasures: string[];
  permanentMeasures: string[];
  preventiveLocations: string[];
  crossDepartmentDependencies: string[];
  officerSummary: string;
}

export type AiErrorCode =
  | 'not_configured'
  | 'function_not_deployed'
  | 'missing_api_key'
  | 'unauthorized'
  | 'forbidden'
  | 'rate_limited'
  | 'quota_exceeded'
  | 'invalid_key'
  | 'model_unavailable'
  | 'timeout'
  | 'bad_input'
  | 'invalid_output'
  | 'network_error';

export type AiResult<T> =
  | { ok: true; data: T; cached: boolean; model: string }
  | { ok: false; code: AiErrorCode; message: string };

export const VALID_DEPARTMENTS: readonly Department[] = [
  'sanitation',
  'drainage',
  'traffic',
  'revenue',
];

export const VALID_SEVERITIES: readonly Severity[] = ['low', 'medium', 'high', 'critical'];

const ALLOWED_ROLES_BY_ACTION: Record<AiAction, readonly UserRole[]> = {
  analyze_issue: ['citizen', 'field_worker', 'officer'],
  duplicate_check: ['citizen', 'field_worker', 'officer'],
  worker_assist: ['field_worker', 'officer'],
  compare_photos: ['field_worker', 'officer'],
  analyze_case: ['officer'],
  analyze_hotspot: ['officer'],
};

export function isActionAllowedForRole(action: AiAction, role: UserRole): boolean {
  return ALLOWED_ROLES_BY_ACTION[action].includes(role);
}

/**
 * Strips common personal identifiers (phone numbers, email addresses, JWT-like tokens)
 * before sending any text to Gemini so citizen privacy stays protected.
 */
export function scrubPii(input: string): string {
  return input
    .replace(/\b(?:\+?91[\s-]?)?[6-9]\d{9}\b/g, '[redacted-phone]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[redacted-email]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\b/g, '[redacted-token]')
    .trim();
}

export function isValidCategoryForDepartment(dept: Department, category: string): boolean {
  return DEPARTMENT_META[dept].categories.includes(category);
}

function asString(v: unknown, fallback = '', maxLen = 1000): string {
  if (typeof v !== 'string') return fallback;
  return v.trim().slice(0, maxLen);
}

function asStringArray(v: unknown, maxItems = 8, maxLen = 280): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim().slice(0, maxLen))
    .slice(0, maxItems);
}

export function validateAnalyzeIssueOutput(raw: unknown): AnalyzeIssueOutput | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const dept = asString(r.department) as Department;
  const sev = asString(r.severity) as Severity;
  if (!VALID_DEPARTMENTS.includes(dept)) return null;
  if (!VALID_SEVERITIES.includes(sev)) return null;

  const rawCategory = asString(r.category);
  const category = isValidCategoryForDepartment(dept, rawCategory)
    ? rawCategory
    : DEPARTMENT_META[dept].categories[0];

  const lang = asString(r.detectedLanguage, 'english');
  const detectedLanguage: AnalyzeIssueOutput['detectedLanguage'] =
    lang === 'telugu' ||
    lang === 'telugu_romanized' ||
    lang === 'mixed' ||
    lang === 'english' ||
    lang === 'unknown'
      ? lang
      : 'unknown';

  const imgQ = asString(r.imageQuality, 'none');
  const imageQuality: AnalyzeIssueOutput['imageQuality'] =
    imgQ === 'clear' || imgQ === 'unclear' || imgQ === 'unrelated' || imgQ === 'none'
      ? imgQ
      : 'none';

  const title = asString(r.title, '', 140);
  const description = asString(r.description, '', 800);
  if (!title && !Boolean(r.needsMoreInfo)) return null;

  return {
    title,
    department: dept,
    category,
    description,
    severity: sev,
    publicImpact: asString(r.publicImpact, '', 400),
    explanation: asString(r.explanation, '', 400),
    detectedLanguage,
    imageQuality,
    needsMoreInfo: Boolean(r.needsMoreInfo),
    missingInfoHint: asString(r.missingInfoHint, '', 360),
  };
}

export function validateDuplicateCheckOutput(
  raw: unknown,
  allowedCandidateIds: Set<string>
): DuplicateCheckOutput | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const rawMatches = Array.isArray(r.matches) ? r.matches : [];
  const matches: DuplicateMatchItem[] = [];
  const seen = new Set<string>();

  for (const item of rawMatches) {
    if (!item || typeof item !== 'object') continue;
    const m = item as Record<string, unknown>;
    const reportId = asString(m.reportId, '', 80);
    if (!allowedCandidateIds.has(reportId) || seen.has(reportId)) continue;
    const lik = asString(m.likelihood);
    if (lik !== 'high' && lik !== 'medium' && lik !== 'low') continue;
    seen.add(reportId);
    matches.push({
      reportId,
      likelihood: lik,
      reason: asString(m.reason, 'Similar nearby issue.', 260),
    });
  }

  return {
    matches,
    summary: asString(r.summary, '', 360),
  };
}

export function validateAnalyzeCaseOutput(raw: unknown): AnalyzeCaseOutput | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const summary = asString(r.summary, '', 500);
  if (!summary) return null;
  return {
    summary,
    safetyConcerns: asStringArray(r.safetyConcerns, 6),
    possibleRootCauses: asStringArray(r.possibleRootCauses, 6),
    inspectionChecklist: asStringArray(r.inspectionChecklist, 8),
    suggestedCorrectiveAction: asString(r.suggestedCorrectiveAction, '', 450),
    possiblePermanentSolution: asString(r.possiblePermanentSolution, '', 450),
    departmentCoordination: asStringArray(r.departmentCoordination, 5),
    priorityExplanation: asString(r.priorityExplanation, '', 400),
  };
}

export function validateWorkerAssistOutput(raw: unknown): WorkerAssistOutput | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  return {
    summary: asString(r.summary, '', 450),
    translatedText: asString(r.translatedText, '', 700),
    checklist: asStringArray(r.checklist, 8),
    polishedNote: asString(r.polishedNote, '', 600),
  };
}

export function validateComparePhotosOutput(raw: unknown): ComparePhotosOutput | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const assess = asString(r.resolutionAssessment);
  const resolutionAssessment: ComparePhotosOutput['resolutionAssessment'] =
    assess === 'appears_resolved' ||
    assess === 'partially_resolved' ||
    assess === 'unresolved' ||
    assess === 'unclear'
      ? assess
      : 'unclear';
  return {
    resolutionAssessment,
    visibleUnresolvedIssues: asStringArray(r.visibleUnresolvedIssues, 6),
    comparisonSummary: asString(r.comparisonSummary, '', 480),
    recommendFurtherReview: Boolean(r.recommendFurtherReview),
    reviewReason: asString(r.reviewReason, '', 360),
  };
}

export function validateAnalyzeHotspotOutput(raw: unknown): AnalyzeHotspotOutput | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const officerSummary = asString(r.officerSummary, '', 450);
  if (!officerSummary) return null;
  return {
    observedFacts: asStringArray(r.observedFacts, 6),
    aiHypotheses: asStringArray(r.aiHypotheses, 6),
    temporaryMeasures: asStringArray(r.temporaryMeasures, 5),
    permanentMeasures: asStringArray(r.permanentMeasures, 5),
    preventiveLocations: asStringArray(r.preventiveLocations, 5),
    crossDepartmentDependencies: asStringArray(r.crossDepartmentDependencies, 5),
    officerSummary,
  };
}

export function getAiErrorMessage(code: AiErrorCode, fallback?: string): string {
  switch (code) {
    case 'not_configured':
      return 'AI assistance requires Connected Mode (Supabase). You can continue filling the form manually.';
    case 'function_not_deployed':
      return 'Edge Function "gemini-assist" is not deployed on Supabase yet. Deploy it in Supabase → Edge Functions to enable AI.';
    case 'missing_api_key':
      return 'GEMINI_API_KEY is not configured in Supabase Edge Function Secrets yet. Continue manually.';
    case 'unauthorized':
      return 'Please log in to use AI assistance.';
    case 'forbidden':
      return 'Your role does not have permission for this AI action.';
    case 'rate_limited':
      return 'Daily AI usage limit reached. You can continue manually.';
    case 'quota_exceeded':
      return 'Gemini API quota is currently exhausted. Please try later or continue manually.';
    case 'invalid_key':
      return 'Gemini API key appears invalid. Contact the administrator.';
    case 'model_unavailable':
      return 'The configured Gemini model is temporarily unavailable. Please try later.';
    case 'timeout':
      return 'AI analysis timed out. Please try again or continue manually.';
    case 'bad_input':
      return fallback || 'Add a short description or clear photo before analyzing.';
    case 'invalid_output':
      return 'AI returned an unreadable response. Please retry or continue manually.';
    case 'network_error':
    default:
      return fallback || 'Unable to reach AI service right now. You can continue manually.';
  }
}

export function hashRequestParts(parts: string[]): string {
  // Fast deterministic non-crypto hash for client-side deduplication cache
  let h = 2166136261;
  const text = parts.join('|');
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}
