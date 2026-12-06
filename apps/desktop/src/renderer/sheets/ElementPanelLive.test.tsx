// Element side panel (DL-71). No DOM library is installed: tabs render to static markup (`initialTab`), presses are the exported
// handlers and store calls the buttons are wired to.
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerNodeFocuser } from '../canvas/live/focus';
import { escapeTarget, RightSlot } from '../canvas/ProjectScreen';
import { kineStore, select } from '../store';
import { ElementPanel, ElementPanelLive, openSceneFromElement, RemoveLookDialogView, scenesOfSubject, sheetsTabLabel } from './ElementPanelLive';

vi.mock('../kine', () => ({ getKine: () => ({ command: () => Promise.resolve({}), query: () => Promise.resolve({}) }) }));

const ent = {
  subjects: {
    c1: { kind: 'character', name: 'Ali', slug: 'ali', node_id: 'el', fields: {} },
    c2: { kind: 'character', name: 'Mara', slug: 'mara', node_id: 'el', fields: {} },
    l1: { kind: 'location', name: 'Ferry deck', slug: 'ferry-deck', node_id: 'el', fields: {} },
  },
  scenes: {
    s1: { order_key: 'a0', slugline: 'INT. HALL', location_subject_id: null },
    s2: { order_key: 'a1', slugline: 'EXT. DECK', location_subject_id: 'l1' },
    s3: { order_key: 'a2', slugline: 'INT. CABIN', location_subject_id: null },
  },
  sceneSubjects: { 's3:c1': { sceneId: 's3', subjectId: 'c1' }, 's1:c1': { sceneId: 's1', subjectId: 'c1' } },
  nodes: { sn: { type: 'scenes' } },
  looks: { k1: { subject_id: 'c1', name: 'Jacket' }, k2: { subject_id: 'l1', name: 'Dawn' } }, cards: {}, takes: {}, identities: {},
};

// Server rendering reads zustand's initial state (React's getServerSnapshot), so the seed goes to both.
const seed = (patch: (s: ReturnType<typeof kineStore.getState>) => Partial<ReturnType<typeof kineStore.getState>>): void => {
  kineStore.setState(patch);
  Object.assign(kineStore.getInitialState(), patch(kineStore.getInitialState()));
};

beforeEach(() => seed((s) => ({ entities: { ...s.entities, ...ent }, ui: { ...s.ui, projectId: 'p1', selection: null, rightPanel: null, elementSubjectId: null } })));
afterEach(() => select(null));

const panel = (subjectId: string, initialTab?: 'looks' | 'details' | 'scenes'): string =>
  renderToStaticMarkup(<ElementPanel projectId="p1" subjectId={subjectId} {...(initialTab !== undefined ? { initialTab } : {})} />);

