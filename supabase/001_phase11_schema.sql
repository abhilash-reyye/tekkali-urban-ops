-- =============================================================================
-- Tekkali Municipal Operations — Phase 11 Database Schema (PostgreSQL + PostGIS)
-- File: supabase/001_phase11_schema.sql
-- Project: tekkali-municipal-operations
--
-- IMPORTANT: Run this file ONCE on a fresh Supabase project in the SQL Editor.
-- DO NOT run the CREATE TYPE lines twice on the same database.
-- Next step after this: run supabase/002_phase11_rls_and_storage.sql
-- =============================================================================

-- 1. Enable PostGIS for real geospatial distance/polygon queries
CREATE EXTENSION IF NOT EXISTS postgis;

-- 2. Enumerated Types (RUN ONCE)
CREATE TYPE public.user_role_type AS ENUM ('officer', 'field_worker', 'citizen');
CREATE TYPE public.department_type AS ENUM ('sanitation', 'drainage', 'traffic', 'revenue');
CREATE TYPE public.severity_type AS ENUM ('low', 'medium', 'high', 'critical');
CREATE TYPE public.report_status_type AS ENUM (
  'reported',
  'under_review',
  'assigned',
  'in_progress',
  'work_completed',
  'verified_closed',
  'rejected',
  'reopened'
);
CREATE TYPE public.land_boundary_status_type AS ENUM (
  'verified',
  'verification_due',
  'encroachment_suspected',
  'encroachment_confirmed',
  'disputed'
);

-- 3. profiles (linked 1:1 with Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT 'Resident',
  role public.user_role_type NOT NULL DEFAULT 'citizen',
  department public.department_type,
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Safe trigger: EVERY public sign-up defaults strictly to 'citizen'.
-- Officers and Field Workers must be promoted manually in Supabase Table Editor.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1), 'Resident'),
    'citizen'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 4. workers (field staff roster & live availability)
CREATE TABLE IF NOT EXISTS public.workers (
  id TEXT PRIMARY KEY,
  profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  department public.department_type NOT NULL,
  availability_status TEXT NOT NULL DEFAULT 'available'
    CHECK (availability_status IN ('available', 'busy', 'off_duty')),
  current_latitude DOUBLE PRECISION,
  current_longitude DOUBLE PRECISION,
  current_location GEOGRAPHY(POINT, 4326),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. reports (exact 8-state case lifecycle + PostGIS point + lat/lng for Leaflet)
CREATE TABLE IF NOT EXISTS public.reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  department public.department_type NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  location_name TEXT NOT NULL,
  ward TEXT NOT NULL DEFAULT 'Ward 1',
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  location GEOGRAPHY(POINT, 4326) GENERATED ALWAYS AS (
    ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
  ) STORED,
  severity public.severity_type NOT NULL DEFAULT 'medium',
  status public.report_status_type NOT NULL DEFAULT 'reported',
  reported_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reporter_label TEXT,
  assigned_worker UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_worker_name TEXT,
  priority_score INTEGER NOT NULL DEFAULT 0,
  due_at TIMESTAMPTZ,
  rejection_reason TEXT,
  citizen_rating JSONB,
  is_public BOOLEAN NOT NULL DEFAULT true,
  is_demonstration BOOLEAN NOT NULL DEFAULT false,
  upvotes INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ
);

-- 6. report_evidence (photos stored in Supabase Storage bucket 'report-evidence' / 'completion-proof')
CREATE TABLE IF NOT EXISTS public.report_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  storage_path TEXT NOT NULL,
  evidence_type TEXT NOT NULL DEFAULT 'report_photo'
    CHECK (evidence_type IN ('report_photo', 'inspection_photo', 'completion_proof')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. activity_log (immutable audit trail per report)
CREATE TABLE IF NOT EXISTS public.activity_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_role TEXT NOT NULL DEFAULT 'system',
  action TEXT NOT NULL,
  old_status TEXT,
  new_status TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. work_orders (assignments linking reports & permanent-fix hotspot tasks to workers)
CREATE TABLE IF NOT EXISTS public.work_orders (
  id TEXT PRIMARY KEY,
  report_id UUID NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  worker_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  worker_name TEXT,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  hotspot_id TEXT,
  is_permanent_action BOOLEAN NOT NULL DEFAULT false,
  priority public.severity_type NOT NULL DEFAULT 'medium',
  due_at DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'in_progress', 'blocked', 'completed')),
  notes TEXT DEFAULT '',
  blocked_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. inspection_locations (proactive overdue-monitoring registry)
