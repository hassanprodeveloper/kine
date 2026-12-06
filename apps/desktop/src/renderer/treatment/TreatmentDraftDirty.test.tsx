// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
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
  it('opening the form (a draft) makes the modal dirty; Cancel makes it clean again', async () => {
    render(<TreatmentDialog projectId="p1" onClose={vi.fn()} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    await waitFor(() => expect(seen.isDirty).toBe(true));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(seen.isDirty).toBe(false));
  });
});
