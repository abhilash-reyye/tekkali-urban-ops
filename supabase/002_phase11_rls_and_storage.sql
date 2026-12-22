-- =============================================================================
-- Tekkali Municipal Operations — Phase 11 Row Level Security & Storage Policies
-- File: supabase/002_phase11_rls_and_storage.sql
--
-- Safe to re-run (uses DROP POLICY IF EXISTS before CREATE POLICY).
-- Run this right AFTER supabase/001_phase11_schema.sql.
-- =============================================================================

-- Helper functions so policies stay concise and readable
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.user_role_type
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_officer()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'officer');
$$;

-- Enable RLS on EVERY table
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.work_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspection_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.land_parcels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.land_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_hotspots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- PROFILES: users read their own; officers read all (for worker assignment)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "profiles_read_own_or_officer" ON public.profiles;
CREATE POLICY "profiles_read_own_or_officer" ON public.profiles
  FOR SELECT USING (id = auth.uid() OR public.is_officer());

DROP POLICY IF EXISTS "profiles_update_own_name_phone" ON public.profiles;
CREATE POLICY "profiles_update_own_name_phone" ON public.profiles
  FOR UPDATE USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND role = (SELECT role FROM public.profiles WHERE id = auth.uid()));
  -- Prevents a citizen from escalating their own role via the API!

-- -----------------------------------------------------------------------------
-- WORKERS: authenticated staff read; officers manage
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "workers_read_staff" ON public.workers;
CREATE POLICY "workers_read_staff" ON public.workers
  FOR SELECT USING (public.current_user_role() IN ('officer', 'field_worker'));

DROP POLICY IF EXISTS "workers_officer_manage" ON public.workers;
CREATE POLICY "workers_officer_manage" ON public.workers
  FOR ALL USING (public.is_officer()) WITH CHECK (public.is_officer());

-- -----------------------------------------------------------------------------
-- REPORTS:
--  - Citizens: create own, read own OR explicitly public demo data, update only own
--  - Field Workers: read/update ONLY reports assigned to them
--  - Officers: full read/manage
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "reports_select" ON public.reports;
CREATE POLICY "reports_select" ON public.reports
  FOR SELECT USING (
    public.is_officer()
    OR (public.current_user_role() = 'field_worker' AND assigned_worker = auth.uid())
    OR reported_by = auth.uid()
    OR (is_demonstration = true AND is_public = true)
  );

DROP POLICY IF EXISTS "reports_insert" ON public.reports;
CREATE POLICY "reports_insert" ON public.reports
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL
    AND (reported_by = auth.uid() OR public.is_officer())
  );

DROP POLICY IF EXISTS "reports_update" ON public.reports;
CREATE POLICY "reports_update" ON public.reports
  FOR UPDATE USING (
    public.is_officer()
    OR (public.current_user_role() = 'field_worker' AND assigned_worker = auth.uid())
    OR reported_by = auth.uid()
  );

DROP POLICY IF EXISTS "reports_delete_officer" ON public.reports;
CREATE POLICY "reports_delete_officer" ON public.reports
  FOR DELETE USING (public.is_officer());

-- -----------------------------------------------------------------------------
-- REPORT_EVIDENCE & ACTIVITY_LOG
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "evidence_select" ON public.report_evidence;
CREATE POLICY "evidence_select" ON public.report_evidence
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.reports r WHERE r.id = report_id)
  );

DROP POLICY IF EXISTS "evidence_insert" ON public.report_evidence;
CREATE POLICY "evidence_insert" ON public.report_evidence
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND uploaded_by = auth.uid());

DROP POLICY IF EXISTS "activity_select" ON public.activity_log;
CREATE POLICY "activity_select" ON public.activity_log
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.reports r WHERE r.id = report_id)
  );

DROP POLICY IF EXISTS "activity_insert" ON public.activity_log;
CREATE POLICY "activity_insert" ON public.activity_log
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- -----------------------------------------------------------------------------
-- WORK_ORDERS: officers manage all; workers read/update ONLY their assigned orders
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "work_orders_select" ON public.work_orders;
CREATE POLICY "work_orders_select" ON public.work_orders
  FOR SELECT USING (
    public.is_officer()
    OR (public.current_user_role() = 'field_worker' AND worker_id = auth.uid())
  );

DROP POLICY IF EXISTS "work_orders_officer_write" ON public.work_orders;
CREATE POLICY "work_orders_officer_write" ON public.work_orders
  FOR INSERT WITH CHECK (public.is_officer());

