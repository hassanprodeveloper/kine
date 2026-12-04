// Manual shot (C-09, A-V17-T18-1): the small inline form under the Shots strip. Prompt text and a duration chosen from the
// default video model's allowed durations; Add sends one `shot.create`, a refusal (`preflight_failed`) shows as a help line.
import { useEffect, useState } from 'react';
import type { CatalogModelsResult } from '@kine/schema';
import { getKine } from '../kine';
import { resolveDefaultModel, usableVideoModels, useDefaultVideoModels } from '../cards/ShotModel';

interface Durations {
  min: number;
  max: number;
  step?: number | undefined;
  allowed?: readonly number[] | undefined;
}

/** The seconds a manifest allows: its `allowed` list, else min..max by `step` (1 when none), at most 60 entries. */
export function durationOptions(d: Durations | null): number[] {
  if (d === null) return [];
  if (d.allowed !== undefined) return [...d.allowed];
  const step = d.step !== undefined && d.step > 0 ? d.step : 1;
  const out: number[] = [];
  for (let v = d.min; v <= d.max + 1e-9 && out.length < 60; v += step) out.push(v);
  return out;
}

/** Allowed durations of the default usable video model (film default, app default, else the first usable). */
export function defaultModelDurations(catalog: CatalogModelsResult, film: string | null, app: string | null): number[] {
  const def = resolveDefaultModel(usableVideoModels(catalog), film, app);
  const manifest = catalog.models.find((m) => m.id === def?.id);
  return durationOptions(manifest?.capabilities.durations ?? null);
}

/** The default model's allowed durations ([] until the catalog loads). */
export function useDefaultDurations(): number[] {
  const { film, app } = useDefaultVideoModels();
  const [catalog, setCatalog] = useState<CatalogModelsResult | null>(null);
  useEffect(() => {
    let live = true;
    getKine()
      .query('catalog.models', {}, 'app')
      .then((r) => {
        if (live) setCatalog(r);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return catalog === null ? [] : defaultModelDurations(catalog, film, app);
}

export interface AddShotFormProps {
  durations: readonly number[];
  /** Sends `shot.create`; a rejection shows its message. */
  onAdd(prompt: string, durationSec: number): Promise<unknown>;
  onCancel(): void;
}

export function AddShotForm({ durations, onAdd, onCancel }: AddShotFormProps) {
  const [prompt, setPrompt] = useState('');
  const [duration, setDuration] = useState<number | null>(durations[0] ?? null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const chosen = duration ?? durations[0] ?? null;
  const submit = async (): Promise<void> => {
    if (busy || chosen === null || prompt.trim() === '') return;
    setBusy(true);
    setError(null);
    try {
      await onAdd(prompt.trim(), chosen);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className={error === null ? 'k-section nodrag' : 'k-section nodrag k-field--error'}
      aria-label="Add shot"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="k-field">
        <label className="k-field__label" htmlFor="add-shot-prompt">Prompt</label>
        <div className="k-input k-input--area">
          <textarea id="add-shot-prompt" rows={2} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        </div>
      </div>
      <div className="k-field">
        <label className="k-field__label" htmlFor="add-shot-duration">Duration (seconds)</label>
        <select id="add-shot-duration" className="k-input" value={chosen ?? ''} onChange={(e) => setDuration(Number(e.target.value))}>
          {durations.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>
      {error === null ? null : (
        <div className="k-field__help" role="alert">
          {error}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="k-btn k-btn--primary k-btn--sm" disabled={busy || chosen === null || prompt.trim() === ''}>
          Add shot
        </button>
      </div>
    </form>
  );
}
