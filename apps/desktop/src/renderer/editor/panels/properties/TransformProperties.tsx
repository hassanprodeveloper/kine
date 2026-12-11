// Transform properties (E6-T04, A-E6-9, A-E6-10): the keyboard path for the preview handles. Kit controls only; each committed field is one undoable command.
import { identityTransform, type EditorElement, type EditorTransform } from '@kine/schema';
import { Button, Heading, NumberField } from '../../../ui/kit';
import { KeyframeToggle, useResolved } from './KeyframeToggle';
import { updateElementCommand } from '../../overlays/update';
import { useEditor } from '../../store/context';
import styles from '../panels.module.css';

const VISUAL = new Set(['video', 'image', 'text', 'sticker', 'graphic']);
export const hasTransform = (e: EditorElement): boolean => VISUAL.has(e.type);

const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits;

export default function TransformProperties({ element }: { element: EditorElement }) {
  const execute = useEditor((s) => s.execute);
  const resolved = useResolved(element);
  const t: EditorTransform = resolved.transform ?? identityTransform();
  const opacity = resolved.opacity;
  const isIdentity = t.x === 0 && t.y === 0 && t.scaleX === 1 && t.scaleY === 1 && t.rotate === 0 && opacity === 1;
  const patch = (transform: Partial<EditorTransform>, label: string) => execute(updateElementCommand(element.id, { transform }, label));
  const num = (v: number, now: number) => Number.isFinite(v) && v !== now;
  return (
    <div role="group" aria-labelledby={`transform-${element.id}`} className={styles.group}>
      <Heading level={4} id={`transform-${element.id}`} className={styles.groupTitle}>Transform</Heading>
      <div className={styles.fieldRow}>
        <NumberField label="Position X" step={1} value={t.x} onChange={(v) => { if (num(v, t.x)) patch({ x: round(v, 2) }, 'Position X'); }} />
        <KeyframeToggle element={element} paths="transform.x" label="Position X" />
      </div>
      <div className={styles.fieldRow}>
        <NumberField label="Position Y" step={1} value={t.y} onChange={(v) => { if (num(v, t.y)) patch({ y: round(v, 2) }, 'Position Y'); }} />
        <KeyframeToggle element={element} paths="transform.y" label="Position Y" />
      </div>
      <div className={styles.fieldRow}>
        <NumberField
          label="Scale"
          minValue={1}
          maxValue={1000}
          step={1}
          value={round(t.scaleX * 100, 2)}
          onChange={(v) => { if (num(v, round(t.scaleX * 100, 2))) patch({ scaleX: round(v / 100, 4), scaleY: round(v / 100, 4) }, 'Scale'); }}
        />
        <KeyframeToggle element={element} paths={['transform.scaleX', 'transform.scaleY']} label="Scale" />
      </div>
      <div className={styles.fieldRow}>
        <NumberField label="Rotation" minValue={-360} maxValue={360} step={1} value={t.rotate} onChange={(v) => { if (num(v, t.rotate)) patch({ rotate: round(v, 2) }, 'Rotation'); }} />
        <KeyframeToggle element={element} paths="transform.rotate" label="Rotation" />
      </div>
      <div className={styles.fieldRow}>
        <NumberField
          label="Opacity"
          minValue={0}
          maxValue={100}
          step={1}
          value={round(opacity * 100, 2)}
          onChange={(v) => { if (num(v, round(opacity * 100, 2))) execute(updateElementCommand(element.id, { opacity: round(v / 100, 4) }, 'Opacity')); }}
        />
        <KeyframeToggle element={element} paths="opacity" label="Opacity" />
      </div>
      <Button variant="secondary" isDisabled={isIdentity} onPress={() => execute(updateElementCommand(element.id, { transform: identityTransform(), opacity: 1 }, 'Reset transform'))}>Reset transform</Button>
    </div>
  );
}
