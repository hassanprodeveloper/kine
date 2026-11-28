// Hero composer, k-composer (Composer.md; markup from home-a-history.html; model menu from home-spec.html). H1, H3, G2.
// The send key is Unspecified (behavior-and-motion.md §6): the textarea has no key handler. Model-menu search: not built.
import { Fragment, useRef, useState } from 'react';
import { Icon } from '../../shell/icons';
import { groupByProvider } from './logic';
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
  onRemoveRef(id: string): void;
  onTagRef(id: string, tag: RefTag): void;
  prompt: string;
  onPrompt(text: string): void;
  onRefine?(): void;
  onSend?(): void;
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
      <RefsStrip refs={p.refs} model={model} type={p.type} onAdd={p.onAddRef} onRemove={p.onRemoveRef} onTag={p.onTagRef} />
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
        {(model?.options ?? []).map((o) => (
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
        <button className="k-iconbtn" style={{ border: '1px solid var(--border-control)' }} aria-label="Refine prompt with Claude" onClick={p.onRefine}>
          <Icon name="sparkle" size={16} />
        </button>
        <button className="k-iconbtn k-iconbtn--round k-iconbtn--send" aria-label={p.type === 'video' ? 'Generate video' : 'Generate image'} onClick={p.onSend}>
          <Icon name="arrowup" size={18} />
        </button>
      </div>
    </div>
  );
}
