// The Film node's Credits dialog (V12-T11, A-V12-T11-1): the rights and credits ledger. One row per entry (derived or stored) with its
// flags; Edit/Add open a form (`credits.upsert`, then a refetch of `credits.ledger`); Delete (stored rows only) asks first.
import { useEffect, useReducer } from 'react';
import { CREDIT_KINDS, CREDIT_OWNERSHIP, type CommandMap, type CreditEntryInput, type QueryMap } from '@kine/schema';
import { Badge, Button, Input } from '../ui';
import { Dialog } from '../sheets/Dialog';
import { getKine } from '../kine';
import { useKine } from '../store';

export type Ledger = QueryMap['credits.ledger']['result'];
export type LedgerEntry = Ledger['entries'][number];
type Kind = (typeof CREDIT_KINDS)[number];
type Ownership = (typeof CREDIT_OWNERSHIP)[number];

/** The slice of the bridge client the dialog uses (a stub in tests). */
export interface CreditsClient {
  query(name: 'credits.ledger', payload: Record<string, never>, stream: string): Promise<Ledger>;
  command(name: 'credits.upsert', payload: CommandMap['credits.upsert']['payload']): Promise<CommandMap['credits.upsert']['result']>;
  command(name: 'credits.delete', payload: CommandMap['credits.delete']['payload']): Promise<CommandMap['credits.delete']['result']>;
  command(name: 'credits.writeManifest', payload: CommandMap['credits.writeManifest']['payload']): Promise<CommandMap['credits.writeManifest']['result']>;
}

/** The three red lines (same text as `RED_LINES` in core; the renderer cannot import core, and the ledger result does not carry them). */
export const RED_LINE_TEXT = [
  'No character taken from another work, however slightly changed.',
  'No logo or brand mark you do not own or have permission to show.',
  'No melody copied from a song, even a few bars.',
] as const;

const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1).replace(/_/g, ' ');
export const FLAG_LABEL: Record<string, string> = { licence_missing: 'Licence not set', not_cleared: 'Red lines not confirmed', user_owned: 'Your own material' };

export interface Form {
  id?: string;
  assetId: string | null;
  modelId: string | null;
  kind: Kind;
  name: string;
  source: string;
  licence: string;
  note: string;
  ownership: Ownership;
  cleared: boolean;
}
export const emptyForm = (): Form => ({ assetId: null, modelId: null, kind: 'music', name: '', source: '', licence: '', note: '', ownership: 'third_party', cleared: false });
export const formOf = (e: LedgerEntry): Form => ({
  ...(e.id === null ? {} : { id: e.id }),
  assetId: e.assetId,
  modelId: e.modelId,
  kind: e.kind,
  name: e.name,
  source: e.source ?? '',
  licence: e.licence ?? '',
  note: e.note ?? '',
  ownership: e.ownership,
  cleared: e.cleared,
});
const orNull = (t: string): string | null => (t.trim() === '' ? null : t.trim());
export const entryOf = (f: Form): CreditEntryInput => ({
  ...(f.id === undefined ? {} : { id: f.id }),
  kind: f.kind,
  name: f.name.trim(),
  source: orNull(f.source),
  licence: orNull(f.licence),
  ownership: f.ownership,
  assetId: f.assetId,
  modelId: f.modelId,
  cleared: f.cleared,
  note: orNull(f.note),
});

export interface CreditsState {
  ledger: Ledger | null;
  form: Form | null;
  deleting: string | null;
  error: string | null;
  busy: boolean;
  /** Set once `credits.writeManifest` succeeded (Q-V11-3). */
  written?: boolean;
}
export const initialState: CreditsState = { ledger: null, form: null, deleting: null, error: null, busy: false };
export type Action =
  | { t: 'loaded'; ledger: Ledger }
  | { t: 'error'; message: string }
  | { t: 'busy' }
  | { t: 'written' }
  | { t: 'edit'; form: Form }
  | { t: 'field'; patch: Partial<Form> }
  | { t: 'cancel' }
  | { t: 'ask'; id: string };

