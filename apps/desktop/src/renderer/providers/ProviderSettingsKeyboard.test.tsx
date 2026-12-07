// @vitest-environment jsdom
// U4-T03: the Limits fields commit on Enter and on blur through concurrencyPatch / tierPatch.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProviderSettingsSection } from './ProviderSettingsSection';

afterEach(cleanup);
const rows = [{ family: 'seedance', concurrency: 2, accountTier: 'pro', enabled: true, concurrencyDefault: 3, concurrencyMax: 10 }];

describe('Limits fields', () => {
  it('commit concurrency on Enter, clamped to the maximum', () => {
    const onUpdate = vi.fn();
    render(<ProviderSettingsSection rows={rows} onUpdate={onUpdate} />);
    const f = screen.getByRole('textbox', { name: 'seedance at once' });
    fireEvent.change(f, { target: { value: '4' } });
    fireEvent.keyDown(f, { key: 'Enter' });
    expect(onUpdate).toHaveBeenCalledWith('seedance', { concurrency: 4 });
    onUpdate.mockClear();
    fireEvent.change(f, { target: { value: '11' } });
    fireEvent.keyDown(f, { key: 'Enter' });
    expect(onUpdate).toHaveBeenCalledWith('seedance', { concurrency: 10 }); // the field clamps to the maximum
  });
  it('commit the account tier on Enter', () => {
    const onUpdate = vi.fn();
    render(<ProviderSettingsSection rows={rows} onUpdate={onUpdate} />);
    const f = screen.getByRole('textbox', { name: 'seedance account tier' });
    fireEvent.change(f, { target: { value: 'team' } });
    fireEvent.keyDown(f, { key: 'Enter' });
    expect(onUpdate).toHaveBeenCalledWith('seedance', { accountTier: 'team' });
  });
});
