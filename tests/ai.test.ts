// MOCKED Gemini AI validation, security, RBAC, PII, and fallback tests.
// These tests verify client/server validation rules deterministically without
// calling the live Google Gemini API or spending API quota.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getAiErrorMessage,
  hashRequestParts,
  isActionAllowedForRole,
  scrubPii,
  validateAnalyzeCaseOutput,
  validateAnalyzeHotspotOutput,
  validateAnalyzeIssueOutput,
  validateComparePhotosOutput,
  validateDuplicateCheckOutput,
  validateWorkerAssistOutput,
} from '../src/lib/aiValidation';
import { findDuplicateCandidates } from '../src/lib/geo';
import { canSupport } from '../src/lib/support';
import { buildDispatch } from '../src/lib/dispatch';
import { createSeedState } from '../src/data/seedTekkali';

const seed = createSeedState();
const TEKKALI_REPORTS = seed.reports;

test('Gemini AI integration — mocked schema, security, RBAC & workflow tests', async (t) => {
  await t.test('1. validates garbage image classification output strictly', () => {
    const out = validateAnalyzeIssueOutput({
      title: 'Overflowing garbage pile near Market Yard',
      department: 'sanitation',
      category: 'Garbage Accumulation',
      description: 'Mixed domestic and vegetable waste spilling onto the road shoulder.',
      severity: 'high',
      publicImpact: 'Odour, hygiene hazard, and narrowed pedestrian lane.',
      explanation: 'Visible heaped waste beside market entrance.',
      detectedLanguage: 'english',
      imageQuality: 'clear',
      needsMoreInfo: false,
      missingInfoHint: '',
    });
    assert.ok(out);
    assert.equal(out.department, 'sanitation');
    assert.equal(out.category, 'Garbage Accumulation');
    assert.equal(out.severity, 'high');
    assert.equal(out.needsMoreInfo, false);
  });

  await t.test('2. validates blocked drainage classification and rejects invalid department', () => {
    const ok = validateAnalyzeIssueOutput({
      title: 'Blocked drainage causing wastewater overflow onto the road',
      department: 'drainage',
      category: 'Blocked Stormwater Drain',
      description: 'Standing wastewater overflowing across the street surface.',
      severity: 'critical',
      publicImpact: 'Slip hazard and mosquito breeding near residences.',
      explanation: 'Stagnant dark water and blocked grate reported.',
      detectedLanguage: 'telugu_romanized',
      imageQuality: 'clear',
      needsMoreInfo: false,
      missingInfoHint: '',
    });
    assert.ok(ok);
    assert.equal(ok.department, 'drainage');

    // Invalid department / severity must be rejected
    assert.equal(
      validateAnalyzeIssueOutput({
        title: 'Fake dept',
        department: 'electricity',
        category: 'Other',
        description: 'x',
        severity: 'high',
      }),
      null
    );
    assert.equal(
      validateAnalyzeIssueOutput({
        title: 'Invalid sev',
        department: 'drainage',
        category: 'Blocked Stormwater Drain',
        description: 'x',
        severity: 'extreme',
      }),
      null
    );

    // Invalid category falls back safely to the department's primary valid category
    const safeCat = validateAnalyzeIssueOutput({
      title: 'Culvert debris',
      department: 'drainage',
      category: 'Invented Non-Existent Category',
      description: 'Debris blocking flow.',
      severity: 'medium',
      needsMoreInfo: false,
    });
    assert.equal(safeCat?.category, 'Blocked Stormwater Drain');
  });

  await t.test('3. accepts Telugu script complaint analysis output', () => {
    const out = validateAnalyzeIssueOutput({
      title: 'Blocked drain overflowing on main road',
      department: 'drainage',
      category: 'Waterlogging on Road',
      description: 'Resident reported in Telugu that rainwater is stagnating after drain blockage.',
      severity: 'high',
      publicImpact: 'Difficult access for pedestrians and two-wheelers.',
      explanation: 'Matched Telugu phrasing about blocked drain and road flooding.',
      detectedLanguage: 'telugu',
      imageQuality: 'none',
      needsMoreInfo: false,
      missingInfoHint: '',
    });
    assert.ok(out);
    assert.equal(out.detectedLanguage, 'telugu');
  });

  await t.test('4. accepts mixed Romanized Telugu-English complaint output', () => {
    const rawText = 'Maa street lo drainage block ayyindi, water road meeda vastundi.';
    const out = validateAnalyzeIssueOutput({
      title: 'Blocked drainage causing wastewater overflow onto the road',
      department: 'drainage',
      category: 'Blocked Stormwater Drain',
      description: `Clear summary derived from: ${rawText}`,
      severity: 'high',
      publicImpact: 'Wastewater spill across residential street.',
      explanation: 'Recognized Romanized Telugu phrase describing blocked drain and overflowing water.',
      detectedLanguage: 'mixed',
      imageQuality: 'none',
      needsMoreInfo: false,
      missingInfoHint: '',
    });
    assert.ok(out);
    assert.equal(out.department, 'drainage');
    assert.equal(out.detectedLanguage, 'mixed');
  });

  await t.test('5. handles unclear or unrelated photos without inventing problems', () => {
    const out = validateAnalyzeIssueOutput({
      title: '',
      department: 'sanitation',
      category: 'Garbage Accumulation',
      description: '',
      severity: 'low',
      publicImpact: '',
      explanation: 'Uploaded image does not show a municipal issue.',
      detectedLanguage: 'unknown',
      imageQuality: 'unrelated',
      needsMoreInfo: true,
      missingInfoHint: 'Please upload a clear photo of the street, drain, or garbage spot.',
    });
    assert.ok(out);
    assert.equal(out.needsMoreInfo, true);
    assert.equal(out.imageQuality, 'unrelated');
    assert.ok(out.missingInfoHint.includes('clear photo'));
  });

  await t.test('6. duplicate detection combines Haversine lookup with strict ID allowlist', () => {
    const sample = TEKKALI_REPORTS.find((r) => r.department === 'sanitation')!;
    const nearby = findDuplicateCandidates(
      sample.coordinates,
      sample.category,
      TEKKALI_REPORTS,
      150
    );
    assert.ok(nearby.length >= 1);

    const allowedIds = new Set(nearby.map((n) => n.report.id));
    const result = validateDuplicateCheckOutput(
      {
        matches: [
          { reportId: nearby[0].report.id, likelihood: 'high', reason: 'Same gate and overflowing waste.' },
          { reportId: 'HALLUCINATED-ID-999', likelihood: 'high', reason: 'Should be filtered out.' },
        ],
        summary: 'One likely duplicate nearby.',
      },
      allowedIds
    );
    assert.ok(result);
    assert.equal(result.matches.length, 1);
    assert.equal(result.matches[0].reportId, nearby[0].report.id);
  });

  await t.test('7. preserves one-support-per-citizen restriction', () => {
    const baseReport = {
      ...TEKKALI_REPORTS[0],
      ownerKey: 'citizen-owner',
      status: 'reported' as const,
      supportedByMe: false,
    };
    assert.equal(canSupport({ ...baseReport, supportedByMe: true }, 'citizen', 'citizen-a'), false);
    assert.equal(canSupport(baseReport, 'citizen', 'citizen-owner'), false);
    assert.equal(canSupport(baseReport, 'citizen', 'citizen-b'), true);
    assert.equal(canSupport(baseReport, 'officer', 'officer-1'), false);
  });

  await t.test('8-12. maps unauthorized, invalid key, quota, network, and missing key errors cleanly', () => {
    assert.match(getAiErrorMessage('unauthorized'), /log in/i);
    assert.match(getAiErrorMessage('invalid_key'), /invalid/i);
    assert.match(getAiErrorMessage('quota_exceeded'), /quota/i);
    assert.match(getAiErrorMessage('network_error'), /manually/i);
    assert.match(getAiErrorMessage('missing_api_key'), /GEMINI_API_KEY/);
    assert.match(getAiErrorMessage('not_configured'), /manually/i);
  });

  await t.test('13. enforces citizen, field worker, and officer AI permission separation', () => {
    assert.equal(isActionAllowedForRole('analyze_issue', 'citizen'), true);
    assert.equal(isActionAllowedForRole('duplicate_check', 'citizen'), true);
    assert.equal(isActionAllowedForRole('worker_assist', 'citizen'), false);
    assert.equal(isActionAllowedForRole('compare_photos', 'citizen'), false);
    assert.equal(isActionAllowedForRole('analyze_case', 'citizen'), false);
    assert.equal(isActionAllowedForRole('analyze_hotspot', 'citizen'), false);

    assert.equal(isActionAllowedForRole('worker_assist', 'field_worker'), true);
    assert.equal(isActionAllowedForRole('compare_photos', 'field_worker'), true);
    assert.equal(isActionAllowedForRole('analyze_case', 'field_worker'), false);
    assert.equal(isActionAllowedForRole('analyze_hotspot', 'field_worker'), false);

    assert.equal(isActionAllowedForRole('analyze_case', 'officer'), true);
    assert.equal(isActionAllowedForRole('analyze_hotspot', 'officer'), true);
  });

  await t.test('14. deterministic priority scoring & inspection reservation remain authoritative', () => {
    const dispatch = buildDispatch(
      {
        ...seed,
        assignments: [],
        inspections: [],
        staff: [
          { id: 's1', profileId: 'w1', name: 'Crew 1', department: 'drainage', roleTitle: 'Tech', phone: '', availability: 'available' },
          { id: 's2', profileId: 'w2', name: 'Crew 2', department: 'sanitation', roleTitle: 'Tech', phone: '', availability: 'available' },
        ],
        settings: { ...seed.settings, heavyRainExpected: true },
      },
      new Set<string>(),
      Date.now()
    );
    assert.ok(dispatch.target >= 1);
    assert.ok(dispatch.queue.length >= 1);
    // Priority scores stay bounded strictly in 0..100 without AI mutation
    dispatch.queue.forEach((item) => {
      assert.ok(item.priority.score >= 0 && item.priority.score <= 100);
    });
  });

  await t.test('15. validates before-and-after comparison, officer case, worker Telugu translate & hotspot separation', () => {
    const cmp = validateComparePhotosOutput({
      resolutionAssessment: 'partially_resolved',
      visibleUnresolvedIssues: ['Silt still visible near left drain edge'],
      comparisonSummary: 'Surface debris cleared, residual silt remains.',
      recommendFurtherReview: true,
      reviewReason: 'Officer should verify full water flow before closing.',
    });
    assert.ok(cmp);
    assert.equal(cmp.recommendFurtherReview, true);

    const caseOut = validateAnalyzeCaseOutput({
      summary: 'Critical blocked drain near hospital gate.',
      safetyConcerns: ['Emergency ambulance slowdown'],
      possibleRootCauses: ['Plastic litter from roadside stalls'],
      inspectionChecklist: ['Check grate integrity', 'Confirm downstream flow'],
      suggestedCorrectiveAction: 'Desilt immediately.',
      possiblePermanentSolution: 'Install silt trap screen.',
      departmentCoordination: ['Sanitation', 'Drainage'],
      priorityExplanation: 'Driven by critical severity, hospital proximity, and rain alert.',
    });
    assert.ok(caseOut);

    const workerOut = validateWorkerAssistOutput({
      summary: 'Inspect grate and photograph flow.',
      translatedText: 'గ్రేట్‌ను తనిఖీ చేసి ఫోటో తీయండి.',
      checklist: ['Check water level', 'Clear plastic waste'],
      polishedNote: 'Cleared surface debris and photographed clear drain.',
    });
    assert.ok(workerOut);
    assert.ok(workerOut.translatedText.length > 0);

    const hsOut = validateAnalyzeHotspotOutput({
      observedFacts: ['4 reports recorded within 100m'],
      aiHypotheses: ['Market waste enters drain before peak rain'],
      temporaryMeasures: ['Increase bin pickup frequency'],
      permanentMeasures: ['Install covered concrete bin bay'],
      preventiveLocations: ['Market east lane drain'],
      crossDepartmentDependencies: ['Sanitation and Drainage'],
      officerSummary: 'Recurring waste point driving repeat blockages.',
    });
    assert.ok(hsOut);
    assert.equal(hsOut.observedFacts.length, 1);
    assert.equal(hsOut.aiHypotheses.length, 1);
  });

  await t.test('16. scrubs citizen PII before Gemini requests & produces stable dedupe hashes', () => {
    const clean = scrubPii('Call me at +91 9876543210 or mail test@example.com about drain');
    assert.ok(!clean.includes('9876543210'));
    assert.ok(!clean.includes('test@example.com'));
    assert.ok(clean.includes('[redacted-phone]'));
    assert.ok(clean.includes('[redacted-email]'));

    const h1 = hashRequestParts(['a', 'b', 'c']);
    const h2 = hashRequestParts(['a', 'b', 'c']);
    const h3 = hashRequestParts(['a', 'b', 'd']);
    assert.equal(h1, h2);
    assert.notEqual(h1, h3);
  });
});