export function reduce(s: CreditsState, a: Action): CreditsState {
  switch (a.t) {
    case 'loaded':
      return { ...s, ledger: a.ledger, form: null, deleting: null, busy: false, error: null };
    case 'error':
      return { ...s, error: a.message, busy: false };
    case 'busy':
      return { ...s, busy: true, error: null };
    case 'written':
      return { ...s, written: true, busy: false, error: null };
    case 'edit':
      return { ...s, form: a.form, deleting: null, error: null };
    case 'field':
      return s.form === null ? s : { ...s, form: { ...s.form, ...a.patch } };
    case 'cancel':
      return { ...s, form: null, deleting: null, error: null };
    case 'ask':
      return { ...s, deleting: a.id, form: null, error: null };
  }
}

export const errorText = (err: unknown, fallback: string): string => (err instanceof Error && err.message !== '' ? err.message : fallback);

export async function loadLedger(kine: CreditsClient, stream: string, dispatch: (a: Action) => void): Promise<void> {
  try {
    dispatch({ t: 'loaded', ledger: await kine.query('credits.ledger', {}, stream) });
  } catch (e) {
    dispatch({ t: 'error', message: errorText(e, 'The credits could not be loaded') });
  }
}

/** `credits.upsert`, then the refetched ledger. */
export async function saveEntry(kine: CreditsClient, s: CreditsState, stream: string, dispatch: (a: Action) => void): Promise<void> {
  if (s.form === null || s.form.name.trim() === '') return;
  dispatch({ t: 'busy' });
  try {
    await kine.command('credits.upsert', { entry: entryOf(s.form) });
    await loadLedger(kine, stream, dispatch);
  } catch (e) {
    dispatch({ t: 'error', message: errorText(e, 'The entry could not be saved') });
  }
}

/** `credits.delete` (after the inline confirm), then the refetched ledger. */
/** Write manifest (Q-V11-3): `credits.writeManifest {}` once; success shows the written path. */
export async function writeManifest(kine: CreditsClient, dispatch: (a: Action) => void): Promise<void> {
  dispatch({ t: 'busy' });
  try {
    await kine.command('credits.writeManifest', {});
    dispatch({ t: 'written' });
  } catch (e) {
    dispatch({ t: 'error', message: errorText(e, 'The manifest could not be written') });
  }
}

export async function deleteEntry(kine: CreditsClient, id: string, stream: string, dispatch: (a: Action) => void): Promise<void> {
  dispatch({ t: 'busy' });
  try {
    await kine.command('credits.delete', { id });
    await loadLedger(kine, stream, dispatch);
  } catch (e) {
    dispatch({ t: 'error', message: errorText(e, 'The entry could not be deleted') });
  }
}

const Alert = ({ error }: { error: string | null }) => (error === null ? null : <span className="k-field__help k-field--error" role="alert">{error}</span>);

export function EntryForm({ s, dispatch, onSave }: { s: CreditsState; dispatch(a: Action): void; onSave(): void }) {
  const f = s.form;
  if (f === null) return null;
  const set = (patch: Partial<Form>): void => dispatch({ t: 'field', patch });
  return (
    <div className="k-section" data-section="credit-form">
      <div className="k-field">
        <label className="k-field__label" htmlFor="credit-name">Name</label>
        <Input id="credit-name" value={f.name} onChange={(e) => set({ name: e.target.value })} />
      </div>
      <div className="k-field">
        <label className="k-field__label" htmlFor="credit-kind">Kind</label>
        <select id="credit-kind" className="k-sel" value={f.kind} onChange={(e) => set({ kind: e.target.value as Kind })}>
          {CREDIT_KINDS.map((k) => (
            <option key={k} value={k}>{cap(k)}</option>
          ))}
        </select>
      </div>
      <div className="k-field">
        <label className="k-field__label" htmlFor="credit-source">Source</label>
        <Input id="credit-source" value={f.source} onChange={(e) => set({ source: e.target.value })} />
      </div>
      <div className="k-field">
        <label className="k-field__label" htmlFor="credit-licence">Licence</label>
        <Input id="credit-licence" value={f.licence} onChange={(e) => set({ licence: e.target.value })} />
      </div>
      <div className="k-field">
        <label className="k-field__label" htmlFor="credit-ownership">Ownership</label>
        <select id="credit-ownership" className="k-sel" value={f.ownership} onChange={(e) => set({ ownership: e.target.value as Ownership })}>
          {CREDIT_OWNERSHIP.map((o) => (
            <option key={o} value={o}>{cap(o)}</option>
          ))}
        </select>
      </div>
      <div className="k-field">
        <label className="k-field__label" htmlFor="credit-note">Note</label>
        <Input id="credit-note" value={f.note} onChange={(e) => set({ note: e.target.value })} />
      </div>
      <div className="k-field">
        <label className="k-field__label">
          <input type="checkbox" className="k-check" checked={f.cleared} onChange={(e) => set({ cleared: e.target.checked })} />
          None of the red lines apply
        </label>
      </div>
      <div className="k-dialog__actions">
        <button type="button" className="k-btn k-btn--ghost" onClick={() => dispatch({ t: 'cancel' })}>Cancel</button>
        <Button variant="primary" disabled={s.busy || f.name.trim() === ''} onClick={onSave}>Save</Button>
      </div>
    </div>
  );
}

