import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { axesComplete, canLock, styleDirty, ConfirmView, initialState, loadStyle, lockStyle, reduce, requestLock, setPolicy, StyleView, styleLabel, suggestAxes, type Action, type Prefs, type StyleClient, type StyleState } from './StyleDialog';

const AXES = { lens: '35mm', light: 'soft', palette: 'warm', filmLook: 'grain', texture: 'matte', pace: 'slow' };
const prefs = (lock: boolean): Prefs => ({ stylePolicy: { inAssetImages: true, inVideoPrompts: false }, styleLock: lock ? { version: 2, imageAssetId: 'a1', axes: AXES, lockedAt: 1 } : null }) as unknown as Prefs;
const cands = { assets: [{ id: 'a1', createdAt: 1, width: 1, height: 1 }, { id: 'a2', createdAt: 2, width: 1, height: 1 }] };

const stub = (lock: boolean, assets = cands.assets) => {
  const command = vi.fn((name: string) => Promise.resolve(name === 'style.derive' ? { axes: AXES } : name === 'style.setPolicy' ? { stylePolicy: { inAssetImages: false, inVideoPrompts: false } } : { version: 3, invalidatedCount: 0 }));
  const query = vi.fn((name: string) => Promise.resolve(name === 'style.candidates' ? { assets } : prefs(lock)));
  return { kine: { command, query } as unknown as StyleClient, command, query };
};
const drive = () => {
  let s: StyleState = initialState;
  return { get: () => s, dispatch: (a: Action): void => void (s = reduce(s, a)) };
};
const html = (el: ReactElement): string => renderToStaticMarkup(el);
const noop = () => undefined;
const view = (s: StyleState) => <StyleView s={s} projectId="p" dispatch={noop} onSuggest={noop} onLock={noop} onPolicy={noop} onClose={noop} />;

