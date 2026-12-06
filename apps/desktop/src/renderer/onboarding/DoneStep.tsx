// Setup step 5, Ready (setup-a5-ready.html): the three summary rows and Open Kine (C-1: no project is created here).
import type { KineClient } from '@kine/schema/client';
import { useEffect, useRef, useState } from 'react';
import { getKine } from '../kine';
import { Icon } from '../shell/icons';
import { Button } from '../ui/kit';
import { useKine } from '../store';
import { NOT_INSTALLED_TITLE, UNSUPPORTED_TITLE } from './CliStep';
import { connectedCount, NO_PROVIDER_REASON, type SetupProvider } from './ProvidersStep';
import { SetupRow } from './SetupRow';
import { formatBytes, isLowSpace, LOW_SPACE_WARNING, storageReady, type DriveInfo } from './storage-check';

export type ClaudeCheck = 'ready' | 'signed_out' | 'not_installed' | 'outdated';

const CLAUDE_REASON: Record<Exclude<ClaudeCheck, 'ready'>, string> = {
  signed_out: 'Sign in to continue',
  not_installed: NOT_INSTALLED_TITLE,
  outdated: UNSUPPORTED_TITLE,
};

const joinNames = (names: readonly string[]): string =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** "BytePlus is connected. Kling has no key and MiniMax rejected its key." from the drawn fragments per provider (U44). */
export function providersSentence(rows: readonly SetupProvider[]): string {
  const ok = rows.filter((r) => r.state === 'connected').map((r) => r.name);
  const frag = rows
    .filter((r) => r.state !== 'connected')
    .map((r) => (r.state === 'rejected' ? `${r.name} rejected its key` : r.state === 'paused' ? `${r.name} is paused` : `${r.name} has no key`));
  const first = ok.length === 0 ? '' : `${joinNames(ok)} ${ok.length === 1 ? 'is' : 'are'} connected.`;
  const rest = frag.length === 0 ? '' : `${joinNames(frag)}.`;
  return [first, rest].filter((x) => x !== '').join(' ');
}

/** The line under "Kine is ready": names the connected providers, as drawn. */
export function readyLead(rows: readonly SetupProvider[]): string {
  const ok = rows.filter((r) => r.state === 'connected').map((r) => r.name);
  return ok.length === 0 ? NO_PROVIDER_REASON : `You can generate with ${joinNames(ok)} now. Add the other providers any time in Settings.`;
}

/** Why Open Kine is disabled: the failing row's own words (U43); an unwritable folder has none yet (Q31). null = nothing fails. */
export function openBlocker(claude: ClaudeCheck, rows: readonly SetupProvider[], drive: DriveInfo | null): string | null {
  if (claude !== 'ready') return CLAUDE_REASON[claude];
  if (connectedCount(rows) < 1) return NO_PROVIDER_REASON;
  if (!storageReady(drive)) return '';
  return null;
}

export interface DoneStepViewProps {
  claude: ClaudeCheck;
  providers: readonly SetupProvider[];
  drive: DriveInfo | null;
  busy?: boolean;
  /** False while the provider list and drive are still loading; initial focus waits for it. */
  settled?: boolean;
  error?: string | null;
  onBack?(): void;
  onAddProvider?(): void;
  onRevealDataFolder?(): void;
  onOpen?(): void;
}

const PATH_MONO = { fontFamily: 'var(--font-mono)', fontSize: 12 } as const; // kine-allow: ref setup-a5-ready.html

