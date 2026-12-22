import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyInspectionLocation,
  computePriorityScore,
  computeRecurringHotspots,
  findDuplicateCandidates,
  findNearbyOverdueLocations,
  findNearestLandParcel,
  haversineMeters,
} from '../src/lib/geo.ts';
import { createSeedState } from '../src/data/seedTekkali.ts';
import { DEMO_WORKER_ROUTE } from '../src/data/seedInspectionLocations.ts';

describe('Tekkali Urban Ops — Core Geospatial & Lifecycle Calculations (Phases 5-9)', () => {
  const seed = createSeedState();

  it('computes accurate Haversine distance between APSRTC Bus Station and Area Hospital', () => {
    const dist = haversineMeters([18.6042, 84.2305], [18.6015, 84.2386]);
    assert.ok(dist > 820 && dist < 990, `Expected ~905m, got ${dist}`);
  });

  it('seeds 8 government land parcels and 16 inspection locations with unique IDs', () => {
    assert.equal(seed.landParcels.length, 8);
    assert.equal(seed.inspectionLocations.length, 16);
    assert.equal(new Set(seed.reports.map((r) => r.id)).size, seed.reports.length);
    assert.equal(new Set(seed.landParcels.map((p) => p.id)).size, seed.landParcels.length);
  });

  it('Phase 5: detects 4 recurring hotspots strictly from real historical report records', () => {
    const hotspots = computeRecurringHotspots(seed.reports, {}, 100, 3);
    assert.ok(hotspots.length >= 4, `Expected >=4 hotspots, got ${hotspots.length}`);

    const marketGarbage = hotspots.find(
      (h) => h.category === 'Drain-side Waste Dumping' && h.locationLabel.includes('Market Yard')
    );
    assert.ok(marketGarbage, 'Expected Market Yard garbage hotspot');
    assert.ok(marketGarbage.reports.length >= 5, `Expected >=5 reports, got ${marketGarbage.reports.length}`);
    assert.equal(marketGarbage.mostCommonDayOfWeek, 'Friday');

    const busDrain = hotspots.find(
      (h) => h.category === 'Blocked Stormwater Drain' && h.locationLabel.includes('Bus Station')
    );
    assert.ok(busDrain && busDrain.reports.length >= 4, 'Expected Bus Station drain hotspot');

    const schoolTraffic = hotspots.find(
      (h) => h.category === 'School / Hospital Access Issue' && h.locationLabel.includes('High School')
    );
    assert.ok(schoolTraffic && schoolTraffic.reports.length >= 4, 'Expected Z.P. High School traffic hotspot');

    const landHotspot = hotspots.find(
      (h) => h.category === 'Drain Margin Encroachment' && h.locationLabel.includes('118/4')
    );
    assert.ok(landHotspot && landHotspot.reports.length >= 4, 'Expected Sy.No. 118/4 encroachment hotspot');
  });

  it('Phase 5: respects configurable hotspot threshold setting and 2+ reopenings rule', () => {
    const highThreshold = computeRecurringHotspots(seed.reports, {}, 100, 5);
    assert.ok(
      highThreshold.every((h) => h.reports.length >= 5 || h.reopenedCount >= 2),
      'Hotspots must respect threshold or 2+ reopenings'
    );
  });

  it('Phase 6: links encroachment coordinates inside or near a government land parcel', () => {
    const inside = findNearestLandParcel([18.6046, 84.2336], seed.landParcels, 180);
    assert.ok(inside && inside.parcel.id === 'TKL-GL-02' && inside.distance === 0);
  });

  it('Phase 7: boosts drainage priority by +15 when heavy rain is expected', () => {
    const drainReport = seed.reports.find((r) => r.id === 'TKL-2026-0102');
    assert.ok(drainReport);
    const dry = computePriorityScore(drainReport, { heavyRainExpected: false, nowMs: Date.now() });
    const rainy = computePriorityScore(drainReport, { heavyRainExpected: true, nowMs: Date.now() });
    assert.equal(rainy.score - dry.score, 15);
    assert.ok(rainy.summaryLine.toLowerCase().includes('heavy rain'));
  });

  it('Phase 4: classifies Current, Overdue, Critically Overdue, and Never Inspected locations', () => {
    const streetA = seed.inspectionLocations.find((l) => l.comparisonTag === 'street_a');
    const streetB = seed.inspectionLocations.find((l) => l.comparisonTag === 'street_b');
    const neverLoc = seed.inspectionLocations.find((l) => l.lastInspectedDate === null);
    assert.ok(streetA && streetB && neverLoc);
    assert.equal(classifyInspectionLocation(streetA).classification, 'current');
    assert.equal(classifyInspectionLocation(streetB).classification, 'critically_overdue');
    assert.equal(classifyInspectionLocation(neverLoc).classification, 'never_inspected');
  });

  it('Phase 4: finds nearby overdue locations within 500m of demo worker route', () => {
    const nearby = findNearbyOverdueLocations(
      DEMO_WORKER_ROUTE.map((w) => w.coords),
      seed.inspectionLocations,
      500
    );
    assert.ok(nearby.length > 0, 'Expected at least 1 nearby overdue location along worker route');
    assert.ok(nearby.every((n) => n.distanceMeters <= 500));
  });

  it('Phase 3: detects same-category duplicate reports within 150m radius', () => {
    const market = seed.reports.find((r) => r.id === 'TKL-2026-0101');
    assert.ok(market);
    const dups = findDuplicateCandidates(market.coordinates, market.category, seed.reports, 150);
    assert.ok(dups.length >= 1, 'Expected Market Yard duplicate candidate');
  });
});

