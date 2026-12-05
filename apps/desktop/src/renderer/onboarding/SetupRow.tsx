// One setup check row (`k-setup`, setup-spec.html "Check row states"): the same row in the wizard, the checklist and Settings.
// Every state is a word plus an icon, never color alone.
import type { ReactNode } from 'react';
import { Icon, type IconKey } from '../shell/icons';
import { Button } from '../ui/kit';

export type SetupRowState = 'checking' | 'pass' | 'fail' | 'needed' | 'paused' | 'idle';

export interface SetupRowAction {
  label: string;
  onClick?(): void;
  disabled?: boolean;
}

export interface SetupRowProps {
  state: SetupRowState;
  title: string;
  sub: ReactNode;
  /** The badge word of a pass row ("Found", "Signed in"); other states have their own word. */
  passWord?: string;
  /** A fail row's retry button; without one a fail row shows a "Failed" badge. */
  action?: SetupRowAction;
  /** Extra detail under the row (`k-setup__more`), for example install commands. */
  more?: ReactNode;
  id?: string;
  /** Replaces the state's status glyph (setup-a3/a4/a5 draw a key, a folder or a warning triangle). */
  statusIcon?: IconKey;
  /** Replaces the state's badge word ("Key works", "Rejected", "1 of 3"). */
  badgeWord?: string;
}

const STATUS_ICON: Record<SetupRowState, IconKey> = { checking: 'clock', pass: 'check', fail: 'alert', needed: 'key', paused: 'wifioff', idle: 'key' };
const STATUS_CLASS: Record<SetupRowState, string> = {
  checking: 'k-setup__status',
  pass: 'k-setup__status k-setup__status--ok',
  fail: 'k-setup__status k-setup__status--bad',
  needed: 'k-setup__status k-setup__status--warn',
  paused: 'k-setup__status k-setup__status--warn',
  idle: 'k-setup__status',
};
const BADGE: Record<Exclude<SetupRowState, 'pass'>, { word: string; tone: string; icon: IconKey | null }> = {
  checking: { word: 'Checking', tone: 'brand', icon: 'loader' },
  fail: { word: 'Failed', tone: 'danger', icon: 'alert' },
  needed: { word: 'Needed', tone: 'warning', icon: 'alert' },
  paused: { word: 'Paused', tone: 'warning', icon: 'pause' },
  idle: { word: 'No key', tone: '', icon: null }, // the plain badge of a provider with no key (setup-a3)
};

/** Inline monospace text inside a row's sub line (paths, commands). */
export function Mono({ children }: { children: ReactNode }) {
  return <span style={{ font: '400 12px/18px var(--font-mono)' }}>{children}</span>;
}

export function SetupRow({ state, title, sub, passWord = 'Pass', action, more, id, statusIcon, badgeWord }: SetupRowProps) {
  const base = state === 'pass' ? { word: passWord, tone: 'success', icon: 'check' as IconKey | null } : BADGE[state];
  const badge = badgeWord === undefined ? base : { ...base, word: badgeWord };
  return (
    <div className={state === 'fail' ? 'k-setup k-setup--bad' : 'k-setup'} data-setup-row={id} data-row-state={state}>
      <div className="k-setup__row">
        <span className={STATUS_CLASS[state]}>
          <Icon name={statusIcon ?? STATUS_ICON[state]} size={15} strokeWidth={2} />
        </span>
        <div className="k-setup__main">
          <div className="k-setup__title">{title}</div>
          <div className="k-setup__sub">{sub}</div>
        </div>
        {state === 'fail' && action ? (
          <Button variant="secondary" size="sm" data-action="check-again" onPress={action.onClick} isDisabled={action.disabled}>
            <Icon name="refresh" size={16} />
            <span>{action.label}</span>
          </Button>
        ) : (
          <span className={badge.tone === '' ? 'k-badge' : `k-badge k-badge--${badge.tone}`}>
            {badge.icon === null ? null : <Icon name={badge.icon} size={12} strokeWidth={2} />}
            {badge.word}
          </span>
        )}
      </div>
      {more ? <div className="k-setup__more">{more}</div> : null}
    </div>
  );
}
