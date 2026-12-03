// Hero composer, k-composer (Composer.md; markup from home-a-history.html; model menu from home-spec.html). H1, H3, G2.
// The send key is Unspecified (behavior-and-motion.md §6): the textarea has no key handler. Model-menu search: not built.
import { Fragment, useRef, useState } from 'react';
import type { OptionSpec } from '@kine/schema';
import { Icon } from '../../shell/icons';
import { SkillPicker } from '../../skills/SkillPicker';
import { toast } from '../../ui/Toast';
import { groupByProvider, reconcileOptions, type OptionValues } from './logic';
import { useMenuKeys } from './menu-keys';
import { RefsStrip } from './RefsStrip';
import type { MediaType, RefTag, StudioModel, StudioRef } from './types';

const chipStyle = { whiteSpace: 'nowrap', gap: 6 } as const;
const segStyle = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, whiteSpace: 'nowrap' } as const;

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

/** One option chip (H2): a switch toggles on click; a list opens a k-menu (G2 keys). */
function OptionChip({ spec, value, onChange }: { spec: OptionSpec; value: unknown; onChange(v: string | number | boolean): void }) {
  const [open, setOpen] = useState(false);
  const chip = useRef<HTMLButtonElement>(null);
  const keys = useMenuKeys(open, () => setOpen(false), chip);
  const choices = spec.options ?? [];
  const onClick = (): void => {
    if (spec.type === 'bool') onChange(value !== true);
    else if (choices.length > 0) setOpen((o) => !o);
  };
  return (
    <span style={{ position: 'relative', display: 'inline-flex' }}>
      <button ref={chip} className="k-chip" style={chipStyle} aria-haspopup={spec.type === 'bool' ? undefined : 'menu'} aria-expanded={spec.type === 'bool' ? undefined : open} data-option={spec.key} onClick={onClick}>
        {spec.type === 'bool' && value === true && spec.key === 'audio' ? <Icon name="mic" size={14} /> : null}
        {optionLabel(spec, value)}
        {spec.type === 'bool' ? null : <Icon name="chevd" size={13} />}
      </button>
      {open ? (
        <div ref={keys.menu} className="k-menu" role="menu" aria-label={spec.label} onKeyDown={keys.onKeyDown} style={{ position: 'absolute', left: 0, top: '100%', zIndex: 'var(--z-popover)' }}>
          {choices.map((o) => (
            <button
              key={String(o.value)}
              className={o.value === value ? 'k-menu__item k-menu__item--on' : 'k-menu__item'}
              role="menuitem"
              onClick={() => {
                onChange(o.value);
                setOpen(false);
                chip.current?.focus();
              }}
            >
              <span>{o.label}</span>
              {o.value === value ? <Icon name="check" size={14} /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
}

export function Composer(p: ComposerProps) {
  const model = p.models.find((m) => m.id === p.modelId);
  const [open, setOpen] = useState(false);
  const chip = useRef<HTMLButtonElement>(null);
  const keys = useMenuKeys(open, () => setOpen(false), chip);

  const onChip = (): void => {
    // H1: with no model of this type configured, the chip reads "No model" and opens Manage providers.
    if (model === undefined) return p.onManageProviders?.();
    setOpen((o) => !o);
  };

  return (
    <div className="k-composer">
      <RefsStrip refs={p.refs} model={model} type={p.type} onAdd={p.onAddRef} onDropFiles={p.onDropFiles} limitHit={p.limitHit} onRemove={p.onRemoveRef} onTag={p.onTagRef} />
      <textarea aria-label="Prompt" placeholder="Describe what to generate" value={p.prompt} onChange={(e) => p.onPrompt(e.target.value)} />
      <div className="k-composer__bar">
        <div className="k-seg" role="group" aria-label="Type">
          {(['image', 'video'] as const).map((t) => (
            <button
              key={t}
              className={p.type === t ? 'k-seg__item k-seg__item--on' : 'k-seg__item'}
              aria-pressed={p.type === t}
              style={segStyle}
              onClick={() => p.onType(t)}
            >
              <Icon name={t === 'image' ? 'image' : 'film'} size={14} />
              {t === 'image' ? 'Image' : 'Video'}
            </button>
          ))}
        </div>
        <span style={{ position: 'relative', display: 'inline-flex' }}>
          <button
            ref={chip}
            className="k-chip"
            style={chipStyle}
            aria-haspopup="menu"
            aria-expanded={open}
            data-testid="model-chip"
            onClick={onChip}
          >
            {model !== undefined ? <span className="k-dot" style={{ color: 'var(--success)' }} /> : null}
            {model?.name ?? 'No model'}
            <Icon name="chevd" size={13} />
          </button>
          {open && model !== undefined ? (
            <div
              ref={keys.menu}
              className="k-menu k-menu--wide"
              role="menu"
              aria-label="Model"
              onKeyDown={keys.onKeyDown}
              style={{ position: 'absolute', left: 0, top: '100%', zIndex: 'var(--z-popover)' }}
            >
              {groupByProvider(p.models, p.type).map((g) => (
                <Fragment key={g.provider}>
                  <div className="k-menu__head">{g.provider}</div>
                  {g.models.map((m) => {
                    const on = m.id === p.modelId;
                    return (
                      <button
                        key={m.id}
                        className={on ? 'k-menu__item k-menu__item--on' : 'k-menu__item'}
                        role="menuitem"
                        onClick={() => {
                          const t = fallbackToast(m.specs ?? [], p.options ?? {});
                          if (t !== null && m.id !== p.modelId) toast(t);
                          p.onModel(m.id);
                          setOpen(false);
                          chip.current?.focus();
                        }}
                      >
                        <i className="k-dot" style={{ color: 'var(--success)', flex: 'none' }} />
                        <span>{m.name}</span>
                        <span className="k-node__sub">{m.sub}</span>
                        {on ? <Icon name="check" size={14} /> : null}
                      </button>
                    );
                  })}
                </Fragment>
              ))}
              <div className="k-menu__sep" />
              <button
                className="k-menu__item"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  p.onManageProviders?.();
                }}
              >
                <Icon name="key" size={15} />
                <span>Manage providers</span>
              </button>
            </div>
          ) : null}
        </span>
        {(model?.specs ?? []).map((sp) => (
          <OptionChip key={sp.key} spec={sp} value={p.options?.[sp.key] ?? sp.default} onChange={(v) => p.onOption?.(sp.key, v)} />
        ))}
        {(model?.specs !== undefined ? [] : (model?.options ?? [])).map((o) => (
          <button key={o.label} className="k-chip" style={chipStyle}>
            {o.icon !== undefined ? <Icon name={o.icon} size={14} /> : null}
            {o.label}
            <Icon name="chevd" size={13} />
          </button>
        ))}
        <button className="k-chip" style={{ ...chipStyle, padding: '0 10px' }} aria-label="More options">
          <Icon name="sliders" size={14} />
        </button>
        <span className="k-composer__spacer" />
        {p.showSkills === true ? <SkillPicker label="Skills" scope={{ stepId: 'studio.refinePrompt' }} /> : null}
        <button
          className={p.refine === true ? 'k-iconbtn k-iconbtn--active' : 'k-iconbtn'}
          style={{ border: '1px solid var(--border-control)' }}
          aria-label="Refine prompt with Claude"
          aria-pressed={p.refine === true}
          onClick={p.onRefine}
        >
          <Icon name="sparkle" size={16} />
        </button>
        <button className="k-iconbtn k-iconbtn--round k-iconbtn--send" aria-label={p.type === 'video' ? 'Generate video' : 'Generate image'} disabled={p.canSend === false} onClick={p.onSend}>
          <Icon name="arrowup" size={18} />
        </button>
      </div>
    </div>
  );
}
