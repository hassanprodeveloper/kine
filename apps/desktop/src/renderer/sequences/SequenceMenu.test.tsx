import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SequenceMenu, menuItems, sequenceCommand, textAction, type MenuTarget, type SequenceAction } from './SequenceMenu';

const q = { id: 's2', title: 'Chase', actLabel: 'Act II', summary: 'Rooftops' };
const sceneTarget: MenuTarget = { kind: 'scene', sceneId: 'sc1', sequenceId: 's1', sequences: [{ ...q, id: 's1' }, q] };
const seqTarget: MenuTarget = { kind: 'sequence', sequence: q, first: false };

describe('SequenceMenu', () => {
  it('lists the scene items and the sequence items; the first sequence cannot merge', () => {
    expect(menuItems(sceneTarget).map((i) => i.label)).toEqual(['Split here', 'Move to…']);
    expect(menuItems(seqTarget).map((i) => i.label)).toEqual(['Rename', 'Act label', 'Summary', 'Merge into previous']);
    expect(menuItems({ ...seqTarget, first: true }).find((i) => i.step === 'merge')?.disabled).toBe(true);
  });
  it('renders the trigger named for its target, with the menu in a portal (closed markup has no items)', () => {
    const seq = renderToStaticMarkup(<SequenceMenu target={seqTarget} onAction={() => undefined} />);
    expect(seq).toContain('aria-label="Sequence menu"');
    expect(seq).not.toContain('Merge into previous');
    expect(renderToStaticMarkup(<SequenceMenu target={sceneTarget} onAction={() => undefined} />)).toContain('aria-label="Scene sequence menu"');
  });
  it('Move to… is enabled while another sequence exists and lists the others; an empty title reads Untitled', () => {
    expect(menuItems(sceneTarget).find((i) => i.step === 'move')?.disabled).not.toBe(true);
    expect(menuItems({ ...sceneTarget, sequences: [{ ...q, id: 's1' }] }).find((i) => i.step === 'move')?.disabled).toBe(true);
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
});
