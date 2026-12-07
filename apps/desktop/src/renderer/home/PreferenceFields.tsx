// "What the director needs" (V3-T07, DL-111 (3), A-19): the video type's inputs as one form, every field optional.
// The component is controlled; the parent keeps only the keys the user touched, so untouched fields are stored as defaults.
import type { ProfileInput } from '@kine/schema';
import { useState } from 'react';
import { Button, NumberField, Select, SelectItem, Switch, TextArea, TextField } from '../ui/kit';
import fieldStyles from './PreferenceFields.module.css';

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
function DurationControl({ id, label, description, value, onChange }: { id: string; label: string; description?: string; value: number | undefined; onChange(seconds: number | undefined): void }) {
  const [unit, setUnit] = useState<DurationUnit>('seconds');
  const changeUnit = (next: DurationUnit): void => {
    setUnit(next);
    // A larger unit that would show less than 1 resets the value; otherwise the stored seconds are shown in the new unit.
    if (value !== undefined && next !== 'seconds' && value / UNIT_SECONDS[next] < 1) onChange(undefined);
  };
  return (
    <div className={fieldStyles['duration']}>
      <NumberField
        id={id}
        label={label}
        {...(description === undefined ? {} : { description })}
        minValue={0}
        formatOptions={{ maximumFractionDigits: 2 }}
        value={value === undefined ? Number.NaN : Number(showIn(value, unit))}
        onChange={(n) => onChange(Number.isNaN(n) ? undefined : Math.round(n * UNIT_SECONDS[unit]))}
      />
      <Select aria-label="Length unit" selectedKey={unit} onSelectionChange={(k) => changeUnit(String(k) as DurationUnit)}>
        <SelectItem id="seconds">seconds</SelectItem>
        <SelectItem id="minutes">minutes</SelectItem>
        <SelectItem id="hours">hours</SelectItem>
      </Select>
    </div>
  );
}

const NONE = '__none';

function Control({ input, value, onTouch }: { input: FieldInput; value: unknown; onTouch(key: string, value: unknown): void }) {
  const id = `pref-${input.key}`;
  const key = input.key;
  const label = key === 'lengthSec' ? 'Length' : input.label;
  const description = input.why !== '' ? input.why : undefined;
  const d = description === undefined ? {} : { description };
  if (input.type === 'boolean') {
    return (
      <Switch id={id} isSelected={value === true} onChange={(on) => onTouch(key, on)} {...d}>
        {input.label}
      </Switch>
    );
  }
  if (input.type === 'choice') {
    return (
      <Select id={id} label={label} selectedKey={typeof value === 'string' ? value : NONE} onSelectionChange={(k) => onTouch(key, k === NONE ? undefined : String(k))} {...d}>
        <SelectItem id={NONE}>None</SelectItem>
        {(input.options ?? []).map((o) => (
          <SelectItem key={o} id={o}>
            {o}
          </SelectItem>
        ))}
      </Select>
    );
  }
  if (input.type === 'list') {
    const lines = Array.isArray(value) ? (value as string[]) : [];
    return <TextArea id={id} label={label} placeholder="One per line" value={lines.join('\n')} onChange={(v) => onTouch(key, v === '' ? undefined : v.split('\n'))} {...d} />;
  }
  if (key === 'lengthSec' && input.type === 'number') {
    return <DurationControl id={id} label={label} {...(description === undefined ? {} : { description })} value={typeof value === 'number' ? value : undefined} onChange={(v) => onTouch(key, v)} />;
  }
  if (input.type === 'number') {
    return (
      <NumberField id={id} label={label} minValue={0} value={typeof value === 'number' ? value : Number.NaN} onChange={(n) => onTouch(key, Number.isNaN(n) ? undefined : n)} {...d} />
    );
  }
  return <TextField id={id} label={label} value={typeof value === 'string' ? value : ''} onChange={(v) => onTouch(key, v === '' ? undefined : v)} {...d} />;
}

export function PreferenceFields({ inputs, touched, onTouch, custom, onCustom, sources }: PreferenceFieldsProps) {
  const patch = (id: number, p: Partial<CustomRow>): void => onCustom(custom.map((r) => (r.id === id ? { ...r, ...p } : r)));
  return (
    <div className={fieldStyles['section']} data-section="director-needs">
      <span className={fieldStyles['title']}>What the director needs</span>
      {inputs.map((input) => (
        <div key={input.key} className={fieldStyles['field']} data-pref={input.key}>
          <Control input={input} value={fieldValue(input, touched)} onTouch={onTouch} />
          {sources === undefined || Object.hasOwn(touched, input.key) || (sources[input.key] ?? 'user') === 'user' ? null : (
            <span className="k-badge" data-source={sources[input.key]}>
              {sources[input.key] === 'inferred' ? 'Inferred' : 'Default'}
            </span>
          )}
        </div>
      ))}
      {custom.map((row) => (
        <div key={row.id} className={fieldStyles['customRow']} data-custom-row={row.id}>
          <TextField aria-label="Field name" placeholder="Field name" value={row.label} onChange={(v) => patch(row.id, { label: v })} />
          <TextField aria-label="Value" placeholder="Value" value={row.value} onChange={(v) => patch(row.id, { value: v })} />
          {sources === undefined ? null : (
            <Button variant="quiet" onPress={() => onCustom(custom.filter((r) => r.id !== row.id))}>
              Remove
            </Button>
          )}
        </div>
      ))}
      <div>
        <Button variant="quiet" onPress={() => onCustom([...custom, { id: Math.max(0, ...custom.map((r) => r.id)) + 1, label: '', value: '' }])}>
          Add field
        </Button>
      </div>
    </div>
  );
}
