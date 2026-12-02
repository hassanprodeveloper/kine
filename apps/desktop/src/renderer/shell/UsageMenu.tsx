// Claude Code usage menu (DL-81): `k-menu k-menu--wide` above the status bar item (13 §3 Status bar, M3, M8).
import type { LlmUsageLimits } from '@kine/schema';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getKine } from '../kine';
import { useKine } from '../store';
import { tickerNow } from '../store/ticker';
import { Icon } from './icons';
import { useFadeIn } from './menu-fade';
import { resetsInLabel, updatedAgoLabel, usagePercent } from './live-status';
import css from './UsageMenu.module.css';

const ROWS = [
  { id: 'session', title: '5-hour session' },
  { id: 'weekly', title: 'Weekly' },
] as const;

export interface UsageMenuProps {
  usage: LlmUsageLimits | null;
  now: number;
  refreshing: boolean;
  onRefresh: () => void;
}

export function UsageMenu({ usage, now, refreshing, onRefresh }: UsageMenuProps) {
  const windows = usage?.windows ?? [];
  return (
    <div className="k-menu k-menu--wide" role="menu" aria-label="Claude Code usage" data-testid="usage-menu">
      <div className="k-menu__head">Claude Code usage</div>
      {usage === null || windows.length === 0 ? (
        <div className={css['empty']}>No usage yet. It appears after Claude Code&apos;s next run.</div>
      ) : (
        <>
          <div className={css['empty']}>{updatedAgoLabel(usage.observedAt, now)}</div>
          {ROWS.map((r) => {
            const w = windows.find((x) => x.id === r.id);
            if (w === undefined) return null;
            const pct = usagePercent(w.usedPercent);
            return (
              <div key={r.id} className={css['row']} data-testid={`usage-row-${r.id}`}>
                <div className={css['rowHead']}>
                  <span>
                    {r.title}
                    {w.resetsAt === null ? '' : <span className={css['reset']}> · {resetsInLabel(w.resetsAt, now)}</span>}
                  </span>
                  <span>{pct}%</span>
                </div>
                <div className="k-progress">
                  <div className="k-progress__fill" data-testid="usage-fill" style={{ width: `${pct}%`, ...(w.status === 'rejected' ? { background: 'var(--danger)' } : {}) }} />
                </div>
              </div>
            );
          })}
        </>
      )}
      <div className={css['foot']}>
        <button type="button" className="k-btn k-btn--secondary" onClick={onRefresh} disabled={refreshing}>
          {refreshing ? <Icon name="loader" size={14} className="k-spin" /> : null}
          Refresh
        </button>
      </div>
    </div>
  );
}

/** The status bar's Claude Code item: a button that toggles the menu; Esc or an outside click closes it. */
export function UsageItem({ label, tone }: { label: string; tone: 'success' | 'warning' | 'danger' }) {
  const usage = useKine((s) => s.app.usage);
  const [open, setOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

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

  const refresh = (): void => {
    setRefreshing(true);
    // The new reading arrives as the `llm.usageLimits` event; the loader stays until the test returns.
    getKine()
      .command('llm.test', {})
      .catch(() => undefined)
      .finally(() => setRefreshing(false));
  };

  return (
    <div ref={ref} className={`k-statusbar__item ${css['anchor']}`}>
      <button type="button" className={css['trigger']} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="k-dot" style={{ color: `var(--${tone})` }} />
        {label}
      </button>
      {open ? (
        <UsagePop>
          <UsageMenu usage={usage} now={tickerNow()} refreshing={refreshing} onRefresh={refresh} />
        </UsagePop>
      ) : null}
    </div>
  );
}

/** The popover wrapper above a status bar item; it fades in (M3). */
export function UsagePop({ children }: { children: ReactNode }) {
  const on = useFadeIn();
  return <div className={`${css['pop']} ${on ? css['popOn'] : ''}`}>{children}</div>;
}