export function DoneStepView(p: DoneStepViewProps) {
  const blocker = openBlocker(p.claude, p.providers, p.drive);
  const connected = connectedCount(p.providers);
  const total = p.providers.length;
  const unwritable = p.drive !== null && !p.drive.writable;
  return (
    <div data-step="done" data-settled={p.settled === false ? undefined : ''}>
      <div className="title-lg">Kine is ready</div>
      <div className="body-lg" style={{ color: 'var(--text-muted)', margin: '6px 0 var(--spacing-6)' }} data-testid="ready-lead" /* kine-allow: reference lead offset 6px (region diff) */>
        {readyLead(p.providers)}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-3)' }}>
        <SetupRow
          id="claude"
          state={p.claude === 'ready' ? 'pass' : 'fail'}
          passWord="Ready"
          title="Claude Code"
          sub={p.claude === 'ready' ? 'Installed and signed in' : CLAUDE_REASON[p.claude]}
        />
        <SetupRow
          id="providers"
          state={connected === 0 ? 'needed' : connected === total ? 'pass' : 'needed'}
          passWord="Ready"
          title="Providers"
          sub={providersSentence(p.providers)}
          {...(connected > 0 && connected < total ? { statusIcon: 'alert' as const, badgeWord: `${connected} of ${total}` } : {})}
          {...(connected === 0 ? { statusIcon: 'alert' as const, badgeWord: `0 of ${total}` } : {})}
        />
        <SetupRow
          id="storage"
          state={unwritable ? 'fail' : p.drive === null ? 'checking' : 'pass'}
          passWord="Ready"
          statusIcon={unwritable ? 'alert' : 'folder'}
          title="Storage"
          more={
            <Button variant="secondary" size="sm" data-action="reveal-data-folder" onPress={p.onRevealDataFolder} style={{ alignSelf: 'flex-start' }}>
              Reveal data folder
            </Button>
          }
          sub={
            <>
              {p.drive !== null ? (
                <>
                  <span style={PATH_MONO}>{p.drive.path}</span>
                  {` · ${formatBytes(p.drive.freeBytes)} free on this drive`}
                </>
              ) : null}
              {isLowSpace(p.drive) ? <span data-testid="storage-low" role="status">{` · ${LOW_SPACE_WARNING}`}</span> : null}
            </>
          }
        />
      </div>
      {p.error ? (
        <div className="k-node__sub" role="alert" style={{ marginTop: 'var(--spacing-3)', whiteSpace: 'normal' }}>
          {p.error}
        </div>
      ) : null}
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-3)', marginTop: 'var(--spacing-8)' }}>
        <Button variant="quiet" data-action="back" onPress={p.onBack}>
          Back
        </Button>
        <span style={{ flex: 1 }} />
        {blocker ? (
          <span className="k-node__sub" style={{ font: '400 13px/16px var(--font-sans)' }} data-testid="open-reason">
            {blocker}
          </span>
        ) : null}
        <Button variant="secondary" data-action="add-provider" onPress={p.onAddProvider}>
          Add a provider
        </Button>
        <Button variant="primary" data-action="open-kine" isDisabled={blocker !== null || p.busy} onPress={p.onOpen}>
          <Icon name="chevr" size={16} />
          <span>Open Kine</span>
        </Button>
      </div>
    </div>
  );
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The Claude Code check as the app snapshot knows it (the Claude Code step ran its own check on open, O4). */
export function claudeCheckOf(llm: { installed: boolean; compatibility?: 'ok' | 'outdated' | undefined; auth?: string | undefined } | null | undefined): ClaudeCheck {
  if (!llm || !llm.installed) return 'not_installed';
  if (llm.compatibility === 'outdated') return 'outdated';
  return llm.auth === 'signed_in' ? 'ready' : 'signed_out';
}

export interface DoneStepProps {
  client?: Pick<KineClient, 'command' | 'query'>;
  onBack?(): void;
  onAddProvider?(): void;
  /** Called after `onboarding.complete`; Kine opens Home (no project, C-1). */
  onFinished(projectId: string | null): void;
}

export function DoneStep({ client, onBack, onAddProvider, onFinished }: DoneStepProps) {
  const c = client ?? getKine();
  const llm = useKine((s) => s.app.llm);
  const [providers, setProviders] = useState<SetupProvider[]>([]);
  const [drive, setDrive] = useState<DriveInfo | null>(null);
  const [loaded, setLoaded] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const completed = useRef(false);

  // Read once when the step opens (O4); nothing here polls.
  useEffect(() => {
    let alive = true;
    const tick = () => alive && setLoaded((n) => n + 1);
    void c.query('provider.list', {}).then((r) => alive && setProviders(r.providers)).catch((e: unknown) => alive && setError(messageOf(e))).finally(tick);
    void c.query('storage.freeSpace', {}).then((r) => alive && setDrive(r)).catch((e: unknown) => alive && setError(messageOf(e))).finally(tick);
    return () => {
      alive = false;
    };
  }, [c]);

  const open = async (): Promise<void> => {
    if (completed.current) return;
    completed.current = true;
    setBusy(true);
    setError(null);
    try {
      await c.command('onboarding.complete', {});
      onFinished(null);
    } catch (e) {
      completed.current = false;
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const reveal = (): void => {
    setError(null);
    c.command('app.revealDataFolder', {}).catch((e: unknown) => setError(messageOf(e)));
  };

  return (
    <DoneStepView
      claude={claudeCheckOf(llm)}
      providers={providers}
      drive={drive}
      busy={busy}
      settled={loaded >= 2}
      error={error}
      {...(onBack ? { onBack } : {})}
      {...(onAddProvider ? { onAddProvider } : {})}
      onRevealDataFolder={reveal}
      onOpen={() => void open()}
    />
  );
}
