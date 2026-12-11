// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { valid } from './TreatmentForm.test';
import { TreatmentDialog } from './TreatmentDialog';

const seen: { isDirty?: boolean } = {};
vi.mock('../kine', () => ({ getKine: () => ({ command: vi.fn(), query: vi.fn((n: string) => Promise.resolve(n === 'treatment.get' ? { treatment: valid } : { findings: [] })), subscribe: vi.fn() }) }));
vi.mock('../ui/kit', async (orig) => ({
  ...(await orig<typeof import('../ui/kit')>()),
  Modal: (p: { isDirty?: boolean; children: unknown }) => {
    seen.isDirty = p.isDirty;
    return <div>{p.children as never}</div>;
  },
}));

describe('DUX2 Treatment dirty', () => {
  // No globals: RTL does not auto-clean. Unmount and flush so no React work outlives jsdom.
  afterEach(async () => {
    cleanup();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  });

  it('opening the form (a draft) makes the modal dirty; Cancel makes it clean again', async () => {
    render(<TreatmentDialog projectId="p1" onClose={vi.fn()} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    await waitFor(() => expect(seen.isDirty).toBe(true));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(seen.isDirty).toBe(false));
  });
});
