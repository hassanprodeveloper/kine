// Claude Code usage popover (DL-81): kit DialogTrigger + Popover + Dialog above the status bar item (13 §3 Status bar, M3, M8; A-U1-T03-1).
import { useDelayedFlag } from '../app/useDelayedFlag';
import type { LlmUsageLimits } from '@kine/schema';
import { useState } from 'react';
import { getKine } from '../kine';
import { useKine } from '../store';
import { tickerNow } from '../store/ticker';
import { clampPercent } from '../app/clampPercent';
import { Button, Dialog, DialogTrigger, Popover, ProgressBar } from '../ui/kit';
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
  const pending = useDelayedFlag(refreshing);
  const windows = usage?.windows ?? [];
  return (
    <div className={css['panel']} data-testid="usage-menu">
      <div className={css['head']}>Claude Code usage</div>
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
                <ProgressBar aria-label={r.title} showValue={false} value={clampPercent(pct)} fillTestId="usage-fill" fillColor={w.status === 'rejected' ? 'var(--danger)' : undefined} />
              </div>
            );
          })}
        </>
      )}
      <div className={css['foot']}>
        <Button variant="secondary" size="sm" onPress={onRefresh} isPending={pending}>
          Refresh
        </Button>
      </div>
    </div>
  );
}

/** The status bar's Claude Code item: a quiet button that opens the usage popover; Esc or an outside click closes it (kit). */
export function UsageItem({ label, tone }: { label: string; tone: 'success' | 'warning' | 'danger' }) {
  const usage = useKine((s) => s.app.usage);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = (): void => {
    if (refreshing) return;
    setRefreshing(true);
    // The new reading arrives as the `llm.usageLimits` event; the loader stays until the test returns.
    getKine()
      .command('llm.test', {})
      .catch(() => undefined)
      .finally(() => setRefreshing(false));
  };

  return (
    <div className="k-statusbar__item">
      <DialogTrigger>
        <Button variant="quiet" size="sm">
          <span className="k-dot" style={{ color: `var(--${tone})` }} />
          {label}
        </Button>
        <Popover placement="top start" hideArrow>
          <Dialog aria-label="Claude Code usage" className={css['dialog']}>
            <UsageMenu usage={usage} now={tickerNow()} refreshing={refreshing} onRefresh={refresh} />
          </Dialog>
        </Popover>
      </DialogTrigger>
    </div>
  );
}