DROP POLICY IF EXISTS "work_orders_update" ON public.work_orders;
CREATE POLICY "work_orders_update" ON public.work_orders
  FOR UPDATE USING (
    public.is_officer()
    OR (public.current_user_role() = 'field_worker' AND worker_id = auth.uid())
  );

-- -----------------------------------------------------------------------------
-- INSPECTION_LOCATIONS & INSPECTIONS
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "insp_loc_select" ON public.inspection_locations;
CREATE POLICY "insp_loc_select" ON public.inspection_locations
  FOR SELECT USING (
    public.is_officer()
    OR public.current_user_role() = 'field_worker'
    OR is_demonstration = true
  );

DROP POLICY IF EXISTS "insp_loc_officer_manage" ON public.inspection_locations;
CREATE POLICY "insp_loc_officer_manage" ON public.inspection_locations
  FOR ALL USING (public.is_officer()) WITH CHECK (public.is_officer());

DROP POLICY IF EXISTS "inspections_select" ON public.inspections;
CREATE POLICY "inspections_select" ON public.inspections
  FOR SELECT USING (public.is_officer() OR worker_id = auth.uid());

DROP POLICY IF EXISTS "inspections_insert" ON public.inspections;
CREATE POLICY "inspections_insert" ON public.inspections
  FOR INSERT WITH CHECK (public.is_officer() OR worker_id = auth.uid());

-- -----------------------------------------------------------------------------
-- LAND_PARCELS & LAND_VERIFICATIONS (Demo polygons visible publicly; Revenue manages)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "land_parcels_select" ON public.land_parcels;
CREATE POLICY "land_parcels_select" ON public.land_parcels
  FOR SELECT USING (auth.uid() IS NOT NULL OR is_demonstration = true);

DROP POLICY IF EXISTS "land_parcels_officer_manage" ON public.land_parcels;
CREATE POLICY "land_parcels_officer_manage" ON public.land_parcels
  FOR ALL USING (public.is_officer()) WITH CHECK (public.is_officer());

DROP POLICY IF EXISTS "land_verifications_select" ON public.land_verifications;
CREATE POLICY "land_verifications_select" ON public.land_verifications
  FOR SELECT USING (public.is_officer() OR worker_id = auth.uid());

DROP POLICY IF EXISTS "land_verifications_insert" ON public.land_verifications;
CREATE POLICY "land_verifications_insert" ON public.land_verifications
  FOR INSERT WITH CHECK (public.is_officer() OR worker_id = auth.uid());

-- -----------------------------------------------------------------------------
-- RECURRING_HOTSPOTS (officers manage; workers read)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "hotspots_read_staff" ON public.recurring_hotspots;
CREATE POLICY "hotspots_read_staff" ON public.recurring_hotspots
  FOR SELECT USING (public.current_user_role() IN ('officer', 'field_worker'));

DROP POLICY IF EXISTS "hotspots_officer_manage" ON public.recurring_hotspots;
CREATE POLICY "hotspots_officer_manage" ON public.recurring_hotspots
  FOR ALL USING (public.is_officer()) WITH CHECK (public.is_officer());

-- -----------------------------------------------------------------------------
-- NOTIFICATIONS (only recipient user or recipient role)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own" ON public.notifications
  FOR SELECT USING (
    recipient_id = auth.uid()
    OR (recipient_id IS NULL AND recipient_role = public.current_user_role())
  );

DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own" ON public.notifications
  FOR UPDATE USING (
    recipient_id = auth.uid()
    OR (recipient_id IS NULL AND recipient_role = public.current_user_role())
  );

DROP POLICY IF EXISTS "notifications_insert_auth" ON public.notifications;
CREATE POLICY "notifications_insert_auth" ON public.notifications
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- -----------------------------------------------------------------------------
-- SETTINGS (authenticated users read; ONLY officers write)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "settings_read_auth" ON public.settings;
CREATE POLICY "settings_read_auth" ON public.settings
  FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "settings_write_officer" ON public.settings;
CREATE POLICY "settings_write_officer" ON public.settings
  FOR ALL USING (public.is_officer()) WITH CHECK (public.is_officer());

-- -----------------------------------------------------------------------------
-- STORAGE BUCKET POLICIES
-- First create 3 PRIVATE buckets in Supabase Dashboard -> Storage -> New bucket:
--   1. report-evidence
--   2. inspection-evidence
--   3. completion-proof
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "storage_auth_upload" ON storage.objects;
CREATE POLICY "storage_auth_upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('report-evidence', 'inspection-evidence', 'completion-proof'));

DROP POLICY IF EXISTS "storage_auth_read" ON storage.objects;
CREATE POLICY "storage_auth_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id IN ('report-evidence', 'inspection-evidence', 'completion-proof'));
