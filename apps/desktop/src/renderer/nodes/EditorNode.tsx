// Video editor node (W7, canvas-nodes.md; live since DL-134): the film's clip and scene counts from the Film data and an
// "Open editor" button that switches the project screen to the Editor view. `data = { id }` only (13 §8).
import { memo, useMemo } from 'react';
import type { Node, NodeProps } from '@xyflow/react';
import { setView, useKine } from '../store';
import { useLowDetail } from '../canvas/live/lod';
import { EditorNodeView } from '../canvas/design/EditorNodeView';
import { filmKey } from './FilmNode';

type EditorFlowNode = Node<{ id: string }>;

/** Clip and scene counts from the Film node's data key, and the sub line. Pure. */
export function editorSummary(key: string): { clips: number; scenes: number; sub: string } {
  const d = JSON.parse(key) as { rows: { clips: unknown[] }[]; rest: unknown[] };
  const clips = d.rows.reduce((n, r) => n + r.clips.length, 0);
  const scenes = d.rows.length + d.rest.length;
  return { clips, scenes, sub: `${clips} ${clips === 1 ? 'clip' : 'clips'} · ${scenes} ${scenes === 1 ? 'scene' : 'scenes'}` };
}

export default memo(function EditorNode({ data, selected }: NodeProps<EditorFlowNode>) {
  const lod = useLowDetail();
  const key = useKine((s) => filmKey(s));
  const sum = useMemo(() => editorSummary(key), [key]);
  return (
    <div data-testid="editor-node" data-node-id={data.id}>
      <EditorNodeView selected={selected === true} lod={lod} sub={sum.sub} canOpen={sum.clips > 0} onOpen={() => setView('editor')} />
    </div>
  );
});
