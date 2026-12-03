import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FILM_TYPES, VISUAL_STYLES, VIDEO_TYPES } from '@kine/schema';
import { effectiveRatio, NewFilmDialog, STYLE_OPTIONS, TYPE_OPTIONS, VideoTypeGrid, type DialogProfile } from './NewFilmDialog';
import { fieldsFor, fieldValue, touchedFields } from './PreferenceFields';

const mk = (id: string, label: string, len: number | null, ratio: DialogProfile['defaultAspectRatio'], inputs: DialogProfile['inputs'] = []): DialogProfile => ({ id, label, inputs, defaultLengthSec: len, defaultAspectRatio: ratio });
const PROFILES: DialogProfile[] = [
  mk('short_video', 'Short video', 60, '9:16'),
  mk('short_film', 'Short film', 600, '16:9'),
  mk('drama_episode', 'Drama episode', 1200, '16:9'),
  mk('long_form_film', 'Long-form film', 5400, '16:9'),
  mk('music_video', 'Music video', 210, '16:9', [{ key: 'trackLengthSec', label: 'Track length (seconds)', type: 'number', default: null, why: 'w' }]),
  mk('explainer_documentary', 'Explainer / documentary', 300, '16:9'),
  mk('custom', 'Custom', null, '16:9'),
];

// No DOM here: `useState` is shimmed so the real dialog re-renders on each change, the element tree is expanded by hand and handlers are called.
const h = vi.hoisted(() => ({ slots: [] as unknown[], idx: 0, rerender: () => undefined as void, dialog: null as null | { onClose(): void; dirty?: boolean } }));
vi.mock('react', async (orig) => ({
  ...(await orig<typeof import('react')>()),
  useState: (init: unknown) => {
    const i = h.idx++;
    if (!(i in h.slots)) h.slots[i] = typeof init === 'function' ? (init as () => unknown)() : init;
    return [h.slots[i], (v: unknown) => { h.slots[i] = typeof v === 'function' ? (v as (x: unknown) => unknown)(h.slots[i]) : v; h.rerender(); }];
  },
}));
vi.mock('../sheets/Dialog', () => ({ Dialog: (p: { children: ReactNode; onClose(): void; dirty?: boolean }) => { h.dialog = p; return p.children; } }));

type El = ReactElement<Record<string, unknown>>;
function hosts(node: ReactNode, out: El[] = []): El[] {
  if (Array.isArray(node)) node.forEach((n) => hosts(n, out));
  else if (isValidElement(node)) {
    const el = node as El;
    if (typeof el.type === 'function') hosts((el.type as (x: unknown) => ReactNode)(el.props), out);
    else {
      out.push(el);
      hosts(el.props['children'] as ReactNode, out);
    }
  }
  return out;
}
let tree: El[] = [];
let created: Array<Record<string, unknown>> = [];
function mount(props: Partial<React.ComponentProps<typeof NewFilmDialog>> = {}): void {
  h.slots = [];
  h.rerender = () => {
    h.idx = 0;
    tree = hosts(NewFilmDialog({ videoModels: [], profiles: PROFILES, onClose: () => undefined, onCreate: (v) => created.push(v as never), ...props }) as ReactNode);
  };
  h.rerender();
}
const by = (pred: (p: Record<string, unknown>) => boolean): El => tree.find((e) => pred(e.props))!;
const type = (id: string): void => (by((p) => p['data-video-type'] === id).props['onClick'] as () => void)();
const change = (label: string, e: unknown): void => (by((p) => p['aria-label'] === label || p['id'] === label).props['onChange'] as (e: unknown) => void)(e);
const chip = (ratio: string): El => by((p) => p['aria-pressed'] !== undefined && (p as { children?: unknown })['children'] === ratio);

