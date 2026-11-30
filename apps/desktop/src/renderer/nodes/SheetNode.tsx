// Sheet node (13 §4 `sheet`, 02 §3): one per subject on the root canvas. Subject fields (missing ones marked), the looks
// with their sheet card, lock state and identity status. `data = { id }` is the node id; the subject, its looks and cards
// are read from the store by id (13 §8). The body renders only behind the unfinished-UI flag (Q-2-58, removed by 2.15).
// Design: `k-node k-node--sheet` (canvas-nodes.md "Sheets", reference/canvas-full-pipeline.html, canvas-node-spec.html):
// header (type glyph, name, type, badge Locked / Generating / Ready / No sheet for the selected look), then the look's image,
// chips and notes. The subject fields form has no design (MIGRATION.md §7); it keeps its old place above the looks, where the
// live canvas's first fit leaves the node's lower part in view. C7: header only below 40% zoom.
import { memo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { type NodeProps } from '@xyflow/react';
import { useLowDetail } from '../canvas/live/lod';
import { getKine } from '../kine';
import { useKine, type KineState } from '../store';
import { CHARACTERS_FLAG, useDevFlag } from '../store/dev-flags';
import type { BadgeSpec } from '../canvas/design/Badge';
import { NodeFrame } from '../canvas/design/NodeFrame';
import type { IconKey } from '../shell/icons';
import { LookList } from '../sheets/LookList';
import { SubjectFieldsForm, type StoredFields, type SubjectPatch } from '../sheets/SubjectFieldsForm';
import { lookIdsKey, sheetStatus, subjectIdForNode, type SheetStatus } from '../sheets/select';

interface SubjectView {
  kind: string;
  name: string;
  fields: StoredFields | undefined;
}

/** Name, kind and the (referentially stable) fields object of one subject: an edit of another subject never changes it. */
const selectSubject = (subjectId: string) => (s: KineState): SubjectView => {
  const sub = s.entities['subjects']?.[subjectId] as { kind?: string; name?: string; fields?: StoredFields } | undefined;
  return { kind: sub?.kind ?? '', name: sub?.name ?? '', fields: sub?.fields };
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

function SheetBody({ subjectId, selected }: { subjectId: string; selected: boolean }) {
  const projectId = useKine((s) => s.ui.projectId);
  const sub = useKine(useShallow(selectSubject(subjectId)));
  const lod = useLowDetail();
  const lookKey = useKine((s) => lookIdsKey(s, subjectId));
  const [picked, setPicked] = useState('');
  const lookIds = lookKey === '' ? [] : lookKey.split(',');
  const shown = lookIds.includes(picked) ? picked : (lookIds[0] ?? '');
  const status = useKine((s) => sheetStatus(s, shown));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (projectId === null) return null;
  const save = async (patch: SubjectPatch): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await getKine().command('subject.update', { subjectId, ...patch }, `project:${projectId}`);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const kind = KIND[sub.kind] ?? { icon: null, sub: sub.kind };
  return (
    <div data-testid="sheet-node" data-subject-id={subjectId}>
      <NodeFrame kind="sheet" ports={{ in: true }} icon={kind.icon} title={sub.name} sub={kind.sub} badge={BADGE[status]} selected={selected} lod={lod}>
        <div className="k-node__body">
          <SubjectFieldsForm kind={sub.kind} name={sub.name} fields={sub.fields} busy={busy} error={error} onSave={save} />
          <LookList projectId={projectId} subjectId={subjectId} kind={sub.kind} selected={shown} onSelect={setPicked} />
        </div>
      </NodeFrame>
    </div>
  );
}

const SheetNode = memo(function SheetNode({ data, selected }: NodeProps) {
  const on = useDevFlag(CHARACTERS_FLAG);
  const nodeId = (data as { id: string }).id;
  const subjectId = useKine((s) => subjectIdForNode(s, nodeId));
  if (!on || subjectId === '') return null;
  return <SheetBody subjectId={subjectId} selected={selected === true} />;
});

export default SheetNode;
