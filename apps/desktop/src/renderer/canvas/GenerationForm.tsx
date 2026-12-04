// The inspector's generation form (V13-T08, spec 05 §4.2 ParamSpec → form, §4.3 rules DSL, DL-07, DL-93, A-94, U4):
// every user-facing manifest param of the shot's model. `fixed` and `hidden` are not rendered; `showWhen` gates a field;
// `group: 'advanced'` sits under "More options"; a violated rule shows inline and disables nothing; settings the new model lacks are listed.
import { useEffect, useState } from 'react';
import { quoteLabel, type Cond, type ModelManifest, type ParamSpec, type Quote } from '@kine/schema';
import { getKine } from '../kine';
import { useKine } from '../store';
import { InspectorProp } from './design/Inspector';

export type SettingValue = string | number | boolean;
export type Settings = Record<string, SettingValue>;

/** A condition against the form's values. null = it needs data the form does not have (mode, refs): treated as not decidable. */
export function evalCond(c: Cond, value: (key: string) => unknown): boolean | null {
  if ('param' in c) {
    const v = value(c.param);
    if (c.eq !== undefined) return v === c.eq;
    if (c.in !== undefined) return c.in.includes(v);
    if (c.gt !== undefined) return typeof v === 'number' && v > c.gt;
    if (c.lt !== undefined) return typeof v === 'number' && v < c.lt;
    return null;
  }
  if ('all' in c || 'any' in c) {
    const parts = ('all' in c ? c.all : c.any).map((x) => evalCond(x, value));
    if (parts.includes(null)) return null;
    return 'all' in c ? parts.every(Boolean) : parts.some(Boolean);
  }
  if ('not' in c) {
    const r = evalCond(c.not, value);
    return r === null ? null : !r;
  }
  return null;
}

/** The params the user may edit: not `fixed`, not `hidden`. */
export const editableParams = (m: ModelManifest): ParamSpec[] => m.params.filter((p) => p.fixed !== true && p.hidden !== true);

/** Block and warn messages of the rules that apply to the current values (param conditions only). */
export function ruleProblems(m: ModelManifest, value: (key: string) => unknown): { id: string; severity: 'block' | 'warn'; message: string }[] {
  const out: { id: string; severity: 'block' | 'warn'; message: string }[] = [];
  for (const r of m.rules) {
    if (evalCond(r.if, value) !== true) continue;
    const ok = r.require !== undefined ? evalCond(r.require, value) : r.forbid !== undefined ? (evalCond(r.forbid, value) === null ? null : !evalCond(r.forbid, value)) : null;
    if (ok === false) out.push({ id: r.id, severity: r.severity, message: r.message });
  }
  return out;
}

/** Saved settings the model does not offer (a model switch drops them). */
export function droppedKeys(m: ModelManifest, settings: Settings): string[] {
  const keys = new Set(editableParams(m).map((p) => p.key));
  return Object.keys(settings).filter((k) => !keys.has(k));
}

export const DRAFT_FIRST_LABEL = 'Draft first';
export const DRAFT_FIRST_HELP = 'Make a cheap draft first, then finalize the one you like.';
export const NO_DRAFT_SIZE_HINT = 'This model has no draft size';

/** The project default for "Draft first" (`settings_json.draftDefault`, on unless the user turned it off; DL-115). */
export function useDraftDefault(): boolean {
  return useKine((s) => {
    const id = s.ui.projectId;
    const settings = id === null ? undefined : (s.entities['project']?.[id] as { settings?: { draftDefault?: boolean } } | undefined)?.settings;
    return settings?.draftDefault ?? true;
  });
}

/** True when the model makes a native draft (`capabilities.draft.kind`); the box is hidden otherwise. */
export const hasNativeDraft = (m: ModelManifest): boolean => m.capabilities.draft.kind === 'native';

/** The `draft` field of a generate or quote payload: only when the box differs from the project default. */
export const draftOverride = (value: boolean, projectDefault: boolean): { draft?: boolean } => (value === projectDefault ? {} : { draft: value });

/** The quote shown beside the button: the draft and final lines while Draft first is on, else the one total. */
export function draftQuoteLines(q: Quote, draftOn: boolean): string[] {
  if (draftOn && q.items.length >= 2) return q.items.map((i) => `${i.label}: ${quoteLabel(i)}`);
  return [quoteLabel(q)];
}

/** The "Draft first" `k-check` row (A-14 pattern) and, when known, the quote lines under it. */
export function DraftFirstCheck({ checked, onChange, lines = [], hint }: { checked: boolean; onChange: (v: boolean) => void; lines?: string[]; hint?: string }) {
  return (
    <div className="k-field" data-testid="draft-first">
      <label className="k-field__label">
        <input type="checkbox" aria-label={DRAFT_FIRST_LABEL} className="k-check" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        {DRAFT_FIRST_LABEL}
      </label>
      <span className="k-field__help">{hint ?? DRAFT_FIRST_HELP}</span>
      {lines.map((l) => (
        <span key={l} className="k-field__help" data-testid="draft-quote-line">
          {l}
        </span>
      ))}
    </div>
  );
}

