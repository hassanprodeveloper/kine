import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SoundPlanSchema, type SoundPlan } from '@kine/schema';
import { NO_SOUND, SoundForm, SoundNotes, SoundTab, SoundView, draftFromSoundPlan, emptySoundDraft, saveSoundFlow, sceneFindings, soundCommand, type CutRef } from './SoundTab';

vi.mock('../kine', () => ({ getKine: () => ({ command: vi.fn(), query: vi.fn(() => Promise.resolve({ cuts: [], findings: [] })) }) }));

const cuts: CutRef[] = [
  { shotId: 'a', shotNo: 1, ord: 1, action: 'Ali rows' },
  { shotId: 'a', shotNo: 1, ord: 2, action: 'Fog rolls in' },
  { shotId: 'b', shotNo: 2, ord: 1, action: 'Ali stops' },
];
const plan: SoundPlan = {
  ambience: 'Open water, wind',
  foley: ['oars', 'rope'],
  music: { state: 'enter', note: 'low strings' },
  entries: [{ shotId: 'a', cutOrd: 1, sound: 'oar creak' }],
  silences: [{ shotId: 'b', cutOrd: 1, durationSec: 2, reason: 'held breath' }],
  transitions: [{ kind: 'j_cut', fromShotId: 'a', toShotId: 'b', leadSec: 1 }],
  isTurn: true,
};

describe('Sound tab (SD-09)', () => {
  it('empty state offers Write with Claude and Write by hand', () => {
    const out = renderToStaticMarkup(<SoundTab sceneId="s1" projectId="p1" soundPlan={null} onChanged={vi.fn()} />);
    expect(out).toContain('No sound plan yet.');
    expect(out).toContain('Write with Claude');
    expect(out).toContain('Write by hand');
  });

  it('Write with Claude sends scene.writeSoundPlan {sceneId} then refetches; invalid_request shows its message', async () => {
    const send = vi.fn().mockResolvedValue({ sceneId: 's1', plan });
    const done = vi.fn();
    expect(await soundCommand('scene.writeSoundPlan', { sceneId: 's1' }, send, done)).toEqual({ ok: true });
    expect(send).toHaveBeenCalledWith('scene.writeSoundPlan', { sceneId: 's1' });
    expect(done).toHaveBeenCalledTimes(1);
    const bad = vi.fn().mockRejectedValue({ code: 'invalid_request', message: 'no_shots: add shots first' });
    expect(await soundCommand('scene.writeSoundPlan', { sceneId: 's1' }, bad, done)).toEqual({ error: 'no_shots: add shots first' });
    expect(done).toHaveBeenCalledTimes(1);
    expect(renderToStaticMarkup(<SoundForm draft={emptySoundDraft()} cuts={cuts} error="no_shots: add shots first" busy={false} onChange={vi.fn()} onSave={vi.fn()} onCancel={vi.fn()} />)).toContain('k-field--error');
  });

  it('the plan shows props, one row per cut with "No sound yet", silences and J/L cuts', () => {
    const out = renderToStaticMarkup(<SoundView plan={plan} cuts={cuts} />);
    expect(out).toContain('Open water, wind');
    expect(out).toContain('oars, rope');
    expect(out).toContain('Enters · low strings');
    expect(out).toContain('This scene is the turn');
    expect(out.match(/data-testid="sound-row"/g)).toHaveLength(3);
    expect(out).toContain('oar creak');
    expect(out.match(new RegExp(NO_SOUND, 'g'))).toHaveLength(2);
    expect(out).toContain('Silences');
    expect(out).toContain('held breath');
    expect(out).toContain('J/L cuts');
    expect(out).toContain('J-cut · Shot 1 to Shot 2 · 1 s');
  });

  it('Edit → Save sends only a schema-valid plan; an invalid draft sends nothing', async () => {
    const send = vi.fn().mockResolvedValue({});
    const done = vi.fn();
    expect(await saveSoundFlow('s1', draftFromSoundPlan(plan), send, done)).toEqual({ ok: true });
    const sent = send.mock.calls[0]![1] as { sceneId: string; plan: SoundPlan };
    expect(send.mock.calls[0]![0]).toBe('scene.setSoundPlan');
    expect(SoundPlanSchema.parse(sent.plan)).toEqual(plan);
    expect(done).toHaveBeenCalledTimes(1);
    const none = vi.fn();
    const r = await saveSoundFlow('s1', emptySoundDraft(), none, done);
    expect('error' in r).toBe(true);
    expect(none).not.toHaveBeenCalled();
  });

  it('Cancel sends nothing: the form has a Cancel button and no command runs on render', () => {
    const send = vi.fn();
    const out = renderToStaticMarkup(<SoundForm draft={draftFromSoundPlan(plan)} cuts={cuts} error={null} busy={false} onChange={vi.fn()} onSave={vi.fn()} onCancel={vi.fn()} />);
    expect(out).toContain('>Cancel</button>');
    expect(out.match(/data-testid="sound-entry-row"/g)).toHaveLength(1);
    expect(send).not.toHaveBeenCalled();
  });

  it('notes keep this scene and scene-less findings, not another scene', () => {
    const lines = sceneFindings(
      [{ sceneId: 's1', message: 'mine' }, { sceneId: 's2', message: 'theirs' }, { sceneId: null, message: 'film-wide' }],
      [{ sceneId: 's1', message: 'subtitle short' }],
      's1',
    );
    expect(lines).toEqual(['mine', 'film-wide', 'subtitle short']);
    expect(renderToStaticMarkup(<SoundNotes notes={lines} />)).not.toContain('theirs');
    expect(renderToStaticMarkup(<SoundNotes notes={[]} />)).toBe('');
  });
});
