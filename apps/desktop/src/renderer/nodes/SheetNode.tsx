// Sheet node (13 §4 `sheet`, 02 §3): one per subject on the root canvas. Subject fields (missing ones marked), the looks
// with their sheet card, lock state and identity status. `data = { id }` is the node id; the subject, its looks and cards
// are read from the store by id (13 §8). The dev flag is gone (S2-T17).
// Design: `k-node k-node--sheet` (canvas-nodes.md "Sheets", reference/canvas-full-pipeline.html, canvas-node-spec.html):
// header (type glyph, name, type, badge Locked / Generating / Ready / No sheet for the selected look), then the look's image,
// chips and notes. The subject fields form has no design and is not mounted here (U-fields); `SubjectFieldsForm` stays in
// the repo. C7: header only below 40% zoom.
import { memo, useState } from 'react';
import { type NodeProps } from '@xyflow/react';
import { useLowDetail } from '../canvas/live/lod';
import { useKine, type KineState } from '../store';
import type { BadgeSpec } from '../canvas/design/Badge';
import { NodeFrame } from '../canvas/design/NodeFrame';
import type { IconKey } from '../shell/icons';
import { getKine } from '../kine';
import { stateBadge, stateFrame } from './script/stateBadge';
import { LookList } from '../sheets/LookList';
import { lookIdsKey, scenesUsingSubject, sheetStatus, subjectIdForNode, type SheetStatus } from '../sheets/select';

/** Name and kind of one subject; primitives only, so another subject's edit never re-renders this node. */
const useSubject = (subjectId: string): { kind: string; name: string } => {
  const kind = useKine((s: KineState) => ((s.entities['subjects']?.[subjectId] as { kind?: string } | undefined)?.kind ?? ''));
  const name = useKine((s: KineState) => ((s.entities['subjects']?.[subjectId] as { name?: string } | undefined)?.name ?? ''));
  return { kind, name };
};

// Header glyph and type per kind: character = user; location (map-pin) and prop (package) have no SCREEN-MAP key.
const KIND: Record<string, { icon: IconKey | null; sub: string }> = {
  character: { icon: 'user', sub: 'Character' },
  location: { icon: null, sub: 'Location' },
  prop: { icon: null, sub: 'Prop' },
};

// The four sheet badges (reference/canvas-full-pipeline.html, canvas-node-spec.html).
const BADGE: Record<SheetStatus, BadgeSpec> = {
  locked: { tone: 'success', icon: 'lock', label: 'Locked' },
  generating: { tone: 'brand', icon: 'loader', label: 'Generating' },
  ready: { tone: 'success', icon: 'check', label: 'Ready' },
  none: { tone: 'neutral', icon: 'loader', label: 'No sheet' },
};

function SheetBody({ nodeId, subjectId, selected }: { nodeId: string; subjectId: string; selected: boolean }) {
  const nodeState = useKine((s) => (s.entities['nodes']?.[nodeId] as { state?: string } | undefined)?.state);
  const frame = stateFrame(nodeState);
  const projectId = useKine((s) => s.ui.projectId);
  const sub = useSubject(subjectId);
  const lod = useLowDetail();
  const lookKey = useKine((s) => lookIdsKey(s, subjectId));
  const [picked, setPicked] = useState('');
  const lookIds = lookKey === '' ? [] : lookKey.split(',');
  const shown = lookIds.includes(picked) ? picked : (lookIds[0] ?? '');
  const status = useKine((s) => sheetStatus(s, shown));
  const used = useKine((s) => scenesUsingSubject(s, subjectId));
  if (projectId === null) return null;
  const kind = KIND[sub.kind] ?? { icon: null, sub: sub.kind };
  return (
    <div data-testid="sheet-node" data-subject-id={subjectId}>
      <NodeFrame kind="sheet" ports={{ in: true }} icon={kind.icon} title={sub.name} sub={kind.sub} badge={frame === undefined ? BADGE[status] : stateBadge(nodeState)} {...(frame === undefined ? {} : { frame })} selected={selected} lod={lod}>
        <div className="k-node__body">
          <LookList projectId={projectId} subjectId={subjectId} kind={sub.kind} selected={shown} onSelect={setPicked} />
          {used > 0 ? (
            <div className="k-node__line" data-testid="used-in">
              {`Used in ${used} ${used === 1 ? 'scene' : 'scenes'}`}
            </div>
          ) : null}
        </div>
        {frame !== undefined ? (
          <div className="k-node__foot">
            <span className="k-spacer" />
            <button
              className="k-btn k-btn--primary k-btn--sm"
              type="button"
              onClick={() => void getKine().command('node.retry', { id: nodeId }, `project:${projectId ?? ''}`)}
            >
              Retry
            </button>
          </div>
        ) : null}
      </NodeFrame>
    </div>
  );
}

const SheetNode = memo(function SheetNode({ data, selected }: NodeProps) {
  const nodeId = (data as { id: string }).id;
  const subjectId = useKine((s) => subjectIdForNode(s, nodeId));
  if (subjectId === '') return null;
  return <SheetBody nodeId={nodeId} subjectId={subjectId} selected={selected === true} />;
});

export default SheetNode;
