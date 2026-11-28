import type { BackendStatus } from '@kine/schema';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  CARD_TITLE,
  CliStepView,
  INSTALL_COMMANDS,
  SHIM_HINT,
  cliStateOf,
  detectPlatform,
  type CliPlatform,
  type CliState,
} from './CliStep';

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
  it('detecting shows the card and no controls', () => {
    const html = view('detecting', null);
    expect(html).toContain(CARD_TITLE);
    expect(html).not.toContain('<button');
  });
  it('signed_in is green with no Skip', () => {
    const html = view('signed_in', { ...base, auth: 'signed_in' });
    expect(html).toContain('Signed in');
    expect(html).not.toContain('data-action="skip"');
  });
  it('signed_out offers open-terminal, Recheck and Skip', () => {
    const html = view('signed_out', { ...base, auth: 'signed_out' });
    expect(html).toContain('data-action="open-terminal"');
    expect(html).toContain('Open terminal running claude');
    expect(html).toContain('Recheck');
    expect(html).toContain('data-action="skip"');
  });
  it('not_installed shows the macOS commands, npm, Copy and Recheck', () => {
    const html = view('not_installed', { ...base, status: 'not_installed', path: null, version: null }, 'mac');
    expect(html).toContain('curl -fsSL https://claude.ai/install.sh | bash');
    expect(html).toContain(INSTALL_COMMANDS.mac.alt);
    expect(html).toContain(INSTALL_COMMANDS.npm);
    expect(html).not.toContain('install.ps1');
    expect(html).toContain('Copy');
    expect(html).toContain('Recheck');
  });
  it('not_installed on Windows shows the PowerShell commands', () => {
    const html = view('not_installed', { ...base, status: 'not_installed', path: null }, 'win');
    expect(html).toContain('irm https://claude.ai/install.ps1 | iex');
    expect(html).toContain('winget install Anthropic.ClaudeCode');
    expect(html).not.toContain('brew install');
  });
  it('unsupported_version shows the reason and Recheck', () => {
    const html = view('unsupported_version', { ...base, status: 'outdated', version: '2.0.1', missingFlags: ['--tools'] });
    expect(html).toContain('Unsupported version');
    expect(html).toContain('--tools');
    expect(html).toContain('Recheck');
  });
  it('error shows the message, Recheck and Skip but no Open-terminal', () => {
    const html = renderToStaticMarkup(
      <CliStepView state="error" status={null} platform="mac" error="engine unavailable" />,
    );
    expect(html).toContain('engine unavailable');
    expect(html).toContain('Recheck');
    expect(html).toContain('data-action="skip"');
    expect(html).not.toContain('open-terminal');
  });
  it('shows the DL-39 hint only for a .cmd/.bat claude', () => {
    const shim = { ...base, auth: 'signed_in' as const, path: 'C:\\Users\\a\\AppData\\Roaming\\npm\\claude.cmd' };
    expect(view('signed_in', shim, 'win')).toContain(SHIM_HINT);
    expect(view('signed_in', shim, 'win')).toContain('data-action="open-docs"');
    expect(view('signed_in', { ...base, auth: 'signed_in' }, 'win')).not.toContain(SHIM_HINT);
  });
});
