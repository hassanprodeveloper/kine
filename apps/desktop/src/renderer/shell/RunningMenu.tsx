// Running generations menu (DL-83): `k-menu k-menu--wide` above the status bar item, grouped by project (13 §3, M3).
import type { TrackerRunningResult } from '@kine/schema';
import { useEffect, useRef, useState } from 'react';
import { panToNode } from '../canvas/live/focus';
import { getKine } from '../kine';
import { requestLook } from '../sheets/ElementPanelLive';
import { kineStore, openDestination, openProject, select, useKine } from '../store';
import { tickerNow } from '../store/ticker';
import { Icon, type IconKey } from './icons';
import { UsagePop } from './UsageMenu';
import css from './UsageMenu.module.css';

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
    <div className="k-menu k-menu--wide" role="menu" aria-label="Running generations" data-testid="running-menu">
      <div className="k-menu__head">Running generations</div>
      {shown.length === 0 ? <div className={css['empty']}>No generations running</div> : null}
      <div className={css['scroll']}>
        {shown.map((g) => (
          <div key={g.projectId} data-testid="running-group">
            <div className="k-menu__head">{g.projectName}</div>
            {g.items.map((it) => (
              <button key={it.attemptId} type="button" role="menuitem" className={`k-menu__item ${css['runRow']}`} data-testid="running-row" data-kind={it.kind} onClick={() => onPick(g.projectId, it)}>
                <Icon name={glyph(it, subjectKind)} size={14} />
                <span className={css['label']}>{it.label}</span>
                <span className={css['meta']}>{it.modelName}</span>
                <span className={css['meta']}>{STATE_WORD[it.state]}</span>
                <span className={css['meta']}>{elapsedLabel(it.startedAt, now)}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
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

/** The status bar's running item: a button that toggles the menu; Esc or an outside click closes it. */
export function RunningItem({ label }: { label: string }) {
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<TrackerRunningResult['groups']>([]);
  const attempts = useKine((s) => s.entities['attempts']);
  const studio = useKine((s) => s.entities['studio']);
  const ref = useRef<HTMLDivElement>(null);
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
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onDown = (e: MouseEvent): void => {
      if (ref.current !== null && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  return (
    <div ref={ref} className={`k-statusbar__item ${css['anchor']}`}>
      <button type="button" className={css['trigger']} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {label}
      </button>
      {open ? (
        <UsagePop>
          <RunningMenu
            groups={groups}
            now={tickerNow()}
            subjectKind={(id) => (subjects?.[id] as { kind?: string } | undefined)?.kind}
            onPick={(p, it) => {
              setOpen(false);
              void goToRunning(p, it).catch(() => undefined);
            }}
          />
        </UsagePop>
      ) : null}
    </div>
  );
}
