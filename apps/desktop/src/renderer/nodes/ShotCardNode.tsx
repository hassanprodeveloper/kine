// Shot card node (13 §4, type `shot`): the thin-path shot card (Task 1.24): prompt and duration editor plus Generate,
// which runs `card.generate` on the shot's `shot_video` card. `data = { id }` only (13 §8).
import { memo, useEffect, useRef, useState } from 'react';
import type { Node, NodeProps } from '@xyflow/react';
import { Clapperboard, Save } from 'lucide-react';
import { getKine } from '../kine';
import { useEntity, useKine } from '../store';
import { Badge, Button, Input, Panel, TextArea, type BadgeTone } from '../ui';
import styles from './ShotCardNode.module.css';

const ICON = { size: 16, strokeWidth: 1.5 } as const;

/** Attempt state (04 §3) -> badge tone (13 §14.2). */
export function toneForAttempt(state: string | undefined): BadgeTone {
  switch (state) {
    case 'ready':
      return 'success';
    case 'failed':
    case 'lost':
      return 'danger';
    case 'paused':
    case 'unknown':
      return 'warning';
    case 'submitting':
    case 'generating':
    case 'downloading':
      return 'accent';
    default:
      return 'neutral';
  }
}

/** `""` is not a duration; anything else must be a positive number of seconds. */
export function parseSeconds(text: string): number | 'invalid' {
  const t = text.trim();
  const n = Number(t);
  return t !== '' && Number.isFinite(n) && n > 0 ? n : 'invalid';
}

const byNode = new WeakMap<object, Map<string, string>>();

/**
 * The card of a node, by one `node_id` index per `cards` map: the store replaces the map only when a card changes, so
 * every other store update answers from the cached index in O(1) instead of scanning all cards.
 */
export function cardIdForNode(cards: Record<string, unknown> | undefined, nodeId: string): string | null {
  if (cards === undefined) return null;
  let index = byNode.get(cards);
  if (index === undefined) {
    index = new Map();
    for (const [id, c] of Object.entries(cards)) {
      const node = (c as { node_id?: string }).node_id;
      if (node !== undefined) index.set(node, id);
    }
    byNode.set(cards, index);
  }
  return index.get(nodeId) ?? null;
}

export interface ShotCardViewProps {
  folder: string;
  prompt: string;
  duration: string;
  dirty: boolean;
  /** Status of the card's current take, when it has one. */
  takeState: string | undefined;
  busy: boolean;
  error: string | null;
  canGenerate: boolean;
  onPrompt(text: string): void;
  onDuration(text: string): void;
  onSave(): void;
  onGenerate(): void;
}

export function ShotCardView(p: ShotCardViewProps) {
  return (
    <Panel className={styles['node']} data-testid="shot-card">
      <div className={styles['head']}>
        <div className={styles['title']}>{p.folder}</div>
        <div className={styles['badges']}>
          <Badge tone={toneForAttempt(p.takeState)}>{p.takeState ?? 'No takes'}</Badge>
        </div>
      </div>
      <label className={`${styles['field']} nodrag nowheel`}>
        Prompt
        <TextArea value={p.prompt} onChange={(e) => p.onPrompt(e.target.value)} />
      </label>
      <label className={`${styles['field']} nodrag`}>
        Duration (seconds)
        <Input inputMode="decimal" value={p.duration} onChange={(e) => p.onDuration(e.target.value)} />
      </label>
      {p.error !== null ? (
        <div role="alert">
          <Badge tone="danger">{p.error}</Badge>
        </div>
      ) : null}
      <div className={`${styles['actions']} nodrag`}>
        <Button disabled={!p.dirty || p.busy} onClick={p.onSave}>
          <Save {...ICON} /> Save shot
        </Button>
        <Button variant="primary" disabled={!p.canGenerate || p.dirty || p.busy} onClick={p.onGenerate}>
          <Clapperboard {...ICON} /> Generate
        </Button>
      </div>
    </Panel>
  );
}

interface ShotRow {
  prompt_override?: string | null;
  duration_sec?: number;
  folder_name?: string;
}

type ShotFlowNode = Node<{ id: string }>;

export default memo(function ShotCardNode({ data }: NodeProps<ShotFlowNode>) {
  const nodeId = data.id;
  const projectId = useKine((s) => s.ui.projectId);
  const shotId = useEntity<{ ref_id?: string | null }, string>('nodes', nodeId, (n) => n?.ref_id ?? '');
  const shot = useEntity<ShotRow, ShotRow | undefined>('shots', shotId);
  const cardId = useKine((s) => cardIdForNode(s.entities['cards'], nodeId));
  const takeId = useEntity<{ current_take_id?: string | null }, string>('cards', cardId ?? '', (c) => c?.current_take_id ?? '');
  const takeState = useEntity<{ status?: string }, string | undefined>('takes', takeId, (t) => t?.status);

  const stored = { prompt: shot?.prompt_override ?? '', duration: String(shot?.duration_sec ?? '') };
  const [draft, setDraft] = useState(stored);
  // A stored change (event) replaces an untouched draft; an edited one stays until saved.
  const synced = useRef(stored);
  useEffect(() => {
    const was = synced.current; // read now: the updater below runs later
    synced.current = stored;
    setDraft((d) => (d.prompt === was.prompt && d.duration === was.duration ? stored : d));
  }, [stored.prompt, stored.duration]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => () => void (live.current = false), []);

  const stream = `project:${projectId ?? ''}` as const;
  const run = async (work: () => Promise<void>): Promise<void> => {
    if (projectId === null) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      if (live.current) setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (live.current) setBusy(false);
    }
  };

  return (
    <ShotCardView
      folder={shot?.folder_name ?? 'Shot'}
      prompt={draft.prompt}
      duration={draft.duration}
      dirty={draft.prompt !== stored.prompt || draft.duration !== stored.duration}
      takeState={takeState === '' ? undefined : takeState}
      busy={busy}
      error={error}
      canGenerate={cardId !== null}
      onPrompt={(prompt) => setDraft((d) => ({ ...d, prompt }))}
      onDuration={(duration) => setDraft((d) => ({ ...d, duration }))}
      onSave={() =>
        void run(async () => {
          const seconds = parseSeconds(draft.duration);
          if (seconds === 'invalid') throw new Error('Duration must be a positive number of seconds');
          await getKine().command('shot.update', { shotId, prompt: draft.prompt, durationSec: seconds }, stream);
        })
      }
      onGenerate={() => void run(async () => void (cardId !== null && (await getKine().command('card.generate', { cardId }, stream))))}
    />
  );
});
