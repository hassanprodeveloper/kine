import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { attachDismiss, type DismissDoc } from '../ui/useDismiss';
import { SequenceMenu, menuItems, sequenceCommand, textAction, type MenuTarget, type SequenceAction } from './SequenceMenu';

const dismiss = vi.hoisted(() => ({ calls: [] as Array<{ active: boolean; onDismiss(): void; opts: { escape?: boolean } | undefined }> }));
vi.mock('../ui/useDismiss', async (orig) => ({
  ...(await orig<typeof import('../ui/useDismiss')>()),
  useDismiss: (_root: unknown, active: boolean, onDismiss: () => void, opts?: { escape?: boolean }) => void dismiss.calls.push({ active, onDismiss, opts }),
}));

const q = { id: 's2', title: 'Chase', actLabel: 'Act II', summary: 'Rooftops' };
const sceneTarget: MenuTarget = { kind: 'scene', sceneId: 'sc1', sequenceId: 's1', sequences: [{ ...q, id: 's1' }, q] };
const seqTarget: MenuTarget = { kind: 'sequence', sequence: q, first: false };

describe('SequenceMenu', () => {
  it('lists the scene items and the sequence items; the first sequence cannot merge', () => {
    expect(menuItems(sceneTarget).map((i) => i.label)).toEqual(['Split here', 'Move to…']);
    expect(menuItems(seqTarget).map((i) => i.label)).toEqual(['Rename', 'Act label', 'Summary', 'Merge into previous']);
    expect(menuItems({ ...seqTarget, first: true }).find((i) => i.step === 'merge')?.disabled).toBe(true);
  });
  it('renders closed with a trigger and open with a menu', () => {
    expect(renderToStaticMarkup(<SequenceMenu target={seqTarget} onAction={() => undefined} />)).not.toContain('k-menu"');
    expect(renderToStaticMarkup(<SequenceMenu target={seqTarget} onAction={() => undefined} initialOpen />)).toContain('Merge into previous');
    const move = renderToStaticMarkup(<SequenceMenu target={sceneTarget} onAction={() => undefined} initialOpen initialStep="move" />);
    expect(move).toContain('Chase');
    expect(move).not.toContain('Untitled');
  });
  it('each action sends the right command with the right payload', () => {
    const cases: [SequenceAction, string, object][] = [
      [textAction('split', sceneTarget, ' Chase ')!, 'sequence.split', { sceneId: 'sc1', title: 'Chase' }],
      [textAction('rename', seqTarget, 'Pursuit')!, 'sequence.update', { sequenceId: 's2', title: 'Pursuit' }],
      [textAction('actLabel', seqTarget, 'Act III')!, 'sequence.update', { sequenceId: 's2', actLabel: 'Act III' }],
      [textAction('actLabel', seqTarget, '')!, 'sequence.update', { sequenceId: 's2', actLabel: null }],
      [textAction('summary', seqTarget, 'Roofs')!, 'sequence.update', { sequenceId: 's2', summary: 'Roofs' }],
      [{ kind: 'merge', sequenceId: 's2' }, 'sequence.merge', { sequenceId: 's2' }],
      [{ kind: 'move', sceneId: 'sc1', sequenceId: 's2' }, 'sequence.moveScene', { sceneId: 'sc1', sequenceId: 's2' }],
    ];
    for (const [a, type, payload] of cases) expect(sequenceCommand(a)).toEqual({ type, payload });
  });
  it('an empty title is not sent', () => {
    expect(textAction('split', sceneTarget, '  ')).toBeNull();
    expect(textAction('rename', seqTarget, '')).toBeNull();
  });
  it('while open it listens for Escape and an outside click and closes; closed it does not listen', () => {
    dismiss.calls.length = 0;
    renderToStaticMarkup(<SequenceMenu target={seqTarget} onAction={() => undefined} />);
    expect(dismiss.calls[0]?.active).toBe(false);
    dismiss.calls.length = 0;
    renderToStaticMarkup(<SequenceMenu target={seqTarget} onAction={() => undefined} initialOpen />);
    const call = dismiss.calls[0]!;
    expect(call.active).toBe(true);
    expect(call.opts?.escape).not.toBe(false);
    const handlers = new Map<string, (e: never) => void>();
    const doc: DismissDoc = { addEventListener: (t, fn) => void handlers.set(t, fn), removeEventListener: () => undefined };
    const inside = {};
    const onDismiss = vi.fn();
    attachDismiss(doc, () => [{ contains: (n) => n === inside }], onDismiss, call.opts?.escape);
    handlers.get('pointerdown')!({ target: inside } as never);
    expect(onDismiss).not.toHaveBeenCalled();
    handlers.get('pointerdown')!({ target: {} } as never);
    handlers.get('keydown')!({ key: 'Escape' } as never);
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });
});
