// Skill editor panel (skills-list-editor.html "Edit skill"; SK2, SK4). Name, Description, Instructions; Save skill is explicit, Cancel
// discards, Delete asks first. A built-in opens read-only with Duplicate. The drawn "Used for" field is not built (DL-68 (2)).
import { useState, type ReactNode } from 'react';
import { Icon } from '../shell/icons';
import type { SkillRowData } from './SkillList';

export interface SkillDraft {
  name: string;
  description: string;
  instructions: string;
}
export type SkillField = 'name' | 'description';
export interface FieldError {
  field: SkillField | null;
  message: string;
}

/** 11 §4 validation messages, by code. */
export const SKILL_MESSAGES: Record<string, string> = {
  name_format: 'Name must be lowercase letters, digits and single hyphens, 1–64 chars',
  name_taken: 'A skill with this name already exists',
  description_length: 'Description must be 1–1024 characters',
  xml_tags: "Name and description can't contain XML tags",
};
const FIELD_OF: Record<string, SkillField> = { name_format: 'name', name_taken: 'name', description_length: 'description', xml_tags: 'name' };

export const fieldError = (code: string): FieldError => ({ field: FIELD_OF[code] ?? null, message: SKILL_MESSAGES[code] ?? code });

/** The checks the engine repeats on save (11 §1, §4); the first failure, or null. */
export function validateDraft(d: SkillDraft, savedName?: string): FieldError | null {
  // An existing skill saved under its own name is not re-checked here; the engine is the judge of what is on disk.
  if (d.name !== savedName && (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.name) || d.name.length > 64)) return fieldError('name_format');
  if (d.description.length < 1 || d.description.length > 1024) return fieldError('description_length');
  if (/<[^>]*>/.test(d.name) || /<[^>]*>/.test(d.description)) return fieldError('xml_tags');
  return null;
}

export interface SkillEditorProps {
  /** The saved skill, or null for New skill. */
  skill: SkillRowData | null;
  busy?: boolean;
  /** An engine refusal to show under its field. */
  error?: FieldError | null;
  onSave(draft: SkillDraft): void;
  onCancel(): void;
  onDelete(): void;
  onDuplicate(): void;
}

const message = (e: FieldError | null | undefined, f: SkillField | null): string | null => (e && e.field === f ? e.message : null);

export function SkillEditor({ skill, busy = false, error = null, onSave, onCancel, onDelete, onDuplicate }: SkillEditorProps) {
  const saved: SkillDraft = { name: skill?.name ?? '', description: skill?.description ?? '', instructions: skill?.instructions ?? '' };
  const [draft, setDraft] = useState<SkillDraft>(saved);
  const [local, setLocal] = useState<FieldError | null>(null);
  const readOnly = skill?.builtIn === true;
  const isNew = skill === null;
  const shown = local ?? error;
  const set = (patch: Partial<SkillDraft>): void => {
    setDraft({ ...draft, ...patch });
    setLocal(null);
  };
  const save = (): void => {
    const bad = validateDraft(draft, skill?.name);
    setLocal(bad);
    if (bad === null) onSave(draft);
  };
  const cancel = (): void => {
    setDraft(saved);
    setLocal(null);
    onCancel();
  };
  const err = (f: SkillField | null): ReactNode => {
    const m = message(shown, f);
    return m === null ? null : (
      <div role="alert" className="body" style={{ color: 'var(--danger)', marginTop: 4 }}>
        {m}
      </div>
    );
  };
  return (
    <aside className="k-detail" style={{ flex: 'none' }} aria-label={isNew ? 'New skill' : 'Edit skill'}>
      <div className="k-inspector__head">
        <span style={{ color: 'var(--text-secondary)' }}>
          <Icon name="skills" size={17} />
        </span>
        <span className="k-inspector__title">{isNew ? 'New skill' : readOnly ? 'Skill' : 'Edit skill'}</span>
        {isNew ? null : readOnly ? (
          <span className="k-badge">
            <Icon name="lock" size={12} strokeWidth={2} />
            Built-in
          </span>
        ) : (
          <span className="k-badge k-badge--brand">Yours</span>
        )}
      </div>
      <div className="k-section">
        <div className="k-field">
          <label className="k-field__label" htmlFor="skill-name">Name</label>
          <div className="k-input">
            <input id="skill-name" value={draft.name} readOnly={readOnly} onChange={(e) => set({ name: e.target.value })} />
          </div>
          {err('name')}
        </div>
        <div className="k-field">
          <label className="k-field__label" htmlFor="skill-description">Description</label>
          <div className="k-input">
            <input id="skill-description" value={draft.description} readOnly={readOnly} onChange={(e) => set({ description: e.target.value })} />
          </div>
          {err('description')}
        </div>
        <div className="k-field">
          <label className="k-field__label" htmlFor="skill-instructions">Instructions</label>
          <div className="k-input k-input--area">
            <textarea id="skill-instructions" rows={7} style={{ height: 168 }} value={draft.instructions} readOnly={readOnly} onChange={(e) => set({ instructions: e.target.value })} />
          </div>
          {err(null)}
        </div>
      </div>
      <div style={{ flex: 1 }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 16px', borderTop: '1px solid var(--border)' }}>
        {readOnly ? (
          <>
            <span style={{ flex: 1 }} />
            <button type="button" className="k-btn k-btn--primary k-btn--sm" disabled={busy} onClick={onDuplicate}>
              Duplicate
            </button>
          </>
        ) : (
          <>
            {isNew ? null : (
              <button type="button" className="k-btn k-btn--danger k-btn--sm" disabled={busy} onClick={onDelete}>
                Delete
              </button>
            )}
            <span style={{ flex: 1 }} />
            <button type="button" className="k-btn k-btn--ghost k-btn--sm" onClick={cancel}>
              Cancel
            </button>
            <button type="button" className="k-btn k-btn--primary k-btn--sm" disabled={busy} onClick={save}>
              Save skill
            </button>
          </>
        )}
      </div>
    </aside>
  );
}
