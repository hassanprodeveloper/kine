import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PreferenceFields } from '../home/PreferenceFields';
import { changeType, customRowsOf, errorText, inputsOf, saveEdits, type Prefs, type PrefsClient } from './PreferencesDialog';

const prefs = (over: Partial<Prefs> = {}): Prefs =>
  ({
    videoType: 'short_video',
    profile: { inputs: [{ key: 'tone', options: ['calm', 'bold'] }] },
    fields: [
      { key: 'lengthSec', label: 'Length (seconds)', type: 'number', why: 'Sets length.', value: 60, source: 'default' },
      { key: 'language', label: 'Language', type: 'text', why: '', value: 'French', source: 'user' },
      { key: 'tone', label: 'Tone', type: 'choice', why: '', value: 'calm', source: 'inferred' },
    ],
    custom: [{ key: 'mood', label: 'Mood', value: 'warm', source: 'user' }],
    benchmark: null,
    ...over,
  }) as unknown as Prefs;

const stub = (next?: Prefs) => {
  const command = vi.fn(() => Promise.resolve({}));
  const query = vi.fn(() => Promise.resolve(next ?? prefs()));
  return { kine: { command, query } as unknown as PrefsClient, command, query };
};

describe('Preferences dialog logic', () => {
  it('shows each value with its source and the profile options', () => {
    const { inputs, sources } = inputsOf(prefs());
    expect(sources).toEqual({ lengthSec: 'default', language: 'user', tone: 'inferred' });
    expect(inputs[2]!.options).toEqual(['calm', 'bold']);
    const h = renderToStaticMarkup(<PreferenceFields inputs={inputs} sources={sources} touched={{}} onTouch={() => undefined} custom={customRowsOf(prefs())} onCustom={() => undefined} />);
    expect(h).toContain('value="60"');
    expect(h).toContain('>Default<');
    expect(h).toContain('>Inferred<');
    expect(h).toContain('>Remove<');
  });
  it('Save sends only the edited keys', async () => {
    const { kine, command } = stub();
    const { inputs } = inputsOf(prefs());
    await saveEdits(kine, inputs, { touched: { lengthSec: 90 }, custom: null, benchmark: null });
    expect(command.mock.calls).toEqual([['project.setPreferences', { fields: { lengthSec: 90 } }]]);
  });
  it('sends nothing when nothing was edited, and the custom list when it was', async () => {
    const { kine, command } = stub();
    const { inputs } = inputsOf(prefs());
    await saveEdits(kine, inputs, { touched: {}, custom: null, benchmark: null });
    expect(command).not.toHaveBeenCalled();
    await saveEdits(kine, inputs, { touched: {}, custom: [], benchmark: null });
    expect(command.mock.calls).toEqual([['project.setPreferences', { custom: [] }]]);
  });
  it('benchmark Save sends trimmed text', async () => {
    const { kine, command } = stub();
    await saveEdits(kine, [], { touched: {}, custom: null, benchmark: { learn: '  pacing  ', avoid: ' logos\n' } });
    expect(command.mock.calls).toEqual([['project.setBenchmark', { learn: 'pacing', avoid: 'logos' }]]);
  });
  it('Change sends setVideoType then refetches the defaults', async () => {
    const next = prefs({ videoType: 'music_video' });
    const { kine, command, query } = stub(next);
    expect(await changeType(kine, 'music_video', 'project:p')).toBe(next);
    expect(command.mock.calls).toEqual([['project.setVideoType', { videoType: 'music_video' }]]);
    expect(query).toHaveBeenCalledWith('project.preferences', {}, 'project:p');
  });
  it('shows an engine refusal message', () => {
    expect(errorText(new Error('lengthSec must be a number'))).toBe('lengthSec must be a number');
    expect(errorText('x')).toBe('The preferences could not be saved');
  });
});
