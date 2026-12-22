import { supabase } from './supabase';
import {
  AiAction,
  AiErrorCode,
  AiImageInput,
  AiResult,
  AnalyzeCaseOutput,
  AnalyzeHotspotOutput,
  AnalyzeIssueOutput,
  ComparePhotosOutput,
  DuplicateCheckOutput,
  getAiErrorMessage,
  hashRequestParts,
  scrubPii,
  validateAnalyzeCaseOutput,
  validateAnalyzeHotspotOutput,
  validateAnalyzeIssueOutput,
  validateComparePhotosOutput,
  validateDuplicateCheckOutput,
  validateWorkerAssistOutput,
  WorkerAssistMode,
  WorkerAssistOutput,
} from './aiValidation';

const sessionCache = new Map<string, { data: unknown; model: string; ts: number }>();
const inFlight = new Map<string, Promise<AiResult<unknown>>>();
const CLIENT_CACHE_TTL_MS = 10 * 60 * 1000;

/**
 * Compresses an uploaded image data URL client-side to a compact JPEG (max 1024px)
 * to keep Edge Function payloads fast and Gemini token costs low.
 */
export async function compressImageForAi(
  dataUrl: string,
  maxDim = 1024,
  quality = 0.78
): Promise<AiImageInput | null> {
  if (!dataUrl || typeof dataUrl !== 'string') return null;

  // Reject inline SVG demo placeholders — Gemini expects real raster photos.
  if (dataUrl.startsWith('data:image/svg+xml')) return null;

  // Already a small non-browser/fallback data URI
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
    if (!match) return null;
    return { mimeType: match[1] as AiImageInput['mimeType'], dataBase64: match[2] };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        let { width, height } = img;
        if (!width || !height) return resolve(null);
        const scale = Math.min(1, maxDim / Math.max(width, height));
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, width, height);
        const outUrl = canvas.toDataURL('image/jpeg', quality);
        const base64 = outUrl.split(',')[1];
        if (!base64) return resolve(null);
        resolve({ mimeType: 'image/jpeg', dataBase64: base64 });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

async function invokeGemini<T>(
  action: AiAction,
  payload: Record<string, unknown>,
  cacheKey: string,
  validate: (raw: unknown) => T | null
): Promise<AiResult<T>> {
  if (!supabase) {
    return { ok: false, code: 'not_configured', message: getAiErrorMessage('not_configured') };
  }

  const cached = sessionCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CLIENT_CACHE_TTL_MS) {
    return { ok: true, data: cached.data as T, cached: true, model: cached.model };
  }

  const pending = inFlight.get(cacheKey);
  if (pending) {
    return (await pending) as AiResult<T>;
  }

  const exec = (async (): Promise<AiResult<T>> => {
    try {
      const { data: sessionData } = await supabase!.auth.getSession();
      if (!sessionData?.session?.access_token) {
        return { ok: false, code: 'unauthorized', message: getAiErrorMessage('unauthorized') };
      }

      const { data, error } = await supabase!.functions.invoke('gemini-assist', {
        body: { action, payload },
      });

      if (error) {
        let code: AiErrorCode = 'network_error';
        let serverMessage = '';
        let status = 0;

        // Read the actual JSON body & HTTP status returned by Supabase Edge Functions
        const ctx = (error as { context?: unknown }).context;
        if (ctx && typeof ctx === 'object' && 'status' in ctx) {
          status = Number((ctx as Response).status) || 0;
          try {
            const body = await (ctx as Response).clone().json();
            if (body && typeof body === 'object') {
              if (typeof body.code === 'string') {
                const rawCode = body.code.toUpperCase();
                if (rawCode === 'NOT_FOUND') code = 'function_not_deployed';
                else code = body.code as AiErrorCode;
              }
              if (typeof body.message === 'string') serverMessage = body.message.trim();
            }
          } catch {
            // Non-JSON error body (e.g. gateway 404 when function isn't deployed)
          }
        }

        const msg = error.message || '';
        const errName = (error as { name?: string }).name || '';
        if (
          status === 404 ||
          code === 'function_not_deployed' ||
          /not found|404/i.test(msg)
        ) {
          return {
            ok: false,
            code: 'function_not_deployed',
            message: getAiErrorMessage('function_not_deployed'),
          };
        }
        // When a Supabase Edge Function is not deployed, OPTIONS returns 404 and the
        // browser turns it into FunctionsFetchError ("Failed to send a request to the Edge Function").
        if (errName === 'FunctionsFetchError' || /failed to send a request/i.test(msg)) {
          return {
            ok: false,
            code: 'function_not_deployed',
            message:
              'Cannot reach Supabase Edge Function "gemini-assist" (not deployed yet or CORS blocked). Deploy supabase/functions/gemini-assist/index.ts in Supabase → Edge Functions with exact name "gemini-assist".',
          };
        }
        if (code === 'network_error') {
          if (status === 404 || /not found|404/i.test(msg)) code = 'function_not_deployed';
          else if (status === 401 || /401|unauth/i.test(msg)) code = 'unauthorized';
          else if (status === 403 || /403|forbid/i.test(msg)) code = 'forbidden';
          else if (status === 429 || /429|rate|limit/i.test(msg)) code = 'rate_limited';
          else if (status === 504 || /timeout|504/i.test(msg)) code = 'timeout';
          else if (status === 503 && /GEMINI_API_KEY/i.test(serverMessage)) code = 'missing_api_key';
        }
        return { ok: false, code, message: serverMessage || getAiErrorMessage(code) };
      }

      if (!data || data.ok !== true) {
        const code = (data?.code as AiErrorCode) || 'network_error';
        const message =
          typeof data?.message === 'string' && data.message.trim()
            ? data.message
            : getAiErrorMessage(code);
        return { ok: false, code, message };
      }

      const validated = validate(data.data);
      if (!validated) {
        return { ok: false, code: 'invalid_output', message: getAiErrorMessage('invalid_output') };
      }

      const model = typeof data.model === 'string' ? data.model : 'gemini-3.5-flash-lite';
      sessionCache.set(cacheKey, { data: validated, model, ts: Date.now() });
      return { ok: true, data: validated, cached: Boolean(data.cached), model };
    } catch {
      return { ok: false, code: 'network_error', message: getAiErrorMessage('network_error') };
    } finally {
      inFlight.delete(cacheKey);
    }
  })();

  inFlight.set(cacheKey, exec as Promise<AiResult<unknown>>);
  return exec;
}