CREATE TABLE IF NOT EXISTS public.inspection_locations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  ward TEXT NOT NULL DEFAULT 'Ward 1',
  category TEXT NOT NULL,
  department public.department_type NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  location GEOGRAPHY(POINT, 4326) GENERATED ALWAYS AS (
    ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
  ) STORED,
  frequency_days INTEGER NOT NULL DEFAULT 14,
  last_inspected_at TIMESTAMPTZ,
  next_due_at TIMESTAMPTZ,
  assigned_worker UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  officer_instructions TEXT,
  is_demonstration BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. inspections (completed site audits)
CREATE TABLE IF NOT EXISTS public.inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id TEXT NOT NULL REFERENCES public.inspection_locations(id) ON DELETE CASCADE,
  worker_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  result TEXT NOT NULL CHECK (
    result IN (
      'satisfactory',
      'issue_found',
      'blocked',
      'encroachment_suspected',
      'not_accessible',
      'unsafe_to_inspect'
    )
  ),
  notes TEXT DEFAULT '',
  evidence_path TEXT,
  inspected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  linked_report_id UUID REFERENCES public.reports(id) ON DELETE SET NULL
);

-- 11. land_parcels (DEMONSTRATION violet government land polygons — not official surveys)
CREATE TABLE IF NOT EXISTS public.land_parcels (
  id TEXT PRIMARY KEY,
  parcel_code TEXT NOT NULL,
  location_name TEXT NOT NULL,
  ward TEXT NOT NULL DEFAULT 'Ward 1',
  boundary_geojson JSONB NOT NULL,
  boundary GEOGRAPHY(POLYGON, 4326),
  approximate_area NUMERIC(12,2) NOT NULL DEFAULT 0,
  land_use TEXT NOT NULL,
  boundary_status public.land_boundary_status_type NOT NULL DEFAULT 'verified',
  last_verified_at TIMESTAMPTZ,
  next_verification_at TIMESTAMPTZ,
  assigned_worker UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  officer_instructions TEXT,
  is_demonstration BOOLEAN NOT NULL DEFAULT true
);

-- 12. land_verifications (boundary audit trail)
CREATE TABLE IF NOT EXISTS public.land_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parcel_id TEXT NOT NULL REFERENCES public.land_parcels(id) ON DELETE CASCADE,
  worker_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  result TEXT NOT NULL CHECK (
    result IN (
      'boundary_intact',
      'encroachment_suspected',
      'encroachment_confirmed',
      'markers_missing',
      'not_accessible'
    )
  ),
  notes TEXT DEFAULT '',
  evidence_path TEXT,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  linked_report_id UUID REFERENCES public.reports(id) ON DELETE SET NULL
);

-- 13. recurring_hotspots (root-cause & 30-day follow-up state)
CREATE TABLE IF NOT EXISTS public.recurring_hotspots (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  department public.department_type NOT NULL,
  centre_latitude DOUBLE PRECISION NOT NULL,
  centre_longitude DOUBLE PRECISION NOT NULL,
  centre_geom GEOGRAPHY(POINT, 4326) GENERATED ALWAYS AS (
    ST_SetSRID(ST_MakePoint(centre_longitude, centre_latitude), 4326)::geography
  ) STORED,
  radius_metres INTEGER NOT NULL DEFAULT 100,
  report_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'detected' CHECK (
    status IN ('detected', 'accepted', 'action_in_progress', 'monitoring', 'reopened', 'resolved', 'dismissed')
  ),
  permanent_action TEXT,
  follow_up_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 14. notifications (role/recipient scoped)
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_role public.user_role_type,
  type TEXT NOT NULL DEFAULT 'info',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  related_entity_type TEXT,
  related_entity_id TEXT,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 15. settings (key/value configuration)
CREATE TABLE IF NOT EXISTS public.settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 16. Performance & Spatial Indexes
CREATE INDEX IF NOT EXISTS idx_reports_status ON public.reports (status);
CREATE INDEX IF NOT EXISTS idx_reports_department ON public.reports (department);
CREATE INDEX IF NOT EXISTS idx_reports_category ON public.reports (category);
CREATE INDEX IF NOT EXISTS idx_reports_created_at ON public.reports (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_geo ON public.reports USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_insp_loc_geo ON public.inspection_locations USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_land_parcels_geo ON public.land_parcels USING GIST (boundary);
CREATE INDEX IF NOT EXISTS idx_hotspots_geo ON public.recurring_hotspots USING GIST (centre_geom);
CREATE INDEX IF NOT EXISTS idx_activity_report ON public.activity_log (report_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON public.notifications (recipient_id, recipient_role, created_at DESC);
