// Wizard step 5: projects folder and free disk space; warns under 50 GB (13 §2).
import type { KineClient } from '@kine/schema/client';
import { FolderOpen } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getKine } from '../kine';
import { useKine } from '../store';
import { Badge, Button, Panel } from '../ui';
import styles from './OnboardingScreen.module.css';
import wizard from './WizardSteps.module.css';

/** 13 §2 step 5: warn when free space is below 50 GB (decimal GB, as disk vendors and OS dialogs count). */
export const WARN_FREE_BYTES = 50 * 1_000_000_000;

export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'] as const;
  let v = bytes;
  let i = 0;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  return `${i === 0 || v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

export interface StorageStepViewProps {
  /** null = the app's default folder, which the renderer does not know the path of. */
  projectsRoot: string | null;
  /** null = not measured (yet, or the query failed). */
  freeBytes: number | null;
  busy?: boolean;
  error?: string | null;
  onChoose?(): void;
  onContinue?(): void;
}

export function StorageStepView(p: StorageStepViewProps) {
  const low = p.freeBytes !== null && p.freeBytes < WARN_FREE_BYTES;
  return (
    <div className={styles['column']} data-step="storage">
      <h1 className={styles['heading']}>Storage</h1>
      <p className={styles['muted']}>Projects and generated media are stored in this folder, on this computer.</p>
      <Panel>
        <div className={styles['stack']}>
          <div className={wizard['field']}>
            <span className={wizard['label']}>Projects folder</span>
            {p.projectsRoot ? (
              <span className={wizard['path']} data-testid="projects-root">
                {p.projectsRoot}
              </span>
            ) : (
              <span className={styles['muted']} data-testid="projects-root">
                Default location inside Kine’s app data
              </span>
            )}
          </div>
          <div className={styles['row']}>
            <Button variant="secondary" data-action="choose-folder" onClick={p.onChoose} disabled={p.busy}>
              <FolderOpen size={16} strokeWidth={1.5} />
              Choose folder
            </Button>
          </div>
          {p.freeBytes !== null ? (
            <div className={styles['row']} data-testid="free-space" data-low={low ? 'true' : 'false'}>
              <span>Free space: {formatBytes(p.freeBytes)}</span>
              {low ? <Badge tone="warning">Low disk space</Badge> : null}
            </div>
          ) : (
            <p className={styles['muted']} data-testid="free-space">
              Checking free space...
            </p>
          )}
          {low ? (
            <p className={wizard['warn']} role="status">
              Less than 50 GB is free here. Video files are large; consider a folder on a bigger drive.
            </p>
          ) : null}
          {p.error ? (
            <p className={styles['error']} role="alert">
              {p.error}
            </p>
          ) : null}
        </div>
      </Panel>
      <div className={styles['actions']}>
        <Button variant="primary" onClick={p.onContinue} disabled={p.busy}>
          Continue
        </Button>
      </div>
    </div>
  );
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export interface StorageStepProps {
  client?: Pick<KineClient, 'command' | 'query'>;
  onDone(): void;
}

export function StorageStep({ client, onDone }: StorageStepProps) {
  const c = client ?? getKine();
  const root = useKine((s) => s.app.settings?.projectsRoot ?? null);
  const [freeBytes, setFreeBytes] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    // No path = the effective root (the default folder when none was chosen, Q-1-101).
    c.query('storage.freeSpace', root === null ? {} : { path: root })
      .then((r) => {
        if (alive) {
          setFreeBytes(r.freeBytes);
          setError(null);
        }
      })
      .catch((e: unknown) => {
        if (alive) {
          setFreeBytes(null);
          setError(messageOf(e));
        }
      });
    return () => {
      alive = false;
    };
  }, [c, root]);

  const choose = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const { path } = await c.command('app.pickDirectory', {});
      if (path !== null) await c.command('settings.update', { patch: { projectsRoot: path } });
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return <StorageStepView projectsRoot={root} freeBytes={freeBytes} busy={busy} error={error} onChoose={() => void choose()} onContinue={onDone} />;
}
