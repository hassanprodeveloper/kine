// Sheet node (13 §4 `sheet`, 02 §3): one per subject on the root canvas. Subject fields (missing ones marked), the looks
// with their sheet card, lock state and identity status. `data = { id }` is the node id; the subject, its looks and cards
// are read from the store by id (13 §8). The body renders only behind the unfinished-UI flag (Q-2-58, removed by 2.15).
import { memo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { NodeProps } from '@xyflow/react';
import { defaultPanelCrops, PanelCropsSchema, type PanelCrops } from '@kine/schema';
import { Crop, Users } from 'lucide-react';
import { getKine } from '../kine';
import { useKine, type KineState } from '../store';
import { CHARACTERS_FLAG, useDevFlag } from '../store/dev-flags';
import { Badge, Button, ICON, Panel } from '../ui';
import { CropEditor } from '../sheets/CropEditor';
import { LookList } from '../sheets/LookList';
import { SubjectFieldsForm, type StoredFields, type SubjectPatch } from '../sheets/SubjectFieldsForm';
import { lookIdsKey, selectLookView, subjectIdForNode } from '../sheets/select';
import { imageUrl } from '../cards/GenerationCard';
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

interface CropSource {
  name: string;
  assetId: string;
  crops: unknown;
}

/** The look's name, the sheet image to crop (locked sheet, else the current take's output) and its stored crops. */
export const selectCropSource = (lookId: string) => (s: KineState): string => {
  const look = s.entities['looks']?.[lookId] as { name?: string; locked_sheet_asset_id?: string | null; panel_crops?: unknown } | undefined;
  const v = selectLookView(s, lookId);
  const take = s.entities['takes']?.[v.currentTakeId] as { status?: string; output_asset_id?: string | null } | undefined;
  const current = take?.status === 'ready' && typeof take.output_asset_id === 'string' ? take.output_asset_id : '';
  const src: CropSource = { name: look?.name ?? '', assetId: v.lockedAssetId !== '' ? v.lockedAssetId : current, crops: look?.panel_crops ?? null };
  return JSON.stringify(src);
};

/** Saved crops, or the default thirds for a look without (or with unreadable) crops (Q-2-29). */
export const cropsInEffect = (stored: unknown): PanelCrops => {
  const r = PanelCropsSchema.safeParse(stored);
  return r.success ? r.data : defaultPanelCrops();
};

/** "Crops" action of one look that has a sheet image; opens the crop editor. Allowed on locked looks (Q-2-29). */
function LookCrops({ projectId, lookId }: { projectId: string; lookId: string }) {
  const raw = useKine(selectCropSource(lookId));
  const [open, setOpen] = useState(false);
  const src = JSON.parse(raw) as CropSource;
  if (src.assetId === '') return null;
  return (
    <>
      <Button className="nodrag" data-testid="crops-open" data-look-id={lookId} onClick={() => setOpen(true)}>
        <Crop {...ICON} /> {`Crops: ${src.name}`}
      </Button>
      {open ? <CropEditor projectId={projectId} lookId={lookId} imageUrl={imageUrl(projectId, src.assetId)} initial={cropsInEffect(src.crops)} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function SheetCrops({ projectId, subjectId }: { projectId: string; subjectId: string }) {
  const key = useKine((s) => lookIdsKey(s, subjectId));
  if (key === '') return null;
  return (
    <div className={styles['crops']}>
      {key.split(',').map((id) => (
        <LookCrops key={id} projectId={projectId} lookId={id} />
      ))}
    </div>
  );
}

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
      <SheetCrops projectId={projectId} subjectId={subjectId} />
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
