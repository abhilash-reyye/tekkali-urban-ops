import { AppSettings, UrbanOpsState } from '../types/domain';
import { createSeedState } from '../data/seedTekkali';

const STORAGE_KEY = 'tekkali_urban_ops_v6';

/**
 * Persistence contract designed so swapping LocalStorage for Supabase
 * requires implementing this single interface without touching UI components.
 */
export interface UrbanOpsRepository {
  adapterName: string;
  load(): UrbanOpsState;
  save(state: UrbanOpsState): void;
  reset(): UrbanOpsState;
  exportJson(state: UrbanOpsState): string;
  importJson(raw: string): UrbanOpsState;
}

function isValidState(value: unknown): value is UrbanOpsState {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<UrbanOpsState>;
  return (
    Array.isArray(v.reports) &&
    Array.isArray(v.roadSegments) &&
    Array.isArray(v.drainLines) &&
    Array.isArray(v.landParcels) &&
    Array.isArray(v.inspections) &&
    Array.isArray(v.assignments) &&
    Boolean(v.settings)
  );
}

function normalizeState(parsed: UrbanOpsState): UrbanOpsState {
  const dl = parsed.settings.defaultLayers ?? {};
  const fallbackLocs = !Array.isArray(parsed.inspectionLocations)
    ? createSeedState().inspectionLocations
    : parsed.inspectionLocations;
  return {
    ...parsed,
    notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
    staff: Array.isArray(parsed.staff) ? parsed.staff : [],
    inspectionLocations: fallbackLocs,
    hotspotRecords:
      parsed.hotspotRecords && typeof parsed.hotspotRecords === 'object'
        ? parsed.hotspotRecords
        : {},
    settings: {
      ...parsed.settings,
      duplicateRadiusMeters: parsed.settings.duplicateRadiusMeters ?? 150,
      nearbyIssueRadiusMeters: parsed.settings.nearbyIssueRadiusMeters ?? 350,
      overdueThresholdDays: parsed.settings.overdueThresholdDays ?? 1,
      recurringHotspotThreshold: parsed.settings.recurringHotspotThreshold ?? 3,
      heavyRainExpected: parsed.settings.heavyRainExpected ?? false,
      weatherSourceLabel: parsed.settings.weatherSourceLabel ?? 'Manual demo mode',
      defaultRoleOnStartup: parsed.settings.defaultRoleOnStartup ?? 'officer',
      defaultLayers: {
        sanitation: dl.sanitation ?? true,
        drainage: dl.drainage ?? true,
        traffic: dl.traffic ?? true,
        revenue: dl.revenue ?? true,
        overdueInspections: dl.overdueInspections ?? false,
        recurringHotspots: dl.recurringHotspots ?? false,
        roadSegments: dl.roadSegments ?? false,
        drainLines: dl.drainLines ?? false,
        landParcels: dl.landParcels ?? true,
        overlaps: dl.overlaps ?? false,
      },
    },
  };
}

export const localOpsRepository: UrbanOpsRepository = {
  adapterName: 'LocalStorage (Supabase-ready interface)',

  load(): UrbanOpsState {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seed = createSeedState();
        this.save(seed);
        return seed;
      }
      const parsed = JSON.parse(raw);
      if (!isValidState(parsed)) {
        const seed = createSeedState();
        this.save(seed);
        return seed;
      }
      return normalizeState(parsed);
    } catch {
      return createSeedState();
    }
  },

  save(state: UrbanOpsState): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('Unable to persist state to localStorage (quota or privacy mode).', err);
    }
  },

  reset(): UrbanOpsState {
    const seed = createSeedState();
    this.save(seed);
    return seed;
  },

  exportJson(state: UrbanOpsState): string {
    return JSON.stringify(state, null, 2);
  },

  importJson(raw: string): UrbanOpsState {
    const parsed = JSON.parse(raw);
    if (!isValidState(parsed)) {
      throw new Error('Invalid state file structure.');
    }
    const normalized = normalizeState(parsed);
    this.save(normalized);
    return normalized;
  },
};

// Keep device preferences and read receipts separate from any demo dataset.
// Role-wide notifications must not be marked read for every other recipient.
export function loadPreferences(account: string, defaults: AppSettings): AppSettings {
  try {
    const prefs = JSON.parse(localStorage.getItem('tekkali:prefs:' + account) || '{}');
    return {
      ...defaults,
      baseLayer: ['osm','carto_light'].includes(prefs.baseLayer) ? prefs.baseLayer : defaults.baseLayer,
      defaultLayers: { ...defaults.defaultLayers, ...prefs.defaultLayers },
      seniorMode: prefs.seniorMode ?? defaults.seniorMode,
      showSampleBadge: prefs.showSampleBadge ?? defaults.showSampleBadge,
    };
  } catch { return defaults; }
}

export function savePreferences(account: string, settings: AppSettings) {
  const { baseLayer, defaultLayers, seniorMode, showSampleBadge } = settings;
  localStorage.setItem('tekkali:prefs:' + account, JSON.stringify({ baseLayer, defaultLayers, seniorMode, showSampleBadge }));
}

export function readReceiptIds(account: string): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem('tekkali:read:' + account) || '[]')); }
  catch { return new Set(); }
}
