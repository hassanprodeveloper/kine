// Wizard step 2: AI writing assistant (13 §2, 08 §2). detecting -> signed_in | signed_out | not_installed | unsupported_version.
import type { BackendStatus } from '@kine/schema';
import type { KineClient } from '@kine/schema/client';
import { Check, Copy } from 'lucide-react';
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { getKine } from '../kine';
import { Icon } from '../shell/icons';
import { Badge } from '../ui';
import { Button } from '../ui/kit/Button';
import { TextField } from '../ui/kit/TextField';
import { Mono, SetupRow } from './SetupRow';
import styles from './OnboardingScreen.module.css';

const ICON = { size: 16, strokeWidth: 1.5 } as const;

export type CliState = 'detecting' | 'signed_in' | 'signed_out' | 'not_installed' | 'unsupported_version' | 'error';
export type CliPlatform = 'mac' | 'win' | 'other';

// Today's strings for the states A2 does not draw (U36).
export const NOT_INSTALLED_TITLE = 'Not installed';
export const NOT_INSTALLED_SUB = 'Run one of these in a terminal, then press Check again.';
export const UNSUPPORTED_TITLE = 'Unsupported version';
export const ERROR_TITLE = 'Could not check Claude Code';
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
  onRecheck?(): void;
  onBack?(): void;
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
      <Button variant="quiet" size="sm" aria-label={`Copy ${text}`} onPress={() => onCopy?.(text)}>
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

/** The reason beside a disabled Continue (drawn: "Sign in to continue"; other states use the failing row's own title, U43). */
export const CONTINUE_REASON: Record<Exclude<CliState, 'signed_in'>, string> = {
  detecting: 'Checking…',
  signed_out: 'Sign in to continue',
  not_installed: NOT_INSTALLED_TITLE,
  unsupported_version: UNSUPPORTED_TITLE,
  error: ERROR_TITLE,
};

/** Pure view: every state is rendered from props (CliStep.test.tsx). The checks run on open and on Check again only (A-21). */
export function CliStepView(p: CliStepViewProps) {
  const { state, status } = p;
  const shim = isWindowsShim(status);
  const retry = { label: 'Check again', ...(p.onRecheck ? { onClick: p.onRecheck } : {}), disabled: p.busy === true };
  const found = status?.path ?? '';
  const pathForm =
    state === 'not_installed' || state === 'unsupported_version' ? (
      <div className={styles['row']}>
        <TextField
          aria-label="Path to claude"
          placeholder="Absolute path to claude"
          value={p.pathDraft ?? ''}
          onChange={(v) => p.onPathDraft?.(v)}
          spellCheck="false"
          autoComplete="off"
          onKeyDown={(e) => {
            // DUX13: Enter submits, but never while an IME composition is open.
            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
            if (!p.busy && (p.pathDraft ?? '').trim()) p.onUsePath?.();
          }}
        />
        <Button variant="secondary" onPress={p.onUsePath} isDisabled={p.busy || !(p.pathDraft ?? '').trim()}>
          Use this path
        </Button>
      </div>
    ) : null;
  const install = (
    <div className={styles['stack']}>
      <InstallCommands platform={p.platform} copied={p.copied} onCopy={p.onCopy} />
      {pathForm}
    </div>
  );

  // Row 1: Claude Code installed. Row 2: signed in (only once it is installed and supported).
  let first: ReactNode;
  if (state === 'detecting') first = <SetupRow id="installed" state="checking" title="Claude Code is installed" sub="Checking…" />;
  else if (state === 'error')
    first = <SetupRow id="installed" state="fail" title={ERROR_TITLE} sub={p.error ?? 'Claude Code could not be checked.'} action={retry} />;
  else if (state === 'not_installed')
    first = <SetupRow id="installed" state="fail" title={NOT_INSTALLED_TITLE} sub={NOT_INSTALLED_SUB} action={retry} more={install} />;
  else if (state === 'unsupported_version')
    first = (
      <SetupRow
        id="installed"
        state="fail"
        title={UNSUPPORTED_TITLE}
        sub={
          <>
            {status?.version ? `Found ${status.version}. ` : ''}
            {status?.error?.message ?? 'This Claude Code version cannot run Kine’s AI steps.'}
            {status?.missingFlags && status.missingFlags.length > 0 ? ` Missing: ${status.missingFlags.join(', ')}.` : ''}
          </>
        }
        action={retry}
        more={install}
      />
    );
  else
    first = (
      <SetupRow
        id="installed"
        state="pass"
        passWord="Found"
        title="Claude Code is installed"
        sub={
          <>
            Found at <Mono>{found}</Mono>
          </>
        }
      />
    );

  let second: ReactNode = null;
  if (state === 'detecting') second = <SetupRow id="signed-in" state="checking" title="Claude Code is signed in" sub="Checking…" />;
  else if (state === 'signed_in')
    second = (
      <SetupRow
        id="signed-in"
        state="pass"
        passWord="Signed in"
        title="Claude Code is signed in"
        sub={`${status?.version ? `Claude Code ${status.version}` : 'Claude Code'}${status?.auth === 'limited' ? ' (usage limit reached)' : ''}`}
      />
    );
  else if (state === 'signed_out')
    second = (
      <SetupRow
        id="signed-in"
        state="fail"
        title="Claude Code is not signed in"
        sub={
          <>
            Open a terminal, run <Mono>claude</Mono> and sign in. Kine does not see your login.
          </>
        }
        action={retry}
      />
    );

  const ready = state === 'signed_in';
  return (
    <div data-step="cli" data-cli-state={state}>
      <div className="title-lg">Connect Claude Code</div>
      <div className="body-lg" style={{ color: 'var(--text-muted)', margin: '6px 0 var(--spacing-6)' }} /* kine-allow: reference lead offset 6px (region diff) */>
        Kine needs the Claude Code command line tool, signed in on this computer.
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-3)' }}>
        {first}
        {second}
      </div>
      {!ready && state !== 'detecting' ? (
        <div className="k-banner k-banner--warning" style={{ marginTop: 'var(--spacing-4)', borderRadius: 'var(--radius-md)', border: 0 }} data-testid="cli-required">
          <Icon name="alert" size={16} />
          <span className="k-banner__text">Claude Code is required. Kine uses it to draft ideas, scripts, scenes and shots.</span>
        </div>
      ) : null}
      {shim ? (
        <div className={styles['stack']} data-testid="shim-hint" style={{ marginTop: 'var(--spacing-4)' }}>
          <Badge tone="warning">{SHIM_HINT}</Badge>
          <Button variant="quiet" data-action="open-docs" onPress={() => p.onOpenUrl?.(INSTALL_DOCS_URL)}>
            Open the Claude Code install docs
          </Button>
        </div>
      ) : null}
      {p.error && state !== 'error' ? (
        <p className={styles['error']} role="alert">
          {p.error}
        </p>
      ) : null}
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacing-3)', marginTop: 'var(--spacing-8)' }}>
        <Button variant="quiet" data-action="back" onPress={p.onBack}>
          Back
        </Button>
        <span style={{ flex: 1 }} />
        {ready ? null : (
          <span className="k-node__sub" style={{ font: '400 13px/16px var(--font-sans)' }} data-testid="continue-reason">
            {CONTINUE_REASON[state as Exclude<CliState, 'signed_in'>]}
          </span>
        )}
        <Button variant="primary" data-action="continue" isDisabled={!ready} onPress={p.onContinue}>
          Continue
        </Button>
      </div>
    </div>
  );
}

