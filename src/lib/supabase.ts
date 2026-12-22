import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Department, UserRole } from '../types/domain';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

// Capture the callback error before the auth client processes the URL fragment.
export const expiredEmailLink = typeof window !== 'undefined' && (
  new URLSearchParams(window.location.hash.slice(1)).get('error_code') === 'otp_expired' ||
  new URLSearchParams(window.location.search).get('error_code') === 'otp_expired'
);

/**
 * Only initialize the Supabase client when real environment variables exist.
 * When missing, the application stays in Demonstration Mode with zero errors.
 */
export const supabase: SupabaseClient | null =
  supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null;

export interface SupabaseConfigStatus {
  configured: boolean;
  url: string | null;
  mode: 'local_storage' | 'supabase_ready';
}

export function getSupabaseConfigStatus(): SupabaseConfigStatus {
  const configured = Boolean(supabaseUrl && supabaseAnonKey);
  return {
    configured,
    url: supabaseUrl || null,
    mode: configured ? 'supabase_ready' : 'local_storage',
  };
}

export interface UserProfile {
  id: string;
  full_name: string;
  role: UserRole;
  department: Department | null;
  phone: string | null;
}

export const SUPABASE_TABLE_MAP = {
  profiles: 'profiles',
  workers: 'workers',
  reports: 'reports',
  reportEvidence: 'report_evidence',
  activityLog: 'activity_log',
  workOrders: 'work_orders',
  inspectionLocations: 'inspection_locations',
  inspections: 'inspections',
  landParcels: 'land_parcels',
  landVerifications: 'land_verifications',
  recurringHotspots: 'recurring_hotspots',
  notifications: 'notifications',
  settings: 'settings',
} as const;

export const STORAGE_BUCKETS = {
  reportEvidence: 'report-evidence',
  inspectionEvidence: 'inspection-evidence',
  completionProof: 'completion-proof',
} as const;

export async function checkSupabaseConnection(): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) {
    return {
      ok: false,
      error: 'Supabase keys are not configured in .env yet. Running in Demonstration Mode.',
    };
  }
  try {
    const { error } = await supabase.from('settings').select('key').limit(1);
    if (error && error.code !== 'PGRST116') {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach Supabase server.',
    };
  }
}

export async function fetchUserProfile(userId: string): Promise<UserProfile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, role, department, phone')
    .eq('id', userId)
    .single();
  if (error || !data) return null;
  return data as UserProfile;
}

export async function signInWithEmail(email: string, password: string) {
  if (!supabase) throw new Error('Supabase is not configured in this environment.');
  return supabase.auth.signInWithPassword({ email, password });
}

/**
 * Public sign-up ALWAYS creates a 'citizen' profile via the DB trigger.
 * Officer and Field Worker roles can NEVER be self-assigned from the frontend.
 */
export async function signUpCitizen(email: string, password: string, fullName: string, reportIntent = false) {
  if (!supabase) throw new Error('Supabase is not configured in this environment.');
  return supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: window.location.origin + (reportIntent ? '/?report=1' : '/'), data: { full_name: fullName.trim() || 'Resident' } },
  });
}

export async function signOutUser() {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw error;
}
