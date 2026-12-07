// Setup welcome (setup-a1-welcome.html): what stays here, what goes to providers, what goes to Anthropic (O8). Copy exactly as drawn (Q30).
import mark from '../assets/brand/kine-icon.svg';
import { Icon, type IconKey } from '../shell/icons';
import { Button } from '../ui/kit';

export const WELCOME_FACTS: ReadonlyArray<{ icon: IconKey; title: string; text: string }> = [
  { icon: 'folder', title: 'Stays on this computer', text: 'Films, generated media and your keys are saved here.' },
  { icon: 'upload', title: 'Sent to providers', text: 'Prompts and references go to the provider you choose, only when you press Generate.' },
  { icon: 'sparkle', title: 'Sent to Anthropic', text: 'Script and scene text go to Claude through Claude Code when you ask it to draft.' },
];

export interface WelcomeStepProps {
  onContinue(): void;
  /** Skip for now is drawn on Welcome only (U46). */
  onSkip(): void;
}

export function WelcomeStep({ onContinue, onSkip }: WelcomeStepProps) {
  return (
    <div style={{ width: 760, textAlign: 'left' }} data-step="welcome">
      <img src={mark} alt="" width={56} height={56} style={{ flex: 'none' }} />
      <div className="display" style={{ marginTop: 'var(--spacing-5)' }}>
        Make a film from a script
      </div>
      <div className="body-lg" style={{ color: 'var(--text-muted)', marginTop: 'var(--spacing-2)', maxWidth: 560 }}>
        Claude drafts, you approve. Kine runs on this computer and uses the provider keys you bring.
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 'var(--spacing-4)', marginTop: 'var(--spacing-8)' }} data-testid="welcome-facts" role="list" aria-label="Where your data goes">
        {WELCOME_FACTS.map((f) => (
          <div key={f.title} className="k-fact" role="listitem">
            <div style={{ color: 'var(--text-secondary)' }}>
              <Icon name={f.icon} size={20} />
            </div>
            <div className="heading">{f.title}</div>
            <div className="k-node__sub" style={{ whiteSpace: 'normal', font: '400 13px/18px var(--font-sans)' }}>
              {f.text}
            </div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-3)', marginTop: 'var(--spacing-8)' }}>
        <Button variant="primary" data-action="get-started" onPress={onContinue}>
          <Icon name="chevr" size={16} />
          <span>Get started</span>
        </Button>
        <Button variant="quiet" data-action="skip-setup" onPress={onSkip}>
          Skip for now
        </Button>
        <span style={{ flex: 1 }} />
        <span className="k-node__sub" style={{ font: '400 13px/16px var(--font-sans)' }}>
          Setup takes about two minutes.
        </span>
      </div>
    </div>
  );
}
