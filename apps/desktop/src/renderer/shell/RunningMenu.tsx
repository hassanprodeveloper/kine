// Running generations menu (DL-83): kit MenuTrigger + Menu above the status bar item, grouped by project (13 §3, M3).
import type { TrackerRunningResult } from '@kine/schema';
import { useEffect, useState } from 'react';
import { panToNode } from '../canvas/live/focus';
import { getKine } from '../kine';
import { requestLook } from '../sheets/ElementPanelLive';
import { kineStore, openDestination, openProject, select, useKine } from '../store';
import { tickerNow } from '../store/ticker';
import { Button, Header, Text, Menu, MenuItem, MenuSection, MenuTrigger } from '../ui/kit';
import { Icon, type IconKey } from './icons';
import css from './UsageMenu.module.css';

/** The Menu's name: the trigger's label would otherwise win over `aria-label` (RAC), so the title names it. */
const TITLE_ID = 'running-menu-title';

type Item = TrackerRunningResult['groups'][number]['items'][number];

const STATE_WORD = { submitting: 'Submitting', generating: 'Generating', downloading: 'Downloading' } as const;
const SUBJECT_ICON: Record<string, IconKey> = { character: 'user', location: 'mappin', prop: 'package' };

/** "<n>m" under an hour, "<n>h" from an hour (a future start reads 0m). */
export function elapsedLabel(startedAt: number, now: number): string {
  const mins = Math.max(0, Math.floor((now - startedAt) / 60_000));
  return mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h`;
}

export interface RunningMenuProps {
  groups: TrackerRunningResult['groups'];
  now: number;
  /** The glyph of a sheet row's subject kind; absent = the character glyph. */
  subjectKind?: (subjectId: string) => string | undefined;
  onPick: (projectId: string, item: Item) => void;
}

function glyph(item: Item, subjectKind?: (id: string) => string | undefined): IconKey {
  if (item.kind === 'shot_video') return 'film';
  if (item.kind === 'studio') return 'image';
  return SUBJECT_ICON[subjectKind?.(item.target.subjectId ?? '') ?? ''] ?? 'user';
}

export function RunningMenu({ groups, now, subjectKind, onPick }: RunningMenuProps) {
  const shown = groups.filter((g) => g.items.length > 0);
  return (
    <Menu
      aria-label="Running generations"
      aria-labelledby={TITLE_ID}
      data-testid="running-menu"
      className={css['menu']}
      renderEmptyState={() => (
        <div className={css['empty']}>
          <div className={css['head']} id={TITLE_ID}>
            Running generations
          </div>
          No generations running
        </div>
      )}
    >
      {shown.length > 0 ? (
        <MenuSection>
          <Header id={TITLE_ID}>Running generations</Header>
        </MenuSection>
      ) : null}
      {shown.map((g) => (
        <MenuSection key={g.projectId} data-testid="running-group">
          <Header>{g.projectName}</Header>
          {g.items.map((it) => (
            <MenuItem key={it.attemptId} id={it.attemptId} textValue={it.label} data-testid="running-row" data-kind={it.kind} onAction={() => onPick(g.projectId, it)}>
              <Icon name={glyph(it, subjectKind)} size={14} />
              <Text slot="label" className={css['label']}>
                {it.label}
              </Text>
              <span className={css['end']}>
                <span>{it.modelName}</span>
                <span>{STATE_WORD[it.state]}</span>
                <span>{elapsedLabel(it.startedAt, now)}</span>
              </span>
            </MenuItem>
          ))}
        </MenuSection>
      ))}
    </Menu>
  );
}

/** Opens the project tab when it is not the open one, then shows the item (DL-83). */
export async function goToRunning(projectId: string, item: Item): Promise<void> {
  if (item.kind === 'studio') {
    openDestination('home');
    return;
  }
  if (kineStore.getState().ui.projectId !== projectId) {
    await getKine().command('project.open', { id: projectId });
    openProject(projectId);
  }
  if (item.kind === 'sheet' && item.target.subjectId !== undefined) {
    if (item.target.lookId !== undefined) requestLook(item.target.lookId);
    select({ kind: 'element', id: item.target.subjectId });
  } else if (item.kind === 'shot_video' && item.target.cardId !== undefined) {
    select({ kind: 'card', id: item.target.cardId });
    if (item.target.nodeId !== undefined) panToNode(item.target.nodeId);
  }
}

/** The status bar's running item: a quiet button that opens the menu; Esc or an outside click closes it (kit). */
export function RunningItem({ label }: { label: string }) {
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<TrackerRunningResult['groups']>([]);
  const attempts = useKine((s) => s.entities['attempts']);
  const studio = useKine((s) => s.entities['studio']);
  const subjects = useKine((s) => s.entities['subjects']);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    getKine()
      .query('tracker.running', {})
      .then((r) => alive && setGroups(r.groups))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [open, attempts, studio]);

  return (
    <div className="k-statusbar__item">
      <MenuTrigger isOpen={open} onOpenChange={setOpen}>
        <Button variant="quiet" size="sm">
          {label}
        </Button>
        <RunningMenu
          groups={groups}
          now={tickerNow()}
          subjectKind={(id) => (subjects?.[id] as { kind?: string } | undefined)?.kind}
          onPick={(p, it) => {
            setOpen(false);
            void goToRunning(p, it).catch(() => undefined);
          }}
        />
      </MenuTrigger>
    </div>
  );
}
