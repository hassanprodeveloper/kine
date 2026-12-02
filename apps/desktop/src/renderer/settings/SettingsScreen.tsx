// Settings page (DL-102): Storage (films folder, free space, Reveal data folder) and Setup (Run setup again). Sections are `k-section`
// blocks holding `k-setup`-style rows (setup-spec.html "Check row states"); the page head is the Providers/Skills one (A-97).
import { useEffect, useState } from 'react';
import { getKine } from '../kine';
import { messageOf } from '../home/ProjectList';
import { Mono } from '../onboarding/SetupRow';
import { formatBytes } from '../onboarding/storage-check';
import { DestinationShell, PageHead } from '../providers/DestinationShell';
import { reopenSetup } from '../store';

export interface DriveInfo {
  path: string;
  freeBytes: number;
}

export interface SettingsViewProps {
  drive: DriveInfo | null;
  error?: string | null;
  onReveal?(): void;
  onRunSetup?(): void;
}

export function SettingsView({ drive, error = null, onReveal, onRunSetup }: SettingsViewProps) {
  return (
    <>
      <PageHead title="Settings" text="Where Kine keeps your films, and the first-run setup." />
      {error !== null ? <div role="alert" className="body" style={{ color: 'var(--danger)', marginBottom: 12 }}>{error}</div> : null}
      <section className="k-section" data-settings-section="storage">
        <div className="k-setup">
          <div className="k-setup__row">
            <div className="k-setup__main">
              <div className="k-setup__title">Storage</div>
              <div className="k-setup__sub" data-settings-storage>
                {drive !== null ? (
                  <>
                    <Mono>{drive.path}</Mono>
                    {` · ${formatBytes(drive.freeBytes)} free on this drive`}
                  </>
                ) : null}
              </div>
            </div>
            <button type="button" className="k-btn k-btn--secondary k-btn--sm" data-action="reveal-data-folder" onClick={onReveal}>
              Reveal data folder
            </button>
          </div>
        </div>
      </section>
      <section className="k-section" data-settings-section="setup">
        <div className="k-setup">
          <div className="k-setup__row">
            <div className="k-setup__main">
              <div className="k-setup__title">Setup</div>
              <div className="k-setup__sub">Check Claude Code and your providers again.</div>
            </div>
            <button type="button" className="k-btn k-btn--secondary k-btn--sm" data-action="run-setup" onClick={onRunSetup}>
              Run setup again
            </button>
          </div>
        </div>
      </section>
    </>
  );
}

export default function SettingsScreen() {
  const [drive, setDrive] = useState<DriveInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    getKine()
      .query('storage.freeSpace', {})
      .then((r) => alive && setDrive(r))
      .catch((e: unknown) => alive && setError(messageOf(e)));
    return () => {
      alive = false;
    };
  }, []);
  return (
    <DestinationShell destination="settings">
      <SettingsView
        drive={drive}
        error={error}
        onReveal={() => {
          setError(null);
          getKine().command('app.revealDataFolder', {}).catch((e: unknown) => setError(messageOf(e)));
        }}
        onRunSetup={() => reopenSetup()}
      />
    </DestinationShell>
  );
}
