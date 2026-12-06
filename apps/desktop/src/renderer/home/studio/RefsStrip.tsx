// References strip (home-a-history.html k-refs; tag menu from home-spec.html). H4 drop, H5 tag menu, H6 remove.
// Wheel scroll and drag-to-reorder are Unspecified (behavior-and-motion.md §6): not built.
import { useEffect, useRef } from 'react';
import { Plus, X } from 'lucide-react';
import { Icon } from '../../shell/icons';
import { useDragAndDrop } from 'react-aria-components';
import { Button, DropZone, GridList, GridListItem, IconButton, Menu, MenuItem, MenuTrigger, Separator } from '../../ui/kit';
import { refsCounter, tagChoices } from './logic';
import type { MediaType, RefTag, StudioModel, StudioRef } from './types';
import css from './RefsStrip.module.css';

const TAG_LABEL: Record<RefTag, string> = { first: 'First frame', last: 'Last frame', ref: 'Reference' };
const KIND_LABEL = { image: 'Image', video: 'Video', audio: 'Audio' } as const;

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
  /** Drag-to-reorder: the moved ids land before or after the target. */
  onReorder?(keys: readonly string[], target: string, position: 'before' | 'after'): void;
}

export function RefsStrip({ refs, model, type, onAdd, onDropFiles, limitHit, onRemove, onTag, onReorder }: RefsStripProps) {
  // Horizontal drag-to-reorder. The kit item draws one drag button; CSS stretches it over the whole tile so the tile is the handle.
  const { dragAndDropHooks } = useDragAndDrop({
    getItems: (keys) => [...keys].map((k) => ({ 'text/plain': String(k) })),
    onReorder: (e) => {
      if (e.target.dropPosition === 'on') return;
      onReorder?.([...e.keys].map(String), String(e.target.key), e.target.dropPosition);
    },
  });
  // H5: the tag menu is never shown in Image mode.
  const tagsActive = type === 'video';
  // H6: removing a tile keeps focus in the strip (the neighbour tile, or Add when none is left).
  const strip = useRef<HTMLDivElement>(null);
  const pending = useRef<number | null>(null);
  const remove = (id: string): void => {
    pending.current = refs.findIndex((r) => r.id === id);
    onRemove(id);
  };
  useEffect(() => {
    const at = pending.current;
    if (at === null) return;
    pending.current = null;
    const raf = requestAnimationFrame(() => {
      const rows = strip.current?.querySelectorAll<HTMLElement>('[role="row"]') ?? [];
      (rows[Math.min(at, rows.length - 1)] ?? strip.current?.querySelector<HTMLElement>('button'))?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [refs]);

  // A plain Reference tag stays hidden until the tile is hovered or focused; First and Last frame always show (they change what is sent).
  const tagClass = (r: StudioRef): string => `k-ref__tag ${css['tag'] ?? ''}${r.tag === 'ref' ? ` ${css['tagQuiet'] ?? ''}` : ` k-ref__tag--frame ${css['tagFrame'] ?? ''}`}`;

  return (
    <div className={css['root']}>
      <DropZone
        aria-label="Add references"
        data-testid="refs"
        className={`react-aria-DropZone ${css['zone'] ?? ''}`}
        onDrop={async (e) => {
          if (onDropFiles === undefined) return;
          const files: File[] = [];
          for (const item of e.items) if (item.kind === 'file') files.push(await item.getFile());
          onDropFiles(files);
        }}
      >
        {/* A-U3-T06-2: React Aria drops a synthetic drop (no webkitGetAsEntry), so the native handlers stay on this child. */}
        <div
          ref={strip}
          className={`k-refs ${css['strip'] ?? ''}`}
          data-testid="refs-strip"
          onDragOver={(e) => {
            if (onDropFiles !== undefined) e.preventDefault();
          }}
          onDrop={(e) => {
            if (onDropFiles === undefined) return;
            e.preventDefault();
            e.stopPropagation();
            onDropFiles([...e.dataTransfer.files]);
          }}
        >
          <Button variant="quiet" aria-label="Add" className={`k-ref k-ref--add ${css['add'] ?? ''}`} onPress={() => onAdd?.()}>
            <Plus size={18} aria-hidden />
          </Button>
          <GridList aria-label="References" layout="grid" orientation="horizontal" dragAndDropHooks={dragAndDropHooks} selectionMode="none" className={`react-aria-GridList ${css['list'] ?? ''}`}>
            {refs.map((r) => (
              <GridListItem
                key={r.id}
                id={r.id}
                textValue={`${TAG_LABEL[r.tag]} ${KIND_LABEL[r.kind]}`}
                data-ref={r.id}
                className={`react-aria-GridListItem k-ref ${css['tile'] ?? ''}`}
              >
                {r.kind !== 'audio' ? <div className={css['poster']} data-poster style={{ background: r.poster }} /> : null}
                {r.kind === 'video' ? (
                  <span className={css['glyph']}>
                    <Icon name="play" size={16} />
                  </span>
                ) : null}
                {r.kind === 'audio' ? <Icon name="wave" size={24} /> : null}
                {tagsActive ? (
                  <MenuTrigger>
                    <Button variant="quiet" size="sm" className={tagClass(r)} data-testid="ref-tag">
                      {TAG_LABEL[r.tag]}
                    </Button>
                    <Menu id={`tag-menu-${r.id}`} aria-label="Tag" aria-labelledby={`tag-menu-${r.id}`} selectionMode="single" selectedKeys={[r.tag]}>
                      {tagChoices(model).map((t) => (
                        <MenuItem key={t} id={t} textValue={TAG_LABEL[t]} onAction={() => onTag(r.id, t)}>
                          {TAG_LABEL[t]}
                        </MenuItem>
                      ))}
                      <Separator />
                      <MenuItem id="remove" textValue="Remove" className={`react-aria-MenuItem ${css['danger'] ?? ''}`} onAction={() => remove(r.id)}>
                        Remove
                      </MenuItem>
                    </Menu>
                  </MenuTrigger>
                ) : null}
                <IconButton icon={X} aria-label="Remove" size="sm" className={`k-ref__x ${css['x'] ?? ''}`} onPress={() => remove(r.id)} />
              </GridListItem>
            ))}
          </GridList>
        </div>
      </DropZone>
      {/* U11-T01: the counter reads next to the tiles once there are references; empty, it stays for assistive tech only. */}
      <span
        className={`k-node__sub ${refs.length === 0 && limitHit !== true ? (css['sr'] ?? '') : (css['counter'] ?? '')}`}
        data-testid="refs-counter"
        style={limitHit === true ? { color: 'var(--warning-text)' } : undefined}
      >
        {refsCounter(refs, model)}
      </span>
    </div>
  );
}
