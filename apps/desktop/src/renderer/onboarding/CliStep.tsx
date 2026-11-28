// Wizard step 2: AI writing assistant (13 §2, 08 §2). detecting -> signed_in | signed_out | not_installed | unsupported_version.
import type { BackendStatus } from '@kine/schema';
import type { KineClient } from '@kine/schema/client';
import { Check, Copy, RefreshCw, Terminal } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getKine } from '../kine';
import { Badge, Button, Input, Panel } from '../ui';
import styles from './OnboardingScreen.module.css';

const ICON = { size: 16, strokeWidth: 1.5 } as const;

export type CliState = 'detecting' | 'signed_in' | 'signed_out' | 'not_installed' | 'unsupported_version' | 'error';
export type CliPlatform = 'mac' | 'win' | 'other';

export const CARD_TITLE = 'Claude Code CLI — uses your Claude subscription (recommended)';
export const SHIM_HINT = 'LLM steps need the native Claude Code installer (claude.exe)';
export const INSTALL_DOCS_URL = 'https://code.claude.com/docs/en/setup.md';

/** 08 §2 install commands. */
export const INSTALL_COMMANDS = {
  mac: { command: 'curl -fsSL https://claude.ai/install.sh | bash', alt: 'brew install --cask claude-code' },
  win: { command: 'irm https://claude.ai/install.ps1 | iex', alt: 'winget install Anthropic.ClaudeCode' },
  npm: 'npm install -g @anthropic-ai/claude-code@latest',
} as const;

export function detectPlatform(ua: string = typeof navigator === 'undefined' ? '' : navigator.userAgent): CliPlatform {
  if (/windows/i.test(ua)) return 'win';
  if (/mac/i.test(ua)) return 'mac';
  return 'other';
}

/**
 * The 13 §2 state for a `llm.detect` / `llm.setPath` result. An installed CLI whose `auth` is unknown
 * (`undefined`: the auth check produced no state) is treated as `signed_out`, the state that offers sign-in and Recheck.
 */
export function cliStateOf(s: BackendStatus): Exclude<CliState, 'detecting'> {
  if (s.status === 'not_installed') return 'not_installed';
  if (s.status === 'outdated') return 'unsupported_version';
  return s.auth === 'signed_out' || s.auth === undefined ? 'signed_out' : 'signed_in';
}

/** DL-39 / Q-1-87: an npm `.cmd`/`.bat` claude can detect and sign in, but cannot run LLM steps. */
export function isWindowsShim(s: BackendStatus | null): boolean {
  return s?.path != null && /\.(cmd|bat)$/i.test(s.path);
}

export interface CliStepViewProps {
  state: CliState;
  status: BackendStatus | null;
  platform: CliPlatform;
  busy?: boolean;
  error?: string | null;
  /** Command text just copied (shows "Copied"). */
  copied?: string | null;
  pathDraft?: string;
  onPathDraft?(v: string): void;
  onOpenLogin?(): void;
  onRecheck?(): void;
  onSkip?(): void;
  onContinue?(): void;
  onCopy?(text: string): void;
  onUsePath?(): void;
  /** Called when a link button is pressed (`shell.openUrl`, Q-1-91). */
  onOpenUrl?(url: string): void;
}

function CommandRow({ text, copied, onCopy }: { text: string; copied: boolean; onCopy: ((t: string) => void) | undefined }) {
  return (
    <div className={styles['command']}>
      <code>{text}</code>
      <Button variant="ghost" aria-label={`Copy ${text}`} onClick={() => onCopy?.(text)}>
        {copied ? <Check {...ICON} /> : <Copy {...ICON} />}
        {copied ? 'Copied' : 'Copy'}
      </Button>
    </div>
  );
}

function InstallCommands(p: Pick<CliStepViewProps, 'platform' | 'copied' | 'onCopy'>) {
  const rows: string[] = [];
  if (p.platform === 'mac') rows.push(INSTALL_COMMANDS.mac.command, INSTALL_COMMANDS.mac.alt);
  if (p.platform === 'win') rows.push(INSTALL_COMMANDS.win.command, INSTALL_COMMANDS.win.alt);
  rows.push(INSTALL_COMMANDS.npm);
  return (
    <div className={styles['stack']}>
      {rows.map((r) => (
        <CommandRow key={r} text={r} copied={p.copied === r} onCopy={p.onCopy} />
      ))}
    </div>
  );
}

