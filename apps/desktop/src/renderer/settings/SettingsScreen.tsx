// Settings page (DL-102): Defaults (default video and image model, DL-102 (1)), Storage (films folder, free space, Reveal data folder), Setup (Run setup again) and About (V15-T01). Sections are `k-section`
// blocks holding `k-setup`-style rows (setup-spec.html "Check row states"); the page head is the Providers/Skills one (A-97).
import { useEffect, useState } from 'react';
import type { CatalogModelsResult, StorageUsageResult } from '@kine/schema';
import { getKine } from '../kine';
import { messageOf } from '../home/ProjectList';
import { Mono } from '../onboarding/SetupRow';
import { formatBytes } from '../onboarding/storage-check';
import { DestinationShell, PageHead } from '../providers/DestinationShell';
import { reopenSetup, useKine } from '../store';
import { AboutSection } from './AboutSection';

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

/** A cleanup the user has not confirmed yet: what it would do and the bytes it frees (10 §11, dry run). */
export interface PendingCleanup {
  kind: 'takes' | 'proxies';
  count: number;
  bytes: number;
}

const CATEGORY_LABELS: Array<[keyof StorageUsageResult['categories'], string]> = [
  ['originals', 'Originals'],
  ['imports', 'Imports'],
  ['proxies', 'Proxies'],
  ['posters', 'Posters and frames'],
  ['exports', 'Exports'],
  ['tmp', 'Temporary files'],
  ['backups', 'Backups'],
];

export function cleanupQuestion(c: PendingCleanup): string {
  const n = `${c.count} ${c.kind === 'takes' ? (c.count === 1 ? 'take' : 'takes') : c.count === 1 ? 'proxy' : 'proxies'}`;
  return c.kind === 'takes' ? `Move ${n} (${formatBytes(c.bytes)}) to the trash?` : `Delete ${n} (${formatBytes(c.bytes)})? They are rebuilt when needed.`;
}

