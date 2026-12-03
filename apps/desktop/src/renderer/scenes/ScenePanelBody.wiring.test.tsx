// The wiring of ScenePanelBody (S2-T14): the panel's Approve opens the confirmation dialog (R3), and its Generate videos sends
// one `scene.generateVideos` or, once the scene has a Shots node, focuses that node and sends nothing (W20, C5, R5). The design
// panel is replaced by a probe so the test presses the props `ScenePanelBody` hands it (no DOM library is installed).
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SceneDetailResult } from '@kine/schema';

const h = vi.hoisted(() => ({
  panel: { current: null as null | { onApprove(): void; onGenerateVideos(): void } },
  command: vi.fn(() => Promise.resolve({ shotsNodeId: 'n9', created: true })),
  focus: vi.fn(),
}));

vi.mock('../kine', () => ({ getKine: () => ({ command: h.command, query: vi.fn() }) }));
vi.mock('../canvas/live/focus', () => ({ focusNode: h.focus }));
vi.mock('./design/ScenePanel', () => ({
  ScenePanel: (p: { onApprove(): void; onGenerateVideos(): void }) => {
    h.panel.current = p;
    return <aside data-probe="panel" />;
  },
}));

vi.mock('./design/ApproveSceneDialog', () => ({
  // The real dialog is a portal into document.body; the probe shows that it is mounted for this heading.
  ApproveSceneDialog: (p: { heading: string }) => <div data-probe="dialog">{`Approve ${p.heading}?`}</div>,
}));

import { kineStore } from '../store';
import { ScenePanelBody } from './ScenePanelLive';

const detail = { id: 's5', number: 5, name: 'EXT. OPEN WATER - NIGHT', approved: true, characters: [], props: [], location: null, text: null, filmLook: { overridden: false } } as unknown as SceneDetailResult;

// Server rendering reads zustand's initial state, so a seed goes to both (as ScenesNode.live.test.tsx does).
function seed(patch: (s: ReturnType<typeof kineStore.getState>) => Partial<ReturnType<typeof kineStore.getState>>): void {
  kineStore.setState(patch);
  Object.assign(kineStore.getInitialState(), patch(kineStore.getInitialState()));
}
const render = (): string => renderToStaticMarkup(<ScenePanelBody detail={detail} projectId="p1" />);

beforeEach(() => {
  h.panel.current = null;
  h.command.mockClear();
  h.focus.mockClear();
  seed((s) => ({ ui: { ...s.ui, projectId: 'p1', approveSceneId: null }, entities: { ...s.entities, scenes: { s5: { order_key: 'A' } } } }));
});

describe('ScenePanelBody wiring', () => {
  it('the panel Approve button opens the confirmation dialog and sends nothing (R3)', () => {
    expect(render()).not.toContain('Approve S05');
    h.panel.current!.onApprove();
    expect(kineStore.getState().ui.approveSceneId).toBe('s5');
    seed((s) => ({ ui: { ...s.ui, approveSceneId: 's5' } }));
    expect(render()).toContain('Approve S05 · EXT. OPEN WATER - NIGHT?');
    expect(h.command).not.toHaveBeenCalled();
  });

  it('Generate videos on a scene without a Shots node sends one scene.generateVideos and focuses nothing (R5)', async () => {
    render();
    h.panel.current!.onGenerateVideos();
    await Promise.resolve();
    expect(h.command).toHaveBeenCalledTimes(1);
    expect(h.command).toHaveBeenCalledWith('scene.generateVideos', { sceneId: 's5' }, 'project:p1');
    expect(h.focus).not.toHaveBeenCalled();
  });

  it('a second press with the Shots node present focuses it and sends nothing (C5)', () => {
    seed((s) => ({ entities: { ...s.entities, scenes: { s5: { order_key: 'A', shots_node_id: 'n9' } } } }));
    render();
    h.panel.current!.onGenerateVideos();
    expect(h.focus).toHaveBeenCalledWith('n9');
    expect(h.command).not.toHaveBeenCalled();
  });
});