/** Phase 1 & 2 — Smart Citizen Reporting (English / Telugu / Romanized Telugu / Mixed + Image) */
export async function analyzeIssueDraft(input: {
  title: string;
  description: string;
  landmark: string;
  ward: string;
  imageDataUrl?: string;
}): Promise<AiResult<AnalyzeIssueOutput>> {
  const title = scrubPii(input.title).slice(0, 200);
  const description = scrubPii(input.description).slice(0, 1200);
  const image = input.imageDataUrl ? await compressImageForAi(input.imageDataUrl) : null;

  if (!title && !description && !image) {
    return {
      ok: false,
      code: 'bad_input',
      message: getAiErrorMessage('bad_input', 'Write a short complaint or upload a photo first.'),
    };
  }

  const cacheKey = `issue:${hashRequestParts([
    title,
    description,
    input.landmark,
    input.ward,
    image ? image.dataBase64.slice(0, 240) : '',
  ])}`;

  return invokeGemini(
    'analyze_issue',
    {
      title,
      description,
      landmark: input.landmark.slice(0, 120),
      ward: input.ward.slice(0, 40),
      image: image || undefined,
    },
    cacheKey,
    validateAnalyzeIssueOutput
  );
}

/** Phase 3 — Intelligent Duplicate Detection (refines nearby geo-candidates without auto-merging) */
export async function checkSemanticDuplicates(input: {
  draftTitle: string;
  draftDescription: string;
  draftCategory: string;
  landmark: string;
  imageDataUrl?: string;
  candidates: {
    id: string;
    title: string;
    category: string;
    department: string;
    landmark: string;
    distanceMeters: number;
    description: string;
  }[];
}): Promise<AiResult<DuplicateCheckOutput>> {
  const limited = input.candidates.slice(0, 5).map((c) => ({
    ...c,
    title: scrubPii(c.title).slice(0, 160),
    description: scrubPii(c.description).slice(0, 320),
  }));
  const allowedIds = new Set(limited.map((c) => c.id));
  if (limited.length === 0) {
    return {
      ok: true,
      data: { matches: [], summary: 'No open nearby reports to compare.' },
      cached: true,
      model: 'local',
    };
  }
  const image = input.imageDataUrl ? await compressImageForAi(input.imageDataUrl, 768, 0.72) : null;
  const cacheKey = `dup:${hashRequestParts([
    input.draftTitle,
    input.draftDescription,
    input.draftCategory,
    limited.map((c) => c.id).join(','),
    image ? image.dataBase64.slice(0, 160) : '',
  ])}`;

  return invokeGemini(
    'duplicate_check',
    {
      draftTitle: scrubPii(input.draftTitle).slice(0, 200),
      draftDescription: scrubPii(input.draftDescription).slice(0, 800),
      draftCategory: input.draftCategory,
      landmark: input.landmark.slice(0, 120),
      image: image || undefined,
      candidates: limited,
    },
    cacheKey,
    (raw) => validateDuplicateCheckOutput(raw, allowedIds)
  );
}

