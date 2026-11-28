// Wizard step 6: create the first project, blank or from the sample script (13 §2). Completes onboarding.
import type { KineClient } from '@kine/schema/client';
import { useRef, useState } from 'react';
import { getKine } from '../kine';
import { Button, Input, Panel } from '../ui';
import styles from './OnboardingScreen.module.css';
import wizard from './WizardSteps.module.css';
// Shipped sample: a synthetic original script (Q-S-7), copy of spikes/cli/fixtures/scripts/script-005min.md.
import sampleScript from '../../../resources/samples/sample-script.md?raw';

export type DoneChoice = 'blank' | 'sample';
export const DEFAULT_PROJECT_NAME = 'My first film';

export interface DoneStepViewProps {
  name: string;
  busy?: boolean;
  error?: string | null;
  /** The project exists but the sample script could not be added: offer Retry / Open anyway. */
  pasteFailed?: boolean;
  onName?(v: string): void;
  onCreate?(choice: DoneChoice): void;
  onRetry?(): void;
  onOpenAnyway?(): void;
  onSkip?(): void;
}

export function DoneStepView(p: DoneStepViewProps) {
  const ready = !p.busy && p.name.trim() !== '';
  return (
    <div className={styles['column']} data-step="done">
      <h1 className={styles['heading']}>You’re set</h1>
      <p className={styles['muted']}>Create your first project. You can change everything you set up here later.</p>
      {p.pasteFailed ? (
        <Panel>
          <div className={styles['stack']} data-testid="paste-failed">
            <p className={styles['error']} role="alert">
              {p.error ?? 'The sample script could not be added.'}
            </p>
            <p className={styles['muted']}>Your project was created. Try adding the sample script again, or open the project without it.</p>
            <div className={styles['row']}>
              <Button variant="primary" data-action="retry-sample" onClick={p.onRetry} disabled={p.busy}>
                Retry
              </Button>
              <Button variant="secondary" data-action="open-anyway" onClick={p.onOpenAnyway} disabled={p.busy}>
                Open project anyway
              </Button>
            </div>
          </div>
        </Panel>
      ) : (
      <Panel>
        <div className={styles['stack']}>
          <div className={wizard['field']}>
            <label className={wizard['label']} htmlFor="first-project-name">
              Project name
            </label>
            <Input id="first-project-name" value={p.name} onChange={(e) => p.onName?.(e.target.value)} />
          </div>
          <div className={styles['row']}>
            <Button variant="primary" data-action="create-blank" onClick={() => p.onCreate?.('blank')} disabled={!ready}>
              Blank project
            </Button>
            <Button variant="secondary" data-action="create-sample" onClick={() => p.onCreate?.('sample')} disabled={!ready}>
              Sample script
            </Button>
          </div>
          {p.error ? (
            <p className={styles['error']} role="alert">
              {p.error}
            </p>
          ) : null}
        </div>
      </Panel>
      )}
      <div className={styles['actions']}>
        <Button variant="ghost" data-action="skip-project" onClick={p.onSkip} disabled={p.busy}>
          Go to Home without a project
        </Button>
      </div>
    </div>
  );
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** What has been done so far for the first project; kept across retries so nothing is created twice. */
export interface FirstProjectProgress {
  id?: string;
  opened?: boolean;
}

/**
 * Complete onboarding, create + open the project, and for the sample add the script. Each step runs once per
 * `progress`: a retry after a failed paste reuses the created id and never re-creates the project (Q-1-101).
 */
export async function createFirstProject(
  c: Pick<KineClient, 'command'>,
  name: string,
  choice: DoneChoice,
  progress: FirstProjectProgress,
): Promise<string> {
  if (progress.id === undefined) {
    await c.command('onboarding.complete', {}); // idempotent: keeps the first completion time
    progress.id = (await c.command('project.create', { name: name.trim() })).id;
  }
  if (!progress.opened) {
    await c.command('project.open', { id: progress.id });
    progress.opened = true;
  }
  // script.paste belongs to the script node (1.20) and runs on the project stream.
  if (choice === 'sample') await c.command('script.paste', { text: sampleScript }, `project:${progress.id}`);
  return progress.id;
}

export interface DoneStepProps {
  client?: Pick<KineClient, 'command'>;
  /** `projectId` is set when a project was created and opened; null for the skip path. */
  onFinished(projectId: string | null): void;
}

export function DoneStep({ client, onFinished }: DoneStepProps) {
  const c = client ?? getKine();
  const [name, setName] = useState(DEFAULT_PROJECT_NAME);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedProject, setFailedProject] = useState<string | null>(null);
  const progress = useRef<FirstProjectProgress>({});
  const choiceRef = useRef<DoneChoice>('blank');

  const run = async (fn: () => Promise<string | null>): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      onFinished(await fn());
    } catch (e) {
      setError(messageOf(e));
      // Once the project exists, a failure is about the rest of the flow: keep its id and offer Retry / Open anyway.
      setFailedProject(progress.current.opened ? (progress.current.id ?? null) : null);
    } finally {
      setBusy(false);
    }
  };

  const create = (choice: DoneChoice): Promise<void> => {
    choiceRef.current = choice;
    return run(() => createFirstProject(c, name, choice, progress.current));
  };

  return (
    <DoneStepView
      name={name}
      busy={busy}
      error={error}
      pasteFailed={failedProject !== null}
      onName={setName}
      onCreate={(choice) => void create(choice)}
      onRetry={() => void create(choiceRef.current)}
      onOpenAnyway={() => failedProject !== null && onFinished(failedProject)}
      onSkip={() =>
        void run(async () => {
          await c.command('onboarding.complete', {});
          return null;
        })
      }
    />
  );
}
