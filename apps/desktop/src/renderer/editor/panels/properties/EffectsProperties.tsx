// Effects and Film properties (E7-T02c, A-E6-9, A-E7-6): kit controls only; each committed change is one undoable command.
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { formatTimecode, type EditorBackground, type EditorElement } from '@kine/schema';
import { Heading, IconButton, NumberField, Select, SelectItem, Separator, Switch, Text, TextField } from '../../../ui/kit';
import { effectDefinitions } from '../../effects/definitions';
import { removeEffect, setBackground, setEffectEnabled, updateEffectParams } from '../../effects/commands';
import { updateElementCommand } from '../../overlays/update';
import { BLACK } from '../../render/graphics/params';
import { buildEffectParamPath } from '../../animation';
import { useEditor } from '../../store/context';
import { KeyframeToggle, useResolved } from './KeyframeToggle';
import styles from '../panels.module.css';

const HEX = /^#[0-9a-fA-F]{6}$/;
const VISUAL = new Set(['video', 'image', 'text', 'sticker', 'graphic']);
export const hasEffects = (e: EditorElement): boolean => VISUAL.has(e.type);

/** The Effects group of a visual element: per effect an enable switch, an intensity field and a remove button. */
export default function EffectsProperties({ element }: { element: EditorElement }) {
  const execute = useEditor((s) => s.execute);
  const resolved = useResolved(element);
  const animations = (element as { animations?: Record<string, unknown> }).animations;
  const shown = (id: string, base: number) => resolved.effects?.find((e) => e.id === id)?.params.intensity ?? base;
  const effects = ('effects' in element ? element.effects : undefined) ?? [];
  return (
    <div role="group" aria-labelledby={`effects-${element.id}`} className={styles.group}>
      <Heading level={4} id={`effects-${element.id}`} className={styles.groupTitle}>Effects</Heading>
      {effects.length === 0 ? <Text className={styles.quiet}>No effects</Text> : null}
      {effects.map((fx) => {
        const def = effectDefinitions[fx.type];
        const p = def.params[0]!;
        return (
          <div key={fx.id} className={styles.group}>
            <div className={styles.effectRow}>
              <Switch isSelected={fx.enabled} onChange={(on) => execute(setEffectEnabled(element.id, fx.id, on))}>{`${def.name} enabled`}</Switch>
              <IconButton icon={Trash2} aria-label={`Remove ${def.name}`} onPress={() => execute(removeEffect(element.id, fx.id))} />
            </div>
            <div className={styles.fieldRow}>
              <NumberField
                label={`${def.name} intensity`}
                minValue={p.min}
                maxValue={p.max}
                step={p.step}
                value={shown(fx.id, fx.params.intensity)}
                onChange={(v) => {
                  if (!Number.isFinite(v) || v === shown(fx.id, fx.params.intensity)) return;
                  // A channel on intensity takes a key at the playhead (A-E7-9); otherwise the base value changes.
                  if (animations?.[buildEffectParamPath(fx.id, 'intensity')] !== undefined) execute(updateElementCommand(element.id, { effectParams: { [fx.id]: { intensity: v } } }, 'Effect intensity'));
                  else execute(updateEffectParams(element.id, fx.id, { intensity: v }));
                }}
              />
              <KeyframeToggle element={element} paths={buildEffectParamPath(fx.id, 'intensity')} label={`${def.name} intensity`} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** An `effect` element: the timing rows plus Intensity. */
export function EffectLayerProperties({ element }: { element: Extract<EditorElement, { type: 'effect' }> }) {
  const execute = useEditor((s) => s.execute);
  const fps = useEditor((s) => s.fps);
  const p = effectDefinitions[element.effectType].params[0]!;
  return (
    <div className={styles.props}>
      <Heading level={3} className={styles.clipName}>{element.name}</Heading>
      <dl className={styles.dl}>
        {[['Start', formatTimecode(element.startTime, fps)], ['Duration', formatTimecode(element.duration, fps)], ['End', formatTimecode(element.startTime + element.duration, fps)]].map(([label, value]) => (
          <div key={label} className={styles.pair}>
            <dt><Text className={styles.label}>{label}</Text></dt>
            <dd><Text className={styles.value}>{value}</Text></dd>
          </div>
        ))}
      </dl>
      <Separator className={styles.sep} />
      <NumberField
        label="Intensity"
        minValue={p.min}
        maxValue={p.max}
        step={p.step}
        value={element.params.intensity}
        onChange={(v) => { if (Number.isFinite(v) && v !== element.params.intensity) execute(updateEffectParams(element.id, null, { intensity: v })); }}
      />
    </div>
  );
}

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

/** The Film group (nothing selected): the project background, Black (absent), Colour or Blur. */
export function FilmProperties() {
  const execute = useEditor((s) => s.execute);
  const background: EditorBackground | undefined = useEditor((s) => s.project.background);
  const kind = background?.type ?? 'black';
  return (
    <div role="group" aria-labelledby="film-group" className={styles.group}>
      <Heading level={4} id="film-group" className={styles.groupTitle}>Film</Heading>
      <Select
        className={`react-aria-Select ${styles.field}`}
        label="Background"
        selectedKey={kind}
        onSelectionChange={(k) => {
          if (k === null || String(k) === kind) return;
          execute(setBackground(k === 'color' ? { type: 'color', color: BLACK } : k === 'blur' ? { type: 'blur', intensity: 10 } : undefined));
        }}
      >
        <SelectItem id="black" textValue="Black">Black</SelectItem>
        <SelectItem id="color" textValue="Colour">Colour</SelectItem>
        <SelectItem id="blur" textValue="Blur">Blur</SelectItem>
      </Select>
      {background?.type === 'color' ? <ColorField label="Background colour" value={background.color} onCommit={(color) => execute(setBackground({ type: 'color', color }))} /> : null}
      {background?.type === 'blur' ? (
        <NumberField
          label="Background blur"
          minValue={0}
          maxValue={500}
          step={10}
          value={background.intensity}
          onChange={(v) => { if (Number.isFinite(v) && v !== background.intensity) execute(setBackground({ type: 'blur', intensity: v })); }}
        />
      ) : null}
    </div>
  );
}
