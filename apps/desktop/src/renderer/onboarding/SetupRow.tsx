// One setup check row (`k-setup`, setup-spec.html "Check row states"): the same row in the wizard, the checklist and Settings.
// Every state is a word plus an icon, never color alone.
import type { ReactNode } from 'react';
import { Icon, type IconKey } from '../shell/icons';

export type SetupRowState = 'checking' | 'pass' | 'fail' | 'needed' | 'paused';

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
}

const STATUS_ICON: Record<SetupRowState, IconKey> = { checking: 'clock', pass: 'check', fail: 'alert', needed: 'key', paused: 'wifioff' };
const STATUS_CLASS: Record<SetupRowState, string> = {
  checking: 'k-setup__status',
  pass: 'k-setup__status k-setup__status--ok',
  fail: 'k-setup__status k-setup__status--bad',
  needed: 'k-setup__status k-setup__status--warn',
  paused: 'k-setup__status k-setup__status--warn',
};
const BADGE: Record<Exclude<SetupRowState, 'pass'>, { word: string; tone: string; icon: IconKey }> = {
  checking: { word: 'Checking', tone: 'brand', icon: 'loader' },
  fail: { word: 'Failed', tone: 'danger', icon: 'alert' },
  needed: { word: 'Needed', tone: 'warning', icon: 'alert' },
  paused: { word: 'Paused', tone: 'warning', icon: 'pause' },
};

/** Inline monospace text inside a row's sub line (paths, commands). */
export function Mono({ children }: { children: ReactNode }) {
  return <span style={{ font: '400 12px/18px var(--font-mono)' }}>{children}</span>;
}

export function SetupRow({ state, title, sub, passWord = 'Pass', action, more, id }: SetupRowProps) {
  const badge = state === 'pass' ? { word: passWord, tone: 'success', icon: 'check' as IconKey } : BADGE[state];
  return (
    <div className={state === 'fail' ? 'k-setup k-setup--bad' : 'k-setup'} data-setup-row={id} data-row-state={state}>
      <div className="k-setup__row">
        <span className={STATUS_CLASS[state]}>
          <Icon name={STATUS_ICON[state]} size={15} strokeWidth={2} />
        </span>
        <div className="k-setup__main">
          <div className="k-setup__title">{title}</div>
          <div className="k-setup__sub">{sub}</div>
        </div>
        {state === 'fail' && action ? (
          <button type="button" className="k-btn k-btn--outline k-btn--sm" data-action="check-again" onClick={action.onClick} disabled={action.disabled}>
            <Icon name="refresh" size={16} />
            {action.label}
          </button>
        ) : (
          <span className={`k-badge k-badge--${badge.tone}`}>
            <Icon name={badge.icon} size={12} strokeWidth={2} />
            {badge.word}
          </span>
        )}
      </div>
      {more ? <div className="k-setup__more">{more}</div> : null}
    </div>
  );
}
