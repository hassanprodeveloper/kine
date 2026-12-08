// Home sidebar (Sidebar.md, NavItem.md; markup from reference/home-a-history.html).
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import type { Key } from 'react-aria-components/ListBox';
import {
  Button, Dialog, DialogFooter, GridList, GridListItem, Heading, IconButton, ListBox, ListBoxItem, Menu, MenuItem, Modal, Popover, SearchField, TextField,
} from '../ui/kit';
import './Sidebar.css';
import { Icon, ICONS, type IconKey } from './icons';

export interface SidebarProject {
  id: string;
  name: string;
  /** Right-aligned metadata ("34%", "Done"); null shows none. */
  meta: string | null;
  /** DL-96: the film folder is gone; the row shows a badge and its menu offers Locate…. */
  missing?: boolean;
  /** V17-T15: why the film is paused (`projects.list` `pausedReason`); null or absent when it runs. */
  pausedReason?: string | null;
}

export type Destination = 'home' | 'skills' | 'providers' | 'settings';

export interface SidebarProps {
  active: Destination | null;
  projects: readonly SidebarProject[];
  onDestination?(d: Destination): void;
  onOpenProject(id: string): void;
  onNewProject?(): void;
  /** Not shown for now (import is hidden from the UI, the command and handler stay); render an Import button again to restore it. */
  onImportProject?(): void;
  /** Row menu actions (A-98, PL-58): an action without a handler is not shown. Rename is inline; trash asks first. */
  onRenameProject?(id: string, name: string): void;
  onTrashProject?(id: string): void;
  /** Export film folder… (DL-101 (4)): the caller picks the folder, then runs `project.exportFolder`. */
  onExportFolder?(id: string): void;
  /** Locate… (DL-96): offered on a missing film; the caller picks the folder, then runs `project.locate`. */
  onLocateProject?(id: string): void;
  /** Resume (C-05): offered on a paused film; the caller sends `project.resume`. */
  onResumeProject?(id: string): void;
}

export interface FilmRowMenuProps {
  name: string;
  onRename?(): void;
  onExportFolder?(): void;
  onLocate?(): void;
  onResume?(): void;
  onTrash?(): void;
}

/** The film row menu (A-98, DL-101 (4), DL-96): only the actions that have a handler. */
export function FilmRowMenu({ name, onRename, onExportFolder, onLocate, onResume, onTrash }: FilmRowMenuProps) {
  const actions = [
    { label: 'Resume', run: onResume },
    { label: 'Locate…', run: onLocate },
    { label: 'Rename film', run: onRename },
    { label: 'Export film folder…', run: onExportFolder },
    { label: 'Move film to trash', run: onTrash },
  ].filter((a) => a.run !== undefined);
  if (actions.length === 0) return null;
  return (
    <Menu aria-label={`${name} actions`} autoFocus>
      {actions.map((a) => (
        <MenuItem key={a.label} id={a.label} onAction={a.run}>
          {a.label}
        </MenuItem>
      ))}
    </Menu>
  );
}

/** Inline rename: Enter saves, Escape cancels; Enter during IME composition does nothing (DUX13). */
export function RenameField({ name, onSave, onCancel }: { name: string; onSave(name: string): void; onCancel(): void }) {
  const [value, setValue] = useState(name);
  return (
    <TextField
      autoFocus
      aria-label="Film name"
      value={value}
      onChange={setValue}
      onKeyDown={(e) => {
        // The film list must not treat typing in the field as navigation or type-ahead.
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape') onCancel();
        if (e.key === 'Enter' && value.trim() !== '') onSave(value.trim());
      }}
    />
  );
}

/** Confirmation before a film is moved to the trash (A-U1-T02-2). */
export function TrashConfirm({ name, onConfirm, onCancel }: { name: string; onConfirm(): void; onCancel(): void }) {
  return (
    <Modal isOpen onOpenChange={(open) => { if (!open) onCancel(); }}>
      <Dialog role="alertdialog">
        <Heading slot="title">{`Move “${name}” to the trash?`}</Heading>
        <p className="body">The film folder goes to your system trash, so you can restore it from there.</p>
        <DialogFooter>
          <Button variant="secondary" onPress={onCancel}>
            Cancel
          </Button>
          <Button variant="danger" onPress={onConfirm}>
            Move to trash
          </Button>
        </DialogFooter>
      </Dialog>
    </Modal>
  );
}