export interface SettingsViewProps {
  /** V14-T09: `settings['llm.concurrency']`, 1 to 4. */
  llmConcurrency?: number;
  onLlmConcurrency?(n: number): void;
  /** `storage.usage` of the film the tools act on; null when none is open. */
  usage?: StorageUsageResult | null;
  pending?: PendingCleanup | null;
  onDeleteTakes?(): void;
  onPurgeProxies?(): void;
  onConfirmCleanup?(): void;
  onCancelCleanup?(): void;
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
  /** `app.snapshot.appVersion` for the About section. */
  appVersion?: string | null;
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

export function SettingsView({ usage = null, pending = null, onDeleteTakes, onPurgeProxies, onConfirmCleanup, onCancelCleanup, drive, error = null, onReveal, onRunSetup, videoModels = [], imageModels = [], videoModel = null, imageModel = null, onDefault, appVersion = null, llmConcurrency = 2, onLlmConcurrency }: SettingsViewProps) {
  return (
    <>
      <PageHead title="Settings" text="Default models, where Kine keeps your films, and the first-run setup." />
      {error !== null ? <div role="alert" className="body" style={{ color: 'var(--danger)', marginBottom: 12 }}>{error}</div> : null}
      <section className="k-section" data-settings-section="defaults">
        <div className="k-setup">
          <DefaultSelect id="settings-default-video" label="Default video model" options={videoModels} value={videoModel} onChange={(v) => onDefault?.('videoModel', v)} />
          <DefaultSelect id="settings-default-image" label="Default image model" options={imageModels} value={imageModel} onChange={(v) => onDefault?.('imageModel', v)} />
          <div className="k-setup__row" data-settings-llm>
            <div className="k-setup__main">
              <label className="k-setup__title" htmlFor="settings-llm-concurrency">
                Script steps at once
              </label>
            </div>
            <select id="settings-llm-concurrency" className="k-sel" value={llmConcurrency} onChange={(e) => onLlmConcurrency?.(Number(e.target.value))}>
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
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
          {usage !== null ? (
            <>
              {CATEGORY_LABELS.map(([key, label]) => (
                <div className="k-setup__row" key={key} data-storage-category={key}>
                  <div className="k-setup__main">
                    <div className="k-setup__title">{label}</div>
                  </div>
                  <Mono>{formatBytes(usage.categories[key])}</Mono>
                </div>
              ))}
              <div className="k-setup__row">
                <div className="k-setup__main">
                  <div className="k-setup__title">Clean up</div>
                  {pending !== null ? (
                    <div className="k-setup__sub" role="alert" data-cleanup-confirm>
                      {cleanupQuestion(pending)}
                    </div>
                  ) : (
                    <div className="k-setup__sub">Selected, approved and chained takes stay.</div>
                  )}
                </div>
                {pending !== null ? (
                  <>
                    <button type="button" className="k-btn k-btn--danger k-btn--sm" data-action="confirm-cleanup" onClick={onConfirmCleanup}>
                      {pending.kind === 'takes' ? 'Move to trash' : 'Delete'}
                    </button>
                    <button type="button" className="k-btn k-btn--secondary k-btn--sm" data-action="cancel-cleanup" onClick={onCancelCleanup}>
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" className="k-btn k-btn--secondary k-btn--sm" data-action="delete-unselected-takes" onClick={onDeleteTakes}>
                      Delete unselected takes
                    </button>
                    <button type="button" className="k-btn k-btn--secondary k-btn--sm" data-action="purge-proxies" onClick={onPurgeProxies}>
                      Purge proxies
                    </button>
                  </>
                )}
              </div>
            </>
          ) : null}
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
      <AboutSection version={appVersion} />
    </>
  );
}

export default function SettingsScreen() {
  const [drive, setDrive] = useState<DriveInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [catalog, setCatalog] = useState<CatalogModelsResult | null>(null);
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const defaults = useKine((s) => s.app.settings?.defaults);
  const llmConcurrency = useKine((s) => s.app.settings?.['llm.concurrency']);
  const openId = useKine((s) => s.ui.projectId);
  const [usage, setUsage] = useState<StorageUsageResult | null>(null);
  const [pending, setPending] = useState<(PendingCleanup & { run(): Promise<unknown> }) | null>(null);
  const [projectId, setProjectId] = useState<string | null>(openId);
  const refreshUsage = (id: string | null): void => {
    if (id === null) return;
    getKine()
      .query('storage.usage', { projectId: id }, 'app')
      .then(setUsage)
      .catch(() => setUsage(null));
  };
  useEffect(() => {
    let alive = true;
    const pick = openId !== null ? Promise.resolve(openId) : getKine().query('projects.list', {}, 'app').then((r) => r.projects.find((p) => !p.missing)?.id ?? null);
    pick.then((id) => alive && (setProjectId(id), refreshUsage(id))).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [openId]);
  const plan = (kind: 'takes' | 'proxies'): void => {
    if (projectId === null) return;
    setError(null);
    const stream = `project:${projectId}` as const;
    const dry = kind === 'takes'
      ? getKine().command('storage.deleteUnselectedTakes', { scope: 'project', id: projectId, dryRun: true }, stream)
      : getKine().command('storage.purgeProxies', { projectId, dryRun: true }, stream);
    dry
      .then((r) =>
        setPending({
          kind,
          count: r.items.length,
          bytes: r.bytes,
          run: () =>
            kind === 'takes'
              ? getKine().command('storage.deleteUnselectedTakes', { scope: 'project', id: projectId, dryRun: false }, stream)
              : getKine().command('storage.purgeProxies', { projectId, dryRun: false }, stream),
        }),
      )
      .catch((e: unknown) => setError(messageOf(e)));
  };
  useEffect(() => {
    let alive = true;
    getKine()
      .query('catalog.models', {}, 'app')
      .then((r) => alive && setCatalog(r))
      .catch(() => undefined);
    getKine()
      .query('app.snapshot', {}, 'app')
      .then((r) => alive && setAppVersion(r.appVersion ?? null))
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
        appVersion={appVersion}
        error={error}
        usage={usage}
        pending={pending}
        onDeleteTakes={() => plan('takes')}
        onPurgeProxies={() => plan('proxies')}
        onCancelCleanup={() => setPending(null)}
        onConfirmCleanup={() => {
          const run = pending?.run;
          setPending(null);
          run?.().then(() => refreshUsage(projectId)).catch((e: unknown) => setError(messageOf(e)));
        }}
        videoModels={catalog === null ? [] : usableModels(catalog, 'video')}
        imageModels={catalog === null ? [] : usableModels(catalog, 'image')}
        videoModel={defaults?.videoModel ?? null}
        imageModel={defaults?.imageModel ?? null}
        onDefault={(key, id) => {
          setError(null);
          getKine().command('settings.update', { patch: { defaults: { [key]: id } } }).catch((e: unknown) => setError(messageOf(e)));
        }}
        llmConcurrency={llmConcurrency ?? 2}
        onLlmConcurrency={(n) => {
          setError(null);
          getKine().command('settings.update', { patch: { 'llm.concurrency': n } }).catch((e: unknown) => setError(messageOf(e)));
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
