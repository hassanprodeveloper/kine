// Idea node (W1, W5, canvas-nodes.md "Idea"): logline, structure and chips from the `ideas` slice (the idea row, keyed by node id).
// Below the drawn card (A-V14-T05-1) sit the premise fields and three buttons: Expand idea, Write script (each with its step skill
// picker, 11 §5) and Skip to script. Nothing runs on mount (DL-50): every run starts from a press. `data = { id }` only (13 §8).
import { memo, useState } from 'react';
import type { Node, NodeProps } from '@xyflow/react';
import { getKine } from '../kine';
import { useEntity, useKine, openDestination } from '../store';
import { useLowDetail } from '../canvas/live/lod';
import { IdeaNode as IdeaNodeView } from '../canvas/design/IdeaNode';
import type { BadgeSpec } from '../canvas/design/Badge';
import { SkillPickerView } from '../skills/SkillPicker';
import { selectedNames, useSkillSelection, type SkillSelection } from '../skills/useSkillSelection';
import { Button, TextArea, TextField } from '../ui/kit';
import { SCRIPT_PASTE_EVENT } from './ScriptNode';
import styles from './IdeaNode.module.css';

export interface IdeaContent {
  logline: string;
  /** "3 acts · 9 beats". */
  structure: string;
  /** Genre, tone, length, audience. */
  chips: string[];
}

/** The idea row as the store holds it (`idea.upserted`), or the fixture-shaped content (`IdeaContent`). */
export interface IdeaEntity {
  id?: string;
  structure?: string;
  chips?: string[];
  premise?: string;
  genre?: string | null;
  tone?: string | null;
  target_length_min?: number | null;
  audience?: string | null;
  logline?: string | null | undefined;
  acts_json?: string | null;
}

const READY: BadgeSpec = { tone: 'success', icon: 'check', label: 'Ready' };

export function ideaContent(e: IdeaEntity | undefined): IdeaContent {
  if (e === undefined) return { logline: '', structure: '', chips: [] };
  let acts = 0;
  try {
    acts = e.acts_json == null ? 0 : (JSON.parse(e.acts_json) as unknown[]).length;
  } catch {
    acts = 0;
  }
  const chips = e.chips ?? [e.genre, e.tone, e.target_length_min == null ? null : `${e.target_length_min} min`, e.audience].filter((c): c is string => typeof c === 'string' && c !== '');
  return { logline: e.logline ?? '', structure: e.structure ?? (acts === 0 ? '' : `${acts} acts`), chips };
}

export interface IdeaControlsProps {
  premise: string;
  genre: string;
  tone: string;
  length: string;
  audience: string;
  busy: boolean;
  error: string | null;
  expandPicker: React.ReactNode;
  writePicker: React.ReactNode;
  onField(field: 'premise' | 'genre' | 'tone' | 'length' | 'audience', value: string): void;
  onSave(): void;
  onExpand(): void;
  onWrite(): void;
  onSkip(): void;
}

/** Premise fields and the three action buttons. Pure markup: the node owns the state and the commands. */
export function IdeaControlsView(p: IdeaControlsProps) {
  return (
    <div className={`k-node ${styles.controls}`} data-testid="idea-controls">
      <div className="k-node__body">
        <TextArea className={styles.field} aria-label="Premise" placeholder="Premise: who wants what, and what stands in the way" value={p.premise} isDisabled={p.busy} onChange={(v) => p.onField('premise', v)} />
        <div className={styles.fields}>
          <TextField className={styles.field} aria-label="Genre" placeholder="Genre" value={p.genre} isDisabled={p.busy} onChange={(v) => p.onField('genre', v)} />
          <TextField className={styles.field} aria-label="Tone" placeholder="Tone" value={p.tone} isDisabled={p.busy} onChange={(v) => p.onField('tone', v)} />
          <TextField className={styles.field} aria-label="Target length (minutes)" placeholder="Minutes" inputMode="numeric" value={p.length} isDisabled={p.busy} onChange={(v) => p.onField('length', v)} />
          <TextField className={styles.field} aria-label="Audience" placeholder="Audience" value={p.audience} isDisabled={p.busy} onChange={(v) => p.onField('audience', v)} />
        </div>
        {p.error === null ? null : <div role="alert">{p.error}</div>}
      </div>
      <div className={`k-node__foot ${styles.foot}`}>
        {p.expandPicker}
        <Button size="sm" isDisabled={p.busy || p.premise.trim() === ''} onPress={p.onExpand}>
          Expand idea
        </Button>
      </div>
      <div className={`k-node__foot ${styles.foot}`}>
        {p.writePicker}
        <Button size="sm" isDisabled={p.busy || p.premise.trim() === ''} onPress={p.onWrite}>
          Write script
        </Button>
        <Button size="sm" isDisabled={p.busy} onPress={p.onSkip}>
          Skip to script
        </Button>
      </div>
      <div className="k-node__foot">
        <Button size="sm" isDisabled={p.busy} onPress={p.onSave}>
          Save premise
        </Button>
      </div>
    </div>
  );
}

