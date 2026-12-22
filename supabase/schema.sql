-- Tekkali Municipal Operations — Integrated Urban Management & Geospatial Monitoring
-- Team: Hack Nova | Institution: AITAM, Tekkali (532201)
-- Target Platform: Supabase (PostgreSQL + PostGIS)

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TYPE department_type AS ENUM ('sanitation', 'drainage', 'traffic', 'revenue');
CREATE TYPE severity_type AS ENUM ('low', 'medium', 'high', 'critical');
CREATE TYPE report_status_type AS ENUM ('reported', 'verified', 'assigned', 'in_progress', 'resolved', 'closed');
CREATE TYPE intake_channel_type AS ENUM ('citizen_app', 'call_desk', 'whatsapp_voice', 'field_log', 'satellite_check');
CREATE TYPE land_status_type AS ENUM ('clear', 'under_verification', 'flagged', 'encroached');

-- Common spatial reference registry: Road Segments
CREATE TABLE IF NOT EXISTS road_segments (
  id TEXT PRIMARY KEY, -- e.g. TKL-RD-01
  name TEXT NOT NULL,
  ward TEXT NOT NULL,
  classification TEXT NOT NULL,
  length_meters INTEGER NOT NULL,
  width_meters NUMERIC(5,2) NOT NULL,
  last_swept_date DATE,
  traffic_status TEXT NOT NULL DEFAULT 'free',
  geom GEOGRAPHY(LINESTRING, 4326) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Stormwater drainage network
CREATE TABLE IF NOT EXISTS drain_lines (
  id TEXT PRIMARY KEY, -- e.g. TKL-DR-01
  name TEXT NOT NULL,
  ward TEXT NOT NULL,
  catchment TEXT NOT NULL,
  drain_type TEXT NOT NULL,
  linked_segment_id TEXT REFERENCES road_segments(id),
  last_desilted_date DATE,
  condition TEXT NOT NULL DEFAULT 'clear',
  geom GEOGRAPHY(LINESTRING, 4326) NOT NULL
);

-- Revenue / Government land cadastral parcels
CREATE TABLE IF NOT EXISTS government_land_parcels (
  id TEXT PRIMARY KEY, -- e.g. TKL-GL-01
  survey_no TEXT NOT NULL,
  name TEXT NOT NULL,
  ward TEXT NOT NULL,
  classification TEXT NOT NULL,
  area_sqm NUMERIC(12,2) NOT NULL,
  status land_status_type NOT NULL DEFAULT 'clear',
  last_verified_date DATE,
  authorized_use TEXT,
  current_observation TEXT,
  baseline_note TEXT,
  geom GEOGRAPHY(POLYGON, 4326) NOT NULL
);

-- Unified urban reports across all 4 departments and intake channels
CREATE TABLE IF NOT EXISTS urban_reports (
  id TEXT PRIMARY KEY, -- e.g. TKL-2026-0101
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  department department_type NOT NULL,
  category TEXT NOT NULL,
  severity severity_type NOT NULL DEFAULT 'medium',
  status report_status_type NOT NULL DEFAULT 'reported',
  channel intake_channel_type NOT NULL DEFAULT 'citizen_app',
  ward TEXT NOT NULL,
  landmark TEXT NOT NULL,
  segment_id TEXT REFERENCES road_segments(id),
  parcel_id TEXT REFERENCES government_land_parcels(id),
  drain_id TEXT REFERENCES drain_lines(id),
  location GEOGRAPHY(POINT, 4326) NOT NULL,
  reported_by TEXT NOT NULL,
  reporter_phone TEXT,
  sla_hours INTEGER NOT NULL DEFAULT 24,
  assigned_to TEXT,
  resolution_note TEXT,
  resolution_proof_url TEXT,
  is_public BOOLEAN NOT NULL DEFAULT true,
  upvotes INTEGER NOT NULL DEFAULT 0,
  reported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_urban_reports_geo ON urban_reports USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_urban_reports_dept_status ON urban_reports (department, status);

-- Field inspections
CREATE TABLE IF NOT EXISTS inspections (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  department department_type NOT NULL,
  ward TEXT NOT NULL,
  location_label TEXT NOT NULL,
  segment_id TEXT REFERENCES road_segments(id),
  parcel_id TEXT REFERENCES government_land_parcels(id),
  linked_report_id TEXT REFERENCES urban_reports(id),
  location GEOGRAPHY(POINT, 4326) NOT NULL,
  inspector TEXT NOT NULL,
  scheduled_date DATE NOT NULL,
  completed_date DATE,
  status TEXT NOT NULL DEFAULT 'scheduled',
  findings TEXT DEFAULT '',
  checklist JSONB NOT NULL DEFAULT '[]'::jsonb
);

-- Cross-department work assignments
CREATE TABLE IF NOT EXISTS work_assignments (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES urban_reports(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  department department_type NOT NULL,
  ward TEXT NOT NULL,
  location_id TEXT NOT NULL,
  assignee TEXT NOT NULL,
  team_name TEXT NOT NULL,
  priority severity_type NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'pending',
  due_date DATE NOT NULL,
  sequence_dependency TEXT,
  blocked_reason TEXT,
  notes TEXT DEFAULT '',
  proof_photo_url TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  completed_at TIMESTAMPTZ
);

-- Operational notifications
CREATE TABLE IF NOT EXISTS ops_notifications (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  department department_type,
  severity severity_type NOT NULL DEFAULT 'medium',
  read BOOLEAN NOT NULL DEFAULT false,
  link_section TEXT NOT NULL DEFAULT 'map',
  link_id TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Example PostGIS query: Detect overlapping active incidents within 120m across departments
-- SELECT a.id AS report_a, b.id AS report_b, a.department, b.department,
--        ROUND(ST_Distance(a.location, b.location)::numeric, 1) AS meters_apart
-- FROM urban_reports a
-- JOIN urban_reports b ON a.id < b.id AND a.department <> b.department
-- WHERE a.status NOT IN ('resolved', 'closed')
--   AND b.status NOT IN ('resolved', 'closed')
--   AND ST_DWithin(a.location, b.location, 120);