/** Pure view: every state is rendered from props (CliStep.test.tsx). */
export function CliStepView(p: CliStepViewProps) {
  const { state, status } = p;
  const shim = isWindowsShim(status);
  const recheck = (
    <Button variant={state === 'signed_out' ? 'secondary' : 'primary'} onClick={p.onRecheck} disabled={p.busy}>
      <RefreshCw {...ICON} />
      Recheck
    </Button>
  );
  const skip = (
    <Button variant="ghost" onClick={p.onSkip} data-action="skip">
      Skip (AI writing steps stay off)
    </Button>
  );
  const pathForm =
    state === 'not_installed' || state === 'unsupported_version' ? (
      <div className={styles['row']}>
        <Input
          placeholder="Absolute path to claude"
          aria-label="Path to claude"
          value={p.pathDraft ?? ''}
          onChange={(e) => p.onPathDraft?.(e.target.value)}
        />
        <Button onClick={p.onUsePath} disabled={p.busy || !(p.pathDraft ?? '').trim()}>
          Use this path
        </Button>
      </div>
    ) : null;

  return (
    <div className={styles['column']} data-step="cli" data-cli-state={state}>
      <h1 className={styles['heading']}>AI writing assistant</h1>
      <Panel>
        <div className={styles['stack']}>
          <div className={styles['title']}>{CARD_TITLE}</div>

          {state === 'detecting' ? <p className={styles['muted']}>Looking for Claude Code on this computer...</p> : null}

          {state === 'signed_in' ? (
            <div className={styles['row']}>
              <Badge tone="success">Signed in</Badge>
              <span className={styles['muted']}>
                {status?.version ? `Claude Code ${status.version}` : 'Claude Code'}
                {status?.auth === 'limited' ? ' (usage limit reached)' : ''}
              </span>
            </div>
          ) : null}

          {state === 'error' ? (
            <div className={styles['stack']} data-testid="detect-error">
              <div className={styles['row']}>
                <Badge tone="danger">Could not check Claude Code</Badge>
              </div>
              <div className={styles['row']}>{recheck}</div>
            </div>
          ) : null}

          {state === 'signed_out' ? (
            <div className={styles['stack']} data-testid="signed-out">
              <div className={styles['row']}>
                <Badge tone="warning">Signed out</Badge>
              </div>
              <ol className={styles['muted']}>
                <li>Open a terminal running claude.</li>
                <li>Sign in with your Claude account in the window that opens.</li>
                <li>Come back here and press Recheck.</li>
              </ol>
              <div className={styles['row']}>
                <Button variant="primary" onClick={p.onOpenLogin} disabled={p.busy} data-action="open-terminal">
                  <Terminal {...ICON} />
                  Open terminal running claude
                </Button>
                {recheck}
              </div>
            </div>
          ) : null}

          {state === 'not_installed' ? (
            <div className={styles['stack']} data-testid="not-installed">
              <div className={styles['row']}>
                <Badge tone="danger">Not installed</Badge>
                <span className={styles['muted']}>Run one of these in a terminal, then press Recheck.</span>
              </div>
              <InstallCommands platform={p.platform} copied={p.copied} onCopy={p.onCopy} />
              {pathForm}
              <div className={styles['row']}>{recheck}</div>
            </div>
          ) : null}

          {state === 'unsupported_version' ? (
            <div className={styles['stack']} data-testid="unsupported-version">
              <div className={styles['row']}>
                <Badge tone="warning">Unsupported version</Badge>
                {status?.version ? <span className={styles['muted']}>Found {status.version}</span> : null}
              </div>
              <p className={styles['muted']}>
                {status?.error?.message ?? 'This Claude Code version cannot run Kine’s AI steps.'}
                {status?.missingFlags && status.missingFlags.length > 0 ? ` Missing: ${status.missingFlags.join(', ')}.` : ''}
              </p>
              <InstallCommands platform={p.platform} copied={p.copied} onCopy={p.onCopy} />
              {pathForm}
              <div className={styles['row']}>{recheck}</div>
            </div>
          ) : null}

          {shim ? (
            <div className={styles['stack']} data-testid="shim-hint">
              <Badge tone="warning">{SHIM_HINT}</Badge>
              <button type="button" className={styles['linkButton']} data-action="open-docs" onClick={() => p.onOpenUrl?.(INSTALL_DOCS_URL)}>
                Open the Claude Code install docs
              </button>
            </div>
          ) : null}

          {p.error ? (
            <p className={styles['error']} role="alert">
              {p.error}
            </p>
          ) : null}
        </div>
      </Panel>
      <div className={styles['actions']}>
        {state === 'signed_in' && shim ? (
          <Button variant="primary" onClick={p.onContinue}>
            Continue
          </Button>
        ) : null}
        {state !== 'detecting' && state !== 'signed_in' ? skip : null}
      </div>
    </div>
  );
}

