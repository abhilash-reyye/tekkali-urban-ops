-- =============================================================================
-- Tekkali Municipal Operations — Phase 11 Idempotent Demonstration Seed
-- File: supabase/003_phase11_seed_demo.sql
--
-- Safe to re-run: uses ON CONFLICT DO NOTHING so records never duplicate.
-- All demo rows have is_demonstration = true so you can remove them later with:
--   DELETE FROM public.reports WHERE is_demonstration = true;
--   DELETE FROM public.inspection_locations WHERE is_demonstration = true;
--   DELETE FROM public.land_parcels WHERE is_demonstration = true;
-- =============================================================================

-- 1. Default system settings
INSERT INTO public.settings (key, value) VALUES
  ('overlapRadiusMeters', '120'::jsonb),
  ('duplicateRadiusMeters', '150'::jsonb),
  ('nearbyIssueRadiusMeters', '350'::jsonb),
  ('overdueThresholdDays', '1'::jsonb),
  ('recurringHotspotThreshold', '3'::jsonb),
  ('heavyRainExpected', 'false'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- 2. Demonstration field workers roster
INSERT INTO public.workers (id, full_name, department, availability_status, current_latitude, current_longitude) VALUES
  ('ST-01', 'P. Srinivasa Rao', 'sanitation', 'busy', 18.6048, 84.2336),
  ('ST-02', 'M. Ramesh', 'drainage', 'available', 18.6042, 84.2305),
  ('ST-03', 'V. Satyanarayana', 'traffic', 'available', 18.6057, 84.2355),
  ('ST-04', 'D. Prasad (VRO)', 'revenue', 'available', 18.6062, 84.2351),
  ('ST-05', 'K. Venkateswara Rao', 'sanitation', 'available', 18.6078, 84.2328),
  ('ST-06', 'S. Appa Rao', 'sanitation', 'available', 18.6087, 84.2364)
ON CONFLICT (id) DO NOTHING;

-- 3. Demonstration Government Land Parcels (8 violet demo polygons — NOT official surveys)
INSERT INTO public.land_parcels (id, parcel_code, location_name, ward, boundary_geojson, approximate_area, land_use, boundary_status, last_verified_at, next_verification_at, is_demonstration) VALUES
  ('TKL-GL-01', 'Sy.No. 142/2B (Demo)', 'Indira Chowk Road Margin Reserve', 'Ward 4',
   '[[18.6062,84.2354],[18.6063,84.2362],[18.6056,84.2364],[18.6055,84.2356]]'::jsonb,
   1480, 'Public footpath and bus bay setback', 'encroachment_suspected', now() - interval '9 days', now() + interval '21 days', true),
  ('TKL-GL-02', 'Sy.No. 118/4 (Demo)', 'Market Yard Storm Drain Reserve', 'Ward 5',
   '[[18.6051,84.2329],[18.6053,84.2339],[18.6043,84.2344],[18.6041,84.2333]]'::jsonb,
   2240, 'Maintenance access along box drain TKL-DR-01', 'encroachment_confirmed', now() - interval '3 days', now() + interval '11 days', true),
  ('TKL-GL-03', 'Sy.No. 204/1 (Demo)', 'Old Bus Stand Tank Margin', 'Ward 6',
   '[[18.6015,84.2392],[18.6016,84.2405],[18.6001,84.2406],[18.6000,84.2393]]'::jsonb,
   5800, 'Seasonal rainwater retention buffer', 'verification_due', now() - interval '18 days', now() - interval '2 days', true),
  ('TKL-GL-04', 'Sy.No. 88/3A (Demo)', 'Rotari Nagar Community Reserve', 'Ward 1',
   '[[18.6099,84.2369],[18.6099,84.2380],[18.6089,84.2380],[18.6089,84.2369]]'::jsonb,
   3120, 'Public park and rainwater pit', 'verified', now() - interval '5 days', now() + interval '25 days', true),
  ('TKL-GL-05', 'Sy.No. 311/6 (Demo)', 'West Bypass Poramboke Parcel', 'Ward 8',
   '[[18.5998,84.2216],[18.6000,84.2233],[18.5985,84.2234],[18.5984,84.2218]]'::jsonb,
   4460, 'Unallotted government land', 'encroachment_suspected', now() - interval '14 days', now() + interval '16 days', true),
  ('TKL-GL-06', 'Sy.No. 96/2 (Demo)', 'Z.P. High School Playground Margin', 'Ward 2',
   '[[18.6076,84.2299],[18.6076,84.2312],[18.6066,84.2312],[18.6066,84.2299]]'::jsonb,
   3890, 'School sports ground and student pick-up buffer', 'verification_due', now() - interval '26 days', now() - interval '1 day', true),
  ('TKL-GL-07', 'Sy.No. 172/5 (Demo)', 'Sriram Nagar Water Channel Buffer', 'Ward 7',
   '[[18.6007,84.2417],[18.6007,84.2427],[18.5997,84.2428],[18.5996,84.2417]]'::jsonb,
   2680, 'Stormwater channel buffer', 'disputed', now() - interval '32 days', now() - interval '2 days', true),
  ('TKL-GL-08', 'Sy.No. 54/1 (Demo)', 'APSRTC Bus Station Front Margin', 'Ward 3',
   '[[18.6046,84.2295],[18.6046,84.2305],[18.6038,84.2305],[18.6038,84.2295]]'::jsonb,
   1920, 'Passenger boarding bay and public footpath', 'verified', now() - interval '4 days', now() + interval '26 days', true)
ON CONFLICT (id) DO NOTHING;

-- 4. Demonstration Inspection Locations (including Street A & Street B comparison pair)
INSERT INTO public.inspection_locations (id, name, ward, category, department, latitude, longitude, frequency_days, last_inspected_at, next_due_at, is_demonstration) VALUES
  ('TKL-LOC-01', 'Market Yard East Gate Drain (Street A)', 'Ward 5', 'Market Drain', 'drainage', 18.6048, 84.2336, 14, now() - interval '2 days', now() + interval '12 days', true),
  ('TKL-LOC-02', 'APSRTC Bus Station Platform 3 Drain', 'Ward 3', 'Transit Drain', 'drainage', 18.6041, 84.2306, 14, now() - interval '24 days', now() - interval '10 days', true),
  ('TKL-LOC-03', 'Area Hospital Main Gate Drainage', 'Ward 6', 'Hospital Drain', 'drainage', 18.6015, 84.2386, 14, now() - interval '12 days', now() + interval '2 days', true),
  ('TKL-LOC-04', 'Z.P. High School Front Drain', 'Ward 2', 'School Drain', 'drainage', 18.6068, 84.2308, 21, now() - interval '35 days', now() - interval '14 days', true),
  ('TKL-LOC-05', 'MP Primary School Culvert (Ward 7)', 'Ward 7', 'School Drain', 'drainage', 18.6022, 84.2412, 21, NULL, NULL, true),
  ('TKL-LOC-07', 'Subash Nagar Inner Lane Drain (Street B)', 'Ward 5', 'Residential Drain', 'drainage', 18.6033, 84.2348, 30, now() - interval '92 days', now() - interval '62 days', true),
  ('TKL-LOC-08', 'Indira Nagar Garbage Transfer Spot', 'Ward 3', 'Garbage Collection Point', 'sanitation', 18.6027, 84.2325, 14, now() - interval '29 days', now() - interval '15 days', true),
  ('TKL-LOC-10', 'Sriram Nagar West Waste Corner', 'Ward 7', 'Garbage Collection Point', 'sanitation', 18.6001, 84.2416, 14, NULL, NULL, true)
ON CONFLICT (id) DO NOTHING;

-- 5. Representative Demonstration Reports (tagged is_demonstration = true)
INSERT INTO public.reports (case_id, title, category, department, description, location_name, ward, latitude, longitude, severity, status, reporter_label, assigned_worker_name, is_public, is_demonstration, upvotes, created_at) VALUES
  ('TKL-2026-0101', 'Organic & plastic waste mound beside Market Yard drain', 'Drain-side Waste Dumping', 'sanitation', 'Uncollected crates piled beside inlet grate of Primary Box Drain.', 'Tekkali Market Yard East Gate', 'Ward 5', 18.6048, 84.2336, 'critical', 'assigned', 'R. Naidu (Demo)', 'P. Srinivasa Rao', true, true, 14, now() - interval '18 hours'),
  ('TKL-2026-0102', 'Box drain blocked with silt and plastic waste', 'Blocked Stormwater Drain', 'drainage', 'Runoff backing up onto Market Yard–Sarwamangala carriageway.', 'Tekkali Market Yard East Gate', 'Ward 5', 18.6046, 84.2339, 'critical', 'under_review', 'S. Lakshmi (Demo)', 'M. Ramesh', true, true, 22, now() - interval '16 hours'),
  ('TKL-2026-0106', 'Ambulance bay access slowed by waterlogging & kerb parking', 'School / Hospital Access Issue', 'traffic', 'Patients and autos double-parked avoiding overflow outside Area Hospital.', 'Area Hospital Main Gate', 'Ward 6', 18.6014, 84.2384, 'critical', 'under_review', 'Traffic Patrol (Demo)', 'V. Satyanarayana', true, true, 19, now() - interval '11 hours'),
  ('TKL-2026-0116', 'Wet waste spill behind APSRTC Bus Station platform 3', 'Overflowing Bin', 'sanitation', 'Food stall bins overflowing along passenger exit walkway.', 'APSRTC Bus Station, Tekkali', 'Ward 3', 18.6040, 84.2302, 'high', 'reported', 'Demo Citizen', NULL, true, true, 12, now() - interval '6 hours'),
  ('TKL-2026-0104', 'Tin-shed storage encroaching 2.8m on drain reserve', 'Drain Margin Encroachment', 'revenue', 'Temporary storage erected inside Sy.No. 118/4 margin.', 'Market Yard Drain Reserve (Sy.No. 118/4)', 'Ward 5', 18.6050, 84.2335, 'high', 'in_progress', 'Mandal Surveyor (Demo)', 'D. Prasad (VRO)', true, true, 6, now() - interval '52 hours')
ON CONFLICT (case_id) DO NOTHING;
