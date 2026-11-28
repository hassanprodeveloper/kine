// Sheet node (13 §4 `sheet`, 02 §3): one per subject on the root canvas. Subject fields (missing ones marked), the looks
// with their sheet card, lock state and identity status. `data = { id }` is the node id; the subject, its looks and cards
// are read from the store by id (13 §8). The body renders only behind the unfinished-UI flag (Q-2-58, removed by 2.15).
import { memo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { NodeProps } from '@xyflow/react';
import { Users } from 'lucide-react';
import { getKine } from '../kine';
import { useKine, type KineState } from '../store';
import { CHARACTERS_FLAG, useDevFlag } from '../store/dev-flags';
import { Badge, ICON, Panel } from '../ui';
import { LookList } from '../sheets/LookList';
import { SubjectFieldsForm, type StoredFields, type SubjectPatch } from '../sheets/SubjectFieldsForm';
import { subjectIdForNode } from '../sheets/select';
import styles from './SheetNode.module.css';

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

function SheetBody({ subjectId }: { subjectId: string }) {
  const projectId = useKine((s) => s.ui.projectId);
  const sub = useKine(useShallow(selectSubject(subjectId)));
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
  return (
    <Panel className={styles['node']} data-testid="sheet-node" data-subject-id={subjectId}>
      <div className={styles['head']}>
        <div className={styles['title']}>
          <Users {...ICON} />
          {sub.name}
        </div>
        <Badge>{sub.kind}</Badge>
      </div>
      <SubjectFieldsForm kind={sub.kind} name={sub.name} fields={sub.fields} busy={busy} error={error} onSave={save} />
      <LookList projectId={projectId} subjectId={subjectId} kind={sub.kind} />
    </Panel>
  );
}

const SheetNode = memo(function SheetNode({ data }: NodeProps) {
  const on = useDevFlag(CHARACTERS_FLAG);
  const nodeId = (data as { id: string }).id;
  const subjectId = useKine((s) => subjectIdForNode(s, nodeId));
  if (!on || subjectId === '') return null;
  return <SheetBody subjectId={subjectId} />;
});

export default SheetNode;