describe('ElementPanel (DL-71)', () => {
  it('a card press opens the right slot on the element panel with that subject; another card switches it', () => {
    select({ kind: 'element', id: 'c1' });
    expect(kineStore.getState().ui).toMatchObject({ rightPanel: 'element', elementSubjectId: 'c1' });
    select({ kind: 'element', id: 'c2' });
    expect(kineStore.getState().ui).toMatchObject({ rightPanel: 'element', elementSubjectId: 'c2' });
    seed((s) => ({ ui: { ...s.ui, selection: { kind: 'element', id: 'c2' }, rightPanel: 'element', elementSubjectId: 'c2' } }));
    const html = renderToStaticMarkup(<RightSlot panel="element" />);
    expect(html).toContain('class="k-detail"');
    expect(html).toContain('>Mara<');
  });

  it('opens on the sheets tab: head with the name and a close button, the three tabs, one section per variant, Add variant', () => {
    const html = panel('c1');
    expect(html).toContain('class="k-inspector__title" data-panel="title">Ali<');
    expect(html).toContain('aria-label="Close"');
    expect(html).toContain('aria-label="Element tabs"');
    expect(html).toMatch(/aria-selected="true"[^>]*>Character sheets</);
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(html).not.toContain('>Looks<');
    expect(html).toContain('>Details<');
    expect(html).toContain('>Scenes<');
    expect(html).toContain('data-testid="element-looks"');
    expect(html).toContain('data-testid="variant-section"');
    expect(html).toContain('>Jacket<');
    expect(html).toContain('No sheet yet');
    expect(html).toContain('Add variant');
    expect(html).not.toContain('k-mini');
    expect(panel('l1')).toMatch(/aria-selected="true"[^>]*>Sheets</);
    expect(sheetsTabLabel('prop')).toBe('Sheets');
  });

  it('Details shows the design card: six fields for a character, four for a location (V4-T07)', () => {
    const count = (html: string): number => (html.match(/<div class="k-section" data-testid="design-card">/g) ?? []).length;
    const c = panel('c1', 'details');
    expect(count(c)).toBe(1);
    for (const l of ['Face', 'Hair', 'Build', 'Costume', 'Palette', 'Marks']) expect(c).toContain(`>${l}<`);
    expect(c).not.toContain('>Shape<');
    const loc = panel('l1', 'details');
    for (const l of ['Layout', 'Era', 'Palette', 'Marks']) expect(loc).toContain(`>${l}<`);
    expect(loc).not.toContain('>Face<');
  });

  it('Details shows the subject fields form with the subject name', () => {
    const html = panel('c1', 'details');
    expect(html).toContain('data-testid="subject-fields"');
    expect(html).toContain('value="Ali"');
    expect(html).toContain('Save fields');
    expect(html).not.toContain('data-testid="element-looks"');
  });

  it('Scenes lists a character through sceneSubjects and a location through the scene, in scene order', () => {
    expect(scenesOfSubject(kineStore.getState(), 'c1').map((u) => [u.no, u.title])).toEqual([['S01', 'INT. HALL'], ['S03', 'INT. CABIN']]);
    expect(scenesOfSubject(kineStore.getState(), 'l1').map((u) => u.id)).toEqual(['s2']);
    const html = panel('c1', 'scenes');
    expect(html).toContain('aria-label="Scenes"');
    expect(html.match(/data-scene="/g)).toHaveLength(2);
    expect(html.indexOf('INT. HALL')).toBeLessThan(html.indexOf('INT. CABIN'));
    expect(panel('l1', 'scenes')).toContain('EXT. DECK');
  });

  it('Scenes says so when no scene uses the subject', () => {
    expect(panel('c2', 'scenes')).toContain('Not used in any scene yet');
  });

  it('a row press selects the scene (opens the scene panel) and pans to the Scenes node', () => {
    const pan = vi.fn();
    const off = registerNodeFocuser(pan);
    select({ kind: 'element', id: 'c1' });
    openSceneFromElement('s3');
    expect(kineStore.getState().ui).toMatchObject({ selection: { kind: 'scene', id: 's3' }, rightPanel: 'scene', elementSubjectId: null });
    expect(pan).toHaveBeenCalledWith('sn');
    off();
  });

  it('the close button (select(null)) closes it; the inspector or scene panel replaces it', () => {
    select({ kind: 'element', id: 'c1' });
    select(null);
    expect(kineStore.getState().ui).toMatchObject({ selection: null, rightPanel: null, elementSubjectId: null });
    select({ kind: 'element', id: 'c1' });
    select({ kind: 'scene', id: 's1' });
    expect(kineStore.getState().ui.rightPanel).toBe('scene');
    select({ kind: 'node', id: 'sn' });
    expect(kineStore.getState().ui.rightPanel).toBe('inspector');
  });

  it('Esc closes the overlay first, else the Element panel; a dialog keeps its own Esc', () => {
    expect(escapeTarget('t1', 'element', false)).toBe('overlay');
    expect(escapeTarget(null, 'element', false)).toBe('element');
    expect(escapeTarget(null, 'element', true)).toBeNull();
    expect(escapeTarget(null, 'scene', false)).toBeNull();
  });

  it('renders an empty frame without a subject', () => {
    expect(renderToStaticMarkup(<ElementPanelLive />)).toBe('<aside class="k-detail" aria-label="Element details"></aside>');
  });
});

describe('Variant sections (DL-84)', () => {
  it('one section per look in creation order, each with its actions; Remove is on every section (no default look)', () => {
    seed((s) => ({ entities: { ...s.entities, looks: { a1: { subject_id: 'c1', name: 'Variant 1', slug: 'variant-1' }, a2: { subject_id: 'c1', name: 'Variant 2', slug: 'variant-2' } } } }));
    const html = panel('c1');
    expect(html.match(/data-testid="variant-section"/g)).toHaveLength(2);
    expect(html.indexOf('>Variant 1<')).toBeLessThan(html.indexOf('>Variant 2<'));
    expect(html.match(/>Remove</g)).toHaveLength(2);
    expect(html.match(/Generate with AI/g)).toHaveLength(2);
    expect(html.match(/>Upload</g)).toHaveLength(2);
  });

  it('the remove confirm names the variant and offers Cancel and Remove', () => {
    const html = renderToStaticMarkup(<RemoveLookDialogView name="Variant 2" busy={false} onCancel={() => undefined} onRemove={() => undefined} />);
    expect(html).toContain('Remove Variant 2? Its sheet images stay in the film folder.');
    expect(html).toContain('Cancel');
    expect(html).toContain('>Remove<');
  });
});
