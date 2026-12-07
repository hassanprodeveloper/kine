import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PreferenceFields } from '../home/PreferenceFields';
import { changeType, confirmChange, ConfirmView, customRowsOf, errorText, initialState, inputsOf, loadPrefs, PreferencesView, prefsDirty, reduce, setCarryContinuity, setDraftFirst, setPromptSwitch, saveEdits, submit, type Action, type DialogState, type Prefs, type PrefsClient } from './PreferencesDialog';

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

// Dialog-level flow: the reducer and effects the component runs, with a stubbed client; views render to static markup (no DOM in this suite).
const drive = () => {
  let s: DialogState = initialState;
  const dispatch = (a: Action): void => {
    s = reduce(s, a);
  };
  return { get: () => s, dispatch };
};
const html = (el: ReactElement): string => renderToStaticMarkup(el);
const noop = () => undefined;

describe('Preferences dialog flow', () => {
  it('opening loads project.preferences and shows the sources', async () => {
    const { kine, query } = stub();
    const d = drive();
    await loadPrefs(kine, 'project:p', d.dispatch);
    expect(query).toHaveBeenCalledWith('project.preferences', {}, 'project:p');
    const h = html(<PreferencesView s={d.get()} dispatch={d.dispatch} onSave={noop} onClose={noop} />);
    expect(h).toContain('value="60"');
    expect(h).toContain('>Default<');
    expect(h).toContain('>Inferred<');
  });
  it('switching type shows the confirm; Cancel sends nothing and returns to the form', () => {
    const { command } = stub();
    const d = drive();
    d.dispatch({ t: 'loaded', prefs: prefs() });
    d.dispatch({ t: 'ask', type: 'music_video' });
    expect(d.get().pendingType).toBe('music_video');
    expect(html(<ConfirmView s={d.get()} onCancel={noop} onChange={noop} />)).toContain('Director plans made so far will be marked for review. Nothing is redone.');
    d.dispatch({ t: 'cancel' });
    expect(d.get().pendingType).toBeNull();
    expect(command).not.toHaveBeenCalled();
  });
  it('Change sends project.setVideoType and re-renders the new defaults', async () => {
    const next = prefs({ videoType: 'music_video', fields: [{ key: 'lengthSec', label: 'Length (seconds)', type: 'number', why: '', value: 210, source: 'default' }] as never });
    const { kine, command } = stub(next);
    const d = drive();
    d.dispatch({ t: 'loaded', prefs: prefs() });
    d.dispatch({ t: 'ask', type: 'music_video' });
    await confirmChange(kine, d.get(), 'project:p', d.dispatch);
    expect(command.mock.calls).toEqual([['project.setVideoType', { videoType: 'music_video' }]]);
    expect(d.get().pendingType).toBeNull();
    const h = html(<PreferencesView s={d.get()} dispatch={d.dispatch} onSave={noop} onClose={noop} />);
    expect(h).toContain('value="210"');
    expect(h).toContain('<option value="music_video" selected');
  });
  it('an invalid_request refusal shows its message in the dialog and keeps it open', async () => {
    const refusal = Object.assign(new Error('lengthSec must be a number'), { code: 'invalid_request' });
    const kine = { command: vi.fn(() => Promise.reject(refusal)), query: vi.fn() } as unknown as PrefsClient;
    const d = drive();
    d.dispatch({ t: 'loaded', prefs: prefs() });
    d.dispatch({ t: 'touch', key: 'lengthSec', value: -1 });
    const onClose = vi.fn();
    await submit(kine, d.get(), d.dispatch, onClose);
    expect(onClose).not.toHaveBeenCalled();
    expect(d.get().busy).toBe(false);
    const h = html(<PreferencesView s={d.get()} dispatch={d.dispatch} onSave={noop} onClose={noop} />);
    expect(h).toContain('role="alert"');
    expect(h).toContain('lengthSec must be a number');
  });
  it('the same refusal on Change shows in the confirm', async () => {
    const kine = { command: vi.fn(() => Promise.reject(new Error('not allowed'))), query: vi.fn() } as unknown as PrefsClient;
    const d = drive();
    d.dispatch({ t: 'loaded', prefs: prefs() });
    d.dispatch({ t: 'ask', type: 'custom' });
    await confirmChange(kine, d.get(), 'p', d.dispatch);
    expect(html(<ConfirmView s={d.get()} onCancel={noop} onChange={noop} />)).toContain('not allowed');
  });
});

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

describe('Draft first row (V4-T11)', () => {
  it('shows the box and the toggle sends project.setDraftDefault', async () => {
    const { kine, command } = stub();
    const s: DialogState = { ...initialState, prefs: prefs() };
    const html = renderToStaticMarkup(<PreferencesView s={s} dispatch={() => undefined} onSave={() => undefined} onClose={() => undefined} />);
    expect(html).toContain('Draft first');
    expect(html).toContain('Make a cheap draft first, then finalize the one you like.');
    await setDraftFirst(kine, false);
    expect(command).toHaveBeenCalledWith('project.setDraftDefault', { draftFirst: false });
  });
});

describe('Carry continuity and prompt switches (A-V17-T19-1)', () => {
  it('render as three switches and each sends its command once with the toggled value', async () => {
    const { kine, command } = stub();
    const d = drive();
    d.dispatch({ t: 'loaded', prefs: prefs() });
    const h = html(<PreferencesView s={d.get()} dispatch={d.dispatch} onSave={noop} onClose={noop} carry={false} switches={{ ownershipSentences: true, constantsBlock: false }} />);
    expect(h).toContain('aria-label="Carry continuity"');
    expect(h).toContain('aria-label="Ownership sentences"');
    expect(h).toContain('aria-label="Constants block"');
    await setCarryContinuity(kine, true);
    expect(command).toHaveBeenLastCalledWith('project.setCarryContinuity', { on: true });
    await setPromptSwitch(kine, 'ownershipSentences', false);
    expect(command).toHaveBeenLastCalledWith('project.setPromptSwitches', { ownershipSentences: false });
    await setPromptSwitch(kine, 'constantsBlock', false);
    expect(command).toHaveBeenLastCalledWith('project.setPromptSwitches', { constantsBlock: false });
    expect(command).toHaveBeenCalledTimes(3);
  });
});

describe('DUX2 dirty rule', () => {
  it('is clean until a field, the custom list or the benchmark is edited', () => {
    expect(prefsDirty(initialState)).toBe(false);
    expect(prefsDirty({ ...initialState, touched: { lengthSec: 5 } })).toBe(true);
    expect(prefsDirty({ ...initialState, custom: [] })).toBe(true);
    expect(prefsDirty({ ...initialState, bench: { learn: 'a', avoid: '' } })).toBe(true);
  });
});
