// "What the director needs" (V3-T07, DL-111 (3), A-19): the video type's inputs as one form, every field optional.
// The component is controlled; the parent keeps only the keys the user touched, so untouched fields are stored as defaults.
import type { ProfileInput } from '@kine/schema';
import { useState } from 'react';
import { Button, Input, TextArea } from '../ui';
import fieldStyles from './PreferenceFields.module.css';
import styles from './NewFilmDialog.module.css';

export type FieldInput = Pick<ProfileInput, 'key' | 'label' | 'type' | 'why' | 'options'> & { default: unknown };
export interface CustomRow {
  id: number;
  label: string;
  value: string;
}

/** The common inputs (a renderer copy of `COMMON_INPUTS` in core; core is not imported here) except `aspectRatio`, which stays in More options. */
const COMMON: readonly FieldInput[] = [
  { key: 'lengthSec', label: 'Length', type: 'number', default: null, why: 'Sets how much story the film can hold.' },
  { key: 'language', label: 'Language', type: 'text', default: 'English', why: 'Dialogue and on-screen text use it.' },
  { key: 'voice', label: 'Voice', type: 'text', default: null, why: 'How the narrator or speakers should sound.' },
  { key: 'subtitles', label: 'Subtitles', type: 'boolean', default: false, why: 'Whether the export burns in or ships captions.' },
  { key: 'mustHaveShots', label: 'Must-have shots', type: 'list', default: [], why: 'Shots the film cannot go without.' },
  { key: 'brandRules', label: 'Brand rules', type: 'list', default: [], why: 'Colors, logos or wording to respect.' },
];

/** The form's inputs for a profile: common ones (Length defaults to the profile's) then the profile's own, minus `aspectRatio`. */
export function fieldsFor(profile: { defaultLengthSec: number | null; inputs: readonly ProfileInput[] }): FieldInput[] {
  const common = COMMON.map((i) => (i.key === 'lengthSec' ? { ...i, default: profile.defaultLengthSec } : i));
  return [...common, ...profile.inputs.filter((i) => i.key !== 'aspectRatio' && !COMMON.some((c) => c.key === i.key))];
}

/** What a field shows: the touched value, else the default. */
export function fieldValue(input: FieldInput, touched: Readonly<Record<string, unknown>>): unknown {
  return Object.hasOwn(touched, input.key) ? touched[input.key] : input.default;
}

/** Only touched fields go to `project.create`; list fields drop blank lines. */
export function touchedFields(inputs: readonly FieldInput[], touched: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const i of inputs) {
    if (!Object.hasOwn(touched, i.key) || touched[i.key] === undefined) continue;
    const v = touched[i.key];
    out[i.key] = i.type === 'list' && Array.isArray(v) ? v.filter((l) => String(l).trim() !== '') : v;
  }
  return out;
}

/** Custom rows with a name, as `project.setPreferences` `custom`: key from the name, made unique and apart from `taken`. */
export function customFields(rows: readonly CustomRow[], taken: readonly string[]): Array<{ key: string; label: string; value: string }> {
  const used = new Set(taken);
  const out: Array<{ key: string; label: string; value: string }> = [];
  for (const r of rows) {
    const label = r.label.trim();
    if (label === '') continue;
    const base = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'field';
    let key = base;
    for (let n = 2; used.has(key); n++) key = `${base}_${n}`;
    used.add(key);
    out.push({ key, label, value: r.value });
  }
  return out;
}

export interface PreferenceFieldsProps {
  inputs: readonly FieldInput[];
  /** Touched values by key; a key missing here shows the input's default. */
  touched: Readonly<Record<string, unknown>>;
  /** `undefined` un-touches the key. */
  onTouch(key: string, value: unknown): void;
  custom: readonly CustomRow[];
  onCustom(rows: CustomRow[]): void;
  /** Where each field's value came from (V3-T11); a "Default" / "Inferred" badge shows next to non-user values. */
  sources?: Readonly<Record<string, 'user' | 'default' | 'inferred'>>;
}

export type DurationUnit = 'seconds' | 'minutes' | 'hours';
export const UNIT_SECONDS: Readonly<Record<DurationUnit, number>> = { seconds: 1, minutes: 60, hours: 3600 };

/** A seconds value shown in `unit`, at most 2 decimals, no trailing zeros. */
export function showIn(seconds: number, unit: DurationUnit): string {
  return String(Math.round((seconds / UNIT_SECONDS[unit]) * 100) / 100);
}

