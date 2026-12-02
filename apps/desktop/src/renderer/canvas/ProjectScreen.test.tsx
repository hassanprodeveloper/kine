import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { closeProject, createKineStore, openProject, rightPanelFor, select } from '../store';
import CanvasAppView from '../fixtures/CanvasAppView';
import { OutlineAside, ProjectLayout, RightSlot } from './ProjectScreen';

// Project screen layout host (PLAN.final S2-T10; reference/canvas-app-view.html regions).
describe('ProjectScreen layout', () => {
  it('draws the 240 px Outline aside with the Outline/Assets switch and the Pipeline overline', () => {
    const html = renderToStaticMarkup(<OutlineAside />);
    expect(html).toMatch(/^<aside aria-label="Outline" style="width:240px;/);
    expect(html).toContain('<div class="k-seg" role="group" style="display:flex">');
    expect(html).toContain('class="k-seg__item k-seg__item--on" aria-pressed="true" style="flex:1">Outline</button>');
    expect(html).toContain('class="k-seg__item" aria-pressed="false" style="flex:1">Assets</button>');
    expect(html).toContain('<div class="k-overline" style="padding:4px 8px 0">Pipeline</div>');
  });

  it('draws no Canvas/List switch over the canvas or in the fixture (DL-73)', () => {
    vi.stubGlobal('window', { innerWidth: 1440, addEventListener: () => undefined, removeEventListener: () => undefined });
    const htmls = [renderToStaticMarkup(<ProjectLayout panel={null} />), renderToStaticMarkup(<CanvasAppView />)];
    vi.unstubAllGlobals();
    for (const html of htmls) {
      expect(html).not.toContain('>List<');
      expect(html).not.toContain('>Canvas<');
    }
  });

  it('the right slot is the inspector frame, the 420 px scene panel frame, or nothing', () => {
    expect(renderToStaticMarkup(<RightSlot panel="inspector" />)).toBe('<aside class="k-inspector" style="flex:none" aria-label="Inspector"></aside>');
    expect(renderToStaticMarkup(<RightSlot panel="scene" />)).toBe('<aside class="k-detail" aria-label="Scene details"></aside>');
    expect(renderToStaticMarkup(<RightSlot panel={null} />)).toBe('');
  });

  it('lays out the canvas, then the right slot', () => {
    const html = renderToStaticMarkup(
      <ProjectLayout panel="scene">
        <div data-testid="canvas" />
      </ProjectLayout>,
    );
    expect(html.indexOf('data-testid="canvas"')).toBeLessThan(html.indexOf('k-detail'));
    expect(renderToStaticMarkup(<ProjectLayout panel={null} />)).not.toMatch(/k-inspector|k-detail/);
  });
});

describe('ui.selection and ui.rightPanel', () => {
  it('a scene opens the scene panel; a node or card opens the inspector; nothing closes the slot', () => {
    expect(rightPanelFor({ kind: 'scene', id: 's1' })).toBe('scene');
    expect(rightPanelFor({ kind: 'node', id: 'n1' })).toBe('inspector');
    expect(rightPanelFor({ kind: 'card', id: 'c1' })).toBe('inspector');
    expect(rightPanelFor(null)).toBeNull();
  });

  it('select sets the selection and the right slot together', () => {
    const store = createKineStore();
    expect(store.getState().ui).toMatchObject({ selection: null, rightPanel: null });
    select({ kind: 'scene', id: 's1' }, store);
    expect(store.getState().ui).toMatchObject({ selection: { kind: 'scene', id: 's1' }, rightPanel: 'scene' });
    select({ kind: 'card', id: 'c1' }, store);
    expect(store.getState().ui).toMatchObject({ selection: { kind: 'card', id: 'c1' }, rightPanel: 'inspector' });
    select(null, store);
    expect(store.getState().ui).toMatchObject({ selection: null, rightPanel: null });
  });

  it('opening or closing a project clears the selection', () => {
    const store = createKineStore();
    select({ kind: 'node', id: 'n1' }, store);
    openProject('p1', store);
    expect(store.getState().ui).toMatchObject({ projectId: 'p1', selection: null, rightPanel: null });
    select({ kind: 'node', id: 'n1' }, store);
    closeProject(store);
    expect(store.getState().ui).toMatchObject({ projectId: null, selection: null, rightPanel: null });
  });
});
