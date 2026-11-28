// Wizard step 4: default image + video model (only from unlocked providers) and their defaults (13 §2, DL-07).
// Every field, option and default comes from the selected model's manifest `params`; nothing is hard-coded per model.
import type { AppSettings, ModelManifest, ParamSpec } from '@kine/schema';
import type { KineClient } from '@kine/schema/client';
import { useEffect, useState } from 'react';
import { getKine } from '../kine';
import { useKine } from '../store';
import { Button, Input, Panel } from '../ui';
import styles from './OnboardingScreen.module.css';
import wizard from './WizardSteps.module.css';

/** Which manifest param feeds which `settings.defaults` key (13 §2 step 4: aspect, resolution, duration, draft). */
export const DEFAULT_FIELDS = [
  { setting: 'aspect', param: 'ratio' },
  { setting: 'resolution', param: 'resolution' },
  { setting: 'duration', param: 'duration' },
] as const;
type DefaultsKey = (typeof DEFAULT_FIELDS)[number]['setting'];

export type Defaults = AppSettings['defaults'];
export interface Availability {
  modelId: string;
  provider: string;
  available: boolean;
}

/** Params shown for a model: the mapped, user-visible ones (not `fixed`/`hidden`) that the manifest actually has. */
export function visibleFields(m: ModelManifest): Array<{ setting: DefaultsKey; spec: ParamSpec }> {
  const out: Array<{ setting: DefaultsKey; spec: ParamSpec }> = [];
  for (const f of DEFAULT_FIELDS) {
    const spec = m.params.find((p) => p.key === f.param);
    if (spec && spec.fixed !== true && spec.hidden !== true) out.push({ setting: f.setting, spec });
  }
  return out;
}

/** Draft default is offered only for a model with a native draft (DL-04). */
export const hasNativeDraft = (m: ModelManifest | undefined): boolean => m?.capabilities.draft.kind === 'native';

/** Stored default if the user set one, else the manifest default (05 §4.2 prefill order). */
export function fieldValue(spec: ParamSpec, stored: string | number | null | undefined): string | number {
  if (stored !== null && stored !== undefined) return stored;
  return spec.default as string | number;
}

/**
 * Validates a form value against its manifest param (DL-07): numbers must be finite, whole for `int`, and either an
 * allowed sentinel option (e.g. duration -1 = auto) or within `min`/`max`. Returns the message to show, or null.
 */
export function fieldError(spec: ParamSpec, value: string | number): string | null {
  if (spec.type !== 'int' && spec.type !== 'number') return null;
  const n = typeof value === 'number' ? value : Number.NaN;
  if (!Number.isFinite(n) || (spec.type === 'int' && !Number.isInteger(n))) return `${spec.label} must be a number`;
  if (spec.options?.some((o) => o.value === n)) return null;
  if ((spec.min !== undefined && n < spec.min) || (spec.max !== undefined && n > spec.max)) {
    const sentinels = (spec.options ?? []).map((o) => o.value).filter((v) => typeof v === 'number');
    return `${spec.label} must be between ${spec.min ?? '-'} and ${spec.max ?? '-'}${sentinels.length ? ` (or ${sentinels.join(', ')})` : ''}`;
  }
  return null;
}

/** The first validation message for the model's visible fields, or null. */
export function defaultsError(m: ModelManifest | undefined, values: Defaults): string | null {
  if (!m) return null;
  for (const f of visibleFields(m)) {
    const e = fieldError(f.spec, fieldValue(f.spec, values[f.setting]));
    if (e) return e;
  }
  return null;
}

/** The `defaults` patch saved by Continue: what the form shows, manifest defaults filled in for untouched fields. */
export function defaultsPatch(m: ModelManifest | undefined, values: Defaults): Defaults {
  const patch: Defaults = { ...values };
  if (m) {
    for (const f of visibleFields(m)) (patch as Record<string, unknown>)[f.setting] = fieldValue(f.spec, values[f.setting]);
    if (!hasNativeDraft(m)) patch.draft = false;
  }
  return patch;
}

/** Validate, then `settings.update`. Throws the validation message instead of saving an out-of-range value. */
export async function saveDefaults(c: Pick<KineClient, 'command'>, models: ModelManifest[], values: Defaults): Promise<void> {
  const video = models.find((m) => m.id === values.videoModel);
  const bad = defaultsError(video, values);
  if (bad) throw new Error(bad);
  await c.command('settings.update', { patch: { defaults: defaultsPatch(video, values) } });
}

export interface ModelsStepViewProps {
  models: ModelManifest[];
  availability: Availability[];
  imageModel: string | null;
  videoModel: string | null;
  values: Defaults;
  busy?: boolean;
  error?: string | null;
  onImageModel?(id: string | null): void;
  onVideoModel?(id: string | null): void;
  onValue?(setting: DefaultsKey | 'draft', value: string | number | boolean): void;
  onContinue?(): void;
}

const unlocked = (models: ModelManifest[], av: Availability[], modality: 'image' | 'video'): ModelManifest[] =>
  models.filter((m) => m.modality === modality && av.some((a) => a.modelId === m.id && a.available));

