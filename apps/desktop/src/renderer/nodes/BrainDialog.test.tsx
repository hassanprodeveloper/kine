// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { kineStore } from '../store';
import { BrainDialog, brainAvailable, brainRowText, brainSummary, type BrainOptions, type BrainState } from './BrainDialog';

const options: BrainOptions = {
  providers: [
    { id: 'claude-cli', displayName: 'Claude Code', status: 'installed', models: [{ id: 'opus', label: 'Opus' }, { id: 'sonnet', label: 'Sonnet' }], effortLevels: ['low', 'medium', 'high', 'xhigh', 'max'] },
    { id: 'other', displayName: 'Other', status: 'outdated', models: 'free-text', effortLevels: ['low', 'high'] },
  ],
  default: { backend: 'claude-cli', model: 'opus', effort: 'medium' },
};
const noop = (): void => undefined;
const setRuns = (runs: Record<string, unknown>): void => kineStore.setState((s) => ({ entities: { ...s.entities, llmRuns: runs } }));

afterEach(() => {
  cleanup();
  setRuns({});
});

describe('BrainDialog (FB1-T03)', () => {
  it('summarises provider · model · effort', () => {
    expect(brainSummary(options.default, options)).toBe('Claude Code · Opus · medium');
  });
  it('with a running step the three selects and Save are disabled and the running text shows', () => {
    setRuns({ r1: { status: 'running' } });
    render(<BrainDialog mode="draft" brain={options.default} options={options} onSaved={noop} onClose={noop} />);
    for (const n of [/Provider/, /Model/, /Effort/]) expect(screen.getByRole('button', { name: n }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('button', { name: 'Save' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('A step is running. Change the brain when it finishes.')).toBeTruthy();
  });
  it('without a running step the fields are enabled and the note shows', () => {
    render(<BrainDialog mode="draft" brain={options.default} options={options} onSaved={noop} onClose={noop} />);
    expect(screen.getByRole('button', { name: /Effort/ }).hasAttribute('disabled')).toBe(false);
    expect(screen.getByText('Steps with their own effort keep it')).toBeTruthy();
    expect(screen.queryByText(/A step is running/)).toBeNull();
  });
  it("a 'free-text' provider shows a Model text field", () => {
    render(<BrainDialog mode="draft" brain={{ backend: 'other', model: 'x-1', effort: 'low' }} options={options} onSaved={noop} onClose={noop} />);
    expect((screen.getByRole('textbox', { name: 'Model' }) as HTMLInputElement).value).toBe('x-1');
  });

  it('shows update needed for an outdated provider and not available for an unlisted film backend', () => {
    render(<BrainDialog mode="draft" brain={options.default} options={options} onSaved={noop} onClose={noop} />);
    fireEvent.click(screen.getByRole('button', { name: /Provider/ }));
    expect(screen.getByRole('option', { name: 'Claude Code' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Other (update needed)' })).toBeTruthy();
    cleanup();
    render(<BrainDialog mode="draft" brain={{ backend: 'gone', model: 'm', effort: 'low' }} options={options} onSaved={noop} onClose={noop} />);
    expect(screen.getByRole('button', { name: /Provider/ }).textContent).toContain('gone (not available)');
  });
  it('the row text says why a film backend is not available', () => {
    const none = { state: 'none', estTokens: 0, turns: 0, lastTurnAt: null } as const;
    const gone = { backend: 'gone', model: 'm', effort: 'low' };
    expect(brainAvailable(gone, options)).toBe(false);
    expect(brainAvailable(options.default, options)).toBe(true);
    expect(brainRowText(gone, options, none).endsWith(' · Not available: film steps are paused')).toBe(true);
    expect(brainRowText(options.default, options, none)).not.toContain('Not available');
  });

  const st = (session: Partial<BrainState['session']>, lastHitRatio: number | null = 0.82): BrainState => ({
    brain: options.default,
    session: { state: 'warm', turns: 3, estTokens: 41200, lastTurnAt: null, ...session },
    totals: { input: 1000, output: 20, cacheRead: 3000, cacheWrite: 40 },
    lastHitRatio,
  });
  const film = (state: BrainState) => render(<BrainDialog mode="film" brain={options.default} options={options} state={state} onSaved={noop} onClose={noop} />);
  it('state wording in the row', () => {
    const t = (s: Partial<BrainState['session']>) => brainRowText(options.default, options, st(s).session);
    expect(t({ state: 'none' })).toBe('Claude Code · Opus · medium · Not started');
    expect(t({})).toBe('Claude Code · Opus · medium · Warm · 3 turns');
    expect(t({ rebuildReason: 'guide changed' })).toBe('Claude Code · Opus · medium · Rebuilt: guide changed');
    expect(t({ state: 'stale', rebuildReason: 'model changed' })).toBe('Claude Code · Opus · medium · Stale: model changed');
    expect(t({ state: 'reset' })).toBe('Claude Code · Opus · medium · Reset');
  });
  it('lastHitRatio null shows "not reported"; a ratio shows a whole percent', () => {
    film(st({}, null));
    expect(screen.getByText('not reported')).toBeTruthy();
    cleanup();
    film(st({}));
    expect(screen.getByText('82%')).toBeTruthy();
    expect(screen.getByText('41,200')).toBeTruthy();
  });
  it('Reset context is disabled for none and reset, and while a run is running', () => {
    film(st({ state: 'none' }));
    expect(screen.getByRole('button', { name: 'Reset context' }).hasAttribute('disabled')).toBe(true);
    cleanup();
    film(st({ state: 'reset' }));
    expect(screen.getByRole('button', { name: 'Reset context' }).hasAttribute('disabled')).toBe(true);
    cleanup();
    setRuns({ r1: { status: 'running' } });
    film(st({}));
    expect(screen.getByRole('button', { name: 'Reset context' }).hasAttribute('disabled')).toBe(true);
    cleanup();
    setRuns({});
    film(st({}));
    expect(screen.getByRole('button', { name: 'Reset context' }).hasAttribute('disabled')).toBe(false);
  });
});
