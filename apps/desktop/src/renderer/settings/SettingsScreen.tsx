// Settings page (DL-102): Defaults (default video and image model, DL-102 (1)), Storage (films folder, free space, Reveal data folder) and Setup (Run setup again). Sections are `k-section`
// blocks holding `k-setup`-style rows (setup-spec.html "Check row states"); the page head is the Providers/Skills one (A-97).
import { useEffect, useState } from 'react';
import type { CatalogModelsResult } from '@kine/schema';
import { getKine } from '../kine';
import { messageOf } from '../home/ProjectList';
import { Mono } from '../onboarding/SetupRow';
import { formatBytes } from '../onboarding/storage-check';
import { DestinationShell, PageHead } from '../providers/DestinationShell';
import { reopenSetup, useKine } from '../store';

export interface DriveInfo {
  path: string;
  freeBytes: number;
}

export interface ModelOption {
  id: string;
  name: string;
}

/** The usable models of one kind: not switched off (PV2), with a valid key (the catalog's availability). */
export function usableModels(r: CatalogModelsResult, modality: 'video' | 'image'): ModelOption[] {
  const usable = new Set(r.availability.filter((a) => a.available).map((a) => a.modelId));
  return r.models.filter((m) => m.modality === modality && usable.has(m.id)).map((m) => ({ id: m.id, name: m.displayName }));
}

export interface SettingsViewProps {
  /** Usable models for the two Defaults selects. */
  videoModels?: ModelOption[];
  imageModels?: ModelOption[];
  /** `settings.defaults`: the stored model ids. */
  videoModel?: string | null;
  imageModel?: string | null;
  onDefault?(key: 'videoModel' | 'imageModel', id: string | null): void;
  drive: DriveInfo | null;
  error?: string | null;
  onReveal?(): void;
  onRunSetup?(): void;
}

function DefaultSelect({ id, label, options, value, onChange }: { id: string; label: string; options: ModelOption[]; value: string | null; onChange?(v: string | null): void }) {
  const shown = value !== null && options.some((o) => o.id === value) ? value : '';
  return (
    <div className="k-setup__row">
      <div className="k-setup__main">
        <label className="k-setup__title" htmlFor={id}>
          {label}
        </label>
      </div>
      <select id={id} className="k-sel" value={shown} onChange={(e) => onChange?.(e.target.value === '' ? null : e.target.value)}>
        <option value="">None</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </div>
  );
}

export function SettingsView({ drive, error = null, onReveal, onRunSetup, videoModels = [], imageModels = [], videoModel = null, imageModel = null, onDefault }: SettingsViewProps) {
  return (
    <>
      <PageHead title="Settings" text="Default models, where Kine keeps your films, and the first-run setup." />
      {error !== null ? <div role="alert" className="body" style={{ color: 'var(--danger)', marginBottom: 12 }}>{error}</div> : null}
      <section className="k-section" data-settings-section="defaults">
        <div className="k-setup">
          <DefaultSelect id="settings-default-video" label="Default video model" options={videoModels} value={videoModel} onChange={(v) => onDefault?.('videoModel', v)} />
          <DefaultSelect id="settings-default-image" label="Default image model" options={imageModels} value={imageModel} onChange={(v) => onDefault?.('imageModel', v)} />
        </div>
      </section>
      <section className="k-section" data-settings-section="storage">
        <div className="k-setup">
          <div className="k-setup__row">
            <div className="k-setup__main">
              <div className="k-setup__title">Storage</div>
              <div className="k-setup__sub" data-settings-storage>
                {drive !== null ? (
                  <>
                    <Mono>{drive.path}</Mono>
                    {` · ${formatBytes(drive.freeBytes)} free on this drive`}
                  </>
                ) : null}
              </div>
            </div>
            <button type="button" className="k-btn k-btn--secondary k-btn--sm" data-action="reveal-data-folder" onClick={onReveal}>
              Reveal data folder
            </button>
          </div>
        </div>
      </section>
      <section className="k-section" data-settings-section="setup">
        <div className="k-setup">
          <div className="k-setup__row">
            <div className="k-setup__main">
              <div className="k-setup__title">Setup</div>
              <div className="k-setup__sub">Check Claude Code and your providers again.</div>
            </div>
            <button type="button" className="k-btn k-btn--secondary k-btn--sm" data-action="run-setup" onClick={onRunSetup}>
              Run setup again
            </button>
          </div>
        </div>
      </section>
    </>
  );
}

export default function SettingsScreen() {
  const [drive, setDrive] = useState<DriveInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<CatalogModelsResult | null>(null);
  const defaults = useKine((s) => s.app.settings?.defaults);
  useEffect(() => {
    let alive = true;
    getKine()
      .query('catalog.models', {}, 'app')
      .then((r) => alive && setCatalog(r))
      .catch(() => undefined);
    getKine()
      .query('storage.freeSpace', {})
      .then((r) => alive && setDrive(r))
      .catch((e: unknown) => alive && setError(messageOf(e)));
    return () => {
      alive = false;
    };
  }, []);
  return (
    <DestinationShell destination="settings">
      <SettingsView
        drive={drive}
        error={error}
        videoModels={catalog === null ? [] : usableModels(catalog, 'video')}
        imageModels={catalog === null ? [] : usableModels(catalog, 'image')}
        videoModel={defaults?.videoModel ?? null}
        imageModel={defaults?.imageModel ?? null}
        onDefault={(key, id) => {
          setError(null);
          getKine().command('settings.update', { patch: { defaults: { [key]: id } } }).catch((e: unknown) => setError(messageOf(e)));
        }}
        onReveal={() => {
          setError(null);
          getKine().command('app.revealDataFolder', {}).catch((e: unknown) => setError(messageOf(e)));
        }}
        onRunSetup={() => reopenSetup()}
      />
    </DestinationShell>
  );
}
