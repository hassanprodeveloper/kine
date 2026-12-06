// @vitest-environment jsdom
// U4-T03: an open Provider select shows each item's model summary as its description (A-U4-T03-1).
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AddProviderForm } from './AddProviderDialog';
import type { ProviderRowData } from './ProviderList';

afterEach(cleanup);
const row = (id: string, name: string, modelSummary: string): ProviderRowData => ({ id, name, modelSummary, state: 'not_connected', reason: null, last4: null, waitingJobs: 0, running: 0, spend: null });

describe('Add provider select', () => {
  it('lists every provider with its model summary', () => {
    render(<AddProviderForm providers={[row('kling', 'Kling', 'Kling video'), row('minimax', 'MiniMax', 'Hailuo video')]} onClose={() => undefined} onSaved={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: /Provider/ }));
    const options = screen.getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(expect.arrayContaining([expect.stringContaining('Kling video'), expect.stringContaining('Hailuo video')]));
  });
});
