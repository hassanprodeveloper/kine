import type { BackendStatus } from '@kine/schema';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CliStepView, createCliChecks, type CliChecks, INSTALL_COMMANDS, NOT_INSTALLED_TITLE, NOT_INSTALLED_SUB, SHIM_HINT, UNSUPPORTED_TITLE, cliStateOf, detectPlatform, type CliPlatform, type CliState } from './CliStep';

const base: BackendStatus = {
  backend: 'claude-cli',
  status: 'installed',
  version: '2.1.332',
  path: '/usr/local/bin/claude',
  source: 'login-shell',
  missingFlags: [],
  elapsedMs: 5,
  overrideIgnored: false,
};

const view = (state: CliState, status: BackendStatus | null, platform: CliPlatform = 'mac') =>
  renderToStaticMarkup(<CliStepView state={state} status={status} platform={platform} />);

const continueDisabled = (html: string): boolean => {
  const tag = /<button\b[^>]*data-action="continue"[^>]*>|<button\b(?=[^>]*data-action="continue")[^>]*>/.exec(html)?.[0] ?? '';
  return /\bdisabled\b/.test(tag);
};

describe('cliStateOf', () => {
  it('maps detect results to the 13 §2 states', () => {
    expect(cliStateOf({ ...base, auth: 'signed_in' })).toBe('signed_in');
    expect(cliStateOf({ ...base, auth: 'limited' })).toBe('signed_in');
    expect(cliStateOf({ ...base, auth: 'signed_out' })).toBe('signed_out');
    expect(cliStateOf({ ...base, status: 'not_installed', path: null, version: null })).toBe('not_installed');
    expect(cliStateOf({ ...base, status: 'outdated' })).toBe('unsupported_version');
  });
  it('detects the platform from the user agent', () => {
    expect(detectPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X)')).toBe('mac');
    expect(detectPlatform('Mozilla/5.0 (Windows NT 10.0)')).toBe('win');
    expect(detectPlatform('X11; Linux')).toBe('other');
  });
});

