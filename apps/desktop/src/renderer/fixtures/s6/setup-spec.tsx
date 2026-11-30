// Static view of reference/setup-spec.html (1480x1500): the spec page's rules and the stepper specimen. The row-state and key-field specimens
// are added by S6-T11 and S6-T12. Copy exactly as drawn.
import type { CSSProperties } from 'react';
import { SetupSteps } from '../../onboarding/SetupFrame';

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
      </div>
    </div>
  );
}
