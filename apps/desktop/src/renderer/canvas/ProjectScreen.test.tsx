// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeProject, createKineStore, setPanelCollapsed, openProject, rightPanelFor, select } from '../store';
import CanvasAppView from '../fixtures/CanvasAppView';
import { OutlineAside, ProjectLayout, RightSlot, ViewSwitch, panelKey } from './ProjectScreen';

afterEach(cleanup);

// Project screen layout host (PLAN.final S2-T10; reference/canvas-app-view.html regions).
describe('ProjectScreen layout', () => {
  it('draws the 240 px Outline aside with no Outline/Assets switch (DL-90) and the Pipeline overline', () => {
    const html = renderToStaticMarkup(<OutlineAside />);
    expect(html).toMatch(/^<aside aria-label="Outline" class="[^"]*" style="width:240px;/);
    expect(html).not.toContain('k-seg');
    expect(html).not.toContain('Assets');
    expect(html).toContain('<div class="k-overline" style="padding:var(--spacing-1) var(--spacing-2) 0">Pipeline</div>');
  });

  it('draws the Canvas/List/Editor switch as a View group with the current view checked (PL-43, DL-134)', () => {
    render(<ViewSwitch view="list" onChange={() => undefined} />);
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Canvas', 'List', 'Editor']);
    expect(screen.getByRole('radiogroup', { name: 'View' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Canvas' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByRole('radio', { name: 'List' }).getAttribute('aria-checked')).toBe('true');
  });

  it('pressing the other view reports it; the current view cannot be emptied', () => {
    const onChange = vi.fn();
    render(<ViewSwitch view="canvas" onChange={onChange} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Canvas' }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: 'List' }));
    expect(onChange).toHaveBeenCalledWith('list');
    fireEvent.click(screen.getByRole('radio', { name: 'Editor' }));
    expect(onChange).toHaveBeenCalledWith('editor');
  });

  it('the bare layout and the static fixture carry no switch (the switch belongs to ProjectScreen)', () => {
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

describe('DL-82 collapsible panels', () => {
  it('a collapsed right slot is not rendered', () => {
    expect(renderToStaticMarkup(<ProjectLayout panel="scene" rightCollapsed />)).not.toContain('k-detail');
    expect(renderToStaticMarkup(<ProjectLayout panel="scene" />)).toContain('k-detail');
  });

  it('⌘B / Ctrl+B is the outline, ⌥⌘B / Ctrl+Alt+B the right panel', () => {
    const k = { code: 'KeyB', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false };
    expect(panelKey({ ...k, metaKey: true })).toBe('outline');
    expect(panelKey({ ...k, ctrlKey: true })).toBe('outline');
    expect(panelKey({ ...k, metaKey: true, altKey: true })).toBe('right');
    expect(panelKey({ ...k, ctrlKey: true, altKey: true })).toBe('right');
    expect(panelKey(k)).toBeNull();
    expect(panelKey({ ...k, code: 'KeyC', metaKey: true })).toBeNull();
  });

  it('the flags change without touching the selection; selecting while collapsed keeps it collapsed', () => {
    const store = createKineStore();
    select({ kind: 'node', id: 'n1' }, store);
    setPanelCollapsed('right', true, store);
    select({ kind: 'node', id: 'n2' }, store);
    expect(store.getState().ui.rightPanelCollapsed).toBe(true);
    expect(store.getState().ui.selection).toEqual({ kind: 'node', id: 'n2' });
    setPanelCollapsed('outline', true, store);
    expect(store.getState().ui.outlineCollapsed).toBe(true);
    setPanelCollapsed('right', false, store);
    expect(store.getState().ui.rightPanelCollapsed).toBe(false);
  });
});

describe('escapeTarget script (DL-133)', () => {
  it('closes the Script panel unless a dialog is open', async () => {
    const { escapeTarget } = await import('./ProjectScreen');
    expect(escapeTarget(null, 'script', false)).toBe('script');
    expect(escapeTarget(null, 'script', true)).toBeNull();
  });
});
