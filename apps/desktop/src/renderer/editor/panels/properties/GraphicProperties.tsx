// Graphic properties (E6-T03, A-E6-9): one kit field per param of the definition; each committed change is one undoable command.
import { useState } from 'react';
import type { EditorElement } from '@kine/schema';
import { Heading, NumberField, Select, SelectItem, Separator, Switch, TextField } from '../../../ui/kit';
import { getGraphicDefinition, resolveGraphicParams } from '../../render/graphics';
import type { ParamDefinition, ParamValue } from '../../render/graphics/params';
import { KeyframeToggle, useResolved } from './KeyframeToggle';
import { buildGraphicParamPath } from '../../animation';
import { updateElementCommand } from '../../overlays/update';
import { useEditor } from '../../store/context';
import styles from '../panels.module.css';

type GraphicElement = Extract<EditorElement, { type: 'graphic' }>;
const HEX = /^#[0-9a-fA-F]{6}$/;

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
      errorMessage="Use a colour as #rrggbb"
      validationBehavior="aria"
    />
  );
}

function ParamField({ def, value, onChange }: { def: ParamDefinition; value: ParamValue; onChange: (v: ParamValue) => void }) {
  if (typeof value === 'boolean') return <Switch isSelected={value} onChange={onChange}>{def.label}</Switch>;
  if (def.type === 'number') {
    const n = typeof value === 'number' ? value : def.default;
    return (
      <NumberField
        label={def.label}
        minValue={def.min}
        {...(def.max !== undefined ? { maxValue: def.max } : {})}
        step={def.step}
        value={n}
        onChange={(v) => { if (Number.isFinite(v) && v !== n) onChange(v); }}
      />
    );
  }
  if (def.type === 'color') return <ColorField label={def.label} value={String(value)} onCommit={onChange} />;
  return (
    <Select className={`react-aria-Select ${styles.field}`} label={def.label} selectedKey={String(value)} onSelectionChange={(k) => { if (k !== null && String(k) !== String(value)) onChange(String(k)); }}>
      {def.options.map((o) => (
        <SelectItem key={o.value} id={o.value} textValue={o.label}>{o.label}</SelectItem>
      ))}
    </Select>
  );
}

export default function GraphicProperties({ element }: { element: GraphicElement }) {
  const execute = useEditor((s) => s.execute);
  const definition = getGraphicDefinition(element.definitionId);
  const resolved = useResolved(element);
  const values = resolveGraphicParams(definition, resolved.params ?? element.params);
  const ungrouped = definition.params.filter((p) => p.group === undefined);
  const stroke = definition.params.filter((p) => p.group === 'stroke');
  const field = (def: ParamDefinition) => {
    const value = values[def.key] ?? def.default;
    const control = <ParamField def={def} value={value} onChange={(v) => execute(updateElementCommand(element.id, { params: { [def.key]: v } }, def.label))} />;
    // Numbers and colours animate (A-E7-9); switches and selects do not.
    if (def.type !== 'number' && def.type !== 'color') return <div key={def.key}>{control}</div>;
    return (
      <div key={def.key} className={styles.fieldRow}>
        {control}
        <KeyframeToggle element={element} paths={buildGraphicParamPath(def.key)} label={def.label} />
      </div>
    );
  };
  return (
    <div className={styles.props}>
      <Heading level={3} className={styles.clipName}>{element.name}</Heading>
      {ungrouped.map(field)}
      {stroke.length > 0 ? (
        <>
          <Separator className={styles.sep} />
          {stroke.map(field)}
        </>
      ) : null}
    </div>
  );
}