type IdeaFlowNode = Node<{ id: string }>;
const picked = (s: SkillSelection): string[] => selectedNames(s.rows, s.names);

export default memo(function IdeaNode({ data, selected }: NodeProps<IdeaFlowNode>) {
  const lod = useLowDetail();
  const projectId = useKine((s) => s.ui.projectId);
  const idea = useEntity<IdeaEntity>('ideas', data.id);
  const expandSkills = useSkillSelection({ projectId: projectId ?? '', targetId: data.id, stepId: 'idea.expand' });
  const writeSkills = useSkillSelection({ projectId: projectId ?? '', targetId: data.id, stepId: 'script.write' });
  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stream = `project:${projectId ?? ''}` as const;
  const ideaId = idea?.id;
  const value = (k: 'premise' | 'genre' | 'tone' | 'length' | 'audience'): string =>
    form?.[k] ??
    (k === 'premise' ? (idea?.premise ?? '') : k === 'length' ? (idea?.target_length_min == null ? '' : String(idea.target_length_min)) : (idea?.[k] ?? ''));
  const run = async (work: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  const save = async (): Promise<string> => {
    const minutes = Number.parseInt(value('length'), 10);
    const out = await getKine().command(
      'idea.update',
      {
        ...(ideaId !== undefined ? { ideaId } : {}),
        premise: {
          premise: value('premise'),
          genre: value('genre') || null,
          tone: value('tone') || null,
          targetLengthMin: Number.isFinite(minutes) && minutes > 0 ? minutes : null,
          audience: value('audience') || null,
        },
      },
      stream,
    );
    setForm(null);
    return out.ideaId;
  };
  const content = ideaContent(idea);
  return (
    <div className={styles.root} data-testid="idea-node" data-node-id={data.id}>
      <IdeaNodeView selected={selected === true} lod={lod} badge={READY} logline={content.logline} structure={content.structure} chips={content.chips} />
      {lod ? null : (
        <div className={styles.below}>
        <IdeaControlsView
          premise={value('premise')}
          genre={value('genre')}
          tone={value('tone')}
          length={value('length')}
          audience={value('audience')}
          busy={busy}
          error={error}
          expandPicker={<SkillPickerView label="Idea skill" rows={expandSkills.rows} names={expandSkills.names} onToggle={expandSkills.toggle} onManage={() => openDestination('skills')} />}
          writePicker={<SkillPickerView label="Script skill" rows={writeSkills.rows} names={writeSkills.names} onToggle={writeSkills.toggle} onManage={() => openDestination('skills')} />}
          onField={(k, v) => setForm((f) => ({ ...(f ?? {}), [k]: v }))}
          onSave={() => void run(async () => void (await save()))}
          onExpand={() => void run(async () => void (await getKine().command('idea.expand', { ideaId: await save(), skills: picked(expandSkills) }, stream)))}
          onWrite={() => void run(async () => void (await getKine().command('script.generate', { ideaId: await save(), skills: picked(writeSkills) }, stream)))}
          onSkip={() =>
            void run(async () => {
              const out = await getKine().command('idea.skip', ideaId !== undefined ? { ideaId } : {}, stream);
              window.dispatchEvent(new CustomEvent(SCRIPT_PASTE_EVENT, { detail: out.scriptNodeId }));
            })
          }
        />
        </div>
      )}
    </div>
  );
});
