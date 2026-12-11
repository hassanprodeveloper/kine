// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { emptyEditorProject, type EditorProject } from '@kine/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorStoreProvider } from '../store/context';
import { createEditorStore } from '../store/editor-store';
import { insertOverlayCommand, textElement } from '../overlays/insert';
import { extractAudioCommand } from '../audio/extract';
import { getKine } from '../../kine';
import MediaPanel from './MediaPanel';
import PropertiesPanel, { shotTake } from './PropertiesPanel';
import { buildCaptionElement, referenceStage } from '../captions/build';
import { setTranscripts } from '../captions/state';
import { hexColor, WHITE } from '../render/graphics/params';
const GREEN = hexColor(0x00ff00);
const YELLOW = hexColor(0xffff00);

vi.mock('../../kine', () => ({ getKine: vi.fn() }));
afterEach(cleanup);
// jsdom has no Web Animations; the Tabs selection indicator reads them.
if (!('getAnimations' in Element.prototype)) Object.assign(Element.prototype, { getAnimations: () => [] });

const F = 5000; // one frame at 24 fps
function film(): EditorProject {
  const p = emptyEditorProject();
  const clip = (i: number, name: string) => ({ type: 'video' as const, id: `c${i}`, name, startTime: i * 48 * F, duration: 48 * F, trimStart: 2 * F, trimEnd: 0, hidden: false, muted: false, origin: 'auto' as const, assetId: `a${i}`, source: null });
  p.tracks.main.elements = [clip(0, 'S001_SH01_T01'), clip(1, 'S001_SH02_T03'), clip(2, 'S002_SH01_T01')];
  p.markers = [
    { id: 'm1', time: 0, label: 'S01 · Intro', sceneId: 's1' },
    { id: 'm2', time: 2 * 48 * F, label: 'S02 · Chase', sceneId: 's2' },
  ];
  return p;
}

function setup() {
  const store = createEditorStore({ query: vi.fn(), command: vi.fn() } as never, 'p1');
  store.setState({ status: 'ready', project: film(), rev: 1 });
  const ui = (
    <EditorStoreProvider store={store}>
      <MediaPanel />
      <PropertiesPanel />
    </EditorStoreProvider>
  );
  return { store, ui };
}