import { canOpen } from '../src/lib/access.ts';

describe('Workspace access', () => {
  it('keeps guests on public sections even with a stale staff role', () => {
    assert.ok(canOpen('map', 'citizen', false));
    for (const section of ['reports', 'inspections', 'assignments', 'analytics', 'settings'] as const) {
      assert.equal(canOpen(section, 'officer', false), false);
    }
  });
  it('separates citizen reports, assigned work and officer controls', () => {
    assert.ok(canOpen('reports', 'citizen', true));
    assert.equal(canOpen('assignments', 'citizen', true), false);
    assert.ok(canOpen('assignments', 'field_worker', true));
    for (const section of ['analytics', 'settings'] as const) {
      assert.equal(canOpen(section, 'field_worker', true), false);
      assert.ok(canOpen(section, 'officer', true));
    }
  });
});

import { buildDispatch, localDay } from '../src/lib/dispatch.ts';
import type { UrbanReport, InspectionLocation } from '../src/types/domain.ts';

describe('Municipal priority and protective dispatch', () => {
  const day = 86_400_000;
  const nowMs = Date.parse('2026-12-21T06:00:00Z');
  const date = (n: number) => new Date(nowMs - n * day).toISOString();
  const seed = createSeedState();
  const a: UrbanReport = { ...seed.reports[0], id: 'A', status: 'reported', title: 'Garbage', category: 'Garbage',
    landmark: 'Ordinary street', department: 'sanitation', reportedAt: date(0), severity: 'low', upvotes: 100,
    coordinates: [18.59,84.22], assignedTo: undefined, assignedWorkerId: undefined, dueDate: undefined, priorityOverride: undefined };
  const b: UrbanReport = { ...a, id: 'B', severity: 'critical', department: 'drainage', category: 'Blocked drain',
    coordinates: [18.6015,84.2386], upvotes: 0 };
  const c: UrbanReport = { ...a, id: 'C', severity: 'medium', coordinates: [18.6051,84.233], reportedAt: date(3), upvotes: 20 };
  const d: InspectionLocation = { id: 'D', name: 'School', category: 'School entrance', ward: '2',
    coordinates: [18.6068,84.2308], department: 'sanitation', lastInspectedDate: date(90).slice(0,10), frequencyDays: 30, history: [] };
  const hospital: InspectionLocation = { ...d, id: 'hospital', department: 'drainage', category: 'Hospital drain', coordinates: b.coordinates };
  const context = { nowMs, heavyRainExpected: true, inspectionLocations: [hospital,d] };
  const state = { ...seed, settings: { ...seed.settings, heavyRainExpected: true },
    reports: [a,b,c], inspectionLocations: [hospital,d], assignments: [], inspections: [],
    staff: [{ ...seed.staff[0], profileId: 'W', availability: 'available' as const }] };
  const run = (s: typeof seed = state) => buildDispatch(s, new Set(), nowMs);

  it('ranks the critical hospital drain above popular waste and keeps a complaint-free school visible', () => {
    const ranked = run().queue.filter(x => x.id !== hospital.id);
    assert.deepEqual(ranked.map(x => [x.id,x.priority.score]), [['B',85],['D',57],['C',35],['A',13]]);
    assert.equal(run().queue[0].id,'B');
    assert.match(ranked[1].priority.summaryLine, /unconfirmed/);
    assert.match(ranked[0].priority.summaryLine, /60d overdue/);
  });
  it('caps support at five with only one point between 20 and 100', () => {
    const bonus = (upvotes: number) => computePriorityScore({ ...a, upvotes }, context).factors.support;
    assert.deepEqual([0,20,100,1e9].map(bonus),[0,4,5,5]);
  });
  it('limits all factors to a total of 100 and avoids stacking time and recurrence bonuses', () => {
    const top = computePriorityScore({ ...b, upvotes: 100, status: 'reopened', reportedAt: date(90), dueDate: date(40) },
      { ...context, hotspotCaseIds: new Set(['B']) });
    assert.deepEqual(top.factors, { risk: 35, place: 20, age: 15, weather: 15, recurrence: 10, support: 5 });
    assert.equal(top.score,100);
  });
  it('boosts rain-sensitive work while a low-risk drain stays below a critical street emergency', () => {
    const drain: UrbanReport = { ...a, category: 'Waterlogging', upvotes: 0 };
    assert.equal(computePriorityScore(drain,context).score,23);
    assert.equal(computePriorityScore({ ...drain, category: 'Accident', severity: 'critical' },context).score,35);
    assert.equal(computePriorityScore({ ...a, title: 'Waste beside drain' },context).factors.weather,10);
    assert.equal(computePriorityScore(a,context).factors.weather,0);
  });
  it('updates for severity, weather, location, recurrence, age and overdue days', () => {
    assert.equal(computePriorityScore({ ...a, severity: 'high' },context).factors.risk,26);
    assert.equal(computePriorityScore(b,{ ...context, heavyRainExpected:false }).score,70);
    assert.equal(computePriorityScore({ ...b, coordinates:[18.5995,84.2386] },context).factors.place,12);
    assert.equal(computePriorityScore({ ...a, status: 'reopened' },context).factors.recurrence,6);
    assert.equal(computePriorityScore(a,{ ...context, reports:[a,{ ...a,id:'repeat' }] }).factors.recurrence,3);
    assert.equal(computePriorityScore(a,{ nowMs:nowMs+4*day }).factors.age,4);
    const changed = { ...hospital, lastInspectedDate: date(32).slice(0,10) };
    assert.equal(computePriorityScore(b,{ ...context, inspectionLocations:[changed] }).factors.age,2);
    assert.equal(computePriorityScore({ ...b, department:'traffic', category:'Accident' },context).factors.age,0);
  });
  it('keeps work visible and scores unchanged without available workers', () => {
    const empty = run({ ...state, staff:[] });
    assert.deepEqual(empty.queue, run().queue);
    assert.equal(empty.free.length,0);
    assert.equal(empty.target,0);
  });
  it('protects one available worker and rounds up a larger capacity to 20 percent', () => {
    assert.equal(run().needsOverride('W'),true);
    const team = Array.from({length: 7}, (_,i) => ({ ...state.staff[0], profileId:'W'+i }));
    const larger = run({ ...state, staff:team });
    assert.equal(larger.target,2);
    assert.equal(larger.needsOverride('W0'),false);
    assert.equal(run({ ...state, inspectionLocations:[] }).target,0);
  });
  it('credits a scheduled visit only on its local day and counts each worker once', () => {
    const visit = { ...seed.inspections[0], workerId:'W', locationId:'D', status:'scheduled' as const,
      proactive:true, scheduledDate:localDay(nowMs) };
    const ready = run({ ...state, inspections:[visit,{...visit, locationId:'hospital'}] });
    assert.equal(ready.covered,1);
    assert.equal(ready.remaining,0);
    assert.equal(ready.needsOverride('W'),false);
    assert.equal(run({ ...state, inspections:[{ ...visit, scheduledDate:localDay(nowMs+day) }] }).remaining,1);
    assert.equal(localDay(Date.parse('2026-12-21T18:30:00Z')),'2026-12-22');
  });
  it('includes never-inspected sites without mistaking them for proven defects', () => {
    const never = run({ ...state, inspectionLocations:[{ ...d, lastInspectedDate:null }] }).queue.find(x=>x.id==='D');
    assert.match(never!.priority.summaryLine,/never inspected/);
    assert.doesNotMatch(never!.priority.summaryLine,/9999/);
    assert.ok(!run({ ...state, inspectionLocations:[{ ...d, lastInspectedDate:date(0).slice(0,10) }] }).queue.some(x=>x.id==='D'));
  });
});


