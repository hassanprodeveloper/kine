// Setup step 4, Storage (setup-a4-storage.html): the projects folder, the drive's used share and the writable check (S6-T08, O2, U45, Q31).
import type { KineClient } from '@kine/schema/client';
import { useEffect, useState } from 'react';
import { getKine } from '../kine';
import { useKine } from '../store';
import { Icon } from '../shell/icons';
import { Mono } from './SetupRow';

/** 13 §2 step 5: warn when free space is below 50 GB (decimal GB, as disk vendors and OS dialogs count). */
export const WARN_FREE_BYTES = 50 * 1_000_000_000;
export const DEFAULT_LOCATION = 'Default location inside Kine’s app data';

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

/** What `storage.freeSpace` measured (S6-T08). */
export interface DriveInfo {
  freeBytes: number;
  totalBytes: number;
  writable: boolean;
}

/** The used share of the drive in percent, (total - free) / total (U45). */
export const usedPercent = (d: Pick<DriveInfo, 'freeBytes' | 'totalBytes'>): number =>
  d.totalBytes <= 0 ? 0 : Math.min(100, Math.max(0, Math.round(((d.totalBytes - d.freeBytes) / d.totalBytes) * 100)));

export interface StorageStepViewProps {
  /** null = the app's default folder, which the renderer does not know the path of. */
  projectsRoot: string | null;
  /** null = not measured yet (or the query failed). */
  drive: DriveInfo | null;
  busy?: boolean;
  error?: string | null;
  onChoose?(): void;
  onBack?(): void;
  onContinue?(): void;
}

/** Continue needs a writable folder; an unmeasured one waits (O2, Q31). */
export const storageReady = (drive: DriveInfo | null): boolean => drive !== null && drive.writable;

export function StorageStepView(p: StorageStepViewProps) {
  const { drive } = p;
  const bad = drive !== null && !drive.writable;
  const low = drive !== null && drive.writable && drive.freeBytes < WARN_FREE_BYTES;
  return (
    <div data-step="storage">
      <div className="title-lg">Choose where projects live</div>
      <div className="body-lg" style={{ color: 'var(--text-muted)', margin: '6px 0 24px' }}>
        Kine saves everything in one folder you can back up or move.
      </div>
      <div className={bad ? 'k-setup k-setup--bad' : 'k-setup'} data-setup-row="storage" data-row-state={bad ? 'fail' : 'pass'}>
        <div className="k-setup__row">
          <span className={bad ? 'k-setup__status k-setup__status--bad' : 'k-setup__status k-setup__status--ok'}>
            <Icon name={bad ? 'alert' : 'folder'} size={15} strokeWidth={2} />
          </span>
          <div className="k-setup__main">
            <div className="k-setup__title">Project folder</div>
            <div className="k-setup__sub" data-testid="projects-root">
              {p.projectsRoot ? <Mono>{p.projectsRoot}</Mono> : DEFAULT_LOCATION}
            </div>
          </div>
          <button type="button" className="k-btn k-btn--outline k-btn--sm" data-action="choose-folder" onClick={p.onChoose} disabled={p.busy}>
            Change folder
          </button>
        </div>
        <div className="k-setup__more">
          {drive !== null ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }} data-testid="free-space" data-low={low ? 'true' : 'false'}>
              <span className="k-node__sub" style={{ font: '400 13px/16px var(--font-sans)' }}>{`${formatBytes(drive.freeBytes)} free on this drive`}</span>
              <div style={{ flex: 1 }}>
                <div className="k-progress">
                  <div className="k-progress__fill" style={{ width: `${usedPercent(drive)}%` }} />
                </div>
              </div>
            </div>
          ) : (
            <div className="k-node__sub" data-testid="free-space" style={{ font: '400 13px/16px var(--font-sans)' }}>
              Checking…
            </div>
          )}
          <div className="k-node__sub" style={{ whiteSpace: 'normal', font: '400 13px/18px var(--font-sans)' }}>
            Projects, generated media and references are saved here. Video files are large, so pick a drive with room. Everything except Claude and provider calls
            works offline.
          </div>
          {low ? (
            <div className="k-node__sub" role="status" style={{ whiteSpace: 'normal', font: '400 13px/18px var(--font-sans)' }}>
              Less than 50 GB is free here. Video files are large; consider a folder on a bigger drive.
            </div>
          ) : null}
          {p.error ? (
            <div className="k-node__sub" role="alert" style={{ whiteSpace: 'normal', font: '400 13px/18px var(--font-sans)' }}>
              {p.error}
            </div>
          ) : null}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 32 }}>
        <button type="button" className="k-btn k-btn--ghost k-btn--lg" data-action="back" onClick={p.onBack}>
          Back
        </button>
        <span style={{ flex: 1 }} />
        <button type="button" className="k-btn k-btn--primary k-btn--lg" data-action="continue" disabled={p.busy || !storageReady(drive)} onClick={p.onContinue}>
          Continue
        </button>
      </div>
    </div>
  );
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export interface StorageStepProps {
  client?: Pick<KineClient, 'command' | 'query'>;
  onBack?(): void;
  onDone(): void;
}

export function StorageStep({ client, onBack, onDone }: StorageStepProps) {
  const c = client ?? getKine();
  const root = useKine((s) => s.app.settings?.projectsRoot ?? null);
  const [drive, setDrive] = useState<DriveInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The check runs when the step opens and when the folder changes, never on a timer (O4).
  useEffect(() => {
    let alive = true;
    // No path = the effective root (the default folder when none was chosen, Q-1-101).
    c.query('storage.freeSpace', root === null ? {} : { path: root })
      .then((r) => {
        if (alive) {
          setDrive(r);
          setError(null);
        }
      })
      .catch((e: unknown) => {
        if (alive) {
          setDrive(null);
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

  return <StorageStepView projectsRoot={root} drive={drive} busy={busy} error={error} onChoose={() => void choose()} {...(onBack ? { onBack } : {})} onContinue={onDone} />;
}
