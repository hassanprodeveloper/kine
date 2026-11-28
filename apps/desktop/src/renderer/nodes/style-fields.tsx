// The five fields of a style block (DL-15, 02 §3), used by the per-scene style override in the Scenes node.
// Moved out of the removed Style node (S2-T02, W1: the canvas has no Style node); not a node file.
import { Input, TextArea } from '../ui';
import styles from './style-fields.module.css';

/** The five stored fields of `project.style_json` (02 §3). */
export const STYLE_KEYS = ['lens', 'lighting', 'palette', 'filmLook', 'freeText'] as const;
export type StyleKey = (typeof STYLE_KEYS)[number];
export type StyleDraft = Record<StyleKey, string>;

const LABELS: Record<StyleKey, string> = {
  lens: 'Lens',
  lighting: 'Lighting',
  palette: 'Palette',
  filmLook: 'Film look',
  freeText: 'Free text',
};

/** A stored block as form text: unset fields are empty strings. */
export function toStyleDraft(style: unknown): StyleDraft {
  const s = (typeof style === 'object' && style !== null ? style : {}) as Record<string, unknown>;
  const out = {} as StyleDraft;
  for (const k of STYLE_KEYS) out[k] = typeof s[k] === 'string' ? (s[k] as string) : '';
  return out;
}

export const isStyleEmpty = (style: unknown): boolean => STYLE_KEYS.every((k) => toStyleDraft(style)[k].trim() === '');

export interface StyleFieldsProps {
  draft: StyleDraft;
  disabled?: boolean;
  onChange(draft: StyleDraft): void;
}

/** The five fields of the per-scene override editor. */
export function StyleFields({ draft, disabled = false, onChange }: StyleFieldsProps) {
  return (
    <div className={`${styles['form']} nodrag nowheel`}>
      {STYLE_KEYS.map((k) => (
        <label key={k} className={styles['field']}>
          {LABELS[k]}
          {k === 'freeText' ? (
            <TextArea value={draft[k]} disabled={disabled} onChange={(e) => onChange({ ...draft, [k]: e.target.value })} />
          ) : (
            <Input value={draft[k]} disabled={disabled} onChange={(e) => onChange({ ...draft, [k]: e.target.value })} />
          )}
        </label>
      ))}
    </div>
  );
}