function ParamField({ setting, spec, value, onValue }: { setting: DefaultsKey; spec: ParamSpec; value: string | number; onValue: ModelsStepViewProps['onValue'] }) {
  const id = `default-${setting}`;
  const isNumber = spec.type === 'int' || spec.type === 'number';
  // A documented sentinel option (e.g. duration -1 = auto) may sit below `min`.
  const lows = [spec.min, ...(spec.options ?? []).map((o) => o.value)].filter((v): v is number => typeof v === 'number');
  return (
    <div className={wizard['field']}>
      <label className={wizard['label']} htmlFor={id}>
        {spec.label}
      </label>
      {spec.type === 'enum' ? (
        <select id={id} className={wizard['select']} value={String(value)} onChange={(e) => onValue?.(setting, e.target.value)}>
          {(spec.options ?? []).map((o) => (
            <option key={String(o.value)} value={String(o.value)}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <Input
          id={id}
          type={isNumber ? 'number' : 'text'}
          value={String(value)}
          {...(isNumber && lows.length > 0 ? { min: Math.min(...lows) } : {})}
          {...(isNumber && spec.max !== undefined ? { max: spec.max } : {})}
          {...(isNumber && spec.step !== undefined ? { step: spec.step } : {})}
          onChange={(e) => onValue?.(setting, isNumber ? Number(e.target.value) : e.target.value)}
        />
      )}
      {spec.help ? <span className={wizard['help']}>{spec.help}</span> : null}
      {fieldError(spec, value) ? (
        <span className={styles['error']} role="alert" data-testid={`error-${setting}`}>
          {fieldError(spec, value)}
        </span>
      ) : null}
    </div>
  );
}

function ModelSelect({ id, label, options, value, onChange }: { id: string; label: string; options: ModelManifest[]; value: string | null; onChange?(v: string | null): void }) {
  return (
    <div className={wizard['field']}>
      <label className={wizard['label']} htmlFor={id}>
        {label}
      </label>
      <select id={id} className={wizard['select']} disabled={options.length === 0} value={value ?? ''} onChange={(e) => onChange?.(e.target.value === '' ? null : e.target.value)}>
        {options.length === 0 ? <option value="">None available</option> : null}
        {options.map((m) => (
          <option key={m.id} value={m.id}>
            {m.displayName}
          </option>
        ))}
      </select>
    </div>
  );
}

export function ModelsStepView(p: ModelsStepViewProps) {
  const images = unlocked(p.models, p.availability, 'image');
  const videos = unlocked(p.models, p.availability, 'video');
  const video = videos.find((m) => m.id === p.videoModel);
  const fields = video ? visibleFields(video) : [];
  return (
    <div className={styles['column']} data-step="models">
      <h1 className={styles['heading']}>Default models</h1>
      <p className={styles['muted']}>Only models from providers with a working key are listed. You can change these per shot later.</p>
      {images.length === 0 && videos.length === 0 ? (
        <p className={styles['muted']} data-testid="no-models">
          No models are unlocked yet. Go back and add a working key to choose defaults, or continue and do it later.
        </p>
      ) : null}
      <Panel>
        <div className={styles['stack']}>
          <ModelSelect id="default-image-model" label="Image model" options={images} value={p.imageModel} {...(p.onImageModel ? { onChange: p.onImageModel } : {})} />
          <ModelSelect id="default-video-model" label="Video model" options={videos} value={p.videoModel} {...(p.onVideoModel ? { onChange: p.onVideoModel } : {})} />
          {video ? (
            <div className={styles['stack']} data-testid="model-params" data-model={video.id}>
              {fields.map((f) => (
                <ParamField key={f.setting} setting={f.setting} spec={f.spec} value={fieldValue(f.spec, p.values[f.setting])} onValue={p.onValue} />
              ))}
              {hasNativeDraft(video) ? (
                <label className={wizard['checkRow']}>
                  <input type="checkbox" checked={p.values.draft} onChange={(e) => p.onValue?.('draft', e.target.checked)} />
                  Make drafts first (lower resolution, finalize later)
                </label>
              ) : null}
            </div>
          ) : null}
        </div>
      </Panel>
      {p.error ? (
        <p className={styles['error']} role="alert">
          {p.error}
        </p>
      ) : null}
      <div className={styles['actions']}>
        <Button variant="primary" onClick={p.onContinue} disabled={p.busy || defaultsError(video, p.values) !== null}>
          Continue
        </Button>
      </div>
    </div>
  );
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const EMPTY_DEFAULTS: Defaults = { imageModel: null, videoModel: null, aspect: null, resolution: null, duration: null, draft: false };

export interface ModelsStepProps {
  client?: Pick<KineClient, 'command' | 'query'>;
  onDone(): void;
}

export function ModelsStep({ client, onDone }: ModelsStepProps) {
  const c = client ?? getKine();
  const stored = useKine((s) => s.app.settings?.defaults) ?? EMPTY_DEFAULTS;
  const [catalog, setCatalog] = useState<{ models: ModelManifest[]; availability: Availability[] } | null>(null);
  const [values, setValues] = useState<Defaults>(stored);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    c.query('catalog.models', {})
      .then((r) => {
        if (!alive) return;
        setCatalog(r);
        // Pick the first unlocked model when the stored default is missing or no longer unlocked.
        setValues((v) => {
          const next = { ...v };
          for (const [key, modality] of [['imageModel', 'image'], ['videoModel', 'video']] as const) {
            const ok = unlocked(r.models, r.availability, modality);
            if (!ok.some((m) => m.id === next[key])) next[key] = ok[0]?.id ?? null;
          }
          return next;
        });
      })
      .catch((e: unknown) => {
        if (alive) setError(messageOf(e));
      });
    return () => {
      alive = false;
    };
  }, [c]);

  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await saveDefaults(c, catalog?.models ?? [], values);
      onDone();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModelsStepView
      models={catalog?.models ?? []}
      availability={catalog?.availability ?? []}
      imageModel={values.imageModel}
      videoModel={values.videoModel}
      values={values}
      busy={busy}
      error={error}
      onImageModel={(id) => setValues((v) => ({ ...v, imageModel: id }))}
      onVideoModel={(id) => setValues((v) => ({ ...v, videoModel: id, aspect: null, resolution: null, duration: null }))}
      onValue={(k, val) => setValues((v) => ({ ...v, [k]: val }))}
      onContinue={() => void save()}
    />
  );
}
