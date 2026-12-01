// Static view of reference/setup-spec.html (1480x1500): the spec page's rules and the stepper specimen. Row states: S6-T11; key-field specimens: S6-T12. Copy exactly as drawn.
import type { CSSProperties } from 'react';
import { SetupSteps } from '../../onboarding/SetupFrame';
import { KeyField, maskKey } from '../../onboarding/ProvidersStep';
import { Mono, SetupRow, type SetupRowProps } from '../../onboarding/SetupRow';

const section: CSSProperties = { padding: '32px 48px', borderBottom: '1px solid var(--border)' };
const intro: CSSProperties = { font: '400 13px/18px var(--font-sans)', color: 'var(--text-muted)', margin: '4px 0 20px', maxWidth: 960 };
const RULES: readonly string[] = [
  'Setup appears on first launch, in a full window with no tabs. It can be reopened from Settings, under Setup checklist, and the same rows are used there.',
  'Two layouts share the same checks. A is a wizard, one step per screen. B is one checklist screen. Build the chosen one.',
  'Required to continue: Claude Code installed and signed in, at least one provider key that works, a writable project folder. Continue and Open Kine stay disabled until then, with the reason beside them.',
  'Skip for now is always available. It opens Home with a warning banner, "Setup is not finished. Finish setup", linking back. [A]',
  'Checks run when a step opens and when the user presses Check again or Test key. They do not poll in the background. [A]',
  'A key is masked, only its last four characters are ever shown, and it is tested only when the user presses Test key. A failure names the provider and the next step.',
  'Offline is a pause: key tests wait, the row says so, and nothing is marked failed.',
  'Back keeps what the user already entered. Moving between steps is instant, no slide or fade.',
  'The welcome screen states what stays on this computer, what goes to providers and what goes to Anthropic. Copy for keys and storage mechanism needs product confirmation.',
];

const noop = (): void => undefined;
/** The five row states of "Check row states", as drawn (copy exactly). */
const ROW_STATES: ReadonlyArray<{ name: string; note: string; row: SetupRowProps }> = [
  { name: 'Checking', note: 'Runs on entering the step and on Check again.', row: { state: 'checking', title: 'Claude Code is installed', sub: 'Checking…' } },
  {
    name: 'Pass',
    note: 'Success colors plus a word.',
    row: { state: 'pass', passWord: 'Found', title: 'Claude Code is installed', sub: <>Found at <Mono>/usr/local/bin/claude</Mono></> },
  },
  {
    name: 'Fail, required',
    note: 'Red border, one-line fix, retry action.',
    row: {
      state: 'fail',
      title: 'Claude Code is not signed in',
      sub: <>Open a terminal, run <Mono>claude</Mono> and sign in.</>,
      action: { label: 'Check again', onClick: noop },
    },
  },
  { name: 'Needed', note: 'Warning, not failure: nothing was tried yet.', row: { state: 'needed', title: 'Provider key', sub: 'Add at least one.' } },
  {
    name: 'Paused (offline)',
    note: 'A pause, never an error.',
    row: { state: 'paused', title: 'Provider key', sub: "You're offline. Test it when you're back online." },
  },
];

const KEY_FIELDS: ReadonlyArray<{ name: string; note: string; field: Parameters<typeof KeyField>[0] }> = [
  {
    name: 'Untested',
    note: 'Empty or pasted, Test key available.',
    field: { id: 'kling', name: 'Kling', masked: null, draft: '', button: 'Test key', help: 'Create a key in your Kling account, then paste it here.' },
  },
  { name: 'Testing', note: 'Button shows a spinner and the label Testing.', field: { id: 'kling', name: 'Kling', masked: maskKey('5e12'), draft: '', button: 'Testing', testing: true } },
  {
    name: 'Works',
    note: 'Only the last 4 characters are shown. Replace.',
    field: { id: 'byteplus', name: 'BytePlus', masked: maskKey('a91f'), draft: '', button: 'Replace', replace: true, help: 'Ends in a91f. Tested just now.' },
  },
  {
    name: 'Rejected',
    note: 'Names the provider and the next step.',
    field: { id: 'minimax', name: 'MiniMax', masked: maskKey('3c07'), draft: '', button: 'Test key', replace: true, bad: true, help: 'Key rejected by MiniMax. Paste it again.' },
  },
];

export default function SetupSpec() {
  return (
    <div style={{ minHeight: '100%', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'var(--font-sans)', overflow: 'hidden', position: 'relative' }}>
      <div style={{ overflow: 'hidden' }}>
        <section style={section}>
          <div className="title">First-run setup</div>
          <div style={intro}>Two variants of the same flow. Welcome and Ready are shared by the wizard; the checklist is a single screen.</div>
          <ul style={{ margin: 0, paddingLeft: 18, font: '400 13px/22px var(--font-sans)', color: 'var(--text-secondary)', maxWidth: 1100 }}>
            {RULES.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </section>
        <section style={section}>
          <div className="title">Stepper</div>
          <div style={intro}>Left panel of the wizard.</div>
          <div style={{ display: 'flex', gap: 48 }}>
            <div style={{ width: 320 }}>
              <SetupSteps current="storage" />
            </div>
            <div className="k-node__sub" style={{ maxWidth: 520, whiteSpace: 'normal', font: '400 13px/18px var(--font-sans)' }}>
              Steps: Claude Code, Providers, Storage, Ready. Done shows a check on a success-subtle disc, current is filled brand, upcoming is an outline. Steps are not
              clickable ahead of the current one; completed steps can be reopened.
            </div>
          </div>
        </section>
        <section style={section}>
          <div className="title">Check row states</div>
          <div style={intro}>The row is the same in the wizard, the checklist and Settings.</div>
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            {ROW_STATES.map((r) => (
              <div key={r.name} style={{ width: 420 }}>
                <SetupRow {...r.row} />
                <div style={{ marginTop: 6, font: '600 12px/16px var(--font-sans)' }}>{r.name}</div>
                <div style={{ font: '400 11px/15px var(--font-sans)', color: 'var(--text-muted)' }}>{r.note}</div>
              </div>
            ))}
          </div>
        </section>
        <section style={section}>
          <div className="title">Provider key field</div>
          <div style={intro}>Inside a provider row.</div>
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            {KEY_FIELDS.map((k) => (
              <div key={k.name} style={{ width: 380 }}>
                <KeyField {...k.field} />
                <div style={{ marginTop: 6, font: '600 12px/16px var(--font-sans)' }}>{k.name}</div>
                <div style={{ font: '400 11px/15px var(--font-sans)', color: 'var(--text-muted)' }}>{k.note}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