/** What the step knows: the last `llm.detect` / `llm.setPath` result and how the last run ended. */
export interface CliChecks {
  status: BackendStatus | null;
  detecting: boolean;
  busy: boolean;
  failed: boolean;
  error: string | null;
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * The step's checks, outside React so they are testable without a DOM. `open()` is the one detect on entering the step and
 * `checkAgain()` the one per press; nothing here owns a timer and nothing advances the wizard (A-21, O4).
 */
export function createCliChecks(c: Pick<KineClient, 'command'>, onChange: (s: CliChecks) => void) {
  let cur: CliChecks = { status: null, detecting: true, busy: false, failed: false, error: null };
  let alive = true;
  const set = (p: Partial<CliChecks>): void => {
    if (!alive) return;
    cur = { ...cur, ...p };
    onChange(cur);
  };
  const run = async (fn: () => Promise<BackendStatus>): Promise<void> => {
    set({ busy: true, error: null });
    try {
      set({ status: await fn(), failed: false });
    } catch (e) {
      set({ error: messageOf(e), failed: true });
    } finally {
      set({ busy: false, detecting: false });
    }
  };
  return {
    open: () => run(() => c.command('llm.detect', {})),
    checkAgain: () => run(() => c.command('llm.detect', {})),
    usePath: (path: string) => run(() => c.command('llm.setPath', { path })),
    fail: (e: unknown) => set({ error: messageOf(e) }),
    clearError: () => set({ error: null }),
    dispose: () => {
      alive = false;
    },
  };
}

export interface CliStepProps {
  client?: Pick<KineClient, 'command'>;
  platform?: CliPlatform;
  onBack?(): void;
  onDone(r: { llmEnabled: boolean }): void;
}

export function CliStep({ client, platform, onBack, onDone }: CliStepProps) {
  const c = client ?? getKine();
  const plat = platform ?? detectPlatform();
  const [checks, setChecks] = useState<CliChecks>({ status: null, detecting: true, busy: false, failed: false, error: null });
  const [copied, setCopied] = useState<string | null>(null);
  const [pathDraft, setPathDraft] = useState('');
  const ctl = useRef<ReturnType<typeof createCliChecks> | null>(null);
  // Detect once when the step opens (13 §2, A-21); afterwards only Check again runs it. No timer, no auto-advance.
  useEffect(() => {
    const k = createCliChecks(c, setChecks);
    ctl.current = k;
    void k.open();
    return () => k.dispose();
  }, [c]);
  const { status, detecting, busy, failed, error } = checks;

  // A rejected command (no status yet) is its own state: never pretend the user is signed out.
  const state: CliState = detecting ? 'detecting' : failed || !status ? 'error' : cliStateOf(status);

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
      onRecheck={() => void ctl.current?.checkAgain()}
      onUsePath={() => void ctl.current?.usePath(pathDraft.trim())}
      onOpenUrl={(url) => {
        c.command('shell.openUrl', { url }).catch((e: unknown) => {
          ctl.current?.fail(e);
        });
      }}
      onCopy={(text) => {
        navigator.clipboard
          .writeText(text)
          .then(() => {
            ctl.current?.clearError();
            setCopied(text);
          })
          .catch(() => {
            ctl.current?.fail(new Error('Could not copy to the clipboard. Select the command and copy it manually.'));
          });
      }}
      {...(onBack ? { onBack } : {})}
      onContinue={() => onDone({ llmEnabled: true })}
    />
  );
}