describe('NewFilmDialog flows (V3-T07)', () => {
  beforeEach(() => {
    created = [];
  });
  it('Music video shows trackLengthSec and 210 in Length, Custom is preselected', () => {
    mount();
    expect(by((p) => p['data-video-type'] === 'custom').props['aria-pressed']).toBe(true);
    type('music_video');
    expect(by((p) => p['id'] === 'pref-trackLengthSec')).toBeDefined();
    expect(by((p) => p['id'] === 'pref-lengthSec').props['value']).toBe('210');
  });
  it('editing Length then switching to Short video keeps it, the ratio becomes 9:16, and Create sends only touched fields', () => {
    mount();
    type('music_video');
    change('pref-lengthSec', { target: { value: '45' } });
    type('short_video');
    expect(by((p) => p['id'] === 'pref-lengthSec').props['value']).toBe('45');
    (by((p) => p['aria-expanded'] === false).props['onClick'] as () => void)();
    expect(chip('9:16').props['aria-pressed']).toBe(true);
    change('new-film-name', { target: { value: 'N' } });
    (by((p) => p['data-type'] === 'drama').props['onClick'] as () => void)();
    (by((p) => p['data-style'] === 'noir').props['onClick'] as () => void)();
    const submit = by((p) => p['data-testid'] === 'new-film-dialog').props['onSubmit'] as (e: unknown) => void;
    submit({ preventDefault: () => undefined });
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ videoType: 'short_video', preferences: { lengthSec: 45 }, custom: [] });
    expect(Object.keys(created[0]!['preferences'] as object)).toEqual(['lengthSec']);
    expect((created[0]!['brief'] as { aspectRatio: string }).aspectRatio).toBe('9:16');
  });
  it('a custom row is sent in custom', () => {
    mount();
    (by((p) => p['children'] === 'Add field').props['onClick'] as () => void)();
    change('Field name', { target: { value: 'Mood' } });
    change('Value', { target: { value: 'calm' } });
    change('new-film-name', { target: { value: 'N' } });
    (by((p) => p['data-type'] === 'drama').props['onClick'] as () => void)();
    (by((p) => p['data-style'] === 'noir').props['onClick'] as () => void)();
    (by((p) => p['data-testid'] === 'new-film-dialog').props['onSubmit'] as (e: unknown) => void)({ preventDefault: () => undefined });
    expect(created[0]).toMatchObject({ videoType: 'custom', preferences: {}, custom: [{ key: 'mood', label: 'Mood', value: 'calm' }] });
  });
  it('edit mode renders no Video type grid or director section', () => {
    mount({ edit: { brief: null } });
    expect(tree.some((e) => e.props['data-video-type'] !== undefined || e.props['data-section'] === 'director-needs')).toBe(false);
  });
  it('closes through the Dialog (Escape and backdrop live there) and is never marked dirty', () => {
    const onClose = vi.fn();
    mount({ onClose });
    h.dialog!.onClose();
    expect(onClose).toHaveBeenCalledOnce();
    expect(h.dialog!.dirty).toBeUndefined();
  });
});

describe('NewFilmDialog', () => {
  it('lists every DL-97 type and style id', () => {
    expect(TYPE_OPTIONS.map((t) => t.id)).toEqual([...FILM_TYPES]);
    expect(STYLE_OPTIONS.map((s) => s.id)).toEqual([...VISUAL_STYLES]);
  });
  it('renders the seven video type tiles from the profiles, Custom pressed', () => {
    const h = renderToStaticMarkup(<VideoTypeGrid profiles={PROFILES} value="custom" onChange={() => undefined} />);
    for (const id of VIDEO_TYPES) expect(h).toContain(`data-video-type="${id}"`);
    expect(h.match(/data-video-type=/g)).toHaveLength(7);
    expect(h).toMatch(/aria-pressed="true"[^>]*data-video-type="custom"/);
  });
  it('Music video shows trackLengthSec and 210 in Length', () => {
    const f = fieldsFor(PROFILES[4]!);
    expect(f.map((i) => i.key)).toContain('trackLengthSec');
    expect(fieldValue(f.find((i) => i.key === 'lengthSec')!, {})).toBe(210);
  });
  it('an edited Length survives a type switch, untouched ratio follows the profile, and only touched fields are sent', () => {
    const touched = { lengthSec: 45 };
    const short = PROFILES[0]!;
    const f = fieldsFor(short);
    expect(fieldValue(f.find((i) => i.key === 'lengthSec')!, touched)).toBe(45);
    expect(effectiveRatio(short, null)).toBe('9:16');
    expect(effectiveRatio(short, '1:1')).toBe('1:1');
    expect(touchedFields(f, touched)).toEqual({ lengthSec: 45 });
  });
});
