// Subject fields form (13 §4 `sheet`): the fields extraction fills, missing ones marked, edits go to `subject.update`
// with `source: 'user'` set by the engine (Q-2-10: `missing` is computed there, never sent).
// The design has no fields form on the sheet node (MIGRATION.md §7): it is drawn with kit TextField / TextArea, the
// missing mark is a warning badge beside the label, and Save fields is a small primary kit Button (U7-T04).
import { useState } from 'react';
import { ALL_DESIGN_KEYS, DESIGN_FIELD_LABELS, DESIGN_FIELDS, type DesignKey, type SubjectKind } from '@kine/schema';
import { Badge } from '../ui';
import { Button, TextArea, TextField } from '../ui/kit';
import css from './VariantSection.module.css';

export const FIELD_KEYS = ['role', 'ageRange', 'look', 'personality', 'voiceDescription'] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];

export const FIELD_LABELS: Record<FieldKey, string> = {
  role: 'Role',
  ageRange: 'Age range',
  look: 'Look',
  personality: 'Personality',
  voiceDescription: 'Voice',
};

export interface StoredField {
  value: string | null;
  source?: string;
  missing?: boolean;
}
export type StoredFields = Record<string, StoredField | undefined>;

/** Keys with no value; the stored `missing` flag, or a null/blank value when a patch built the field without it. */
export function missingKeys(fields: StoredFields | undefined): FieldKey[] {
  return FIELD_KEYS.filter((k) => {
    const f = fields?.[k];
    return f === undefined || f.missing === true || f.value === null || f.value.trim() === '';
  });
}

/** Extraction keys and design-card keys (V4-T07, DL-115) share one draft; both live in `subject.fields_json`. */
export type AnyFieldKey = FieldKey | DesignKey;
const ALL_KEYS: readonly AnyFieldKey[] = [...FIELD_KEYS, ...ALL_DESIGN_KEYS];
export type FieldsDraft = Record<AnyFieldKey, string>;

export function toFieldsDraft(fields: StoredFields | undefined): FieldsDraft {
  const out = {} as FieldsDraft;
  for (const k of ALL_KEYS) out[k] = fields?.[k]?.value ?? '';
  return out;
}

export interface SubjectPatch {
  name?: string;
  fields?: Partial<Record<AnyFieldKey, string | null>>;
}

/** Only what changed; a cleared field is sent as null. Null when nothing changed or the name is blank. */
export function diffSubject(stored: { name: string; fields: StoredFields | undefined }, draft: { name: string; fields: FieldsDraft }): SubjectPatch | null {
  const patch: SubjectPatch = {};
  if (draft.name.trim() === '') return null;
  if (draft.name.trim() !== stored.name) patch.name = draft.name.trim();
  const base = toFieldsDraft(stored.fields);
  for (const k of ALL_KEYS) {
    if (draft.fields[k].trim() === base[k].trim()) continue;
    (patch.fields ??= {})[k] = draft.fields[k].trim() === '' ? null : draft.fields[k];
  }
  return patch.name === undefined && patch.fields === undefined ? null : patch;
}

export interface SubjectFieldsFormProps {
  kind: string;
  name: string;
  fields: StoredFields | undefined;
  busy: boolean;
  error: string | null;
  /** Resolves true when the engine accepted the edit; the draft is then dropped. */
  onSave(patch: SubjectPatch): Promise<boolean>;
}

export function SubjectFieldsForm(p: SubjectFieldsFormProps) {
  const [draft, setDraft] = useState<{ name: string; fields: FieldsDraft } | null>(null);
  const current = draft ?? { name: p.name, fields: toFieldsDraft(p.fields) };
  const patch = draft === null ? null : diffSubject({ name: p.name, fields: p.fields }, draft);
  const designKeys: readonly DesignKey[] = p.kind in DESIGN_FIELDS ? DESIGN_FIELDS[p.kind as SubjectKind] : [];
  const missing = new Set<string>(missingKeys(p.fields));
  return (
    <div className="nodrag nowheel" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }} data-testid="subject-fields">
      <TextField label="Name" value={current.name} isDisabled={p.busy} onChange={(v) => setDraft({ ...current, name: v })} />
      {FIELD_KEYS.map((k) => {
        const isMissing = missing.has(k);
        // DL-86: a field the extraction inferred says so until the user edits it (the draft differs from what is stored).
        const inferred = p.fields?.[k]?.source === 'inferred' && current.fields[k] === (p.fields[k]?.value ?? '');
        const Field = k === 'personality' || k === 'voiceDescription' ? TextArea : TextField;
        return (
          <div key={k} className={css['field']} data-missing={isMissing ? 'true' : 'false'}>
            <Field label={FIELD_LABELS[k]} value={current.fields[k]} isDisabled={p.busy} onChange={(v) => setDraft({ ...current, fields: { ...current.fields, [k]: v } })} />
            {isMissing ? (
              <span className={css['badge']}>
                <Badge tone="warning">Missing</Badge>
              </span>
            ) : null}
            {inferred ? (
              <span className="k-field__help" data-testid={`inferred-${k}`}>
                Inferred from the script
              </span>
            ) : null}
          </div>
        );
      })}
      {designKeys.length > 0 ? (
        <div className="k-section" data-testid="design-card">
          <div className="k-overline">Design card</div>
          {designKeys.map((k) => (
            <TextField key={k} label={DESIGN_FIELD_LABELS[k]} value={current.fields[k]} isDisabled={p.busy} onChange={(v) => setDraft({ ...current, fields: { ...current.fields, [k]: v } })} />
          ))}
        </div>
      ) : null}
      {p.error !== null ? (
        <div role="alert">
          <Badge tone="danger">{p.error}</Badge>
        </div>
      ) : null}
      <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
        <Button
          variant="primary"
          size="sm"
          isDisabled={p.busy || patch === null}
          onPress={() => {
            if (patch === null) return;
            void p.onSave(patch).then((ok) => {
              if (ok) setDraft(null);
            });
          }}
        >
          Save fields
        </Button>
      </div>
    </div>
  );
}
