// Style node (13 §4 `style`, DL-15): the one project-wide style block (lens, lighting, palette, film look, free text)
// added to every image and video prompt. Edited here; a scene can override it from its row in the Scenes node.
// The body renders only behind the unfinished-UI flag (Q-2-58, removed by 2.15).
import { useState } from 'react';
import { Palette } from 'lucide-react';
import { getKine } from '../kine';
import { useKine } from '../store';
import { CHARACTERS_FLAG, useDevFlag } from '../store/dev-flags';
import { Badge, Button, ICON, Input, Panel, TextArea } from '../ui';
import styles from './StyleNode.module.css';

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

/** The five fields; shared with the per-scene override editor. */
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

export interface StyleNodeViewProps {
  draft: StyleDraft;
  dirty: boolean;
  busy: boolean;
  error: string | null;
  onChange(draft: StyleDraft): void;
  onSave(): void;
}

/** Presentation only; the container below owns the store and the command. */
export function StyleNodeView(p: StyleNodeViewProps) {
  return (
    <Panel className={styles['node']} data-testid="style-node">
      <div className={styles['head']}>
        <div className={styles['title']}>
          <Palette {...ICON} />
          Style
        </div>
        {p.dirty ? <Badge tone="warning">Unsaved</Badge> : null}
      </div>
      <div className={styles['hint']}>Added to every image and video prompt. A scene can override it.</div>
      {p.error !== null ? (
        <div role="alert">
          <Badge tone="danger">{p.error}</Badge>
        </div>
      ) : null}
      <StyleFields draft={p.draft} disabled={p.busy} onChange={p.onChange} />
      <div className={styles['actions']}>
        <Button variant="primary" disabled={p.busy || !p.dirty} onClick={p.onSave}>
          Save style
        </Button>
      </div>
    </Panel>
  );
}


const sameDraft = (a: StyleDraft, b: StyleDraft): boolean => STYLE_KEYS.every((k) => a[k].trim() === b[k].trim());

export default function StyleNode() {
  const on = useDevFlag(CHARACTERS_FLAG);
  const projectId = useKine((s) => s.ui.projectId);
  const stored = useKine((s) => (projectId === null ? undefined : (s.entities['project']?.[projectId] as { style?: unknown } | undefined)?.style));
  const [edit, setEdit] = useState<StyleDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!on) return null;
  const saved = toStyleDraft(stored);
  const draft = edit ?? saved;
  const save = async (): Promise<void> => {
    if (projectId === null || edit === null) return;
    setBusy(true);
    setError(null);
    try {
      await getKine().command('style.update', { style: edit }, `project:${projectId}`);
      setEdit(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <StyleNodeView
      draft={draft}
      dirty={edit !== null && !sameDraft(edit, saved)}
      busy={busy}
      error={error}
      onChange={setEdit}
      onSave={() => void save()}
    />
  );
}