/** Phase 4 — Officer Decision Support (advisory only; never modifies score, status, or assignment) */
export async function analyzeCaseForOfficer(input: {
  caseId: string;
  title: string;
  description: string;
  department: string;
  category: string;
  severity: string;
  landmark: string;
  ward: string;
  status: string;
  priorityScore?: number;
  priorityReasons?: string[];
  nearbyCount: number;
  imageDataUrl?: string;
}): Promise<AiResult<AnalyzeCaseOutput>> {
  const image = input.imageDataUrl ? await compressImageForAi(input.imageDataUrl, 768, 0.72) : null;
  const cacheKey = `case:${hashRequestParts([
    input.caseId,
    input.status,
    input.severity,
    input.description,
    String(input.priorityScore ?? ''),
    image ? image.dataBase64.slice(0, 120) : '',
  ])}`;

  return invokeGemini(
    'analyze_case',
    {
      caseId: input.caseId,
      title: scrubPii(input.title).slice(0, 200),
      description: scrubPii(input.description).slice(0, 1200),
      department: input.department,
      category: input.category,
      severity: input.severity,
      landmark: input.landmark.slice(0, 120),
      ward: input.ward.slice(0, 40),
      status: input.status,
      priorityScore: input.priorityScore,
      priorityReasons: (input.priorityReasons || []).slice(0, 6),
      nearbyCount: input.nearbyCount,
      image: image || undefined,
    },
    cacheKey,
    validateAnalyzeCaseOutput
  );
}

/** Phase 5 — Field Worker Assistance (checklist, summarize, Telugu translate, completion note polish) */
export async function assistFieldWorker(input: {
  mode: WorkerAssistMode;
  department: string;
  category: string;
  locationName: string;
  instructions: string;
  draftNote?: string;
}): Promise<AiResult<WorkerAssistOutput>> {
  const cleanInstructions = scrubPii(input.instructions).slice(0, 1000);
  const cleanNote = scrubPii(input.draftNote || '').slice(0, 1000);
  const cacheKey = `worker:${hashRequestParts([
    input.mode,
    input.department,
    input.category,
    input.locationName,
    cleanInstructions,
    cleanNote,
  ])}`;

  return invokeGemini(
    'worker_assist',
    {
      mode: input.mode,
      department: input.department,
      category: input.category,
      locationName: input.locationName.slice(0, 140),
      instructions: cleanInstructions,
      draftNote: cleanNote,
    },
    cacheKey,
    validateWorkerAssistOutput
  );
}

/** Phase 5 — Before & After Photo Comparison (never auto-marks work completed or verified) */
export async function compareBeforeAfterPhotos(input: {
  caseId: string;
  category: string;
  title: string;
  beforeDataUrl: string;
  afterDataUrl: string;
}): Promise<AiResult<ComparePhotosOutput>> {
  const [beforeImage, afterImage] = await Promise.all([
    compressImageForAi(input.beforeDataUrl, 768, 0.74),
    compressImageForAi(input.afterDataUrl, 768, 0.74),
  ]);
  if (!beforeImage || !afterImage) {
    return {
      ok: false,
      code: 'bad_input',
      message: 'Both before and after photographs must be real JPEG/PNG/WebP images.',
    };
  }
  const cacheKey = `cmp:${hashRequestParts([
    input.caseId,
    beforeImage.dataBase64.slice(0, 120),
    afterImage.dataBase64.slice(0, 120),
  ])}`;

  return invokeGemini(
    'compare_photos',
    {
      caseId: input.caseId,
      category: input.category,
      title: scrubPii(input.title).slice(0, 180),
      beforeImage,
      afterImage,
    },
    cacheKey,
    validateComparePhotosOutput
  );
}

/** Phase 6 — Recurring Hotspot Root-Cause & Preventive Analysis */
export async function analyzeRecurringHotspot(input: {
  hotspotId: string;
  locationLabel: string;
  category: string;
  department: string;
  reportCount: number;
  reopenedCount: number;
  avgDaysBetween: number;
  mostCommonDay: string;
  linkedTitles: string[];
  patternSummary: string;
}): Promise<AiResult<AnalyzeHotspotOutput>> {
  const cacheKey = `hs:${hashRequestParts([
    input.hotspotId,
    String(input.reportCount),
    String(input.reopenedCount),
    String(input.avgDaysBetween),
  ])}`;

  return invokeGemini(
    'analyze_hotspot',
    {
      hotspotId: input.hotspotId,
      locationLabel: input.locationLabel.slice(0, 140),
      category: input.category,
      department: input.department,
      reportCount: input.reportCount,
      reopenedCount: input.reopenedCount,
      avgDaysBetween: input.avgDaysBetween,
      mostCommonDay: input.mostCommonDay,
      linkedTitles: input.linkedTitles.slice(0, 8).map((t) => scrubPii(t).slice(0, 140)),
      patternSummary: scrubPii(input.patternSummary).slice(0, 400),
    },
    cacheKey,
    validateAnalyzeHotspotOutput
  );
}
