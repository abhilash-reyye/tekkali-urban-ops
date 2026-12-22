import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Languages,
  Loader2,
  LocateFixed,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { assistFieldWorker } from '../../lib/ai';
import { WorkerAssistMode } from '../../lib/aiValidation';
import { useOps } from '../../context/OpsContext';
import {
  INSPECTION_RESULT_LABELS,
  InspectionResult,
} from '../../types/domain';
import { formatDateTime } from '../../lib/format';
import { classifyInspectionLocation } from '../../lib/geo';
import { DeptBadge, OverdueClassBadge } from '../layout/StatusPill';
import { Button, Checkbox, Modal, Select, Textarea } from '../ui';

export const FieldInspectionModal: React.FC = () => {
  const {
    state,
    activeInspectLocationId,
    setActiveInspectLocationId,
    completeFieldInspection,
    setSelectedReportId,
    setActiveSection,
    focusMapOn,
  } = useOps();

  const loc = activeInspectLocationId
    ? state.inspectionLocations.find((l) => l.id === activeInspectLocationId) || null
    : null;

  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<InspectionResult>('satisfactory');
  const [notes, setNotes] = useState('');
  const [locationConfirmed, setLocationConfirmed] = useState(false);
  const [photo, setPhoto] = useState<{ fileName: string; dataUrl: string } | null>(null);
  const [gpsMsg, setGpsMsg] = useState('');
  const [aiBusyMode, setAiBusyMode] = useState<WorkerAssistMode | null>(null);
  const [aiError, setAiError] = useState('');
  const [aiChecklist, setAiChecklist] = useState<string[]>([]);
  const [teluguText, setTeluguText] = useState('');
  const [aiSummary, setAiSummary] = useState('');
  const [completionInfo, setCompletionInfo] = useState<{
    locId: string;
    result: InspectionResult;
    createdReportId?: string;
    timestamp: string;
  } | null>(null);

  useEffect(() => {
    if (!activeInspectLocationId) return;
    setResult('satisfactory');
    setNotes('');
    setLocationConfirmed(false);
    setPhoto(null);
    setGpsMsg('');
    setAiBusyMode(null);
    setAiError('');
    setAiChecklist([]);
    setTeluguText('');
    setAiSummary('');
    setCompletionInfo(null);
  }, [activeInspectLocationId]);

  if (!loc) return null;

  const overdue = classifyInspectionLocation(loc);
  const triggersReport =
    result === 'issue_found' ||
    result === 'blocked' ||
    result === 'encroachment_suspected';

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhoto({ fileName: file.name, dataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleConfirmGps = () => {
    if (!navigator.geolocation) {
      setLocationConfirmed(true);
      setGpsMsg('GPS unavailable — confirmed manually.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      () => {
        setLocationConfirmed(true);
        setGpsMsg('Current location confirmed.');
      },
      () => {
        setLocationConfirmed(true);
        setGpsMsg('Location permission denied — confirmed manually.');
      },
      { timeout: 4000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const pendingIns = state.inspections.find(
      (ins) => ins.locationId === loc.id && ins.status !== 'completed'
    );
    if (saving) return;
    setSaving(true);
    const out = await completeFieldInspection({
      locationId: loc.id,
      inspectionId: pendingIns?.id,
      result,
      notes,
      evidencePhoto: photo || undefined,
      locationConfirmed,
    });
    setSaving(false);
    if (!out) return;
    setCompletionInfo({
      locId: loc.id,
      result,
      createdReportId: out.createdReportId,
      timestamp: new Date().toISOString(),
    });
  };

  return (
    <Modal
      open={Boolean(loc)}
      onClose={() => setActiveInspectLocationId(null)}
      title={`Inspect · ${loc.name}`}
      maxWidthClass="max-w-lg"
    >
      {completionInfo ? (
        <div className="space-y-4 p-5 text-[13px]">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <div>
              <div className="font-semibold text-text">Inspection saved</div>
              <p className="mt-0.5 text-[12px] text-text-muted">
                Recorded {formatDateTime(completionInfo.timestamp)} · Overdue flag cleared
              </p>
            </div>
          </div>

          {completionInfo.createdReportId && (
            <div className="rounded-[4px] border border-[#e6c1c1] bg-[#fbf0f0] px-3 py-2.5 text-[12px] text-danger">
              Linked report <strong>{completionInfo.createdReportId}</strong> was automatically
              created and added to the Operations Map.
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-border pt-3.5">
            {completionInfo.createdReportId && (
              <Button
                variant="secondary"
                onClick={() => {
                  setSelectedReportId(completionInfo.createdReportId!);
                  setActiveInspectLocationId(null);
                  focusMapOn(loc.coordinates, 17, loc.name);
                }}
              >
                View report on map
              </Button>
            )}
            <Button
              variant="primary"
              onClick={() => {
                setActiveInspectLocationId(null);
                setActiveSection('inspections');
              }}
            >
              Done
            </Button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="max-h-[82vh] space-y-4 overflow-y-auto px-5 py-4 text-[13px]"
        >
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-text-muted">
            <DeptBadge department={loc.department} compact />
            <OverdueClassBadge classification={overdue.classification} />
            <span>
              {loc.id} · {loc.ward}
            </span>
          </div>

          {loc.officerInstructions && (
            <div className="space-y-2 rounded-[4px] border border-border bg-surface-muted px-3 py-2 text-[12px] text-text-secondary">
              <p>
                <strong className="text-text">Instructions:</strong> {loc.officerInstructions}
              </p>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={aiBusyMode !== null}
                  onClick={async () => {
                    setAiError('');
                    setAiBusyMode('translate_te');
                    const res = await assistFieldWorker({
                      mode: 'translate_te',
                      department: loc.department,
                      category: loc.category,
                      locationName: loc.name,
                      instructions: loc.officerInstructions || '',
                    });
                    setAiBusyMode(null);
                    if (!res.ok) setAiError(res.message);
                    else {
                      if (res.data.translatedText) setTeluguText(res.data.translatedText);
                      if (res.data.summary) setAiSummary(res.data.summary);
                    }
                  }}
                >
                  {aiBusyMode === 'translate_te' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Languages className="h-3.5 w-3.5" />
                  )}
                  Translate to Telugu
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={aiBusyMode !== null}
                  onClick={async () => {
                    setAiError('');
                    setAiBusyMode('checklist');
                    const res = await assistFieldWorker({
                      mode: 'checklist',
                      department: loc.department,
                      category: loc.category,
                      locationName: loc.name,
                      instructions: loc.officerInstructions || '',
                    });
                    setAiBusyMode(null);
                    if (!res.ok) setAiError(res.message);
                    else setAiChecklist(res.data.checklist);
                  }}
                >
                  {aiBusyMode === 'checklist' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-[#c23b22]" />
                  )}
                  Generate checklist
                </Button>
              </div>
              {aiSummary && <p className="text-[12px] text-text">{aiSummary}</p>}
              {teluguText && (
                <p className="rounded-[4px] border border-border bg-white px-2.5 py-1.5 text-[12.5px] text-text">
                  <span className="text-[11px] font-medium text-text-muted">Telugu: </span>
                  {teluguText}
                </p>
              )}
              {aiChecklist.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-4 text-text">
                  {aiChecklist.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {aiError && (
            <p role="alert" className="rounded-[4px] border border-[#f0c6be] bg-[#fdf1ee] px-3 py-2 text-[12px] text-danger">
              {aiError}
            </p>
          )}

          <div>
            <label className="mb-1 block text-[12px] font-medium text-text-secondary">
              Result
            </label>
            <Select
              value={result}
              onChange={(e) => setResult(e.target.value as InspectionResult)}
            >
              {(Object.keys(INSPECTION_RESULT_LABELS) as InspectionResult[]).map((k) => (
                <option key={k} value={k}>
                  {INSPECTION_RESULT_LABELS[k]}
                </option>
              ))}
            </Select>
          </div>

          {triggersReport && (
            <div className="flex items-start gap-2 rounded-[4px] border border-[#e6cfa3] bg-[#fcf5e8] px-3 py-2 text-[12px] text-warning">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                This will automatically create a linked incident report on the map and Reports list.
              </span>
            </div>
          )}

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="block text-[12px] font-medium text-text-secondary">
                Notes
              </label>
              <Button
                variant="ghost"
                size="sm"
                disabled={aiBusyMode !== null || !notes.trim()}
                onClick={async () => {
                  setAiError('');
                  setAiBusyMode('polish_note');
                  const res = await assistFieldWorker({
                    mode: 'polish_note',
                    department: loc.department,
                    category: loc.category,
                    locationName: loc.name,
                    instructions: loc.officerInstructions || '',
                    draftNote: notes,
                  });
                  setAiBusyMode(null);
                  if (!res.ok) setAiError(res.message);
                  else if (res.data.polishedNote) setNotes(res.data.polishedNote);
                }}
              >
                {aiBusyMode === 'polish_note' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-[#c23b22]" />
                )}
                Polish note
              </Button>
            </div>
            <Textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Record condition, blockage, safety hazard, or follow-up needed..."
            />
          </div>

          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-text-secondary">
              Photo (optional)
            </label>
            {photo ? (
              <div className="flex items-center gap-3 rounded-[4px] border border-border bg-surface-muted p-2">
                <img
                  src={photo.dataUrl}
                  alt="Inspection preview"
                  className="h-14 w-20 rounded-[4px] border border-border object-cover"
                />
                <span className="min-w-0 flex-1 truncate text-[12px] text-text">
                  {photo.fileName}
                </span>
                <Button variant="ghost" size="sm" onClick={() => setPhoto(null)}>
                  <Trash2 className="h-3.5 w-3.5 text-danger" />
                  Remove
                </Button>
              </div>
            ) : (
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-[4px] border border-dashed border-border-strong bg-surface-muted px-3 py-3 text-[12px] text-text-secondary hover:border-primary hover:text-primary">
                <Camera className="h-4 w-4" />
                <span>Add site photo</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3.5">
            <Checkbox
              checked={locationConfirmed}
              onChange={setLocationConfirmed}
              label={<span className="text-[12px] text-text">Confirm I’m at this location</span>}
            />
            <Button variant="secondary" size="sm" onClick={handleConfirmGps}>
              <LocateFixed className="h-3.5 w-3.5" />
              Verify GPS
            </Button>
          </div>
          {gpsMsg && <p className="text-[11px] text-text-muted">{gpsMsg}</p>}

          <div className="flex justify-end gap-2 border-t border-border pt-3.5">
            <Button variant="ghost" onClick={() => setActiveInspectLocationId(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving} variant="primary" size="md">
              Save inspection
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
};