export function CreditsView({ s, dispatch, onSave, onDelete, onClose, onWriteManifest }: { s: CreditsState; dispatch(a: Action): void; onSave(): void; onDelete(id: string): void; onClose(): void; onWriteManifest?(): void }) {
  const ledger = s.ledger;
  if (ledger === null) return s.error === null ? <p className="k-dialog__text">Loading…</p> : <Alert error={s.error} />;
  const flagsOf = (key: string): string[] => ledger.flags.filter((x) => x.key === key).map((x) => x.code);
  return (
    <>
      <p className="k-dialog__text" data-section="red-lines">
        Before you publish, confirm for each entry: {RED_LINE_TEXT.join(' ')}
      </p>
      {ledger.entries.length === 0 ? <p className="k-dialog__text">Nothing to credit yet.</p> : null}
      {ledger.entries.map((e) => (
        <div className="k-frow" key={e.key} data-testid="credit-row">
          <Badge>{cap(e.kind)}</Badge>
          <span className="k-node__sub">
            {e.name}
            {e.source === null ? '' : ` · ${e.source}`} · {e.licence ?? 'Licence not set'} · {cap(e.ownership)}
          </span>
          {flagsOf(e.key).map((c) => (
            <Badge key={c} tone="warning">{FLAG_LABEL[c] ?? c}</Badge>
          ))}
          <span className="k-spacer" />
          {s.deleting !== null && s.deleting === e.id ? (
            <>
              <span className="k-node__sub">Delete this entry?</span>
              <button type="button" className="k-btn k-btn--ghost k-btn--sm" onClick={() => dispatch({ t: 'cancel' })}>Keep</button>
              <button type="button" className="k-btn k-btn--danger k-btn--sm" onClick={() => e.id !== null && onDelete(e.id)}>Delete</button>
            </>
          ) : (
            <>
              <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => dispatch({ t: 'edit', form: formOf(e) })}>Edit</button>
              {e.stored && e.id !== null ? (
                <button type="button" className="k-btn k-btn--ghost k-btn--sm" onClick={() => dispatch({ t: 'ask', id: e.id as string })}>Delete</button>
              ) : null}
            </>
          )}
        </div>
      ))}
      <EntryForm s={s} dispatch={dispatch} onSave={onSave} />
      <Alert error={s.error} />
      {s.written === true ? <span className="k-field__help" role="status">Written to deliverable/manifest.json</span> : null}
      <div className="k-dialog__actions">
        <button type="button" className="k-btn k-btn--secondary" onClick={() => dispatch({ t: 'edit', form: emptyForm() })}>Add entry</button>
        <button type="button" className="k-btn k-btn--secondary" disabled={s.busy} onClick={onWriteManifest}>Write manifest</button>
        <span className="k-spacer" />
        <button type="button" className="k-btn k-btn--ghost" onClick={onClose}>Close</button>
      </div>
    </>
  );
}

export function CreditsDialog({ onClose, client }: { onClose(): void; client?: CreditsClient }) {
  const kine = client ?? (getKine() as unknown as CreditsClient);
  const projectId = useKine((st) => st.ui.projectId);
  const stream = `project:${projectId ?? ''}`;
  const [s, dispatch] = useReducer(reduce, initialState);
  useEffect(() => {
    void loadLedger(kine, stream, dispatch);
  }, [kine, stream]);
  return (
    <Dialog title="Credits and rights" onClose={onClose} width={620}>
      <CreditsView s={s} dispatch={dispatch} onSave={() => void saveEntry(kine, s, stream, dispatch)} onDelete={(id) => void deleteEntry(kine, id, stream, dispatch)} onClose={onClose} onWriteManifest={() => void writeManifest(kine, dispatch)} />
    </Dialog>
  );
}
