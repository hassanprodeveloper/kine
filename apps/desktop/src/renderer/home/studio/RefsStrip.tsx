// References strip (home-a-history.html k-refs; tag menu from home-spec.html). H5 tag menu, H6 remove.
// Wheel scroll and drag-to-reorder are Unspecified (behavior-and-motion.md §6): not built.
import { useRef, useState } from 'react';
import { Icon } from '../../shell/icons';
import { pressKey } from '../../ui/pressKey';
import { refsCounter, tagChoices } from './logic';
import { useMenuKeys } from './menu-keys';
import type { MediaType, RefTag, StudioModel, StudioRef } from './types';

const TAG_LABEL: Record<RefTag, string> = { first: 'First frame', last: 'Last frame', ref: 'Reference' };

export interface RefsStripProps {
  refs: readonly StudioRef[];
  model: StudioModel | undefined;
  type: MediaType;
  onAdd?(): void;
  onDropFiles?(files: readonly File[]): void;
  /** H4: the last add was refused at the limit. */
  limitHit?: boolean;
  onRemove(id: string): void;
  onTag(id: string, tag: RefTag): void;
}

export function RefsStrip({ refs, model, type, onAdd, onDropFiles, limitHit, onRemove, onTag }: RefsStripProps) {
  const [menu, setMenu] = useState<{ id: string; left: number; top: number } | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const close = (): void => setMenu(null);
  const keys = useMenuKeys(menu !== null, close, opener);
  // H5: the tag menu is never shown in Image mode.
  const tagsActive = type === 'video';

  const openMenu = (id: string, tag: HTMLElement): void => {
    if (!tagsActive || wrap.current === null) return;
    if (menu?.id === id) return close();
    const w = wrap.current.getBoundingClientRect();
    const r = tag.getBoundingClientRect();
    opener.current = tag;
    setMenu({ id, left: r.left - w.left, top: r.bottom - w.top });
  };

  const current = refs.find((r) => r.id === menu?.id);

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
        <span className="k-overline">References</span>
        <span style={{ flex: 1 }} />
        <span className="k-node__sub" data-testid="refs-counter" style={limitHit === true ? { color: 'var(--warning-text)' } : undefined}>
          {refsCounter(refs, model)}
        </span>
      </div>
      <div ref={wrap} style={{ position: 'relative' }}>
        <div
          className="k-refs"
          data-testid="refs"
          onDragOver={(e) => {
            if (onDropFiles !== undefined) e.preventDefault();
          }}
          onDrop={(e) => {
            if (onDropFiles === undefined) return;
            e.preventDefault();
            onDropFiles([...e.dataTransfer.files]);
          }}
        >
          <div className="k-ref k-ref--add" role="button" tabIndex={0} onClick={onAdd} onKeyDown={(e) => pressKey(e, () => onAdd?.())}>
            <Icon name="plus" size={18} />
            <span>Add</span>
          </div>
          {refs.map((r) => (
            <div key={r.id} className="k-ref" data-ref={r.id}>
              {r.kind !== 'audio' ? <div style={{ position: 'absolute', inset: 0, background: r.poster }} /> : null}
              {r.kind === 'video' ? (
                <span style={{ position: 'relative', color: 'var(--on-brand)' }}>
                  <Icon name="play" size={16} />
                </span>
              ) : null}
              {r.kind === 'audio' ? <Icon name="wave" size={24} /> : null}
              <span
                className={r.tag === 'ref' ? 'k-ref__tag' : 'k-ref__tag k-ref__tag--frame'}
                role={tagsActive ? 'button' : undefined}
                tabIndex={tagsActive ? 0 : undefined}
                aria-haspopup={tagsActive ? 'menu' : undefined}
                aria-expanded={tagsActive ? menu?.id === r.id : undefined}
                onClick={(e) => openMenu(r.id, e.currentTarget)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openMenu(r.id, e.currentTarget);
                  }
                }}
              >
                {TAG_LABEL[r.tag]}
              </span>
              <button className="k-ref__x" aria-label="Remove" onClick={() => onRemove(r.id)}>
                <Icon name="x" size={11} />
              </button>
            </div>
          ))}
        </div>
        {menu !== null && current !== undefined ? (
          <div
            ref={keys.menu}
            className="k-menu"
            role="menu"
            aria-label="Tag"
            onKeyDown={keys.onKeyDown}
            style={{ minWidth: 180, position: 'absolute', left: menu.left, top: menu.top, zIndex: 'var(--z-popover)' }}
          >
            {tagChoices(model).map((t) => {
              const on = current.tag === t;
              return (
                <button
                  key={t}
                  className={on ? 'k-menu__item k-menu__item--on' : 'k-menu__item'}
                  role="menuitem"
                  onClick={() => {
                    onTag(current.id, t);
                    close();
                  }}
                >
                  <span>{TAG_LABEL[t]}</span>
                  {on ? <Icon name="check" size={14} /> : null}
                </button>
              );
            })}
            <div className="k-menu__sep" />
            <button
              className="k-menu__item k-menu__item--danger"
              role="menuitem"
              onClick={() => {
                onRemove(current.id);
                close();
              }}
            >
              <span>Remove</span>
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
}
