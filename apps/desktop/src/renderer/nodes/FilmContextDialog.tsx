// The film context dialog (V17-T20, A-V17-3, A-V17-T20-1): the newest `film.context` as preformatted text with its revision and
// source; Edit swaps in a textarea (Save sends source 'user'); Update with Claude proposes a rewrite that Accept stores
// (source 'llm') and Discard drops without sending anything. Errors show on the alert line.
import { useEffect, useState } from 'react';
import type { QueryMap } from '@kine/schema';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal, TextArea } from '../ui/kit';
import { getKine } from '../kine';
import styles from './GuideDialog.module.css';

export type FilmContext = QueryMap['film.context']['result'];
export type Stream = `project:${string}`;
export interface Proposal {
  markdown: string;
  changeSummary: string;
}
/** The slice of the bridge the dialog uses; tests pass a stub. */
export interface ContextClient {
  command(type: 'filmContext.update', payload: Record<string, unknown>, stream: Stream): Promise<unknown>;
  query(type: 'llm.runResult', payload: { runId: string }, stream: Stream): Promise<unknown>;
}

export const WAITING_LINE = 'The film context is written when you approve the script.';
export const LONG_WARNING = 'Over 2,500 words. Claude reads less of a long context.';
export const MAX_WORDS = 2500;

export function wordCount(markdown: string): number {
  const t = markdown.trim();
  return t === '' ? 0 : t.split(/\s+/).length;
}

/** Stores a hand edit once. */
export async function saveContextEdit(c: ContextClient, stream: Stream, markdown: string): Promise<{ words: number }> {
  const res = (await c.command('filmContext.update', { mode: 'write', markdown, source: 'user' }, stream)) as { words?: number };
  return { words: res.words ?? wordCount(markdown) };
}

/** Runs the propose step and reads its result. */
export async function proposeContext(c: ContextClient, stream: Stream): Promise<Proposal> {
  const res = (await c.command('filmContext.update', { mode: 'propose' }, stream)) as { runId?: string };
  if (res.runId === undefined) throw new Error('Claude returned no run');
  const raw = (await c.query('llm.runResult', { runId: res.runId }, stream)) as Partial<Proposal> | null;
  if (raw === null || typeof raw.markdown !== 'string' || typeof raw.changeSummary !== 'string') throw new Error('Claude returned nothing readable');
  return { markdown: raw.markdown, changeSummary: raw.changeSummary };
}

/** Stores the accepted proposal once. */
export async function acceptProposal(c: ContextClient, stream: Stream, p: Proposal): Promise<{ words: number }> {
  const res = (await c.command('filmContext.update', { mode: 'write', markdown: p.markdown, source: 'llm' }, stream)) as { words?: number };
  return { words: res.words ?? wordCount(p.markdown) };
}

/** Discard and Cancel only reset local state; they never touch the bridge. */
export function discardProposal(setProposal: (p: Proposal | null) => void, setError: (e: string | null) => void): void {
  setProposal(null);
  setError(null);
}
export function cancelEdit(setEditing: (v: boolean) => void, setError: (e: string | null) => void): void {
  setEditing(false);
  setError(null);
}

export interface FilmContextBodyProps {
  context: FilmContext;
  editing: boolean;
  draft: string;
  proposal: Proposal | null;
  busy: boolean;
  error: string | null;
  onDraft(v: string): void;
  onEdit(): void;
  onCancel(): void;
  onSave(): void;
  onUpdate(): void;
  onAccept(): void;
  onDiscard(): void;
  onClose(): void;
}

