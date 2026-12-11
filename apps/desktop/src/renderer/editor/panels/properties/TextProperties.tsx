// Text properties (E6-T02, A-E6-9): kit controls only; each committed change is one undoable command.
import { useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Bold, Italic, Underline } from 'lucide-react';
import { defaultTextStyle, type EditorElement, type EditorTextStyle } from '@kine/schema';
import type { Key } from 'react-aria-components/Select';
import { Heading, NumberField, Select, SelectItem, Separator, Switch, TextArea, TextField, ToggleButton, ToggleButtonGroup } from '../../../ui/kit';
import { SYSTEM_FONTS } from '../../render/text/fonts';
import { KeyframeToggle, useResolved } from './KeyframeToggle';
import { updateElementCommand, type ElementPatch } from '../../overlays/update';
import { useEditor } from '../../store/context';
import styles from '../panels.module.css';

type TextElement = Extract<EditorElement, { type: 'text' }>;
const HEX = /^#[0-9a-fA-F]{6}$/;
const COLOR_ERROR = 'Use a colour as #rrggbb';

/** A colour field: commits on blur or Enter when valid; an invalid draft shows the kit error and commits nothing. */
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
    <TextField
      label={label}
      value={draft}
      onChange={setDraft}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
      isInvalid={invalid}
      errorMessage={COLOR_ERROR}
      validationBehavior="aria"
    />
  );
}

export default function TextProperties({ element }: { element: TextElement }) {
  const execute = useEditor((s) => s.execute);
  const resolved = useResolved(element);
  const style: EditorTextStyle = resolved.style ?? element.style ?? defaultTextStyle();
  const [draft, setDraft] = useState(element.content);
  const [prevContent, setPrevContent] = useState(element.content);
  if (prevContent !== element.content) {
    setPrevContent(element.content);
    setDraft(element.content);
  }
  const run = (patch: ElementPatch, label: string) => execute(updateElementCommand(element.id, patch, label));
  const setStyle = (s: ElementPatch['style'], label: string) => run({ style: s }, label);
  const commitText = () => { if (draft !== element.content) run({ content: draft }, 'Edit text'); };

  const marks: string[] = [];
  if (style.fontWeight === 'bold') marks.push('bold');
  if (style.fontStyle === 'italic') marks.push('italic');
  if (style.textDecoration === 'underline') marks.push('underline');
  const onMarks = (keys: Set<Key>) => {
    const has = (k: string) => keys.has(k);
    if (has('bold') !== (style.fontWeight === 'bold')) setStyle({ fontWeight: has('bold') ? 'bold' : 'normal' }, 'Bold');
    else if (has('italic') !== (style.fontStyle === 'italic')) setStyle({ fontStyle: has('italic') ? 'italic' : 'normal' }, 'Italic');
    else if (has('underline') !== (style.textDecoration === 'underline')) setStyle({ textDecoration: has('underline') ? 'underline' : 'none' }, 'Underline');
  };
  const fonts = SYSTEM_FONTS.includes(style.fontFamily) ? SYSTEM_FONTS : [style.fontFamily, ...SYSTEM_FONTS];

  return (
    <div className={styles.props}>
      <Heading level={3} className={styles.clipName}>{element.name}</Heading>
      <TextArea
        label="Text"
        value={draft}
        onChange={setDraft}
        onBlur={commitText}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) commitText(); }}
      />
      <Separator className={styles.sep} />
      <Select className={`react-aria-Select ${styles.field}`} label="Font" selectedKey={style.fontFamily} onSelectionChange={(k) => { if (k !== null && String(k) !== style.fontFamily) setStyle({ fontFamily: String(k) }, 'Font'); }}>
        {fonts.map((f) => (
          <SelectItem key={f} id={f} textValue={f}><span style={{ fontFamily: f }}>{f}</span></SelectItem>
        ))}
      </Select>
      <NumberField label="Size" minValue={5} maxValue={300} value={style.fontSize} onChange={(v) => { if (Number.isFinite(v) && v !== style.fontSize) setStyle({ fontSize: v }, 'Size'); }} />
      <div className={styles.fieldRow}>
        <ColorField label="Color" value={style.color} onCommit={(v) => setStyle({ color: v }, 'Color')} />
        <KeyframeToggle element={element} paths="style.color" label="Color" />
      </div>
      <Separator className={styles.sep} />
      <ToggleButtonGroup aria-label="Style" selectionMode="multiple" selectedKeys={marks} onSelectionChange={(k) => onMarks(new Set(k))}>
        <ToggleButton id="bold" aria-label="Bold" variant="secondary"><Bold /></ToggleButton>
        <ToggleButton id="italic" aria-label="Italic" variant="secondary"><Italic /></ToggleButton>
        <ToggleButton id="underline" aria-label="Underline" variant="secondary"><Underline /></ToggleButton>
      </ToggleButtonGroup>
      <ToggleButtonGroup
        aria-label="Alignment"
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[style.textAlign]}
        onSelectionChange={(k) => { const v = [...k][0]; if (v !== undefined && v !== style.textAlign) setStyle({ textAlign: v as EditorTextStyle['textAlign'] }, 'Alignment'); }}
      >
        <ToggleButton id="left" aria-label="Align left" variant="secondary"><AlignLeft /></ToggleButton>
        <ToggleButton id="center" aria-label="Align center" variant="secondary"><AlignCenter /></ToggleButton>
        <ToggleButton id="right" aria-label="Align right" variant="secondary"><AlignRight /></ToggleButton>
      </ToggleButtonGroup>
      <Separator className={styles.sep} />
      <Switch isSelected={style.background.enabled} onChange={(on) => setStyle({ background: { enabled: on } }, 'Background')}>Background</Switch>
      {style.background.enabled ? (
        <>
          <div className={styles.fieldRow}>
            <ColorField label="Background color" value={style.background.color} onCommit={(v) => setStyle({ background: { color: v } }, 'Background color')} />
            <KeyframeToggle element={element} paths="style.background.color" label="Background color" />
          </div>
          <NumberField label="Corner radius" minValue={0} value={style.background.cornerRadius} onChange={(v) => { if (Number.isFinite(v) && v !== style.background.cornerRadius) setStyle({ background: { cornerRadius: v } }, 'Corner radius'); }} />
        </>
      ) : null}
    </div>
  );
}
