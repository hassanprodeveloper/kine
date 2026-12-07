// @vitest-environment jsdom
// U8-T08 keyboard checks on kit controls: the Model select opens with Enter and picks with arrows; the Reopen plan confirm opens
// with focus on Cancel and Escape closes only it.
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LadderAction } from '@kine/schema';

const action: { current: LadderAction } = { current: { kind: 'command', type: 'scene.reopenPlan', payload: { sceneId: 's1' } } };
const kine = {
  command: vi.fn(() => Promise.resolve({})),
  query: vi.fn((type: string) => {
    if (type === 'take.detail') return Promise.resolve({ review: null });
    if (type === 'take.ladder') return Promise.resolve({ findings: [], recommended: 'r', rungs: [{ rung: 'r', action: action.current }] });
    return Promise.resolve({});
  }),
};
vi.mock('../kine', () => ({ getKine: () => kine }));

import TakeReview, { TakeReviewView } from './TakeReview';

afterEach(cleanup);

describe('kit keyboard', () => {
  it('Model select opens with Enter and picks with arrows', async () => {
    const onPickModel = vi.fn();
    const user = userEvent.setup();
    render(
      <TakeReviewView
        projectId="p1"
        data={null}
        busy={null}
        error={null}
        onReview={() => undefined}
        onCheckMedia={() => undefined}
        onFix={() => undefined}
        step={{ kind: 'model', models: [{ id: 'm1', name: 'Model One' }, { id: 'm2', name: 'Model Two' }] }}
        pickedModel={null}
        onPickModel={onPickModel}
      />,
    );
    const trigger = screen.getByRole('button', { name: /Model/ });
    trigger.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('listbox')).toBeTruthy();
    await user.keyboard('{ArrowDown}{Enter}');
    await waitFor(() => expect(onPickModel).toHaveBeenCalled());
    expect(['m1', 'm2']).toContain(onPickModel.mock.calls[0]?.[0]);
  });

  it('Reopen plan confirm opens with Cancel focused and Escape closes only it', async () => {
    const user = userEvent.setup();
    render(<TakeReview projectId="p1" takeId="t1" onClose={() => undefined} />);
    await user.click(await screen.findByRole('button', { name: 'Reopen the plan' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Reopen plan?' });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' })));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(dialog.isConnected).toBe(false);
    expect(screen.getByTestId('take-review')).toBeTruthy();
  });
});