describe('CliStepView', () => {
  it('checking: two Checking rows, no banner, Continue disabled', () => {
    const html = view('detecting', null);
    expect(html.match(/Checking/g)!.length).toBeGreaterThanOrEqual(4);
    expect(html).not.toContain('k-banner');
    expect(continueDisabled(html)).toBe(true);
  });
  it('signed_in: both rows pass, Continue enabled, no reason, no Skip', () => {
    const html = view('signed_in', { ...base, auth: 'signed_in' });
    expect(html).toContain('Found at');
    expect(html).toContain('Signed in');
    expect(continueDisabled(html)).toBe(false);
    expect(html).not.toContain('continue-reason');
    expect(html).not.toContain('data-action="skip"');
    expect(html).not.toContain('k-banner');
  });
  it('signed_out: the drawn copy, Check again, banner, disabled Continue with the reason', () => {
    const html = view('signed_out', { ...base, auth: 'signed_out' });
    expect(html).toContain('Found at');
    expect(html).toContain('Claude Code is not signed in');
    expect(html).toContain('Kine does not see your login.');
    expect(html).toContain('Check again');
    expect(html).toContain('Claude Code is required. Kine uses it to draft ideas, scripts, scenes and shots.');
    expect(html).toContain('Sign in to continue');
    expect(continueDisabled(html)).toBe(true);
    expect(html).not.toContain('open-terminal');
  });
  it('not_installed: a Fail row with today strings, commands for the platform, reason is the row title', () => {
    const html = view('not_installed', { ...base, status: 'not_installed', path: null, version: null }, 'mac');
    expect(html).toContain(NOT_INSTALLED_TITLE);
    expect(html).toContain(NOT_INSTALLED_SUB);
    expect(html).toContain('curl -fsSL https://claude.ai/install.sh | bash');
    expect(html).toContain(INSTALL_COMMANDS.mac.alt);
    expect(html).toContain(INSTALL_COMMANDS.npm);
    expect(html).not.toContain('install.ps1');
    expect(html).toContain('Check again');
    expect(html).toContain('k-setup k-setup--bad');
    expect(html).toMatch(/continue-reason[^>]*>Not installed</);
  });
  it('not_installed: the path field is not spell-checked or autofilled', () => {
    const html = view('not_installed', { ...base, status: 'not_installed', path: null }, 'mac');
    const tag = /<input\b[^>]*aria-label="Path to claude"[^>]*>/.exec(html)?.[0] ?? '';
    expect(tag.toLowerCase()).toContain('spellcheck="false"');
    expect(tag.toLowerCase()).toContain('autocomplete="off"');
  });
  it('not_installed on Windows shows the PowerShell commands', () => {
    const html = view('not_installed', { ...base, status: 'not_installed', path: null }, 'win');
    expect(html).toContain('irm https://claude.ai/install.ps1 | iex');
    expect(html).not.toContain('brew install');
  });
  it('unsupported_version shows the reason and Check again', () => {
    const html = view('unsupported_version', { ...base, status: 'outdated', version: '2.0.1', missingFlags: ['--tools'] });
    expect(html).toContain(UNSUPPORTED_TITLE);
    expect(html).toContain('--tools');
    expect(html).toContain('Check again');
  });
  it('error shows the message and Check again but no Skip', () => {
    const html = renderToStaticMarkup(<CliStepView state="error" status={null} platform="mac" error="engine unavailable" />);
    expect(html).toContain('engine unavailable');
    expect(html).toContain('Check again');
    expect(html).not.toContain('data-action="skip"');
  });
  it('shows the DL-39 hint only for a .cmd/.bat claude', () => {
    const shim = { ...base, auth: 'signed_in' as const, path: 'C:\\Users\\a\\AppData\\Roaming\\npm\\claude.cmd' };
    expect(view('signed_in', shim, 'win')).toContain(SHIM_HINT);
    expect(view('signed_in', { ...base, auth: 'signed_in' }, 'win')).not.toContain(SHIM_HINT);
  });
});

describe('createCliChecks (A-21, O4)', () => {
  afterEach(() => vi.useRealTimers());
  const mk = (status: BackendStatus) => ({ command: vi.fn(async (type: string) => (type === 'llm.detect' ? status : null)) });
  const detects = (c: ReturnType<typeof mk>) => c.command.mock.calls.filter((a) => a[0] === 'llm.detect').length;
  const make = (c: ReturnType<typeof mk>) => {
    const seen: CliChecks[] = [];
    const k = createCliChecks(c as unknown as Parameters<typeof createCliChecks>[0], (s) => seen.push(s));
    return { k, seen, last: () => seen[seen.length - 1]! };
  };

  it('runs llm.detect once on open, once per Check again, and never on a timer', async () => {
    vi.useFakeTimers();
    const c = mk({ ...base, auth: 'signed_out' });
    const { k, last } = make(c);
    await k.open();
    expect(detects(c)).toBe(1);
    expect(cliStateOf(last().status!)).toBe('signed_out');
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(detects(c)).toBe(1);
    await k.checkAgain();
    expect(detects(c)).toBe(2);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(detects(c)).toBe(2);
  });

  it('a rejected detect is an error result, not signed out', async () => {
    const c = { command: vi.fn(async () => Promise.reject(new Error('engine unavailable'))) };
    const { k, last } = make(c as unknown as ReturnType<typeof mk>);
    await k.open();
    expect(last()).toMatchObject({ failed: true, error: 'engine unavailable', detecting: false, busy: false });
  });

  it('stops reporting after dispose', async () => {
    const c = mk({ ...base, auth: 'signed_in' });
    const { k, seen } = make(c);
    k.dispose();
    await k.open();
    expect(seen).toHaveLength(0);
  });
});
