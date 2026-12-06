// Hero composer, k-composer (Composer.md; markup from home-a-history.html; model menu from home-spec.html). H1, H3, G2.
// The send key is Unspecified (behavior-and-motion.md §6): the textarea has no key handler. Model-menu search: ModelPicker (U11-T02).
import { ArrowUp, Volume2, VolumeX } from 'lucide-react';
import type { OptionSpec } from '@kine/schema';
import { Icon } from '../../shell/icons';
import { SkillPicker } from '../../skills/SkillPicker';
import { toast } from '../../ui/Toast';
import { Button, IconButton, Menu, MenuItem, MenuTrigger, TextArea, ToggleButton, ToggleButtonGroup } from '../../ui/kit';
import { reconcileOptions, type OptionValues } from './logic';
import { ModelPicker } from './ModelPicker';
import { SettingsPanel } from './SettingsPanel';
import css from './Composer.module.css';
import { RefsStrip } from './RefsStrip';
import type { MediaType, RefTag, StudioModel, StudioRef } from './types';

export interface ComposerProps {
  type: MediaType;
  onType(t: MediaType): void;
  /** Models of providers with a saved key (H3); the menu filters them by type. */
  models: readonly StudioModel[];
  modelId: string | null;
  onModel(id: string): void;
  onManageProviders?(): void;
  refs: readonly StudioRef[];
  onAddRef?(): void;
  /** H4: files dropped on the strip. */
  onDropFiles?(files: readonly File[]): void;
  /** H4: an add was blocked by the limit; the counter turns to warning-text. */
  limitHit?: boolean;
  onRemoveRef(id: string): void;
  onTagRef(id: string, tag: RefTag): void;
  /** U11: drag-to-reorder; the moved tile ids land before or after the target. */
  onReorderRefs?(keys: readonly string[], target: string, position: 'before' | 'after'): void;
  prompt: string;
  onPrompt(text: string): void;
  /** Current option values by spec key (H2); only used when the model carries `specs`. */
  options?: OptionValues;
  onOption?(key: string, value: string | number | boolean): void;
  /** Refine toggle (H7: sent with the generation). */
  refine?: boolean;
  onRefine?(): void;
  /** Skills picker beside Refine (`studio.refinePrompt`, saved in the app setting; SK1, H8). Off in the static fixtures. */
  showSkills?: boolean;
  onSend?(): void;
  /** False greys the send button (no model or an empty prompt); the fixture leaves it out. */
  canSend?: boolean;
}

/** The chip text for a spec's current value: the option label, "<label> on/off" for a switch. */
export function optionLabel(spec: OptionSpec, v: unknown): string {
  if (spec.type === 'bool') return `${spec.label} ${v === true ? 'on' : 'off'}`;
  return spec.options?.find((o) => o.value === v)?.label ?? String(v ?? spec.default);
}

/** H2 (A-11): the toast for options a model change reset; the title names each option and its new value, from option labels only. Null when nothing changed. */
export function fallbackToast(specs: readonly OptionSpec[], current: Readonly<Record<string, unknown>>): { title: string } | null {
  const { values, changed } = reconcileOptions(specs, current);
  if (changed.length === 0) return null;
  const parts = specs.filter((s) => changed.includes(s.label)).map((s) => `${s.label} ${optionLabel(s, values[s.key])}`);
  return { title: parts.join(', ') };
}

/** One option chip (H2): a switch is a toggle; a list opens a kit menu (G2 keys). */
function OptionChip({ spec, value, onChange }: { spec: OptionSpec; value: unknown; onChange(v: string | number | boolean): void }) {
  const label = optionLabel(spec, value);
  if (spec.type === 'bool') {
    return (
      // U11: audio is a speaker icon (on or off); its name still reads "Audio on" / "Audio off".
      <ToggleButton variant="secondary" data-option={spec.key} aria-label={spec.key === 'audio' ? label : undefined} isSelected={value === true} onChange={(on) => onChange(on)}>
        {spec.key === 'audio' ? value === true ? <Volume2 size={16} /> : <VolumeX size={16} /> : label}
      </ToggleButton>
    );
  }
  const choices = spec.options ?? [];
  const chip = (
    <Button size="sm" data-option={spec.key}>
      {label}
    </Button>
  );
  if (choices.length === 0) return chip;
  return (
    <MenuTrigger>
      {chip}
      <Menu aria-label={spec.label} selectionMode="single" selectedKeys={[String(value)]}>
        {choices.map((o) => (
          <MenuItem key={String(o.value)} id={String(o.value)} textValue={o.label} onAction={() => onChange(o.value)}>
            {o.label}
          </MenuItem>
        ))}
      </Menu>
    </MenuTrigger>
  );
}