describe('Media and Properties panels (DL-134)', () => {
  it('lists one row per clip under its scene header', () => {
    render(setup().ui);
    const list = screen.getByRole('grid', { name: 'Film clips' });
    const rows = within(list).getAllByRole('row').filter((r) => /_SH\d+_T\d+/.test(r.getAttribute('aria-label') ?? ''));
    expect(rows).toHaveLength(3);
    expect(within(list).getByText('S01 · Intro')).toBeTruthy();
    expect(within(list).getByText('S02 · Chase')).toBeTruthy();
    expect(within(list).getByRole('row', { name: 'S001_SH02_T03, 00:00:02:00' })).toBeTruthy();
  });

  it('selecting a row sets selectedId and seeks to the clip start', () => {
    const { store, ui } = setup();
    render(ui);
    fireEvent.click(screen.getByRole('row', { name: /S002_SH01_T01/ }));
    expect(store.getState().selectedId).toBe('c2');
    expect(store.getState().currentTime).toBe(2 * 48 * F);
  });

  it('Properties shows each label with the element values', () => {
    const { store, ui } = setup();
    store.getState().select('c1');
    render(ui);
    const v = (label: string) => screen.getByText(label).closest('div')!.querySelector('dd')!.textContent;
    expect(screen.getByRole('heading', { name: 'S001_SH02_T03' })).toBeTruthy();
    expect(v('Scene')).toBe('S01 · Intro');
    expect(v('Shot / Take')).toBe('SH02 · T03');
    expect(v('Start')).toBe('00:00:02:00');
    expect(v('Duration')).toBe('00:00:02:00');
    expect(v('End')).toBe('00:00:04:00');
    expect(v('Source in')).toBe('00:00:00:02');
    expect(v('Source out')).toBe('00:00:02:02');
    expect(v('Origin')).toBe('Auto-assembled');
    expect(v('Frame rate')).toBe('24 fps');
  });

  it('no selection shows the quiet line; the shot/take parser has a fallback', () => {
    render(setup().ui);
    expect(screen.getByText('Select a clip to see its properties')).toBeTruthy();
    expect(shotTake('intro')).toBe('—');
  });

  it('Properties shows Name, Start, Duration and Status for a placeholder', () => {
    const { store, ui } = setup();
    const project = film();
    project.tracks.main.elements.push({ type: 'placeholder', id: 'ph', name: 'S002_SH02', startTime: 3 * 48 * F, duration: 24 * F, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', shotId: 'shX', sceneId: 's2' });
    store.setState({ project });
    store.getState().select('ph');
    render(ui);
    const v = (label: string) => screen.getByText(label).closest('div')!.querySelector('dd')!.textContent;
    expect(screen.getByRole('heading', { name: 'S002_SH02' })).toBeTruthy();
    expect(v('Start')).toBe('00:00:06:00');
    expect(v('Duration')).toBe('00:00:01:00');
    expect(v('Status')).toBe('No ready take');
    expect(screen.queryByText('Source in')).toBeNull();
  });
});

describe('Text tab and TextProperties (E6-T02)', () => {
  it('the Text tab adds a text element through execute', () => {
    const { store, ui } = setup();
    render(ui);
    fireEvent.click(screen.getByRole('tab', { name: 'Text' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add text' }));
    const el = store.getState().project.tracks.overlay[0]?.elements[0];
    expect(el?.type).toBe('text');
    expect(store.getState().selectedId).toBe(el?.id);
  });

  it('commits the content once on blur', () => {
    const { store, ui } = setup();
    store.getState().execute(insertOverlayCommand(textElement()));
    const spy = vi.spyOn(store.getState(), 'execute');
    store.setState({ execute: spy });
    render(ui);
    const box = screen.getByRole('textbox', { name: 'Text' });
    fireEvent.change(box, { target: { value: 'Hello' } });
    expect(spy).not.toHaveBeenCalled();
    fireEvent.blur(box);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(store.getState().project.tracks.overlay[0]?.elements[0]?.name).toBe('Hello');
  });
});

describe('Stickers, Graphics and graphic Properties (E6-T03)', () => {
  it('the Graphics tab lists the four definitions and Enter inserts the focused one', () => {
    const { store, ui } = setup();
    render(ui);
    fireEvent.click(screen.getByRole('tab', { name: 'Graphics' }));
    const grid = screen.getByRole('grid', { name: 'Graphics' });
    expect(within(grid).getAllByRole('row').map((r) => r.getAttribute('aria-label'))).toEqual(['Rectangle', 'Ellipse', 'Polygon', 'Star']);
    const row = within(grid).getByRole('row', { name: 'Rectangle' });
    row.focus();
    fireEvent.keyDown(row, { key: 'Enter' });
    fireEvent.keyUp(row, { key: 'Enter' });
    const el = store.getState().project.tracks.overlay[0]?.elements[0];
    expect(el).toMatchObject({ type: 'graphic', definitionId: 'rectangle', name: 'Rectangle' });
    expect(store.getState().selectedId).toBe(el?.id);
  });

  it('the Stickers search filters by name and keywords', async () => {
    render(setup().ui);
    fireEvent.click(screen.getByRole('tab', { name: 'Stickers' }));
    expect(await screen.findAllByRole('row', { name: /Star|Rectangle|Ellipse|Polygon/ })).toHaveLength(4);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search stickers' }), { target: { value: 'star' } });
    await vi.waitFor(() => expect(within(screen.getByRole('grid', { name: 'Stickers' })).getAllByRole('row').map((r) => r.getAttribute('aria-label'))).toEqual(['Star']));
  });

  it('a selected graphic shows one field per param and a fill change is one command', () => {
    const { store, ui } = setup();
    render(ui);
    fireEvent.click(screen.getByRole('tab', { name: 'Graphics' }));
    const row = screen.getByRole('row', { name: 'Rectangle' });
    row.focus();
    fireEvent.keyDown(row, { key: 'Enter' });
    fireEvent.keyUp(row, { key: 'Enter' });
    const fill = screen.getByRole('textbox', { name: 'Fill' });
    expect(screen.getByRole('textbox', { name: 'Corner radius' })).toBeTruthy();
    fireEvent.change(fill, { target: { value: GREEN } });
    fireEvent.blur(fill);
    const el = store.getState().project.tracks.overlay[0]?.elements[0];
    expect(el?.type === 'graphic' && el.params.fill).toBe(GREEN);
    store.getState().undo();
    const back = store.getState().project.tracks.overlay[0]?.elements[0];
    expect(back?.type === 'graphic' && back.params.fill).toBe(WHITE);
  });
});

describe('TransformProperties (E6-T04)', () => {
  it('shows the Transform group for a clip; a field commit is one undoable command; Reset restores identity', () => {
    const { store, ui } = setup();
    render(ui);
    act(() => store.getState().select('c0'));
    const group = screen.getByRole('group', { name: 'Transform' });
    const reset = within(group).getByRole('button', { name: 'Reset transform' });
    expect((reset as HTMLButtonElement).disabled).toBe(true);
    const x = within(group).getByRole('textbox', { name: 'Position X' });
    fireEvent.change(x, { target: { value: '200' } });
    fireEvent.blur(x);
    const el = () => store.getState().project.tracks.main.elements[0] as { transform?: unknown; opacity?: number } & Record<string, unknown>;
    expect((el().transform as { x: number }).x).toBe(200);
    const opacity = within(group).getByRole('textbox', { name: 'Opacity' });
    fireEvent.change(opacity, { target: { value: '50' } });
    fireEvent.blur(opacity);
    expect(el().opacity).toBe(0.5);
    expect((within(group).getByRole('button', { name: 'Reset transform' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(within(group).getByRole('button', { name: 'Reset transform' }));
    expect(el().transform).toEqual({ x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0 });
    expect(el().opacity).toBe(1);
    store.getState().undo();
    expect((el().transform as { x: number }).x).toBe(200);
  });

  it('scale sets scaleX and scaleY together', () => {
    const { store, ui } = setup();
    render(ui);
    act(() => store.getState().select('c0'));
    const scale = screen.getByRole('textbox', { name: 'Scale' });
    fireEvent.change(scale, { target: { value: '150' } });
    fireEvent.blur(scale);
    const el = store.getState().project.tracks.main.elements[0] as { transform?: { scaleX: number; scaleY: number } };
    expect([el.transform?.scaleX, el.transform?.scaleY]).toEqual([1.5, 1.5]);
  });

  it('Audio group: Volume commits once per commit; Mute toggles; an extracted video offers Recover audio (E5-T02c)', () => {
    const { store, ui } = setup();
    render(ui);
    act(() => store.getState().select('c0'));
    const group = screen.getByRole('group', { name: 'Audio' });
    const volume = within(group).getByRole('textbox', { name: 'Volume' });
    fireEvent.change(volume, { target: { value: '-6' } });
    expect(store.getState().canUndo).toBe(false);
    fireEvent.blur(volume);
    const el = () => store.getState().project.tracks.main.elements[0] as { volume?: number; muted: boolean; sourceAudio?: boolean };
    expect(el().volume).toBe(-6);
    act(() => store.getState().undo()); // one commit, one command
    expect(el().volume).toBeUndefined();
    act(() => store.getState().redo());
    fireEvent.click(within(group).getByRole('switch', { name: 'Mute' }));
    expect(el().muted).toBe(true);
    act(() => store.getState().execute(extractAudioCommand('c0')));
    expect(el().sourceAudio).toBe(false);
    const after = screen.getByRole('group', { name: 'Audio' });
    expect(within(after).getByText('Audio extracted to its own track')).toBeTruthy();
    expect(within(after).queryByRole('textbox', { name: 'Volume' })).toBeNull();
    fireEvent.click(within(after).getByRole('button', { name: 'Recover audio' }));
    expect(el().sourceAudio).toBe(true);
  });

  it('Speed group: one command per commit, "Pitch follows speed", no_room error saves nothing (E5-T04a)', () => {
    const { store, ui } = setup();
    render(ui);
    act(() => store.getState().select('c1')); // c1 has c2 right after it
    const group = screen.getByRole('group', { name: 'Speed' });
    expect(within(group).getByText('Pitch follows speed')).toBeTruthy();
    const speed = within(group).getByRole('textbox', { name: 'Speed' });
    const el = (i: number) => store.getState().project.tracks.main.elements[i] as { duration: number; retime?: { rate: number } };
    fireEvent.change(speed, { target: { value: '0.5' } });
    fireEvent.blur(speed);
    expect(screen.getByText('Not enough room on the track')).toBeTruthy();
    expect(store.getState().canUndo).toBe(false);
    fireEvent.change(speed, { target: { value: '2' } });
    fireEvent.blur(speed);
    expect(el(1)).toMatchObject({ duration: 24 * F, retime: { rate: 2 } });
    act(() => store.getState().undo());
    expect(el(1)).toMatchObject({ duration: 48 * F });
    expect(el(1).retime).toBeUndefined();
  });

  it('Keep pitch: disabled at Speed 1, one undoable command that stores maintainPitch (E5-T04c)', () => {
    const { store, ui } = setup();
    render(ui);
    act(() => store.getState().select('c1'));
    const group = screen.getByRole('group', { name: 'Speed' });
    const keep = () => within(group).getByRole('switch', { name: 'Keep pitch' }) as HTMLInputElement;
    expect(keep().disabled).toBe(true);
    const speed = within(group).getByRole('textbox', { name: 'Speed' });
    fireEvent.change(speed, { target: { value: '2' } });
    fireEvent.blur(speed);
    expect(keep().disabled).toBe(false);
    expect(within(group).getByText('Pitch follows speed')).toBeTruthy();
    fireEvent.click(keep());
    const rt = () => (store.getState().project.tracks.main.elements[1] as { retime?: { rate: number; maintainPitch?: boolean } }).retime;
    expect(rt()).toEqual({ rate: 2, maintainPitch: true });
    expect(within(group).getByText('Pitch kept')).toBeTruthy();
    act(() => store.getState().undo());
    expect(rt()).toEqual({ rate: 2 });
  });
});

describe('Effects tab and Effects group (E7-T02c)', () => {
  it('Add Blur to clip is disabled without a visual selection; adding shows the switch and intensity 15; Remove clears it', () => {
    const { store, ui } = setup();
    render(ui);
    fireEvent.click(screen.getByRole('tab', { name: 'Effects' }));
    expect(screen.getByRole('button', { name: 'Add Blur to clip' }).hasAttribute('disabled')).toBe(true);
    act(() => store.getState().select('c1'));
    fireEvent.click(screen.getByRole('button', { name: 'Add Blur to clip' }));
    expect(screen.getByRole('switch', { name: 'Blur enabled' })).toHaveProperty('checked', true);
    expect((screen.getByRole('textbox', { name: 'Blur intensity' }) as HTMLInputElement).value).toBe('15');
    fireEvent.click(screen.getByRole('switch', { name: 'Blur enabled' }));
    expect(screen.getByRole('switch', { name: 'Blur enabled' })).toHaveProperty('checked', false);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Blur' }));
    expect(screen.getByText('No effects')).toBeTruthy();
  });

  it('Add Blur layer inserts a selected effect clip; Properties shows its Intensity', () => {
    const { store, ui } = setup();
    render(ui);
    fireEvent.click(screen.getByRole('tab', { name: 'Effects' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Blur layer' }));
    expect(store.getState().selectedId).toBe('effect-1');
    expect(screen.getByRole('textbox', { name: 'Intensity' })).toBeTruthy();
  });

  it('nothing selected shows the Film group; Background Blur sets the project background', () => {
    const { store, ui } = setup();
    render(ui);
    expect(screen.getByRole('group', { name: 'Film' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Background/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Blur' }));
    expect(store.getState().project.background).toEqual({ type: 'blur', intensity: 10 });
    expect(screen.getByRole('textbox', { name: 'Background blur' })).toBeTruthy();
  });
});

describe('Mask group (E7-T03b)', () => {
  it('Mask type Ellipse adds the fields; Invert, Width and Feather commit; None removes the mask', () => {
    const { store, ui } = setup();
    render(ui);
    act(() => store.getState().select('c1'));
    const group = () => screen.getByRole('group', { name: 'Mask' });
    expect(group()).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Mask type/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Ellipse' }));
    const el = () => store.getState().project.tracks.main.elements.find((e) => e.id === 'c1') as { masks?: { type: string; params: Record<string, unknown> }[] };
    expect(el().masks?.[0]).toMatchObject({ id: 'mask-1', type: 'ellipse' });
    fireEvent.click(screen.getByRole('switch', { name: 'Invert mask' }));
    expect(el().masks![0]!.params['inverted']).toBe(true);
    const width = screen.getByRole('textbox', { name: 'Width' });
    fireEvent.change(width, { target: { value: '100' } });
    fireEvent.blur(width);
    expect(el().masks![0]!.params['width']).toBe(100);
    expect(screen.getByRole('textbox', { name: 'Feather' })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Stroke colour' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove mask' }));
    expect(el().masks).toBeUndefined();
  });
});

describe('Import audio… (E5-T04b)', () => {
  const sendWith = (result: unknown) => {
    const command = vi.fn(() => Promise.resolve(result));
    vi.mocked(getKine).mockReturnValue({ command } as never);
    return command;
  };
  it('sends media.import for audio with the editor target and inserts the clip at the playhead', async () => {
    const command = sendWith({ assetId: 'au1', durationMs: 2000, name: 'Tone' });
    const { store, ui } = setup();
    render(ui);
    fireEvent.click(screen.getByRole('button', { name: 'Import audio…' }));
    await vi.waitFor(() => expect(store.getState().project.tracks.audio).toHaveLength(1));
    expect(command).toHaveBeenCalledWith('media.import', { kind: 'audio', role: 'reference', target: { editor: true } }, expect.any(String));
    expect(store.getState().project.tracks.audio[0]!.elements[0]).toMatchObject({ type: 'audio', assetId: 'au1', name: 'Tone', duration: 240000 });
  });
  it('a cancelled dialog does nothing; an error shows in the alert', async () => {
    sendWith({ assetId: null });
    const a = setup();
    render(a.ui);
    fireEvent.click(screen.getByRole('button', { name: 'Import audio…' }));
    await new Promise((r) => setTimeout(r, 10));
    expect(a.store.getState().project.tracks.audio).toHaveLength(0);
    cleanup();
    vi.mocked(getKine).mockReturnValue({ command: vi.fn(() => Promise.reject(new Error('The file could not be decoded'))) } as never);
    const b = setup();
    render(b.ui);
    fireEvent.click(screen.getByRole('button', { name: 'Import audio…' }));
    expect((await screen.findByRole('alert')).textContent).toContain('The file could not be decoded');
  });
});

describe('Keyframe toggles (E7-T04b)', () => {
  const el = (store: ReturnType<typeof setup>['store']) => store.getState().project.tracks.main.elements[0] as { animations?: Record<string, { keys: { time: number; value: number }[] }> };
  it('a toggle adds a key at the playhead with the current value, shows pressed, removes it again, and one undo undoes each', () => {
    const { store, ui } = setup();
    render(ui);
    act(() => { store.getState().select('c0'); store.getState().seek(2 * F); });
    const toggle = () => within(screen.getByRole('group', { name: 'Transform' })).getByRole('button', { name: 'Keyframe Position X' });
    expect(toggle().getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle());
    expect(el(store).animations?.['transform.x']?.keys).toMatchObject([{ time: 2 * F, value: 0 }]);
    expect(toggle().getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(toggle());
    expect(el(store).animations).toBeUndefined();
    act(() => store.getState().undo());
    expect(el(store).animations?.['transform.x']?.keys).toHaveLength(1);
  });
  it('a field with a channel shows the value at the playhead and a commit writes a key there', () => {
    const { store, ui } = setup();
    render(ui);
    act(() => store.getState().select('c0'));
    fireEvent.click(screen.getByRole('button', { name: 'Keyframe Opacity' }));
    act(() => store.getState().seek(4 * F));
    const opacity = screen.getByRole('textbox', { name: 'Opacity' });
    fireEvent.change(opacity, { target: { value: '25' } });
    fireEvent.blur(opacity);
    expect(el(store).animations?.['opacity']?.keys.map((k) => [k.time, k.value])).toEqual([[0, 1], [4 * F, 0.25]]);
    expect((screen.getByRole('textbox', { name: 'Opacity' }) as HTMLInputElement).value).toBe('25');
  });
  it('is disabled while the playhead is outside the clip', () => {
    const { store, ui } = setup();
    render(ui);
    act(() => { store.getState().select('c0'); store.getState().seek(60 * F); });
    expect((screen.getByRole('button', { name: 'Keyframe Opacity' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('Captions tab (E8-T01d)', () => {
  const models = { defaultModelId: 'whisper-small', models: [{ id: 'whisper-small', name: 'Small', description: '', totalBytes: 302_101_039, state: 'absent', receivedBytes: 0 }] };
  function kine() {
    const command = vi.fn(() => Promise.resolve({ state: 'downloading' }));
    vi.mocked(getKine).mockReturnValue({ query: vi.fn(() => Promise.resolve(models)), command, subscribe: vi.fn(() => () => undefined) } as never);
    return command;
  }
  it('sends nothing until Download is pressed in the size dialog', async () => {
    const command = kine();
    render(setup().ui);
    fireEvent.click(screen.getByRole('tab', { name: 'Captions' }));
    expect(await screen.findByText('Not downloaded')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Transcribe' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Download model' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Download Small model?' });
    expect(dialog.textContent).toContain('302.1 MB will be downloaded from Hugging Face (huggingface.co)');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(command).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Download model' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Download' }));
    expect(command).toHaveBeenCalledTimes(1);
    expect(command).toHaveBeenCalledWith('transcribe.downloadModel', { modelId: 'whisper-small' });
  });
});

describe('Sounds tab (E5-T05b)', () => {
  it('formats duration as m:ss and the licence label', async () => {
    const { mmss, licenceLabel } = await import('./SoundLibrary');
    expect(mmss(65_000)).toBe('1:05');
    expect(mmss(2000)).toBe('0:02');
    expect(licenceLabel('cc0')).toBe('CC0');
    expect(licenceLabel('cc-by')).toBe('CC BY');
  });
});

describe('Captions tab: generate, edit, style (E8-T02b)', () => {
  const models = { defaultModelId: 'whisper-small', models: [{ id: 'whisper-small', name: 'Small', description: '', totalBytes: 1, state: 'ready', receivedBytes: 0 }] };
  const stub = () => vi.mocked(getKine).mockReturnValue({ query: vi.fn(() => Promise.resolve(models)), command: vi.fn(), subscribe: vi.fn(() => () => undefined) } as never);
  function withCaptions() {
    class FakeCanvas { getContext() { return { save() {}, restore() {}, font: '', textBaseline: '', measureText: (t: string) => ({ width: t.length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }) }; } }
    vi.stubGlobal('OffscreenCanvas', FakeCanvas);
    const { store, ui } = setup();
    const p = store.getState().project;
    p.tracks.overlay = [{ id: 'cap', name: 'Captions', muted: false, hidden: false, elements: [1, 2].map((n) => buildCaptionElement({ n, cue: { text: `Line ${n}`, startTime: n, duration: 1 }, stage: referenceStage(16 / 9), fps: 24 })) }];
    store.setState({ project: { ...p } });
    return { store, ui };
  }
  afterEach(() => vi.unstubAllGlobals());

  it('Add captions is disabled without a transcript and adds no track', async () => {
    stub();
    const { store, ui } = setup();
    setTranscripts('p1', []);
    render(ui);
    fireEvent.click(screen.getByRole('tab', { name: 'Captions' }));
    const add = await screen.findByRole('button', { name: 'Add captions' });
    expect((add as HTMLButtonElement).disabled).toBe(true);
    expect(store.getState().project.tracks.overlay).toHaveLength(0);
  });

  it('lists the captions, selecting a row selects and seeks, and the text field commits one command', async () => {
    stub();
    const { store, ui } = withCaptions();
    render(ui);
    fireEvent.click(screen.getByRole('tab', { name: 'Captions' }));
    const grid = await screen.findByRole('grid', { name: 'Captions' });
    expect(within(grid).getAllByRole('row')).toHaveLength(2);
    fireEvent.click(within(grid).getAllByRole('row')[1]!);
    expect(store.getState().selectedId).toBe('caption-2');
    expect(store.getState().currentTime).toBe(store.getState().project.tracks.overlay[0]!.elements[1]!.startTime);
    const field = screen.getByRole('textbox', { name: 'Caption 1 text' });
    fireEvent.change(field, { target: { value: 'Edited' } });
    fireEvent.blur(field);
    expect((store.getState().project.tracks.overlay[0]!.elements[0] as { content: string }).content).toBe('Edited');
  });

  it('Caption style: a valid colour restyles every caption in one undo step', async () => {
    stub();
    const { store, ui } = withCaptions();
    render(ui);
    fireEvent.click(screen.getByRole('tab', { name: 'Captions' }));
    const colour = await screen.findByRole('textbox', { name: 'Colour' });
    fireEvent.change(colour, { target: { value: YELLOW } });
    fireEvent.blur(colour);
    const colours = () => store.getState().project.tracks.overlay[0]!.elements.map((e) => (e as { style: { color: string } }).style.color);
    expect(colours()).toEqual([YELLOW, YELLOW]);
    act(() => store.getState().undo());
    expect(colours()).toEqual([WHITE, WHITE]);
  });
});
