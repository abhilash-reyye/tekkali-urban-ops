import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Droplets,
  Landmark,
  Loader2,
  LocateFixed,
  Sparkles,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { analyzeIssueDraft, checkSemanticDuplicates } from '../../lib/ai';
import { AnalyzeIssueOutput, DuplicateCheckOutput } from '../../lib/aiValidation';
import { useOps } from '../../context/OpsContext';
import { TEKKALI_LANDMARKS, TEKKALI_WARDS } from '../../data/seedTekkali';
import {
  Department,
  DEPARTMENT_META,
  EvidencePhoto,
  IntakeChannel,
  LatLng,
  Severity,
  UrbanReport,
} from '../../types/domain';
import { formatDistance } from '../../lib/format';
import { findDuplicateCandidates, findNearestRoadSegment } from '../../lib/geo';
import { DEPT_COLORS, DEPT_LABELS, ReportStatusBadge } from '../layout/StatusPill';
import { Button, Input, Modal, Select, Textarea } from '../ui';

const QUICK_CATEGORIES: {
  department: Department;
  category: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { department: 'sanitation', category: 'Overflowing Bin', label: 'Garbage pile', icon: Trash2 },
  { department: 'sanitation', category: 'Missed Collection Route', label: 'Missed pickup', icon: Trash2 },
  { department: 'drainage', category: 'Blocked Stormwater Drain', label: 'Blocked drain', icon: Droplets },
  { department: 'drainage', category: 'Waterlogging on Road', label: 'Waterlogging', icon: Droplets },
  { department: 'traffic', category: 'Peak-hour Bottleneck', label: 'Traffic jam', icon: AlertTriangle },
  { department: 'traffic', category: 'Damaged Road Surface', label: 'Road damage', icon: AlertTriangle },
  { department: 'revenue', category: 'Unauthorized Structure', label: 'Encroachment', icon: Landmark },
  { department: 'revenue', category: 'Poramboke Dumping / Alteration', label: 'Land dumping', icon: Landmark },
];