/** The slice of the bridge client the card generate row uses (a stub in tests). */
export interface DraftClient {
  query(name: 'card.quote', payload: { cardId: string; draft?: boolean }, stream: string): Promise<Quote>;
  command(name: 'card.generate', payload: { cardId: string; draft?: boolean }, stream: string): Promise<unknown>;
}

export const quoteCard = (c: DraftClient, cardId: string, draft: boolean, projectDefault: boolean, stream: string): Promise<Quote> => c.query('card.quote', { cardId, ...draftOverride(draft, projectDefault) }, stream);
export const generateCard = (c: DraftClient, cardId: string, draft: boolean, projectDefault: boolean, stream: string): Promise<unknown> =>
  c.command('card.generate', { cardId, ...draftOverride(draft, projectDefault) }, stream);

export interface CardGenerateProps {
  manifest: ModelManifest;
  cardId: string;
  stream: string;
  client?: DraftClient;
}

/** Draft first box, its quote and Generate for one card; the box starts at the project default and is hidden for a model without native draft. */
export function CardGenerate({ manifest, cardId, stream, client }: CardGenerateProps) {
  const kine = client ?? (getKine() as unknown as DraftClient);
  const projectDefault = useDraftDefault();
  const [draft, setDraft] = useState<boolean | null>(null);
  const native = hasNativeDraft(manifest);
  const on = native && (draft ?? projectDefault);
  const [lines, setLines] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    quoteCard(kine, cardId, on, projectDefault, stream).then(
      (q) => live && setLines(draftQuoteLines(q, on)),
      () => live && setLines([]),
    );
    return () => {
      live = false;
    };
  }, [kine, cardId, on, projectDefault, stream]);
  return (
    <div data-testid="card-generate">
      {native ? <DraftFirstCheck checked={on} onChange={setDraft} lines={lines} /> : lines.map((l) => <span key={l} className="k-field__help">{l}</span>)}
      <button type="button" className="k-btn k-btn--primary k-btn--sm" onClick={() => void generateCard(kine, cardId, on, projectDefault, stream)}>
        Generate
      </button>
    </div>
  );
}

export interface GenerationFormProps {
  manifest: ModelManifest;
  /** The shot card the Draft first row and Generate button act on; absent = settings only. */
  generate?: { cardId: string; stream: string };
  /** The shot's saved settings (`shot.settings_json`). */
  settings: Settings;
  onChange: (key: string, value: SettingValue) => void;
}

function Control({ p, current, onChange }: { p: ParamSpec; current: unknown; onChange: GenerationFormProps['onChange'] }) {
  if (p.type === 'enum') {
    return (
      <select aria-label={p.label} className="k-sel" value={String(current ?? '')} onChange={(e) => onChange(p.key, p.options?.find((o) => String(o.value) === e.target.value)?.value ?? e.target.value)}>
        {(p.options ?? []).map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }
  if (p.type === 'bool') return <input type="checkbox" aria-label={p.label} className="k-check" checked={current === true} onChange={(e) => onChange(p.key, e.target.checked)} />;
  if (p.type === 'string') return <input type="text" aria-label={p.label} className="k-input" value={String(current ?? '')} onChange={(e) => onChange(p.key, e.target.value)} />;
  return (
    <input
      type="number"
      aria-label={p.label}
      className="k-input"
      value={current === undefined || current === null ? '' : String(current)}
      {...(p.min !== undefined ? { min: p.min } : {})}
      {...(p.max !== undefined ? { max: p.max } : {})}
      step={p.step ?? (p.type === 'int' ? 1 : 'any')}
      onChange={(e) => {
        const n = e.target.value === '' ? NaN : Number(e.target.value);
        if (Number.isFinite(n)) onChange(p.key, n);
      }}
    />
  );
}

export function GenerationForm({ manifest, settings, onChange, generate }: GenerationFormProps) {
  const value = (key: string): unknown => settings[key] ?? manifest.params.find((p) => p.key === key)?.default;
  const shown = editableParams(manifest).filter((p) => p.showWhen === undefined || evalCond(p.showWhen, value) === true);
  const row = (p: ParamSpec) => (
    <InspectorProp key={p.key} label={p.label}>
      <Control p={p} current={value(p.key)} onChange={onChange} />
    </InspectorProp>
  );
  const advanced = shown.filter((p) => p.group === 'advanced');
  const problems = ruleProblems(manifest, value);
  const dropped = droppedKeys(manifest, settings);
  return (
    <div data-testid="generation-form">
      {shown.filter((p) => p.group !== 'advanced').map(row)}
      {advanced.length > 0 ? (
        <details>
          <summary className="k-overline">More options</summary>
          {advanced.map(row)}
        </details>
      ) : null}
      {generate === undefined ? null : <CardGenerate manifest={manifest} cardId={generate.cardId} stream={generate.stream} />}
      {problems.map((r) => (
        <div key={r.id} className="k-field k-field--error" role={r.severity === 'block' ? 'alert' : 'status'}>
          <span className="k-field__help">{r.message}</span>
        </div>
      ))}
      {dropped.length > 0 ? (
        <div className="k-field">
          <span className="k-field__help">{dropped.map((k) => `${k}: not supported by ${manifest.displayName}`).join('. ')}</span>
        </div>
      ) : null}
    </div>
  );
}