const DESTINATIONS: ReadonlyArray<{ id: Destination; label: string; icon: IconKey }> = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'skills', label: 'Skills', icon: 'skills' },
  { id: 'providers', label: 'Providers', icon: 'key' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

/** Approved/total shots as the reference shows them: a percentage, "Done" when every shot is approved. */
export function projectMeta(progress: { approved: number; total: number } | null): string | null {
  if (progress === null || progress.total <= 0) return progress === null ? null : '0%';
  if (progress.approved >= progress.total) return 'Done';
  return `${Math.floor((progress.approved / progress.total) * 100)}%`;
}

const rowOf = (target: EventTarget | null): HTMLElement | null => (target instanceof Element ? target.closest<HTMLElement>('[data-film-id]') : null);

export function Sidebar({ active, projects, onDestination, onOpenProject, onNewProject, onRenameProject, onTrashProject, onExportFolder, onLocateProject, onResumeProject }: SidebarProps) {
  const [menu, setMenu] = useState<string | null>(null);
  const [mode, setMode] = useState<{ id: string; kind: 'rename' | 'trash' } | null>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const restore = useRef<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // Focus returns to the row after a dialog or rename ends (the menu item that opened it is gone).
  useEffect(() => {
    if (mode !== null || restore.current === null) return;
    const id = restore.current;
    restore.current = null;
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-film-id="${id}"]`)?.focus());
  }, [mode]);
  const openMenu = (row: HTMLElement | null): boolean => {
    const id = row?.getAttribute('data-film-id');
    if (row === null || id === null || id === undefined) return false;
    anchor.current = row;
    setMenu(id);
    return true;
  };
  const end = (id: string): void => {
    restore.current = id;
    setMode(null);
  };
  const onContextMenu = (e: MouseEvent): void => {
    if (openMenu(rowOf(e.target))) e.preventDefault();
  };
  const onKeyDown = (e: KeyboardEvent): void => {
    if ((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu') {
      if (openMenu(rowOf(e.target))) e.preventDefault();
    }
  };
  const hasRowActions = onRenameProject !== undefined || onTrashProject !== undefined || onExportFolder !== undefined;
  const menuFilm = projects.find((p) => p.id === menu);
  return (
    <aside className="k-sidebar" style={{ flex: 'none' }} data-shell="sidebar">
      <SearchField aria-label="Search" placeholder="Search" />
      <div style={{ height: 'var(--space-2)' }} />
      <ListBox
        aria-label="Destinations"
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={active === null ? [] : [active]}
        onSelectionChange={(keys: 'all' | Set<Key>) => {
          if (keys === 'all') return;
          const [id] = [...keys];
          if (id !== undefined) onDestination?.(id as Destination);
        }}
      >
        {DESTINATIONS.map((d) => (
          <ListBoxItem key={d.id} id={d.id} textValue={d.label}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
              <Icon name={d.icon} size={17} />
              <span>{d.label}</span>
            </div>
          </ListBoxItem>
        ))}
      </ListBox>
      <div style={{ height: 1, background: 'var(--border)', margin: 'var(--space-3) calc(-1 * var(--space-3)) var(--space-1)' }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', height: 'var(--space-8)', padding: '0 var(--space-1) 0 var(--space-3)', color: 'var(--text-secondary)' }}>
        <Icon name="chevd" size={14} />
        <span className="body-strong" style={{ flex: 1 }}>
          Films
        </span>
        <IconButton icon={ICONS.plus} aria-label="New film" onPress={onNewProject} isDisabled={onNewProject === undefined} />
      </div>
      <div ref={listRef} onContextMenu={onContextMenu} onKeyDown={onKeyDown}>
        <GridList aria-label="Films" layout="stack" onAction={(key) => onOpenProject(String(key))}>
          {projects.map((p) => (
            <GridListItem key={p.id} id={p.id} textValue={p.name} data-film-id={p.id}>
              {mode?.id === p.id && mode.kind === 'rename' ? (
                <RenameField
                  name={p.name}
                  onCancel={() => end(p.id)}
                  onSave={(name) => {
                    end(p.id);
                    onRenameProject?.(p.id, name);
                  }}
                />
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', minWidth: 0 }}>
                  <Icon name="film" size={17} />
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name}</span>
                  {p.missing === true ? (
                    <span style={{ color: 'var(--text-secondary)' }} data-missing="true">Missing</span>
                  ) : p.meta !== null ? (
                    <span style={{ color: 'var(--text-secondary)' }}>{p.meta}</span>
                  ) : null}
                  {hasRowActions ? (
                    <IconButton
                      icon={ICONS.more}
                      aria-label={`Actions for ${p.name}`}
                      onPress={(e) => { openMenu(rowOf(e.target)); }}
                    />
                  ) : null}
                </div>
              )}
              {p.pausedReason != null && mode?.id !== p.id ? (
                <div data-paused="true" style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', paddingLeft: 'calc(var(--space-6) + var(--space-1))', paddingBottom: 'var(--space-1)', color: 'var(--text-secondary)' }}>
                  <span style={{ flex: 1 }}>{`Paused: ${p.pausedReason}`}</span>
                  {onResumeProject === undefined ? null : (
                    <Button size="sm" aria-label={`Resume ${p.name}`} onPress={() => onResumeProject(p.id)}>
                      Resume
                    </Button>
                  )}
                </div>
              ) : null}
            </GridListItem>
          ))}
        </GridList>
      </div>
      <Popover
        triggerRef={anchor}
        isOpen={menuFilm !== undefined}
        onOpenChange={(open) => { if (!open) setMenu(null); }}
        placement="bottom start"
        hideArrow
      >
        {menuFilm === undefined ? null : (
          <FilmRowMenu
            name={menuFilm.name}
            onResume={menuFilm.pausedReason == null || onResumeProject === undefined ? undefined : () => { setMenu(null); onResumeProject(menuFilm.id); }}
            onLocate={menuFilm.missing !== true || onLocateProject === undefined ? undefined : () => { setMenu(null); onLocateProject(menuFilm.id); }}
            onRename={onRenameProject === undefined ? undefined : () => { setMenu(null); setMode({ id: menuFilm.id, kind: 'rename' }); }}
            onExportFolder={onExportFolder === undefined ? undefined : () => { setMenu(null); onExportFolder(menuFilm.id); }}
            onTrash={onTrashProject === undefined ? undefined : () => { setMenu(null); setMode({ id: menuFilm.id, kind: 'trash' }); }}
          />
        )}
      </Popover>
      {mode?.kind === 'trash' ? (
        <TrashConfirm
          name={projects.find((p) => p.id === mode.id)?.name ?? ''}
          onCancel={() => end(mode.id)}
          onConfirm={() => {
            const id = mode.id;
            end(id);
            onTrashProject?.(id);
          }}
        />
      ) : null}
    </aside>
  );
}
