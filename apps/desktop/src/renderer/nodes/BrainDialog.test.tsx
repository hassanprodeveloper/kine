// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { kineStore } from '../store';
import { BrainDialog, brainSummary, type BrainOptions } from './BrainDialog';

const options: BrainOptions = {
  providers: [
    { id: 'claude-cli', displayName: 'Claude Code', models: [{ id: 'opus', label: 'Opus' }, { id: 'sonnet', label: 'Sonnet' }], effortLevels: ['low', 'medium', 'high', 'xhigh', 'max'] },
    { id: 'other', displayName: 'Other', models: 'free-text', effortLevels: ['low', 'high'] },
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
});
