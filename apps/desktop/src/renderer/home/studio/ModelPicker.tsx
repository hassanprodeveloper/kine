// U11-T02 (DL-130): the model picker. A popover with a search field, the usable models grouped by provider (H3) as
// icon-tile rows with fact chips, and Manage providers in the footer. The H2 fallback toast stays in the caller's `onPick`.
import { useRef, useState } from 'react';
import { Icon } from '../../shell/icons';
import { Button, Dialog, DialogTrigger, Header, ListBox, ListBoxItem, ListBoxSection, Popover, SearchField } from '../../ui/kit';
import { filterModelGroups, groupByProvider } from './logic';
import css from './ModelPicker.module.css';
import type { MediaType, StudioModel } from './types';

export interface ModelPickerProps {
  models: readonly StudioModel[];
  type: MediaType;
  selectedId: string | null;
  onPick(model: StudioModel): void;
  onManageProviders?(): void;
}

export function ModelPicker({ models, type, selectedId, onPick, onManageProviders }: ModelPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const selected = models.find((m) => m.id === selectedId);
  const groups = filterModelGroups(groupByProvider(models, type), query);
  const close = (): void => {
    setOpen(false);
    setQuery('');
  };

  return (
    <DialogTrigger
      isOpen={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQuery('');
      }}
    >
      <Button size="sm" data-testid="model-chip">
        {selected !== undefined ? <span className="k-dot" style={{ color: 'var(--success)' }} /> : null}
        {selected?.name ?? 'No model'}
        <Icon name="chevd" size={13} />
      </Button>
      <Popover placement="bottom start" hideArrow className={css['popover']}>
        <Dialog aria-label="Model" className={css['dialog']}>
          {/* Capture phase: the SearchField swallows Escape, and ArrowDown must leave it for the list. */}
          <div
            className={css['inner']}
            onKeyDownCapture={(e) => {
              if (e.key === 'Escape') {
                close(); // not stopped: the overlay's own Escape handling still runs and restores focus to the chip
              } else if (e.key === 'ArrowDown' && (e.target as HTMLElement).tagName === 'INPUT') {
                e.preventDefault();
                e.stopPropagation();
                list.current?.querySelector<HTMLElement>('[role="option"][aria-selected="true"], [role="option"]')?.focus();
              }
            }}
          >
            <SearchField aria-label="Search models" placeholder="Search…" autoFocus value={query} onChange={setQuery} />
            {/* K/ListBox forwards no ref, so a wrapper scrolls and is searched for the first option. */}
            <div ref={list} className={css['scroll']}>
              <ListBox
                aria-label="Model"
                selectionMode="single"
                disallowEmptySelection
                selectedKeys={selectedId === null ? [] : [selectedId]}
                className={css['list']}
                renderEmptyState={() => <div className={css['empty']}>No models match</div>}
                onSelectionChange={(keys) => {
                  const m = models.find((x) => x.id === [...keys][0]);
                  if (m === undefined) return;
                  close();
                  onPick(m);
                }}
              >
                {groups.map((g) => (
                  <ListBoxSection key={g.provider}>
                    <Header>{g.provider}</Header>
                    {g.models.map((m) => (
                      <ListBoxItem key={m.id} id={m.id} textValue={m.name} className={css['row']}>
                        <span className={css['tile']} aria-hidden>
                          <Icon name={m.type === 'video' ? 'film' : 'image'} size={16} />
                        </span>
                        <span className={css['body']}>
                          <span className={css['name']}>{m.name}</span>
                          <span className={css['facts']}>
                            {m.facts?.resolution !== undefined ? <span className={css['fact']}>{m.facts.resolution}</span> : null}
                            {m.facts?.duration !== undefined ? <span className={css['fact']}>{m.facts.duration}</span> : null}
                          </span>
                        </span>
                        {m.id === selectedId ? <Icon name="check" size={16} /> : null}
                      </ListBoxItem>
                    ))}
                  </ListBoxSection>
                ))}
              </ListBox>
            </div>
            <Button
              variant="quiet"
              size="sm"
              className={css['manage']}
              onPress={() => {
                close();
                onManageProviders?.();
              }}
            >
              <Icon name="key" size={15} />
              Manage providers
            </Button>
          </div>
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}