describe('Style dialog', () => {
  it('FB2-T05: the warm note shows for a warm session and not otherwise', async () => {
    const { kine } = stub(false);
    const d = drive();
    await loadStyle(kine, 'project:p', d.dispatch);
    const v = (warm: boolean) => html(<StyleView warm={warm} s={d.get()} projectId="p" dispatch={noop} onSuggest={noop} onLock={noop} onPolicy={noop} onClose={noop} />);
    expect(v(true)).toContain('Saving this starts a new brain session at the next step.');
    expect(v(false)).not.toContain('Saving this starts');
  });
  it('renders candidates as app-media images and marks the locked one', async () => {
    const { kine } = stub(true);
    const d = drive();
    await loadStyle(kine, 'project:p', d.dispatch);
    const h = html(view(d.get()));
    expect(h).toContain('src="app-media://p/p/a1"');
    expect(h).toContain('src="app-media://p/p/a2"');
    expect(h).toContain('>Locked<');
    expect(h).toContain('value="35mm"');
  });
  it('shows the empty state without candidates', async () => {
    const { kine } = stub(false, []);
    const d = drive();
    await loadStyle(kine, 'project:p', d.dispatch);
    expect(html(view(d.get()))).toContain('Make or upload an image in this film first.');
  });
  it('Lock is disabled until an image and six axes are set', async () => {
    const { kine } = stub(false);
    const d = drive();
    await loadStyle(kine, 'project:p', d.dispatch);
    expect(canLock(d.get())).toBe(false);
    d.dispatch({ t: 'image', id: 'a2' });
    expect(canLock(d.get())).toBe(false);
    expect(html(view(d.get()))).toMatch(/<button(?=[^>]*\bdisabled="")[^>]*>Lock style/);
    d.dispatch({ t: 'axes', axes: AXES });
    expect(canLock(d.get())).toBe(true);
    expect(axesComplete({ ...AXES, pace: ' ' })).toBe(false);
  });
  it('the first lock sends style.lock without a confirm', async () => {
    const { kine, command } = stub(false);
    const d = drive();
    await loadStyle(kine, 'project:p', d.dispatch);
    d.dispatch({ t: 'image', id: 'a2' });
    d.dispatch({ t: 'axes', axes: AXES });
    const send = vi.fn();
    requestLock(d.get(), d.dispatch, send);
    expect(d.get().confirming).toBe(false);
    expect(send).toHaveBeenCalledOnce();
    await lockStyle(kine, d.get(), 'project:p', d.dispatch);
    expect(command).toHaveBeenCalledWith('style.lock', { imageAssetId: 'a2', axes: AXES });
  });
  it('a relock asks first and Cancel sends nothing', async () => {
    const { kine, command } = stub(true);
    const d = drive();
    await loadStyle(kine, 'project:p', d.dispatch);
    const send = vi.fn();
    requestLock(d.get(), d.dispatch, send);
    expect(d.get().confirming).toBe(true);
    expect(send).not.toHaveBeenCalled();
    expect(html(<ConfirmView s={d.get()} onCancel={noop} onLock={noop} />)).toContain('Lock this style? Shots made so far will be marked for review. Nothing is regenerated.');
    d.dispatch({ t: 'cancel' });
    expect(d.get().confirming).toBe(false);
    expect(command).not.toHaveBeenCalled();
  });
  it('Suggest axes fills the six inputs and sends no lock', async () => {
    const { kine, command } = stub(false);
    const d = drive();
    await loadStyle(kine, 'project:p', d.dispatch);
    d.dispatch({ t: 'description', value: 'dusty western' });
    await suggestAxes(kine, d.get(), d.dispatch);
    expect(command).toHaveBeenCalledTimes(1);
    expect(command).toHaveBeenCalledWith('style.derive', { description: 'dusty western' });
    expect(d.get().axes).toEqual(AXES);
  });
  it('a derive error shows its message', async () => {
    const { kine, command } = stub(false);
    command.mockRejectedValueOnce(new Error('Claude is busy'));
    const d = drive();
    await loadStyle(kine, 'project:p', d.dispatch);
    d.dispatch({ t: 'description', value: 'x' });
    await suggestAxes(kine, d.get(), d.dispatch);
    expect(html(view(d.get()))).toContain('Claude is busy');
  });
  it('each checkbox sends only its own flag', async () => {
    const { kine, command } = stub(true);
    const d = drive();
    await setPolicy(kine, 'inAssetImages', false, d.dispatch);
    await setPolicy(kine, 'inVideoPrompts', true, d.dispatch);
    expect(command).toHaveBeenNthCalledWith(1, 'style.setPolicy', { inAssetImages: false });
    expect(command).toHaveBeenNthCalledWith(2, 'style.setPolicy', { inVideoPrompts: true });
  });
});

describe('Style dialog DUX2 and test-image grid', () => {
  it('is clean when loaded and dirty once the description or an axis differs (A-U6-4)', async () => {
    const { kine } = stub(true);
    const d = drive();
    await loadStyle(kine, 'project:p', d.dispatch);
    expect(styleDirty(d.get())).toBe(false);
    d.dispatch({ t: 'image', id: 'a2' });
    expect(styleDirty(d.get())).toBe(false);
    d.dispatch({ t: 'axis', key: 'lens', value: '50mm' });
    expect(styleDirty(d.get())).toBe(true);
    d.dispatch({ t: 'axis', key: 'lens', value: '35mm' });
    expect(styleDirty(d.get())).toBe(false);
    d.dispatch({ t: 'description', value: 'x' });
    expect(styleDirty(d.get())).toBe(true);
  });
  it('the test images are a single-select grid list with the chosen one selected', async () => {
    const { kine } = stub(true);
    const d = drive();
    await loadStyle(kine, 'project:p', d.dispatch);
    const h = html(view(d.get()));
    expect(h).toContain('aria-label="Test image"');
    expect(h).toContain('aria-label="Test image 1"');
    expect(h).toMatch(/aria-selected="true"[^>]*>(?:(?!aria-selected).)*app-media:\/\/p\/p\/a1/s);
    expect(h).not.toContain('aria-pressed');
  });
});

describe('Film node style label', () => {
  it('follows styleLock.version', () => {
    expect(styleLabel(null)).toBe('Style: Not locked');
    expect(styleLabel({ version: 4 })).toBe('Style: Locked v4');
  });
});
