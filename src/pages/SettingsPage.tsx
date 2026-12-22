import React, { useRef, useState } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import { useOps } from '../context/OpsContext';
import { getSupabaseConfigStatus, SUPABASE_TABLE_MAP } from '../lib/supabase';
import { LayerVisibility } from '../types/domain';
import { Button, Checkbox, Input, Select, Switch } from '../components/ui';

const SettingRow: React.FC<{
  label: string;
  description?: string;
  control: React.ReactNode;
}> = ({ label, description, control }) => (
  <div className="flex flex-wrap items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
    <div className="min-w-[200px] flex-1">
      <div className="text-[13px] font-medium text-text">{label}</div>
      {description && <p className="mt-0.5 text-[12px] text-text-muted">{description}</p>}
    </div>
    <div className="shrink-0">{control}</div>
  </div>
);

export const SettingsPage: React.FC = () => {
  const {
    state,
    updateSettings,
    resetDemoData,
    exportStateJson,
    importStateJson,
    pushToast,
  } = useOps();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [importError, setImportError] = useState('');
  const supabaseStatus = getSupabaseConfigStatus();

  const handleDownloadJson = () => {
    const raw = exportStateJson();
    const blob = new Blob([raw], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tekkali-ops-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    pushToast('Downloaded backup file', 'success');
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        importStateJson(String(reader.result));
        setImportError('');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Invalid JSON format.';
        setImportError(`Import failed: ${msg}`);
        pushToast('Failed to import backup file.', 'warn');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const toggleDefaultLayer = (key: keyof LayerVisibility) => {
    updateSettings({
      defaultLayers: {
        ...state.settings.defaultLayers,
        [key]: !state.settings.defaultLayers[key],
      },
    });
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-bg">
      <div className="border-b border-border bg-surface px-4 py-3.5 sm:px-5">
        <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-text">Settings</h2>
        <p className="mt-0.5 text-[12px] text-text-muted">
          Map defaults, accessibility, detection thresholds, and local backup.
        </p>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-5">
        <div className="mx-auto max-w-3xl space-y-5">
          {/* Map & Detection Preferences */}
          <section className="rounded-[6px] border border-border bg-surface px-5 py-4">
            <h3 className="mb-3 text-[14px] font-semibold text-text">Map &amp; detection</h3>
            <div className="divide-y divide-border">
              <SettingRow
                label="Default basemap"
                description="Choose standard OpenStreetMap or a lighter street layer."
                control={
                  <Select
                    value={state.settings.baseLayer}
                    onChange={(e) =>
                      updateSettings({ baseLayer: e.target.value as 'osm' | 'carto_light' })
                    }
                    className="w-52"
                  >
                    <option value="osm">OpenStreetMap Standard</option>
                    <option value="carto_light">Light Minimal</option>
                  </Select>
                }
              />

              <SettingRow
                label="Duplicate check radius"
                description="Warn citizens about matching reports within this distance."
                control={
                  <div className="flex items-center gap-2 text-[12px] tabular-nums text-text">
                    <input
                      type="range"
                      min={50}
                      max={300}
                      step={25}
                      value={state.settings.duplicateRadiusMeters}
                      onChange={(e) =>
                        updateSettings({ duplicateRadiusMeters: Number(e.target.value) })
                      }
                      className="w-32 accent-[#111214]"
                    />
                    <span className="w-12 text-right">{state.settings.duplicateRadiusMeters} m</span>
                  </div>
                }
              />

              <SettingRow
                label="Nearby issues radius"
                description="Used to surface related cases in the inspector."
                control={
                  <div className="flex items-center gap-2 text-[12px] tabular-nums text-text">
                    <input
                      type="range"
                      min={100}
                      max={750}
                      step={50}
                      value={state.settings.nearbyIssueRadiusMeters}
                      onChange={(e) =>
                        updateSettings({ nearbyIssueRadiusMeters: Number(e.target.value) })
                      }
                      className="w-32 accent-[#111214]"
                    />
                    <span className="w-12 text-right">
                      {state.settings.nearbyIssueRadiusMeters} m
                    </span>
                  </div>
                }
              />

              <SettingRow
                label="Cross-department overlap radius"
                description="Group active incidents from 2+ departments within this distance."
                control={
                  <div className="flex items-center gap-2 text-[12px] tabular-nums text-text">
                    <input
                      type="range"
                      min={50}
                      max={300}
                      step={10}
                      value={state.settings.overlapRadiusMeters}
                      onChange={(e) =>
                        updateSettings({ overlapRadiusMeters: Number(e.target.value) })
                      }
                      className="w-32 accent-[#111214]"
                    />
                    <span className="w-12 text-right">{state.settings.overlapRadiusMeters} m</span>
                  </div>
                }
              />

              <SettingRow
                label="Recurring hotspot threshold"
                description="Minimum same-category reports within 100 m to flag a hotspot."
                control={
                  <Select
                    value={state.settings.recurringHotspotThreshold}
                    onChange={(e) =>
                      updateSettings({ recurringHotspotThreshold: Number(e.target.value) })
                    }
                    className="w-36"
                  >
                    <option value={2}>2+ reports</option>
                    <option value={3}>3+ reports</option>
                    <option value={4}>4+ reports</option>
                    <option value={5}>5+ reports</option>
                  </Select>
                }
              />

              <SettingRow
                label="Overdue threshold (days)"
                description="Days after due date before an inspection is flagged overdue."
                control={
                  <Input
                    type="number"
                    min={1}
                    max={30}
                    value={state.settings.overdueThresholdDays}
                    onChange={(e) =>
                      updateSettings({
                        overdueThresholdDays: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-24 text-right tabular-nums"
                  />
                }
              />

            </div>

            <div className="mt-4 border-t border-border pt-4">
              <div className="mb-2.5 text-[13px] font-medium text-text">
                Layers visible on startup
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-[12px] text-text-secondary">
                {(
                  [
                    ['sanitation', 'Garbage accumulation'],
                    ['drainage', 'Blocked drains'],
                    ['traffic', 'Traffic problems'],
                    ['landParcels', 'Government land boundaries'],
                    ['overdueInspections', 'Overdue inspections'],
                    ['revenue', 'Revenue incident pins'],
                    ['recurringHotspots', 'Recurring hotspots'],
                    ['overlaps', 'Overlap zones'],
                    ['roadSegments', 'Road network'],
                    ['drainLines', 'Drain lines'],
                  ] as [keyof LayerVisibility, string][]
                ).map(([key, label]) => (
                  <Checkbox
                    key={key}
                    checked={state.settings.defaultLayers[key]}
                    onChange={() => toggleDefaultLayer(key)}
                    label={<span>{label}</span>}
                  />
                ))}
              </div>
            </div>
          </section>

          {/* Accessibility & Demo Controls */}
          <section className="rounded-[6px] border border-border bg-surface px-5 py-4">
            <h3 className="mb-3 text-[14px] font-semibold text-text">Accessibility &amp; weather</h3>
            <div className="divide-y divide-border">
              <SettingRow
                label="Larger text in Citizen view"
                description="Increases font size for easier reading."
                control={
                  <Switch
                    checked={state.settings.seniorMode}
                    onChange={(v) => updateSettings({ seniorMode: v })}
                    label="Toggle larger text size"
                  />
                }
              />
              <SettingRow
                label="Heavy rain priority boost"
                description="Temporarily boosts blocked drains and waterlogging cases by up to 15 points."
                control={
                  <Switch
                    checked={state.settings.heavyRainExpected}
                    onChange={(v) =>
                      updateSettings({
                        heavyRainExpected: v,
                        weatherSourceLabel: 'Manual demonstration toggle',
                      })
                    }
                    label="Toggle heavy rain priority boost"
                  />
                }
              />
              <SettingRow
                label="Mark sample data in interface"
                description="Keep demonstration dataset clearly labelled during evaluation."
                control={
                  <Switch
                    checked={state.settings.showSampleBadge}
                    onChange={(v) => updateSettings({ showSampleBadge: v })}
                    label="Toggle sample data indicator"
                  />
                }
              />
            </div>
          </section>

          {/* Backup & Reset */}
          <section className="rounded-[6px] border border-border bg-surface px-5 py-4">
            <h3 className="mb-1 text-[14px] font-semibold text-text">Data &amp; backup</h3>
            <p className="mb-4 text-[12px] text-text-muted">
              Export the current records as JSON. Import and reset affect the local demo only.
            </p>
            {importError && (
              <div className="mb-3 rounded-[4px] border border-[#e6c1c1] bg-[#fbf0f0] px-3 py-2 text-[12px] text-danger">
                {importError}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" onClick={handleDownloadJson}>
                <Download className="h-4 w-4" />
                Export JSON
              </Button>
              <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
                <Upload className="h-4 w-4" />
                Import demo JSON
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                onChange={handleImportFile}
                className="hidden"
              />
              {!confirmReset ? (
                <Button variant="danger" onClick={() => setConfirmReset(true)}>
                  <RotateCcw className="h-4 w-4" />
                  Reset demo data
                </Button>
              ) : (
                <div className="flex items-center gap-2">
                  <Button
                    variant="danger"
                    onClick={() => {
                      resetDemoData();
                      setConfirmReset(false);
                    }}
                  >
                    Confirm reset
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirmReset(false)}>
                    Cancel
                  </Button>
                </div>
              )}
            </div>
          </section>

          {/* Advanced Technical Details hidden cleanly by default */}
          <details className="rounded-[6px] border border-border bg-surface">
            <summary className="cursor-pointer select-none px-5 py-3 text-[13px] font-medium text-text-secondary hover:text-text">
              Advanced: Connected backend ({supabaseStatus.configured ? 'Supabase configured' : 'Local storage'})
            </summary>
            <div className="space-y-3 border-t border-border px-5 py-4 text-[12px] text-text-secondary">
              <p>
                Set <code className="rounded bg-surface-muted px-1 text-text">VITE_SUPABASE_URL</code>{' '}
                and{' '}
                <code className="rounded bg-surface-muted px-1 text-text">VITE_SUPABASE_ANON_KEY</code>{' '}
                in your environment to enable live Supabase auth, storage, and database sync.
                Schema migrations live in <code className="text-text">supabase/</code>.
              </p>
              <div className="divide-y divide-border/70 border-t border-border pt-1">
                {Object.entries(SUPABASE_TABLE_MAP).map(([k, v]) => (
                  <div key={k} className="flex flex-wrap justify-between gap-x-2 py-1.5 text-[11px]">
                    <span className="text-text-muted">{k}</span>
                    <span className="font-medium text-text">{v}</span>
                  </div>
                ))}
              </div>
              <div className="border-t border-border pt-2.5 text-[11px] text-text-muted">
                Integrated Urban Management &amp; Geospatial Monitoring · Tekkali, AP 532201 · Team
                Hack Nova (AITAM)
              </div>
            </div>
          </details>
        </div>
      </div>
    </div>
  );
};
