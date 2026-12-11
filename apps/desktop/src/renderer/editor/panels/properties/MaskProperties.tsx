// Mask properties (E7-T03b, A-E7-8, A-E6-9): the one mask of a video, image or graphic, edited with kit controls; each committed change is one undoable command.
// Behaviour follows opencut-classic (pinned cf5e79e9) masks/components/masks-tab.tsx; the fields come from the mask params (labels as upstream).
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { EditorElement } from '@kine/schema';
import { Heading, IconButton, NumberField, Select, SelectItem, Switch, TextField } from '../../../ui/kit';
import { MASK_TYPES, getMaskDefinition, type MaskType } from '../../masks';
import { removeMask, setMask, updateMaskParams } from '../../masks/commands';
import { SYSTEM_FONTS } from '../../render/text/fonts';
import { useEditor } from '../../store/context';
import styles from '../panels.module.css';

const HEX = /^#[0-9a-fA-F]{6}$/;
const MASKABLE = new Set(['video', 'image', 'graphic']);
export const hasMask = (e: EditorElement): boolean => MASKABLE.has(e.type);

const BOX_TYPES = new Set<MaskType>(['cinematic-bars', 'rectangle', 'ellipse', 'heart', 'diamond', 'star']);
const ALIGNS = [['inside', 'Inside'], ['center', 'Centre'], ['outside', 'Outside']] as const;

/** A colour field: commits on blur or Enter when valid. */
function ColorField({ label, value, onCommit }: { label: string; value: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setDraft(value);
  }
  const invalid = !HEX.test(draft);
  const commit = () => {
    if (!invalid && draft.toLowerCase() !== value.toLowerCase()) onCommit(draft.toLowerCase());
  };
  return (
    <TextField label={label} value={draft} onChange={setDraft} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} isInvalid={invalid} errorMessage="Use a colour as #rrggbb" validationBehavior="aria" />
  );
}

/** A text field that commits on blur or Enter. */
function CommitText({ label, value, onCommit }: { label: string; value: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setDraft(value);
  }
  const commit = () => { if (draft !== value) onCommit(draft); };
  return <TextField label={label} value={draft} onChange={setDraft} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />;
}

export default function MaskProperties({ element }: { element: EditorElement }) {
  const execute = useEditor((s) => s.execute);
  const mask = ('masks' in element ? element.masks : undefined)?.[0];
  const params = (mask?.params ?? {}) as Record<string, unknown>;
  const types = mask?.type === 'freeform' ? MASK_TYPES : MASK_TYPES.filter((t) => t !== 'freeform');
  const patch = (p: Record<string, unknown>) => execute(updateMaskParams(element.id, p));
  const num = (key: string, label: string, extra: { min?: number; step?: number } = {}) => {
    const now = params[key] as number;
    return (
      <NumberField
        key={key}
        label={label}
        minValue={extra.min}
        step={extra.step ?? 0.01}
        value={now}
        onChange={(v) => { if (Number.isFinite(v) && v !== now) patch({ [key]: v }); }}
      />
    );
  };
  const fonts = SYSTEM_FONTS.includes(params['fontFamily'] as string) || typeof params['fontFamily'] !== 'string' ? SYSTEM_FONTS : [params['fontFamily'] as string, ...SYSTEM_FONTS];
  return (
    <div role="group" aria-labelledby={`mask-${element.id}`} className={styles.group}>
      <Heading level={4} id={`mask-${element.id}`} className={styles.groupTitle}>Mask</Heading>
      <div className={styles.effectRow}>
        <Select
          className={`react-aria-Select ${styles.field}`}
          label="Mask type"
          selectedKey={mask?.type ?? 'none'}
          onSelectionChange={(k) => {
            if (k === null || String(k) === (mask?.type ?? 'none')) return;
            execute(k === 'none' ? removeMask(element.id) : setMask(element.id, String(k) as MaskType));
          }}
        >
          <SelectItem id="none" textValue="None">None</SelectItem>
          {types.map((t) => <SelectItem key={t} id={t} textValue={getMaskDefinition(t).name}>{getMaskDefinition(t).name}</SelectItem>)}
        </Select>
        {mask === undefined ? null : <IconButton icon={Trash2} aria-label="Remove mask" onPress={() => execute(removeMask(element.id))} />}
      </div>
      {mask === undefined ? null : (
        <>
          {num('centerX', 'Centre X')}
          {num('centerY', 'Centre Y')}
          {BOX_TYPES.has(mask.type) ? num('width', 'Width') : null}
          {BOX_TYPES.has(mask.type) ? num('height', 'Height') : null}
          {num('rotation', 'Rotation', { step: 1 })}
          {mask.type === 'text' || mask.type === 'freeform' ? num('scale', 'Scale') : null}
          {mask.type === 'text' ? (
            <>
              <CommitText label="Mask text" value={params['content'] as string} onCommit={(content) => patch({ content })} />
              <Select className={`react-aria-Select ${styles.field}`} label="Mask font" selectedKey={params['fontFamily'] as string} onSelectionChange={(k) => { if (k !== null && String(k) !== params['fontFamily']) patch({ fontFamily: String(k) }); }}>
                {fonts.map((f) => <SelectItem key={f} id={f} textValue={f}><span style={{ fontFamily: f }}>{f}</span></SelectItem>)}
              </Select>
            </>
          ) : null}
          {num('feather', 'Feather', { min: 0, step: 1 })}
          <Switch isSelected={params['inverted'] as boolean} onChange={(inverted) => patch({ inverted })}>Invert mask</Switch>
          {num('strokeWidth', 'Stroke width', { min: 0, step: 1 })}
          <ColorField label="Stroke colour" value={params['strokeColor'] as string} onCommit={(strokeColor) => patch({ strokeColor })} />
          <Select className={`react-aria-Select ${styles.field}`} label="Stroke position" selectedKey={params['strokeAlign'] as string} onSelectionChange={(k) => { if (k !== null && String(k) !== params['strokeAlign']) patch({ strokeAlign: String(k) }); }}>
            {ALIGNS.map(([id, name]) => <SelectItem key={id} id={id} textValue={name}>{name}</SelectItem>)}
          </Select>
        </>
      )}
    </div>
  );
}
