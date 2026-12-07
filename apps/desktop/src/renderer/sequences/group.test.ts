import { describe, expect, it } from 'vitest';
import { flatten, groupScenes, type SequenceInfo } from './group';

const seq = (id: string, ord: number, actLabel: string | null = null): SequenceInfo => ({ id, ord, title: `T-${id}`, actLabel, summary: '' });
const sc = (id: string, sequence_id: string) => ({ id, sequence_id });

describe('groupScenes', () => {
  it('one sequence (the implicit one) is not grouped: no headings', () => {
    const g = groupScenes([sc('a', 'implicit_sequence'), sc('b', 'implicit_sequence')], [seq('implicit_sequence', 0)]);
    expect(g.grouped).toBe(false);
    expect(flatten(g).map((i) => i.kind)).toEqual(['scene', 'scene']);
    expect(groupScenes([sc('a', 'x')], []).grouped).toBe(false);
  });

  it('two sequences give two headings with counts above their scenes', () => {
    const items = flatten(groupScenes([sc('a', 's1'), sc('b', 's1'), sc('c', 's2')], [seq('s2', 1), seq('s1', 0)]));
    expect(items.map((i) => (i.kind === 'sequence' ? `seq:${i.sequence.id}:${i.count}` : i.kind === 'scene' ? i.scene.id : 'act'))).toEqual(['seq:s1:2', 'a', 'b', 'seq:s2:1', 'c']);
    expect(items[0]).toMatchObject({ first: true });
    expect(items[3]).toMatchObject({ first: false });
  });

  it('two sequences with one act label sit under one act heading', () => {
    const items = flatten(groupScenes([sc('a', 's1'), sc('b', 's2')], [seq('s1', 0, 'Act I'), seq('s2', 1, 'Act I')]));
    expect(items.filter((i) => i.kind === 'act')).toHaveLength(1);
    expect(items.map((i) => i.kind)).toEqual(['act', 'sequence', 'scene', 'sequence', 'scene']);
  });

  it('different labels give two act headings; a scene with an unknown sequence joins the first', () => {
    const g = groupScenes([sc('a', 'gone')], [seq('s1', 0, 'Act I'), seq('s2', 1, 'Act II')]);
    expect(g.acts.map((a) => a.label)).toEqual(['Act I', 'Act II']);
    expect(g.acts[0]!.sequences[0]!.scenes).toHaveLength(1);
  });
});
