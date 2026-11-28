// Fixture `canvas-full-pipeline`: reference/canvas-full-pipeline.html (3528×1560), every node type wired in order.
// Test inputs: `&zoom=0.3` scales the canvas and switches nodes to level of detail below 40% (C7);
// `&selected=<node id>` selects a node and marks the edges leaving it active (C3).
import { Edge, EdgeLayer } from '../canvas/design/Edge';
import { EditorNodeView } from '../canvas/design/EditorNodeView';
import { FilmNodeView } from '../canvas/design/FilmNodeView';
import { IdeaNode } from '../canvas/design/IdeaNode';
import { ScenesNodeView } from '../canvas/design/ScenesNodeView';
import { ScriptNodeView } from '../canvas/design/ScriptNodeView';
import { SheetNodeView } from '../canvas/design/SheetNodeView';
import { ShotsNodeView } from '../canvas/design/ShotsNodeView';
import { StageLabel } from '../canvas/design/StageLabel';
import { EDGES, FILM, GHOSTS, IDEA, POS, SCENES, SCRIPT, SHEETS, SHOTS, STAGES, type NodeId } from './canvas-data';

/** Level of detail below 40% zoom (canvas-nodes.md, C7). */
export const LOD_ZOOM = 0.4;

/** Overflow note, k-ghost ("+ 12 more sheets"). */
function Ghost({ index }: { index: number }) {
  const g = GHOSTS[index];
  if (g === undefined) return null;
  return (
    <div className="k-ghost" style={{ position: 'absolute', left: g.x, top: g.y, width: g.width }}>
      {g.label}
    </div>
  );
}

/** Every node, edge and stage label of the pipeline at 100% canvas coordinates (shared with canvas-app-view). */
export function PipelineNodes({ selected, lod }: { selected: NodeId | null; lod: boolean }) {
  const view = (id: NodeId) => ({ id, position: POS[id], selected: id === selected, lod });
  return (
    <>
      <EdgeLayer width={3600} height={1500}>
        {EDGES.map((e) => (
          <Edge key={e.id} id={e.id} from={e.from} to={e.to} active={e.active === true || e.source === selected} dashed={e.dashed === true} />
        ))}
      </EdgeLayer>
      <IdeaNode {...view('idea')} {...IDEA} />
      <ScriptNodeView {...view('script')} {...SCRIPT} />
      {SHEETS.map(({ key, ...s }) => (
        <SheetNodeView key={key} {...view(key)} {...s} />
      ))}
      <Ghost index={0} />
      <ScenesNodeView {...view('scenes')} {...SCENES} />
      {SHOTS.map(({ key, ...s }) => (
        <ShotsNodeView key={key} {...view(key)} {...s} />
      ))}
      <Ghost index={1} />
      <FilmNodeView {...view('film')} {...FILM} />
      <EditorNodeView {...view('editor')} />
      {STAGES.map((s) => (
        <StageLabel key={s.label} x={s.x} y={s.y}>
          {s.label}
        </StageLabel>
      ))}
    </>
  );
}

export default function CanvasFullPipeline() {
  const params = new URLSearchParams(window.location.search);
  const zoomParam = Number(params.get('zoom') ?? '1');
  const zoom = Number.isFinite(zoomParam) && zoomParam > 0 ? zoomParam : 1;
  const lod = zoom < LOD_ZOOM;
  const selected = params.get('selected') as NodeId | null;
  return (
    <div
      data-theme="dark"
      style={{ width: 3528, height: 1560, background: 'var(--bg)', color: 'var(--text)', fontFamily: 'var(--font-sans)', overflow: 'hidden', position: 'relative' }}
    >
      <div className="k-canvas" style={{ position: 'absolute', inset: 0 }}>
        <div
          data-viewport=""
          style={{ position: 'absolute', left: 60, top: 80, ...(zoom === 1 ? {} : { transform: `scale(${zoom})`, transformOrigin: '0 0' }) }}
        >
          <PipelineNodes selected={selected} lod={lod} />
        </div>
      </div>
    </div>
  );
}
