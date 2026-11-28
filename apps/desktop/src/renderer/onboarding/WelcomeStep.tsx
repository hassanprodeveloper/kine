// Wizard step 1 (13 §2): what runs locally, what is sent where. Table text is 12 §8 "Data honesty".
import mark from '../assets/brand/kine-icon.svg';
import { Button, Panel } from '../ui';
import styles from './OnboardingScreen.module.css';

const ROWS: ReadonlyArray<{ destination: string; sent: string; when: string }> = [
  {
    destination: 'Image/video providers (BytePlus, Kling, MiniMax, OpenAI, Google)',
    sent: 'prompts, reference images/videos/audio, settings',
    when: 'each generation / identity registration',
  },
  {
    destination: 'Anthropic (through the user’s own Claude Code CLI and their account)',
    sent: 'script text, film context, shot specs, skills, sheet images and draft frames read by Claude',
    when: 'each LLM step',
  },
  {
    destination: 'Kine authors',
    sent: 'nothing — no server, no telemetry, no crash uploads',
    when: 'never',
  },
];

export interface WelcomeStepProps {
  onContinue(): void;
}

export function WelcomeStep({ onContinue }: WelcomeStepProps) {
  return (
    <div className={styles['column']} data-step="welcome">
      <div className={styles['brand']}>
        <img src={mark} alt="" height={24} />
        <span>Kine</span>
      </div>
      <h1 className={styles['heading']}>Welcome to Kine</h1>
      <p className={styles['muted']}>
        Kine runs on your computer. Your projects and media stay on disk here. Only the data below leaves it, and only to the
        services you set up.
      </p>
      <Panel>
        <table className={styles['table']}>
          <thead>
            <tr>
              <th>Destination</th>
              <th>What is sent</th>
              <th>When</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r.destination}>
                <td>{r.destination}</td>
                <td>{r.sent}</td>
                <td>{r.when}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <div className={styles['actions']}>
        <Button variant="primary" onClick={onContinue}>
          Continue
        </Button>
      </div>
    </div>
  );
}
