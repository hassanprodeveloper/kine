import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { lookRows, setLookFlow, ShotLookPickerView } from './ShotLookPicker';

const sub = (subjectId: string, name: string) => ({ subjectId, name, lookUsed: null });
const detail = { location: null, characters: [sub('s1', 'Ana'), sub('s2', 'Bo')], props: [] };
const entities = {
  looks: { l1: { subject_id: 's1', name: 'Day' }, l2: { subject_id: 's1', name: 'Night' }, l3: { subject_id: 's1', name: 'Gone', deleted_at: 'x' }, l4: { subject_id: 's9', name: 'Other' } },
  shotLooks: { r1: { shot_id: 'sh', subject_id: 's1', look_id: 'l2' } },
};

describe('ShotLookPicker (V17-T16, C-07)', () => {
  it('one row per subject with live looks; the shot look is selected', () => {
    const rows = lookRows(detail, { entities } as never, 'sh');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ subjectId: 's1', value: 'l2' });
    expect(rows[0]!.options.map((o) => o.name)).toEqual(['Day', 'Night']);
    const html = renderToStaticMarkup(<ShotLookPickerView rows={rows} error={null} />);
    expect(html).toContain('Scene look');
    expect(html).toContain('Night');
    expect(html).not.toContain('Gone');
  });
  it('picking a variant sends shot.setLook once; Scene look sends null', async () => {
    const send = vi.fn().mockResolvedValue({});
    expect(await setLookFlow('sh', 's1', 'l1', send)).toEqual({ ok: true });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('shot.setLook', { shotId: 'sh', subjectId: 's1', lookId: 'l1' });
    await setLookFlow('sh', 's1', '', send);
    expect(send).toHaveBeenLastCalledWith('shot.setLook', { shotId: 'sh', subjectId: 's1', lookId: null });
  });
  it('a refusal shows its message', async () => {
    const send = vi.fn().mockRejectedValue(new Error('look is not live'));
    const r = await setLookFlow('sh', 's1', 'l1', send);
    expect(r).toEqual({ error: 'look is not live' });
    expect(renderToStaticMarkup(<ShotLookPickerView rows={[]} error="look is not live" />)).toContain('look is not live');
  });
});
