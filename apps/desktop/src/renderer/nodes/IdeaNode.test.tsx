// Idea node (V14-T05): Expand and Write are buttons with skill pickers; nothing runs on mount; the idea row feeds the card.
import { renderToStaticMarkup } from 'react-dom/server';
import { ReactFlowProvider } from '@xyflow/react';
import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ commands: [] as string[] }));
vi.mock('../kine', () => ({
  getKine: () => ({
    command: (type: string) => (h.commands.push(type), Promise.resolve({})),
    query: (type: string) => (h.commands.push(type), Promise.resolve(type === 'skill.list' ? [] : { names: [] })),
  }),
}));

import IdeaNode, { IdeaControlsView, ideaContent } from './IdeaNode';
import { applyFrame, createKineStore, kineStore } from '../store';

const noop = () => undefined;
const props = { premise: 'A baker and a flood', genre: '', tone: '', length: '', audience: '', busy: false, error: null, expandPicker: <i>EP</i>, writePicker: <i>WP</i>, onField: noop, onSave: noop, onExpand: noop, onWrite: noop, onSkip: noop };

describe('IdeaControlsView', () => {
  it('Expand idea, Write script, Skip to script are buttons, each action with its picker', () => {
    const out = renderToStaticMarkup(<IdeaControlsView {...props} />);
    for (const label of ['Expand idea', 'Write script', 'Skip to script', 'Save premise']) expect(out).toMatch(new RegExp(`<button[^>]*>[^<]*${label}`));
    expect(out).toContain('<i>EP</i>');
    expect(out).toContain('<i>WP</i>');
  });
  it('Expand and Write are disabled without a premise', () => {
    const out = renderToStaticMarkup(<IdeaControlsView {...props} premise="  " />);
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*>[^<]*Expand idea/);
    expect(out).toMatch(/<button[^>]*disabled=""[^>]*>[^<]*Write script/);
  });
});

describe('IdeaNode', () => {
  it('renders from the idea row and runs nothing on mount', () => {
    h.commands.length = 0;
    kineStore.setState((s) => ({ entities: { ...s.entities, ideas: { n1: { id: 'i1', node_id: 'n1', premise: 'P', genre: 'drama', tone: null, target_length_min: 5, audience: null, logline: 'A baker fights a flood.', acts_json: '[{"name":"a","summary":"b"},{"name":"c","summary":"d"}]' } } }, ui: { ...s.ui, projectId: 'p1' } }));
    Object.assign(kineStore.getInitialState(), kineStore.getState());
    const nodeProps = { data: { id: 'n1' }, selected: false } as unknown as React.ComponentProps<typeof IdeaNode>;
    const out = renderToStaticMarkup(
      <ReactFlowProvider>
        <IdeaNode {...nodeProps} />
      </ReactFlowProvider>,
    );
    expect(out).toContain('A baker fights a flood.');
    expect(out).toContain('2 acts');
    expect(out).toContain('5 min');
    expect(out).toContain('Expand idea');
    expect(h.commands).toEqual([]);
  });
  it('ideaContent reads the fixture shape too', () => {
    expect(ideaContent({ logline: 'L', structure: '3 acts', chips: ['x'] })).toEqual({ logline: 'L', structure: '3 acts', chips: ['x'] });
    expect(ideaContent(undefined)).toEqual({ logline: '', structure: '', chips: [] });
  });
  it('idea.upserted fills the slice by node id', () => {
    const store = createKineStore();
    applyFrame(store, { stream: 'project:p1', seq: 1, events: [{ type: 'idea.upserted', entityId: 'i1', data: { node_id: 'n1', logline: 'L' } }] } as never);
    expect(store.getState().entities['ideas']).toEqual({ n1: { node_id: 'n1', logline: 'L', id: 'i1' } });
  });
});