import { canSupport, indexSupport, SUPPORT_ACTION } from '../src/lib/support.ts';

describe('One support per citizen and report', () => {
  it('counts distinct citizen IDs, independently per case, without counting comments', () => {
    const vote = {report_id:'case-1', actor_id:'citizen-1', action:SUPPORT_ACTION};
    const voters = indexSupport([vote, vote, {...vote,actor_id:'citizen-2'}, {...vote,actor_id:null},
      {...vote,report_id:'case-2'}, {...vote,actor_id:'citizen-3',action:'Case Reported'}]);
    assert.equal(voters.get('case-1')?.size,2);
    assert.equal(voters.get('case-2')?.size,1);
  });
  it('allows a different citizen once and rejects the owner, anonymous, staff, repeated and closed votes', () => {
    const report: UrbanReport = { ...createSeedState().reports[0], status:'reported', ownerKey:'owner' };
    assert.ok(canSupport(report,'citizen','other'));
    assert.equal(canSupport(report,'citizen','owner'),false);
    assert.equal(canSupport(report,'citizen'),false);
    assert.equal(canSupport(report,'field_worker','other'),false);
    assert.equal(canSupport(report,'officer','other'),false);
    assert.equal(canSupport({...report,supportedByMe:true},'citizen','other'),false);
    assert.equal(canSupport({...report,status:'verified_closed'},'citizen','other'),false);
    assert.equal(canSupport({...report,status:'rejected'},'citizen','other'),false);
  });
});