export function Composer(p: ComposerProps) {
  const model = p.models.find((m) => m.id === p.modelId);

  const chipContent = <>{model?.name ?? 'No model'}</>;

  return (
    <div className={css['wrap']}>
      <ToggleButtonGroup
        className={css['type']}
        aria-label="Type"
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[p.type]}
        onSelectionChange={(keys) => {
          const t = [...keys][0];
          if (t === 'image' || t === 'video') p.onType(t);
        }}
      >
        {(['image', 'video'] as const).map((t) => (
          <ToggleButton key={t} id={t} variant="secondary">
            <Icon name={t === 'image' ? 'image' : 'film'} size={14} />
            {t === 'image' ? 'Image' : 'Video'}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <div className={`k-composer ${css['card']}`} data-testid="composer">
        <div className={css['top']} data-stacked={p.refs.length > 0 || undefined}>
          <RefsStrip refs={p.refs} model={model} type={p.type} onAdd={p.onAddRef} onDropFiles={p.onDropFiles} limitHit={p.limitHit} onRemove={p.onRemoveRef} onTag={p.onTagRef} onReorder={p.onReorderRefs} />
          <TextArea className={css.prompt} aria-label="Prompt" placeholder="Describe what to generate" value={p.prompt} onChange={p.onPrompt} />
        </div>
      <div className={`k-composer__bar ${css.bar}`}>
        {model === undefined ? (
          // H1: with no model of this type configured, the chip reads "No model" and opens Manage providers.
          <Button size="sm" data-testid="model-chip" onPress={() => p.onManageProviders?.()}>
            {chipContent}
          </Button>
        ) : (
          <ModelPicker
            models={p.models}
            type={p.type}
            selectedId={p.modelId}
            onManageProviders={p.onManageProviders}
            onPick={(m) => {
              const t = fallbackToast(m.specs ?? [], p.options ?? {});
              if (t !== null && m.id !== p.modelId) toast(t);
              p.onModel(m.id);
            }}
          />
        )}
        {model?.specs !== undefined ? (
          <SettingsPanel specs={model.specs} values={{ ...Object.fromEntries(model.specs.map((x) => [x.key, x.default])), ...p.options } as OptionValues} onChange={(k, v) => p.onOption?.(k, v)} />
        ) : null}
        {(model?.specs ?? [])
          .filter((sp) => sp.type === 'bool')
          .map((sp) => (
            <OptionChip key={sp.key} spec={sp} value={p.options?.[sp.key] ?? sp.default} onChange={(v) => p.onOption?.(sp.key, v)} />
          ))}
        {(model?.specs !== undefined ? [] : (model?.options ?? [])).map((o) => (
          <Button key={o.label} size="sm">
            {o.icon !== undefined ? <Icon name={o.icon} size={14} /> : null}
            {o.label}
          </Button>
        ))}
        <div className={css.trail}>
          {p.showSkills === true ? <SkillPicker label="Skills" scope={{ stepId: 'studio.refinePrompt' }} /> : null}
          <ToggleButton variant="secondary" aria-label="Refine prompt with Claude" isSelected={p.refine === true} onChange={() => p.onRefine?.()}>
            <Icon name="sparkle" size={16} />
          </ToggleButton>
          <IconButton variant="primary" icon={ArrowUp} aria-label={p.type === 'video' ? 'Generate video' : 'Generate image'} isDisabled={p.canSend === false} onPress={p.onSend} />
        </div>
      </div>
      </div>
    </div>
  );
}
