// U11-T03 (DL-130): the per-model settings panel. One summary chip ("16:9 · 10 s · 720p") opens a popover with a
// section for each of the selected model's option specs (DL-44: only declared options). Switches stay on the bar.
import type { OptionSpec } from '@kine/schema';
import { Icon } from '../../shell/icons';
import { Button, Dialog, DialogTrigger, Popover, Select, SelectItem, Slider, TextField, ToggleButton, ToggleButtonGroup } from '../../ui/kit';
import { controlFor, panelSpecs, ratioGlyph, settingsSummary, type OptionValues } from './logic';
import css from './SettingsPanel.module.css';

export interface SettingsPanelProps {
  specs: readonly OptionSpec[];
  values: OptionValues;
  onChange(key: string, value: string | number | boolean): void;
}

/** A small outline box in the option's aspect ratio, longest side 16 px. */
function RatioGlyph({ value }: { value: unknown }) {
  const r = ratioGlyph(value);
  if (r === null) return <span className={css['glyph']} data-auto aria-hidden />;
  const k = 16 / Math.max(r.w, r.h);
  return <span className={css['glyph']} aria-hidden style={{ width: Math.round(r.w * k), height: Math.round(r.h * k) }} />;
}

function Section({ spec, value, onChange }: { spec: OptionSpec; value: unknown; onChange(v: string | number | boolean): void }) {
  const control = controlFor(spec);
  const choices = spec.options ?? [];
  if (control === 'slider') {
    return (
      <Slider
        label={spec.label}
        minValue={spec.min ?? 0}
        maxValue={spec.max ?? 100}
        step={spec.step ?? 1}
        value={typeof value === 'number' ? value : Number(spec.default)}
        onChange={(v) => onChange(v as number)}
      />
    );
  }
  if (control === 'text') {
    return <TextField label={spec.label} value={typeof value === 'string' ? value : ''} onChange={onChange} />;
  }
  if (control === 'select') {
    return (
      <Select
        label={spec.label}
        selectedKey={String(value)}
        onSelectionChange={(k) => {
          const o = choices.find((c) => String(c.value) === String(k));
          if (o !== undefined) onChange(o.value);
        }}
      >
        {choices.map((o) => (
          <SelectItem key={String(o.value)} id={String(o.value)} textValue={o.label}>
            {o.label}
          </SelectItem>
        ))}
      </Select>
    );
  }
  const withGlyph = choices.some((o) => ratioGlyph(o.value) !== null);
  return (
    <div className={css['section']} role="group" aria-label={spec.label}>
      <span className="k-overline">{spec.label}</span>
      <ToggleButtonGroup
        aria-label={spec.label}
        className={css['tiles']}
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[String(value)]}
        onSelectionChange={(keys) => {
          const o = choices.find((c) => String(c.value) === [...keys][0]);
          if (o !== undefined) onChange(o.value);
        }}
      >
        {choices.map((o) => (
          <ToggleButton key={String(o.value)} id={String(o.value)} variant="secondary" className={css['tile']}>
            {withGlyph ? <RatioGlyph value={o.value} /> : null}
            {o.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </div>
  );
}

export function SettingsPanel({ specs, values, onChange }: SettingsPanelProps) {
  const shown = panelSpecs(specs);
  if (shown.length === 0) return null;
  return (
    <DialogTrigger>
      <Button size="sm" data-testid="settings-chip">
        {settingsSummary(specs, values)}
        <Icon name="chevd" size={13} />
      </Button>
      <Popover placement="bottom start" hideArrow className={css['popover']}>
        <Dialog aria-label="Settings" className={css['dialog']}>
          {shown.map((s) => (
            <Section key={s.key} spec={s} value={values[s.key] ?? s.default} onChange={(v) => onChange(s.key, v)} />
          ))}
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}