export interface CliStepProps {
  client?: Pick<KineClient, 'command'>;
  platform?: CliPlatform;
  /** Pause on the green "signed in" state before advancing. */
  autoAdvanceMs?: number;
  onDone(r: { llmEnabled: boolean }): void;
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function CliStep({ client, platform, autoAdvanceMs = 1200, onDone }: CliStepProps) {
  const c = client ?? getKine();
  const plat = platform ?? detectPlatform();
  const [status, setStatus] = useState<BackendStatus | null>(null);
  const [detecting, setDetecting] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [pathDraft, setPathDraft] = useState('');
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const run = useCallback(
    async (fn: () => Promise<BackendStatus>) => {
      setBusy(true);
      setError(null);
      try {
        const s = await fn();
        if (alive.current) {
          setStatus(s);
          setFailed(false);
        }
      } catch (e) {
        if (alive.current) {
          setError(messageOf(e));
          setFailed(true);
        }
      } finally {
        if (alive.current) {
          setBusy(false);
          setDetecting(false);
        }
      }
    },
    [],
  );

  // Auto-detect on enter (13 §2).
  useEffect(() => {
    void run(() => c.command('llm.detect', {}));
  }, [c, run]);

  // A rejected command (no status yet) is its own state: never pretend the user is signed out.
  const state: CliState = detecting ? 'detecting' : failed || !status ? 'error' : cliStateOf(status);
  const shim = isWindowsShim(status);

  useEffect(() => {
    if (state !== 'signed_in' || shim) return;
    const t = setTimeout(() => onDone({ llmEnabled: true }), autoAdvanceMs);
    return () => clearTimeout(t);
  }, [state, shim, autoAdvanceMs, onDone]);

  return (
    <CliStepView
      state={state}
      status={failed ? null : status}
      platform={plat}
      busy={busy}
      error={error}
      copied={copied}
      pathDraft={pathDraft}
      onPathDraft={setPathDraft}
      onRecheck={() => void run(() => c.command('llm.detect', {}))}
      onUsePath={() => void run(() => c.command('llm.setPath', { path: pathDraft.trim() }))}
      onOpenLogin={() => {
        setError(null);
        c.command('llm.openLogin', {}).catch((e: unknown) => {
          if (alive.current) setError(messageOf(e));
        });
      }}
      onOpenUrl={(url) => {
        c.command('shell.openUrl', { url }).catch((e: unknown) => {
          if (alive.current) setError(messageOf(e));
        });
      }}
      onCopy={(text) => {
        navigator.clipboard
          .writeText(text)
          .then(() => {
            if (alive.current) {
              setError(null);
              setCopied(text);
            }
          })
          .catch(() => {
            if (alive.current) setError('Could not copy to the clipboard. Select the command and copy it manually.');
          });
      }}
      onSkip={() => onDone({ llmEnabled: false })}
      onContinue={() => onDone({ llmEnabled: true })}
    />
  );
}
