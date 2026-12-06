// V8-T12 (A-V8-T12-1): the End state section of the take overlay's side panel (DL-119). A ready shot video take shows how it ends
// (pose, position, light, props); the user edits it by hand, clears it, or presses "Write with Claude" (`take.writeEndState`).
import { useCallback, useEffect, useState } from 'react';
import type { TakeEndState, TakeEndStateInput } from '@kine/schema';
import { getKine } from '../kine';
import { useKine } from '../store';
import { SectionHeader } from '../ui';
import { Button, TextArea, TextField } from '../ui/kit';
import styles from './TakeReview.module.css';

type Bridge = ReturnType<typeof getKine>;
type Stream = `project:${string}`;

export const NO_LAST_FRAME_TEXT = 'The last frame is not ready yet.';
export const MAX_PROPS = 10;

/** The one query a mount sends. */
export async function loadEndState(kine: Bridge, stream: Stream, takeId: string): Promise<TakeEndState | null> {
  return (await kine.query('take.detail', { takeId }, stream)).endState ?? null;
}
/** Save press: one `take.setEndState {takeId, endState}`. */
export const saveEndState = (kine: Bridge, stream: Stream, takeId: string, endState: TakeEndStateInput) => kine.command('take.setEndState', { takeId, endState }, stream);
/** Clear press: `take.setEndState` with `endState: null`. */
export const clearEndState = (kine: Bridge, stream: Stream, takeId: string) => kine.command('take.setEndState', { takeId, endState: null }, stream);
/** Write with Claude press: one `take.writeEndState {takeId}`. */
export const writeEndState = (kine: Bridge, stream: Stream, takeId: string) => kine.command('take.writeEndState', { takeId }, stream);

export const propsToText = (props: string[]): string => props.join('\n');
export const textToProps = (text: string): string[] =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '')
    .slice(0, MAX_PROPS);

/** A refusal reads `no_last_frame: …`; anything else shows its own message. */
export const endStateErrorText = (err: unknown): string => {
  const m = err instanceof Error ? err.message : String(err);
  return m.includes('no_last_frame:') ? NO_LAST_FRAME_TEXT : m;
};

export interface EndStateDraft {
  pose: string;
  position: string;
  light: string;
  props: string;
}
export const draftOf = (e: TakeEndState | null): EndStateDraft => ({ pose: e?.pose ?? '', position: e?.position ?? '', light: e?.light ?? '', props: propsToText(e?.props ?? []) });
export const draftValid = (d: EndStateDraft): boolean => d.pose.trim() !== '' && d.position.trim() !== '' && d.light.trim() !== '';
export const inputOf = (d: EndStateDraft): TakeEndStateInput => ({ pose: d.pose.trim(), position: d.position.trim(), light: d.light.trim(), props: textToProps(d.props) });

export interface TakeEndStateViewProps {
  endState: TakeEndState | null;
  busy: 'write' | 'save' | null;
  error: string | null;
  editing: boolean;
  draft: EndStateDraft;
  onDraft(d: EndStateDraft): void;
  onWrite(): void;
  onEdit(): void;
  onSave(): void;
  onCancel(): void;
  onClear(): void;
}

export function TakeEndStateView(p: TakeEndStateViewProps) {
  const e = p.endState;
  const field = (key: keyof EndStateDraft, label: string, multi = false) => (
    multi ? (
      <TextArea label={label} value={p.draft[key]} onChange={(v) => p.onDraft({ ...p.draft, [key]: v })} />
    ) : (
      <TextField label={label} maxLength={200} value={p.draft[key]} onChange={(v) => p.onDraft({ ...p.draft, [key]: v })} />
    )
  );
  return (
    <section className={styles['panel']} aria-label="End state" data-testid="take-end-state">
      <SectionHeader>End state</SectionHeader>
      {p.error !== null ? (
        <span className={`${styles['error']} caption caption`} role="alert">
          {p.error}
        </span>
      ) : null}
      {p.editing ? (
        <>
          {field('pose', 'Pose')}
          {field('position', 'Position')}
          {field('light', 'Light')}
          {field('props', 'Props (one per line, at most 10)', true)}
          <div className={styles['row']}>
            <Button variant="quiet" size="sm" onPress={p.onCancel}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" isDisabled={p.busy !== null || !draftValid(p.draft)} onPress={p.onSave}>
              Save
            </Button>
          </div>
        </>
      ) : e === null ? (
        <>
          <span className={`${styles['note']} caption caption`}>No end state yet.</span>
          <div className={styles['row']}>
            <Button variant="secondary" size="sm" isDisabled={p.busy !== null} aria-busy={p.busy === 'write'} onPress={p.onWrite}>
              {p.busy === 'write' ? 'Writing…' : 'Write with Claude'}
            </Button>
            <Button variant="quiet" size="sm" isDisabled={p.busy !== null} onPress={p.onEdit}>
              Set by hand
            </Button>
          </div>
        </>
      ) : (
        <>
          <ul className={styles['list']} data-testid="end-state-values">
            <li className={styles['item']}>{`Pose: ${e.pose}`}</li>
            <li className={styles['item']}>{`Position: ${e.position}`}</li>
            <li className={styles['item']}>{`Light: ${e.light}`}</li>
            <li className={styles['item']}>{`Props: ${e.props.length > 0 ? e.props.join(', ') : 'none'}`}</li>
          </ul>
          <span className="k-mini">{e.source === 'user' ? 'By you' : 'By Claude'}</span>
          <div className={styles['row']}>
            <Button variant="secondary" size="sm" isDisabled={p.busy !== null} aria-busy={p.busy === 'write'} onPress={p.onWrite}>
              {p.busy === 'write' ? 'Writing…' : 'Write with Claude'}
            </Button>
            <Button variant="quiet" size="sm" isDisabled={p.busy !== null} onPress={p.onEdit}>
              Edit
            </Button>
            <Button variant="quiet" size="sm" isDisabled={p.busy !== null} onPress={p.onClear}>
              Clear
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

export interface TakeEndStateProps {
  projectId: string;
  takeId: string;
}

export default function TakeEndStateSection({ projectId, takeId }: TakeEndStateProps) {
  const stream: Stream = `project:${projectId}`;
  const [endState, setEndState] = useState<TakeEndState | null>(null);
  const [busy, setBusy] = useState<'write' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<EndStateDraft>(draftOf(null));
  const row = useKine((s) => s.entities['takes']?.[takeId]);
  const fail = (err: unknown): void => setError(endStateErrorText(err));
  const refetch = useCallback((): void => {
    loadEndState(getKine(), stream, takeId).then(setEndState, fail);
  }, [stream, takeId]);
  useEffect(refetch, [refetch, row]);

  const act = (which: 'write' | 'save', send: () => Promise<unknown>, done?: () => void): void => {
    setBusy(which);
    setError(null);
    send()
      .then(() => {
        done?.();
        refetch();
      }, fail)
      .finally(() => setBusy(null));
  };
  return (
    <TakeEndStateView
      endState={endState}
      busy={busy}
      error={error}
      editing={editing}
      draft={draft}
      onDraft={setDraft}
      onWrite={() => act('write', () => writeEndState(getKine(), stream, takeId))}
      onEdit={() => {
        setDraft(draftOf(endState));
        setEditing(true);
      }}
      onSave={() => act('save', () => saveEndState(getKine(), stream, takeId, inputOf(draft)), () => setEditing(false))}
      onCancel={() => setEditing(false)}
      onClear={() => act('save', () => clearEndState(getKine(), stream, takeId))}
    />
  );
}