/** Length input: the stored value is always seconds; the unit only changes how it is typed and shown. */
function DurationControl({ id, value, onChange }: { id: string; value: number | undefined; onChange(seconds: number | undefined): void }) {
  const [unit, setUnit] = useState<DurationUnit>('seconds');
  const [text, setText] = useState<string | null>(null);
  // The typed text wins while it still maps to the stored value; otherwise (default, inference) show the stored value.
  const typed = text === null || text === '' ? NaN : Number(text);
  const consistent = text !== null && (value === undefined ? text === '' : Math.round(typed * UNIT_SECONDS[unit]) === value);
  const shown = consistent ? (text as string) : value === undefined ? '' : showIn(value, unit);
  const changeUnit = (next: DurationUnit): void => {
    setUnit(next);
    if (value === undefined) return setText(null);
    // Convert the existing value; a larger unit that would show less than 1 is reset instead.
    if (next !== 'seconds' && value / UNIT_SECONDS[next] < 1) {
      setText('');
      onChange(undefined);
      return;
    }
    setText(showIn(value, next));
  };
  return (
    <Input
      id={id}
      type="number"
      min={0}
      step="any"
      className={fieldStyles['duration']}
      value={shown}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        onChange(e.target.value === '' || Number.isNaN(n) ? undefined : Math.round(n * UNIT_SECONDS[unit]));
      }}
      after={
        <select aria-label="Length unit" className={fieldStyles['unit']} value={unit} onChange={(e) => changeUnit(e.target.value as DurationUnit)}>
          <option value="seconds">seconds</option>
          <option value="minutes">minutes</option>
          <option value="hours">hours</option>
        </select>
      }
    />
  );
}

function Control({ input, value, onTouch }: { input: FieldInput; value: unknown; onTouch(key: string, value: unknown): void }) {
  const id = `pref-${input.key}`;
  const key = input.key;
  if (input.type === 'boolean') {
    return (
      <label className="k-check">
        <input id={id} type="checkbox" checked={value === true} onChange={(e) => onTouch(key, e.target.checked)} />
        {input.label}
      </label>
    );
  }
  if (input.type === 'choice') {
    return (
      <select id={id} className="k-sel" value={typeof value === 'string' ? value : ''} onChange={(e) => onTouch(key, e.target.value === '' ? undefined : e.target.value)}>
        <option value="">None</option>
        {(input.options ?? []).map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    );
  }
  if (input.type === 'list') {
    const lines = Array.isArray(value) ? (value as string[]) : [];
    return <TextArea id={id} placeholder="One per line" value={lines.join('\n')} onChange={(e) => onTouch(key, e.target.value === '' ? undefined : e.target.value.split('\n'))} />;
  }
  if (key === 'lengthSec' && input.type === 'number') {
    return <DurationControl id={id} value={typeof value === 'number' ? value : undefined} onChange={(v) => onTouch(key, v)} />;
  }
  if (input.type === 'number') {
    return (
      <Input
        id={id}
        type="number"
        min={0}
        value={typeof value === 'number' ? String(value) : ''}
        onChange={(e) => onTouch(key, e.target.value === '' || Number.isNaN(Number(e.target.value)) ? undefined : Number(e.target.value))}
      />
    );
  }
  return <Input id={id} value={typeof value === 'string' ? value : ''} onChange={(e) => onTouch(key, e.target.value === '' ? undefined : e.target.value)} />;
}

export function PreferenceFields({ inputs, touched, onTouch, custom, onCustom, sources }: PreferenceFieldsProps) {
  const patch = (id: number, p: Partial<CustomRow>): void => onCustom(custom.map((r) => (r.id === id ? { ...r, ...p } : r)));
  return (
    <div className="k-section" data-section="director-needs">
      <span className="k-field__label">What the director needs</span>
      {inputs.map((input) => (
        <div key={input.key} className="k-field" data-pref={input.key}>
          {input.type === 'boolean' ? null : (
            <label className="k-field__label" htmlFor={`pref-${input.key}`}>
              {input.key === 'lengthSec' ? 'Length' : input.label}
            </label>
          )}
          <Control input={input} value={fieldValue(input, touched)} onTouch={onTouch} />
          {sources === undefined || Object.hasOwn(touched, input.key) || (sources[input.key] ?? 'user') === 'user' ? null : (
            <span className="k-badge" data-source={sources[input.key]}>
              {sources[input.key] === 'inferred' ? 'Inferred' : 'Default'}
            </span>
          )}
          {input.why !== '' ? <span className="k-field__help">{input.why}</span> : null}
        </div>
      ))}
      {custom.map((row) => (
        <div key={row.id} className={styles['customRow']} data-custom-row={row.id}>
          <Input aria-label="Field name" placeholder="Field name" value={row.label} onChange={(e) => patch(row.id, { label: e.target.value })} />
          <Input aria-label="Value" placeholder="Value" value={row.value} onChange={(e) => patch(row.id, { value: e.target.value })} />
          {sources === undefined ? null : (
            <Button type="button" variant="ghost" onClick={() => onCustom(custom.filter((r) => r.id !== row.id))}>
              Remove
            </Button>
          )}
        </div>
      ))}
      <div>
        <Button type="button" variant="ghost" onClick={() => onCustom([...custom, { id: Math.max(0, ...custom.map((r) => r.id)) + 1, label: '', value: '' }])}>
          Add field
        </Button>
      </div>
    </div>
  );
}
