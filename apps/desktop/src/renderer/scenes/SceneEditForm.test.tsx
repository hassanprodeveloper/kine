import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SceneEditForm, durationText, saveSceneEdit, sceneChanges } from './SceneEditForm';

const initial = { slugline: 'INT. ROOM', summary: 'A talk.', duration: '30' };

describe('scene edit form (C-09, A-V17-T17-1)', () => {
  it('sends only the changed fields; nothing changed sends nothing', () => {
    expect(sceneChanges(initial, initial)).toEqual({});
    expect(sceneChanges(initial, { ...initial, slugline: 'EXT. DOCK' })).toEqual({ slugline: 'EXT. DOCK' });
    expect(sceneChanges(initial, { ...initial, summary: '  ', duration: '45' })).toEqual({ summary: null, estDurationSec: 45 });
    expect(sceneChanges(initial, { ...initial, duration: '' })).toEqual({ estDurationSec: null });
  });

  it('a duration that is not whole seconds is rejected', () => {
    expect(sceneChanges(initial, { ...initial, duration: '1.5' })).toBeNull();
    expect(sceneChanges(initial, { ...initial, duration: 'abc' })).toBeNull();
  });

  it('Save sends one scene.update with the changed fields; unchanged sends nothing; a refusal rejects', async () => {
    const send = vi.fn(() => Promise.resolve(null));
    await saveSceneEdit(initial, { ...initial, summary: 'New.' }, send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ summary: 'New.' });
    await saveSceneEdit(initial, initial, send);
    expect(send).toHaveBeenCalledTimes(1);
    await expect(saveSceneEdit(initial, { ...initial, summary: 'x' }, () => Promise.reject(new Error('locked: approved')))).rejects.toThrow('locked');
    await expect(saveSceneEdit(initial, { ...initial, duration: 'z' }, send)).rejects.toThrow('whole number');
  });

  it('durationText reads a stored estimate', () => {
    expect(durationText(null)).toBe('');
    expect(durationText(72)).toBe('72');
  });

  it('renders the three fields with Save and Cancel', () => {
    const out = renderToStaticMarkup(<SceneEditForm initial={initial} onSave={() => Promise.resolve()} onCancel={() => undefined} />);
    for (const t of ['Slugline', 'Summary', 'Estimated duration', 'Save', 'Cancel', 'INT. ROOM']) expect(out).toContain(t);
  });
});