export const NewReportModal: React.FC = () => {
  const {
    state,
    role,
    accountId,
    actorName,
    isNewReportOpen,
    newReportPreset,
    closeNewReport,
    createReport,
    upvoteReport,
    setActiveSection,
    focusMapOn,
    setSelectedReportId,
    pushToast,
  } = useOps();

  const miniMapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const pinRef = useRef<L.Marker | null>(null);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [coords, setCoords] = useState<LatLng>([18.6051, 84.233]);
  const [landmark, setLandmark] = useState('Tekkali Market Yard');
  const [ward, setWard] = useState('Ward 5');
  const [gpsStatus, setGpsStatus] = useState('');

  const [department, setDepartment] = useState<Department>('sanitation');
  const [category, setCategory] = useState('Overflowing Bin');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [photoPreview, setPhotoPreview] = useState<Omit<EvidencePhoto, 'id'> | null>(null);

  const [severity, setSeverity] = useState<Severity>('medium');
  const [channel, setChannel] = useState<IntakeChannel>('citizen_app');
  const [reportedBy, setReportedBy] = useState('');
  const [reporterPhone, setReporterPhone] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdCase, setCreatedCase] = useState<UrbanReport | null>(null);

  // Optional Gemini advisory state (never required for manual reporting)
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiSuggestion, setAiSuggestion] = useState<AnalyzeIssueOutput | null>(null);
  const [originalComplaint, setOriginalComplaint] = useState('');
  const [dupAiBusy, setDupAiBusy] = useState(false);
  const [dupAiError, setDupAiError] = useState('');
  const [dupAiResult, setDupAiResult] = useState<DuplicateCheckOutput | null>(null);

  // Initialize on open
  useEffect(() => {
    if (!isNewReportOpen) return;
    const dept = newReportPreset?.department || 'sanitation';
    setStep(1);
    setDepartment(dept);
    setCategory(DEPARTMENT_META[dept].categories[0]);
    setSeverity('medium');
    setChannel(
      newReportPreset?.channel ||
        (role === 'field_worker' ? 'field_log' : role === 'officer' ? 'call_desk' : 'citizen_app')
    );
    if (newReportPreset?.coords) {
      setCoords(newReportPreset.coords);
      const nearest = findNearestRoadSegment(newReportPreset.coords, state.roadSegments);
      if (nearest) {
        setWard(nearest.segment.ward);
        setLandmark(nearest.segment.name);
      }
    } else {
      setCoords([18.6051, 84.233]);
      setWard('Ward 5');
      setLandmark('Tekkali Market Yard');
    }
    setTitle('');
    setDescription('');
    setReportedBy(actorName || '');
    setReporterPhone('');
    setPhotoPreview(null);
    setGpsStatus('');
    setError('');
    setSubmitting(false);
    setCreatedCase(null);
    setAiBusy(false);
    setAiError('');
    setAiSuggestion(null);
    setOriginalComplaint('');
    setDupAiBusy(false);
    setDupAiError('');
    setDupAiResult(null);
  }, [actorName, isNewReportOpen, newReportPreset, role, state.roadSegments]);

  // Mount interactive mini-map on Step 1
  useEffect(() => {
    if (!isNewReportOpen || createdCase || step !== 1 || !miniMapRef.current) return;
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
      pinRef.current = null;
    }

    const map = L.map(miniMapRef.current, {
      center: coords,
      zoom: 16,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OSM',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker(coords, {
      draggable: true,
      icon: L.divIcon({
        className: '',
        iconSize: [26, 26],
        iconAnchor: [13, 13],
        html: `<div style="width:26px;height:26px;border-radius:9999px;background:#c23b22;border:3px solid #ffffff;box-shadow:0 3px 10px rgba(17,18,20,0.34);"></div>`,
      }),
    }).addTo(map);

    marker.on('dragend', () => {
      const p = marker.getLatLng();
      setCoords([p.lat, p.lng]);
      setGpsStatus('Pin adjusted.');
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      marker.setLatLng(e.latlng);
      setCoords([e.latlng.lat, e.latlng.lng]);
      setGpsStatus('Pin placed.');
    });

    mapInstanceRef.current = map;
    pinRef.current = marker;

    const timer = window.setTimeout(() => map.invalidateSize(), 120);
    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapInstanceRef.current = null;
      pinRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNewReportOpen, step, createdCase]);

  useEffect(() => {
    if (pinRef.current && mapInstanceRef.current) {
      pinRef.current.setLatLng(coords);
      mapInstanceRef.current.panTo(coords, { animate: true });
    }
  }, [coords]);

  const duplicates = useMemo(
    () =>
      findDuplicateCandidates(
        coords,
        category,
        state.reports,
        state.settings.duplicateRadiusMeters || 150
      ),
    [category, coords, state.reports, state.settings.duplicateRadiusMeters]
  );

  const handleLandmarkChange = (name: string) => {
    setLandmark(name);
    const lm = TEKKALI_LANDMARKS.find((l) => l.name === name);
    if (lm) {
      setCoords(lm.coords);
      setWard(lm.ward);
      setGpsStatus(`Moved pin to ${lm.name}.`);
    }
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS is not available here — drag the pin instead.');
      return;
    }
    setGpsStatus('Locating…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords([pos.coords.latitude, pos.coords.longitude]);
        setGpsStatus('Moved pin to your current location.');
        pushToast('Using your GPS location', 'success');
      },
      () => {
        setGpsStatus('Location denied — pick a landmark or drag the pin.');
        pushToast('Using manual pin instead', 'warn');
      },
      { timeout: 6000 }
    );
  };

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoPreview({
          fileName: file.name,
          caption: `${category} — ${landmark}`,
          takenAt: new Date().toISOString(),
          dataUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const goNext = () => {
    setError('');
    if (step === 1) {
      if (!landmark.trim()) {
        setError('Please enter a nearby place or landmark.');
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!title.trim()) {
        setError('Please enter a short title describing the issue.');
        return;
      }
      setStep(3);
    }
  };

  const handleAnalyzeIssue = async () => {
    if (aiBusy) return;
    setAiError('');
    setAiBusy(true);
    const res = await analyzeIssueDraft({
      title,
      description,
      landmark,
      ward,
      imageDataUrl: photoPreview?.dataUrl,
    });
    setAiBusy(false);
    if (!res.ok) {
      setAiError(res.message);
      return;
    }
    const sug = res.data;
    setAiSuggestion(sug);

    // Preserve original Telugu / mixed text when user entered it
    if (
      description.trim() &&
      !originalComplaint &&
      (sug.detectedLanguage === 'telugu' ||
        sug.detectedLanguage === 'telugu_romanized' ||
        sug.detectedLanguage === 'mixed')
    ) {
      setOriginalComplaint(description.trim());
    }

    // Only auto-populate EMPTY fields — never overwrite manual entries without approval
    if (!title.trim() && sug.title && !sug.needsMoreInfo) {
      setTitle(sug.title);
    }
    if (!description.trim() && sug.description && !sug.needsMoreInfo) {
      setDescription(sug.description);
    }
  };

  const applyAiSuggestion = (sug: AnalyzeIssueOutput) => {
    setDepartment(sug.department);
    setCategory(sug.category);
    setSeverity(sug.severity);
    if (sug.title) setTitle(sug.title);
    if (sug.description) {
      const preserved =
        originalComplaint && !sug.description.includes(originalComplaint)
          ? `${sug.description}\n\nOriginal complaint: ${originalComplaint}`
          : sug.description;
      setDescription(preserved);
    }
    pushToast('Applied AI suggestions — review or edit anytime', 'info');
  };

  const handleCheckDuplicatesAi = async () => {
    if (dupAiBusy || duplicates.length === 0) return;
    setDupAiError('');
    setDupAiBusy(true);
    const res = await checkSemanticDuplicates({
      draftTitle: title,
      draftDescription: description,
      draftCategory: category,
      landmark,
      imageDataUrl: photoPreview?.dataUrl,
      candidates: duplicates.slice(0, 5).map(({ report: d, distanceMeters }) => ({
        id: d.id,
        title: d.title,
        category: d.category,
        department: d.department,
        landmark: d.landmark,
        distanceMeters,
        description: d.description,
      })),
    });
    setDupAiBusy(false);
    if (!res.ok) {
      setDupAiError(res.message);
      return;
    }
    setDupAiResult(res.data);
  };

  const handleSubmit = async () => {
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const finalDescription = (() => {
        const base = description.trim() || `${category} reported near ${landmark}.`;
        if (originalComplaint && !base.includes(originalComplaint)) {
          return `${base}\n\nOriginal complaint: ${originalComplaint}`;
        }
        return base;
      })();
      const created = await createReport({
        title: title.trim(),
        description: finalDescription,
        department,
        category,
        severity,
        channel,
        ward,
        landmark: landmark.trim(),
        coordinates: coords,
        reportedBy: reportedBy.trim() || actorName || 'Citizen',
        reporterPhone: reporterPhone.trim() || undefined,
        evidencePhotos: photoPreview ? [photoPreview] : [],
        ownerKey: accountId,
      });
      setCreatedCase(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit your report. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const progressPct = createdCase ? 100 : step === 1 ? 33 : step === 2 ? 66 : 100;

  return (
    <Modal
      open={isNewReportOpen}
      onClose={closeNewReport}
      title={
        createdCase
          ? 'Report submitted'
          : step === 1
          ? 'Where is the issue?'
          : step === 2
          ? 'Describe the issue'
          : 'Review and submit'
      }
      maxWidthClass={createdCase ? 'max-w-md' : 'max-w-xl'}
    >
      {/* Clean progress indicator */}
      {!createdCase && (
        <div className="border-b border-[#efefe9] bg-[#fafafa] px-5 py-2.5">
          <div className="flex items-center justify-between text-[12px] font-medium text-[#6e737d]">
            <span className={step === 1 ? 'text-[#111214]' : ''}>1. Location</span>
            <span className={step === 2 ? 'text-[#111214]' : ''}>2. Details</span>
            <span className={step === 3 ? 'text-[#111214]' : ''}>3. Review</span>
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-[#e6e6e2]">
            <div
              className="h-full rounded-full bg-[#c23b22] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {createdCase ? (
        <div className="anim-pop space-y-4 p-6 text-[14px]">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#166534]" />
            <div>
              <div className="text-[16px] font-semibold text-[#111214]">
                Complaint {createdCase.id} received
              </div>
              <p className="mt-1 text-[13px] text-[#4e525a]">
                {createdCase.title} · {createdCase.landmark}
              </p>
              <div className="mt-2">
                <ReportStatusBadge status={createdCase.status} />
              </div>
            </div>
          </div>

          <p className="text-[13px] text-[#6e737d]">
            Municipal staff have been notified. You can follow progress and upload updates anytime.
          </p>

          <div className="flex flex-wrap justify-end gap-2 border-t border-[#e6e6e2] pt-4">
            <Button
              variant="secondary"
              onClick={() => {
                setSelectedReportId(createdCase.id);
                setActiveSection('reports');
                closeNewReport();
              }}
            >
              Track report
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setSelectedReportId(createdCase.id);
                focusMapOn(createdCase.coordinates, 17, createdCase.landmark);
                closeNewReport();
              }}
            >
              View on map
            </Button>
          </div>
        </div>
      ) : (
        <div className="max-h-[78dvh] overflow-y-auto px-5 py-4">
          {error && (
            <div className="mb-4 rounded-[8px] border border-[#f0c7c2] bg-[#fdf0ee] px-3.5 py-2.5 text-[13px] text-[#b42318]">
              {error}
            </div>
          )}

          {/* ────────── STEP 1: LOCATION ────────── */}
          {step === 1 && (
            <div className="anim-step space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] text-[#4e525a]">
                  Search a landmark, use your GPS, or drag the pin to the exact spot.
                </p>
                <Button variant="secondary" size="sm" onClick={handleUseCurrentLocation}>
                  <LocateFixed className="h-3.5 w-3.5" />
                  Use my location
                </Button>
              </div>

              <div
                ref={miniMapRef}
                className="h-56 w-full overflow-hidden rounded-[10px] border border-[#e6e6e2] bg-[#edece8]"
              />
              {gpsStatus && <p className="text-[12px] text-[#6e737d]">{gpsStatus}</p>}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[12px] font-medium text-[#4e525a]">
                    Place or landmark
                  </label>
                  <Input
                    list="tekkali-landmarks-list"
                    value={landmark}
                    onChange={(e) => handleLandmarkChange(e.target.value)}
                    placeholder="e.g. Old Market, Bus Station..."
                  />
                  <datalist id="tekkali-landmarks-list">
                    {TEKKALI_LANDMARKS.map((lm) => (
                      <option key={lm.name} value={lm.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#4e525a]">Ward</label>
                  <Select value={ward} onChange={(e) => setWard(e.target.value)}>
                    {TEKKALI_WARDS.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            </div>
          )}

          {/* ────────── STEP 2: DESCRIBE ────────── */}
          {step === 2 && (
            <div className="anim-step space-y-4">
              <div>
                <label className="mb-2 block text-[12px] font-medium text-[#4e525a]">
                  Choose a category
                </label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {QUICK_CATEGORIES.map((item) => {
                    const Icon = item.icon;
                    const active = category === item.category;
                    return (
                      <button
                        key={item.category}
                        type="button"
                        onClick={() => {
                          setDepartment(item.department);
                          setCategory(item.category);
                        }}
                        className={`flex min-h-[72px] flex-col items-start justify-between rounded-[10px] border p-2.5 text-left transition-all ${
                          active
                            ? 'border-[#111214] bg-[#111214] text-white'
                            : 'border-[#e6e6e2] bg-white text-[#111214] hover:border-[#d2d2cc] hover:bg-[#fafafa]'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        <span className="text-[12.5px] font-medium leading-tight">
                          {item.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#4e525a]">
                  Short title *
                </label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Garbage piled up near the bus stand entrance"
                />
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#4e525a]">
                  Description (optional)
                </label>
                <Textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Share any details that help workers find and fix it quickly..."
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[12px] font-medium text-[#4e525a]">
                  Photo (optional)
                </label>
                {photoPreview ? (
                  <div className="flex items-center gap-3 rounded-[10px] border border-[#e6e6e2] bg-[#fafafa] p-2.5">
                    <img
                      src={photoPreview.dataUrl}
                      alt="Upload preview"
                      className="h-14 w-20 rounded-[6px] border border-[#e6e6e2] object-cover"
                    />
                    <span className="min-w-0 flex-1 truncate text-[13px] text-[#111214]">
                      {photoPreview.fileName}
                    </span>
                    <Button variant="ghost" size="sm" onClick={() => setPhotoPreview(null)}>
                      <Trash2 className="h-4 w-4 text-[#b42318]" />
                      Remove
                    </Button>
                  </div>
                ) : (
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-dashed border-[#d2d2cc] bg-[#fafafa] px-4 py-4 text-[13px] text-[#4e525a] transition-colors hover:border-[#111214] hover:text-[#111214]">
                    <Camera className="h-4 w-4" />
                    <span>Upload a photo (JPEG or PNG)</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoSelect}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {/* Optional Gemini Assist (English, Telugu, Romanized Telugu, Mixed + Photo) */}
              <div className="space-y-2 border-t border-[#efefe9] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleAnalyzeIssue}
                    disabled={aiBusy}
                  >
                    {aiBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-[#c23b22]" />
                    )}
                    <span>{aiBusy ? 'Analyzing…' : 'Analyze issue'}</span>
                  </Button>
                  <span className="text-[11.5px] text-[#6e737d]">
                    Optional · understands English, Telugu, or mixed text
                  </span>
                </div>

                {aiError && (
                  <p role="alert" className="rounded-[6px] border border-[#f0c6be] bg-[#fdf1ee] px-3 py-2 text-[12px] text-[#b42318]">
                    {aiError}
                  </p>
                )}

                {aiSuggestion && (
                  <div className="space-y-2 rounded-[8px] border border-[#e6e6e2] bg-[#fafafa] p-3 text-[12.5px]">
                    {aiSuggestion.needsMoreInfo ||
                    aiSuggestion.imageQuality === 'unclear' ||
                    aiSuggestion.imageQuality === 'unrelated' ? (
                      <div className="space-y-1">
                        <div className="font-medium text-[#9a5204]">More information needed</div>
                        <p className="text-[#4e525a]">
                          {aiSuggestion.missingInfoHint ||
                            'The photo or text is unclear. Add a clear view of the civic issue or briefly describe what is wrong.'}
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-[#111214]">
                            Suggestion: {DEPT_LABELS[aiSuggestion.department]} · {aiSuggestion.category}
                          </span>
                          <span className="capitalize text-[#6e737d]">
                            {aiSuggestion.severity} urgency
                          </span>
                        </div>
                        {aiSuggestion.title && (
                          <div className="text-[#111214]">
                            <span className="text-[#6e737d]">Title: </span>
                            {aiSuggestion.title}
                          </div>
                        )}
                        {aiSuggestion.publicImpact && (
                          <div className="text-[#4e525a]">
                            <span className="text-[#6e737d]">Impact: </span>
                            {aiSuggestion.publicImpact}
                          </div>
                        )}
                        {aiSuggestion.explanation && (
                          <p className="text-[12px] text-[#6e737d]">{aiSuggestion.explanation}</p>
                        )}
                        {originalComplaint && (
                          <p className="text-[11.5px] text-[#6e737d]">
                            Original complaint preserved: “{originalComplaint}”
                          </p>
                        )}
                        <div className="flex justify-end pt-1">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => applyAiSuggestion(aiSuggestion)}
                          >
                            Apply suggestion
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ────────── STEP 3: REVIEW & SUBMIT ────────── */}
          {step === 3 && (
            <div className="anim-step space-y-4">
              {duplicates.length > 0 && (
                <div className="space-y-2.5 rounded-[10px] border border-[#ebd2aa] bg-[#fdf4e7] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-[#111214]">
                      <AlertTriangle className="h-4 w-4 text-[#9a4a06]" />
                      Similar report already open nearby
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={dupAiBusy}
                      onClick={handleCheckDuplicatesAi}
                    >
                      {dupAiBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5 text-[#c23b22]" />
                      )}
                      <span>{dupAiBusy ? 'Comparing…' : 'Compare with AI'}</span>
                    </Button>
                  </div>
                  <p className="text-[12.5px] text-[#4e525a]">
                    Supporting it avoids duplicate visits — or submit below if this is different.
                  </p>
                  {dupAiError && (
                    <p role="alert" className="text-[12px] text-[#b42318]">
                      {dupAiError}
                    </p>
                  )}
                  {dupAiResult?.summary && (
                    <p className="text-[12px] text-[#4e525a]">{dupAiResult.summary}</p>
                  )}
                  <div className="divide-y divide-[#ebd2aa]/70 overflow-hidden rounded-[8px] border border-[#ebd2aa] bg-white">
                    {duplicates.slice(0, 2).map(({ report: dup, distanceMeters }) => {
                      const aiMatch = dupAiResult?.matches.find((m) => m.reportId === dup.id);
                      return (
                        <div
                          key={dup.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-[12px] text-[#6e737d] tabular-nums">
                              {dup.id} · {formatDistance(distanceMeters)} away
                              {aiMatch && (
                                <span className="ml-1.5 font-medium text-[#9a5204]">
                                  · {aiMatch.likelihood} match
                                </span>
                              )}
                            </div>
                            <div className="truncate text-[13px] font-medium text-[#111214]">
                              {dup.title}
                            </div>
                            {aiMatch && (
                              <div className="mt-0.5 text-[11.5px] text-[#4e525a]">
                                {aiMatch.reason}
                              </div>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setSelectedReportId(dup.id);
                                focusMapOn(dup.coordinates, 17, dup.landmark);
                                closeNewReport();
                              }}
                            >
                              View
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={async () => {
                                await upvoteReport(dup.id);
                                setSelectedReportId(dup.id);
                                focusMapOn(dup.coordinates, 17, dup.landmark);
                                closeNewReport();
                              }}
                            >
                              <ThumbsUp className="h-3.5 w-3.5" />
                              Support
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Summary with inline Edit actions */}
              <div className="divide-y divide-[#efefe9] rounded-[10px] border border-[#e6e6e2] bg-[#fafafa]">
                <div className="flex items-start justify-between gap-3 px-4 py-3">
                  <div>
                    <div className="text-[11.5px] font-medium text-[#6e737d]">Location</div>
                    <div className="mt-0.5 text-[14px] font-medium text-[#111214]">{landmark}</div>
                    <div className="text-[12px] text-[#6e737d]">{ward}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="text-[12.5px] font-medium text-[#c23b22] hover:underline"
                  >
                    Edit
                  </button>
                </div>

                <div className="flex items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-[#6e737d]">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: DEPT_COLORS[department] }}
                      />
                      <span>
                        {DEPT_LABELS[department]} · {category}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[14px] font-medium text-[#111214]">{title}</div>
                    {description && (
                      <p className="mt-0.5 text-[13px] text-[#4e525a]">{description}</p>
                    )}
                    {photoPreview && (
                      <img
                        src={photoPreview.dataUrl}
                        alt="Attached evidence"
                        className="mt-2 h-16 w-24 rounded-[6px] border border-[#e6e6e2] object-cover"
                      />
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="shrink-0 text-[12.5px] font-medium text-[#c23b22] hover:underline"
                  >
                    Edit
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#4e525a]">
                    Urgency
                  </label>
                  <Select value={severity} onChange={(e) => setSeverity(e.target.value as Severity)}>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical (safety hazard)</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#4e525a]">
                    Phone (optional)
                  </label>
                  <Input
                    value={reporterPhone}
                    onChange={(e) => setReporterPhone(e.target.value)}
                    placeholder="For follow-up if needed"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="mt-5 flex items-center justify-between gap-2 border-t border-[#e6e6e2] pt-4">
            {step > 1 ? (
              <Button variant="ghost" onClick={() => setStep((s) => (s === 3 ? 2 : 1))}>
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>
            ) : (
              <Button variant="ghost" onClick={closeNewReport}>
                Cancel
              </Button>
            )}

            {step < 3 ? (
              <Button variant="primary" size="md" onClick={goNext}>
                Continue
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button
                variant="primary"
                size="md"
                disabled={submitting}
                onClick={handleSubmit}
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {submitting ? 'Submitting…' : 'Submit report'}
              </Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
};