/** The dialog content as a pure view (testable without the portal). */
export function FilmContextBody(p: FilmContextBodyProps) {
  const shown = p.proposal?.markdown ?? (p.editing ? p.draft : p.context?.markdown ?? '');
  const long = wordCount(shown) > MAX_WORDS;
  const err =
    p.error === null ? null : (
      <span className={styles.error} role="alert">
        {p.error}
      </span>
    );
  let main;
  if (p.context === null && p.proposal === null) {
    main = <p className={styles.waiting} data-testid="context-waiting">{WAITING_LINE}</p>;
  } else if (p.editing) {
    main = <TextArea className={styles.field} autoFocus label="Film context" value={p.draft} isDisabled={p.busy} isInvalid={p.error !== null} onChange={p.onDraft} />;
  } else {
    main = (
      <>
        {p.proposal === null && p.context !== null ? (
          <p className={styles.meta} data-testid="context-meta">
            Revision {p.context.rev} · {p.context.source === 'llm' ? 'Written by Claude' : 'Edited by you'}
          </p>
        ) : (
          <p className={styles.meta} data-testid="context-summary">
            Proposed by Claude: {p.proposal?.changeSummary}
          </p>
        )}
        <pre className={styles.text} data-testid="context-text">
          {shown}
        </pre>
      </>
    );
  }
  return (
    <>
      <DialogBody>
        {main}
        {long ? (
          <span className={styles.warning} data-testid="context-long">
            {LONG_WARNING}
          </span>
        ) : null}
        {err}
      </DialogBody>
      <DialogFooter>
        {p.proposal !== null ? (
          <>
            <Button variant="secondary" autoFocus isDisabled={p.busy} onPress={p.onDiscard}>
              Discard
            </Button>
            <Button variant="primary" isDisabled={p.busy} onPress={p.onAccept}>
              Accept
            </Button>
          </>
        ) : p.editing ? (
          <>
            <Button variant="secondary" isDisabled={p.busy} onPress={p.onCancel}>
              Cancel
            </Button>
            <Button variant="primary" isDisabled={p.busy} onPress={p.onSave}>
              Save
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" autoFocus onPress={p.onClose}>
              Close
            </Button>
            <Button variant="secondary" isDisabled={p.busy || p.context === null} onPress={p.onEdit}>
              Edit
            </Button>
            <Button variant="primary" isDisabled={p.busy || p.context === null} onPress={p.onUpdate}>
              {p.busy ? 'Claude is writing…' : 'Update with Claude'}
            </Button>
          </>
        )}
      </DialogFooter>
    </>
  );
}

/** DUX2 (A-U6-4): editing with changed text, or a proposal waiting. */
export const contextDirty = (editing: boolean, draft: string, context: FilmContext, proposal: Proposal | null): boolean =>
  (editing && draft !== (context?.markdown ?? '')) || proposal !== null;

export function FilmContextDialog({ stream, onClose, client }: { stream: `project:${string}`; onClose(): void; client?: ContextClient }) {
  const c: ContextClient = client ?? (getKine() as unknown as ContextClient);
  const [context, setContext] = useState<FilmContext>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refetch = (): Promise<void> =>
    getKine()
      .query('film.context', {}, stream)
      .then((r) => setContext(r as FilmContext), () => undefined);
  useEffect(() => {
    void refetch();
  }, []);
  const run = (work: () => Promise<void>, fallback: string): void => {
    setBusy(true);
    setError(null);
    work().then(
      () => setBusy(false),
      (e: unknown) => {
        setBusy(false);
        setError(e instanceof Error && e.message !== '' ? e.message : fallback);
      },
    );
  };
  const dirty = contextDirty(editing, draft, context, proposal);
  return (
    <Modal isOpen isDirty={dirty} className={`react-aria-Modal ${styles.modal}`} onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog>
        <Heading slot="title">Film context</Heading>
        <FilmContextBody
        context={context}
        editing={editing}
        draft={draft}
        proposal={proposal}
        busy={busy}
        error={error}
        onDraft={setDraft}
        onEdit={() => {
          setDraft(context?.markdown ?? '');
          setError(null);
          setEditing(true);
        }}
        onCancel={() => cancelEdit(setEditing, setError)}
        onSave={() =>
          run(async () => {
            await saveContextEdit(c, stream, draft);
            setEditing(false);
            await refetch();
          }, 'The context could not be saved')
        }
        onUpdate={() =>
          run(async () => {
            setProposal(await proposeContext(c, stream));
          }, 'Claude could not update the context')
        }
        onAccept={() =>
          run(async () => {
            if (proposal === null) return;
            await acceptProposal(c, stream, proposal);
            setProposal(null);
            await refetch();
          }, 'The context could not be saved')
        }
        onDiscard={() => discardProposal(setProposal, setError)}
        onClose={onClose}
        />
      </Dialog>
    </Modal>
  );
}
