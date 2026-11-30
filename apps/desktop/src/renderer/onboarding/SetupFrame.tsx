// The setup's full window (setup-a1-welcome.html, setup-a2-claude-code.html): title bar without tabs, then Welcome centered or the left panel
// with the stepper beside the step. A view: everything arrives as props (S6 rule 5).
import type { KeyboardEvent, ReactNode } from 'react';
import mark from '../assets/brand/kine-icon.svg';
import { PlainTitleBar } from '../shell/TitleBar';
import { Icon } from '../shell/icons';

export type SetupStepId = 'welcome' | 'cli' | 'providers' | 'storage' | 'done';
export type StepperStepId = Exclude<SetupStepId, 'welcome'>;

/** The four checks of the stepper (setup-spec.html Stepper): Claude Code, Providers, Storage, Ready. */
export const STEPPER_STEPS: ReadonlyArray<{ id: StepperStepId; label: string }> = [
  { id: 'cli', label: 'Claude Code' },
  { id: 'providers', label: 'Providers' },
  { id: 'storage', label: 'Storage' },
  { id: 'done', label: 'Ready' },
];

export interface SetupStepsProps {
  current: StepperStepId;
  /** Reopens a completed step; upcoming steps are not clickable (setup-spec.html). */
  onOpen?(id: StepperStepId): void;
}

const activate = (e: KeyboardEvent, fn: () => void): void => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    fn();
  }
};

/** `k-steps`: done (check on a success disc), current (filled), upcoming (outline). */
export function SetupSteps({ current, onOpen }: SetupStepsProps) {
  const at = STEPPER_STEPS.findIndex((s) => s.id === current);
  return (
    <div className="k-steps" role="list" aria-label="Setup steps">
      {STEPPER_STEPS.map((s, i) => {
        const state = i < at ? 'done' : i === at ? 'current' : 'upcoming';
        const cls = state === 'done' ? 'k-step k-step--done' : state === 'current' ? 'k-step k-step--current' : 'k-step';
        const open = state === 'done' && onOpen !== undefined ? () => onOpen(s.id) : undefined;
        return (
          <div
            key={s.id}
            className={cls}
            role="listitem"
            data-step-id={s.id}
            data-step-state={state}
            aria-current={state === 'current' ? 'step' : undefined}
            aria-disabled={state === 'upcoming' ? true : undefined}
            {...(open !== undefined
              ? { tabIndex: 0, style: { cursor: 'pointer' }, onClick: open, onKeyDown: (e: KeyboardEvent) => activate(e, open) }
              : {})}
          >
            <span className="k-step__n">{state === 'done' ? <Icon name="check" size={13} strokeWidth={2.25} /> : i + 1}</span>
            {s.label}
          </div>
        );
      })}
    </div>
  );
}

export interface SetupFrameProps {
  step: SetupStepId;
  onOpenStep?(id: StepperStepId): void;
  children: ReactNode;
}

export function SetupFrame({ step, onOpenStep, children }: SetupFrameProps) {
  return (
    <div style={{ height: '100%', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'var(--font-sans)', overflow: 'hidden', position: 'relative' }}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
        <PlainTitleBar />
        <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
          {step === 'welcome' ? (
            <main style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{children}</main>
          ) : (
            <>
              <aside
                style={{ width: 320, flex: 'none', background: 'var(--surface-sidebar)', borderRight: '1px solid var(--border)', padding: '32px 24px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 24 }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <img src={mark} alt="" width={40} height={40} style={{ flex: 'none' }} />
                  <div className="title">Set up Kine</div>
                  <div className="body" style={{ color: 'var(--text-muted)' }}>
                    Four checks before your first generation. About two minutes.
                  </div>
                </div>
                <SetupSteps current={step} {...(onOpenStep ? { onOpen: onOpenStep } : {})} />
                <span style={{ flex: 1 }} />
                <div className="k-node__sub" style={{ whiteSpace: 'normal' }}>
                  You can leave and finish later in Settings, under Setup checklist.
                </div>
              </aside>
              <main data-setup-main="" style={{ flex: 1, minWidth: 0, padding: '64px 80px', boxSizing: 'border-box', overflow: 'auto' }}>
                <div style={{ maxWidth: 640 }}>{children}</div>
              </main>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
