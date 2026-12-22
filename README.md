# Tekkali Municipal Operations — Integrated Urban Management & Geospatial Monitoring

**Team:** Hack Nova  
**Institution:** AITAM, Tekkali  
**Location:** Tekkali, Srikakulam District, Andhra Pradesh, India – 532201

A functional geospatial operations web application that unifies four municipal departments onto a single shared map using common **Road Segment IDs (`TKL-RD-*`)**, **Stormwater Drain IDs (`TKL-DR-*`)**, and **Government Land Parcel IDs (`TKL-GL-*` / Survey Nos.)**.

## Departments Unified
1. **Sanitation** — Garbage management & drain-side dumping
2. **Drainage** — Blocked stormwater drains & waterlogging
3. **Traffic** — Road congestion, bottlenecks & hospital/bus-stand access
4. **Revenue** — Government land parcel & encroachment monitoring

## Features Built
- **Operations Map (Default View):** Full-screen Leaflet + OpenStreetMap (plus Carto Light basemap toggle), collapsible layer control, road segment polylines, stormwater drain network, cadastral land parcels, live cross-department overlap rings, click-to-pin reporting, live cursor Lat/Lng & EPSG:4326 status bar, and collapsible feature inspector.
- **Reports Registry:** Multi-channel intake (`Web/Mobile App`, `Helpline Call Desk` for senior citizens, `WhatsApp / Voice Note`, `Field Staff Log`, `Satellite / Boundary Diff`), search, filters, inline status updates, SLA tracking, CSV export.
- **Inspections:** Scheduled & completed site audits with interactive checklists, findings editor, map jump, and schedule modal.
- **Work Assignments:** Cross-department dispatch board with explicit sequence dependencies/blockers (e.g., Drainage desilting blocked until Sanitation & Revenue clear the margin), photo proof upload, and Field Worker queue filter.
- **Recurring Issues:** Live-computed hotspots grouped by Segment/Parcel ID and cross-department overlap clusters with one-click root-cause audit scheduling.
- **Government Land:** Cadastral parcel register comparing official baseline against latest ground observations, linked reports, and officer verification updates.
- **Analytics:** 100% live-computed department workload, ward breakdown, intake channels (including senior access), severity profile, and drain network summary.
- **Settings:** Basemap default, overlap detection radius slider, default layer toggles, Senior Citizen accessible text mode, local JSON backup/import, sample data reset, and Supabase/PostGIS adapter status.

## Accounts and dispatch

Public sign-up creates a citizen. Guests can browse the map. Citizens sign in to submit reports and support other people's open reports once per account. The initial count includes the submitter. Staff roles come from Supabase profiles. Link each field worker's workers.profile_id to their profiles.id for assignments.

Reports and overdue visits share the same 100-point scale. Known severity or inspection risk contributes up to 35, place proximity 20, age or overdue time 15, weather 15, recurrence 10 and support 5. Daily capacity counts one slot per available worker in Indian Standard Time. The officer queue protects 20% rounded up, limited by overdue work. Assignments that consume the remaining reserve require a reason recorded in activity_log.

## Sample Data Notice
All incident tickets, names, survey observations, and notifications in `src/data/seedTekkali.ts` are **fictional demonstration data** anchored to real Tekkali landmarks and coordinates for hackathon evaluation.

## Run Locally
```bash
npm install
npm run dev
```

## Supabase setup

For a fresh project, use the numbered migrations in supabase/ in order. File 003 is optional demonstration data. The older schema.sql is a separate schema. For an existing installation, apply only missing migrations. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env and restart Vite.

Migration 005_citizen_support.sql enforces a unique citizen and report pair for support events. Reports retain their existing upvotes as a baseline. The displayed total adds distinct citizen support events from activity_log. Keep that history when migrating records.

## Verification

Run npm run test:all with Chrome installed and a Supabase-configured build. Browser tests load local dist assets and simulate authentication and REST traffic. The database test runs migration 005 in a disposable, in-memory PostgreSQL instance with a minimal schema. These tests do not modify the hosted database.
