// The Film node's Credits dialog (V12-T11, A-V12-T11-1): the rights and credits ledger. One row per entry (derived or stored) with its
// flags; Edit/Add open a form (`credits.upsert`, then a refetch of `credits.ledger`); Delete (stored rows only) asks first.
import { Delayed } from '../app/useDelayedFlag';
import { useEffect, useReducer } from 'react';
import { CREDIT_KINDS, CREDIT_OWNERSHIP, type CommandMap, type CreditEntryInput, type QueryMap } from '@kine/schema';
import { Badge } from '../ui';
import { Button, Checkbox, Dialog, DialogBody, DialogFooter, FormMessage, Heading, Modal, Select, SelectItem, TextField } from '../ui/kit';
import { getKine } from '../kine';
import { useKine } from '../store';
import styles from './CreditsDialog.module.css';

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

const Alert = ({ error }: { error: string | null }) => (error === null ? null : <FormMessage>{error}</FormMessage>);

/** DUX2 (A-U6-4): dirty while an entry form is open. */
export const creditsDirty = (s: CreditsState): boolean => s.form !== null;

export function EntryForm({ s, dispatch }: { s: CreditsState; dispatch(a: Action): void }) {
  const f = s.form;
  if (f === null) return null;
  const set = (patch: Partial<Form>): void => dispatch({ t: 'field', patch });
  return (
    <div className={styles.form} data-section="credit-form">
      <TextField label="Name" autoFocus value={f.name} onChange={(name) => set({ name })} />
      <Select label="Kind" selectedKey={f.kind} onSelectionChange={(k) => set({ kind: k as Kind })}>
        {CREDIT_KINDS.map((k) => (
          <SelectItem key={k} id={k} textValue={cap(k)}>{cap(k)}</SelectItem>
        ))}
      </Select>
      <TextField label="Source" value={f.source} onChange={(source) => set({ source })} />
      <TextField label="Licence" value={f.licence} onChange={(licence) => set({ licence })} />
      <Select label="Ownership" selectedKey={f.ownership} onSelectionChange={(k) => set({ ownership: k as Ownership })}>
        {CREDIT_OWNERSHIP.map((o) => (
          <SelectItem key={o} id={o} textValue={cap(o)}>{cap(o)}</SelectItem>
        ))}
      </Select>
      <TextField label="Note" value={f.note} onChange={(note) => set({ note })} />
      <Checkbox isSelected={f.cleared} onChange={(cleared) => set({ cleared })}>None of the red lines apply</Checkbox>
    </div>
  );
}

export function CreditsView({ s, dispatch, onSave, onDelete, onClose, onWriteManifest }: { s: CreditsState; dispatch(a: Action): void; onSave(): void; onDelete(id: string): void; onClose(): void; onWriteManifest?(): void }) {
  const ledger = s.ledger;
  if (ledger === null) {
    return <DialogBody>{s.error === null ? <Delayed><p>Loading…</p></Delayed> : <Alert error={s.error} />}</DialogBody>;
  }
  const flagsOf = (key: string): string[] => ledger.flags.filter((x) => x.key === key).map((x) => x.code);
  return (
    <>
      <DialogBody className={styles.body}>
        <p className={styles.text} data-section="red-lines">
          Before you publish, confirm for each entry: {RED_LINE_TEXT.join(' ')}
        </p>
        {ledger.entries.length === 0 ? <p className={styles.text}>Nothing to credit yet.</p> : null}
        {ledger.entries.map((e) => (
          <div className={styles.row} key={e.key} data-testid="credit-row">
            <div className={styles.rowMain}>
              <Badge>{cap(e.kind)}</Badge>
              <div className={styles.rowText}>
                <span className={styles.sub}>
                  {e.name}
                  {e.source === null ? '' : ` · ${e.source}`} · {e.licence ?? 'Licence not set'} · {cap(e.ownership)}
                </span>
                <div className={styles.flags}>
                  {flagsOf(e.key).map((c) => (
                    <Badge key={c} tone="warning">{FLAG_LABEL[c] ?? c}</Badge>
                  ))}
                </div>
              </div>
            </div>
            <div className={styles.rowActions}>
              {s.deleting !== null && s.deleting === e.id ? (
                <>
                  <span className={styles.sub}>Delete this entry?</span>
                  <Button variant="secondary" size="sm" onPress={() => dispatch({ t: 'cancel' })}>Keep</Button>
                  <Button variant="danger" size="sm" onPress={() => e.id !== null && onDelete(e.id)}>Delete</Button>
                </>
              ) : (
                <>
                  <Button variant="secondary" size="sm" onPress={() => dispatch({ t: 'edit', form: formOf(e) })}>Edit</Button>
                  {e.stored && e.id !== null ? (
                    <Button variant="quiet" size="sm" onPress={() => dispatch({ t: 'ask', id: e.id as string })}>Delete</Button>
                  ) : null}
                </>
              )}
            </div>
          </div>
        ))}
        <EntryForm s={s} dispatch={dispatch} />
        <Alert error={s.error} />
        {s.written === true ? <span className="k-field__help" role="status">Written to deliverable/manifest.json</span> : null}
      </DialogBody>
      <DialogFooter className={styles.footer}>
        {s.form === null ? (
          <>
            <Button variant="secondary" onPress={() => dispatch({ t: 'edit', form: emptyForm() })}>Add entry</Button>
            <Button variant="secondary" isDisabled={s.busy} onPress={onWriteManifest}>Write manifest</Button>
            <span className="k-spacer" />
            <Button variant="secondary" onPress={onClose}>Close</Button>
          </>
        ) : (
          <>
            <span className="k-spacer" />
            <Button variant="secondary" onPress={() => dispatch({ t: 'cancel' })}>Cancel</Button>
            <Button variant="primary" isDisabled={s.busy || s.form.name.trim() === ''} onPress={onSave}>Save</Button>
          </>
        )}
      </DialogFooter>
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
    <Modal isOpen isDirty={creditsDirty(s)} className={`react-aria-Modal ${styles.modal}`} onOpenChange={(o) => { if (!o) onClose(); }}>
      <Dialog>
        <Heading slot="title">Credits and rights</Heading>
        <CreditsView s={s} dispatch={dispatch} onSave={() => void saveEntry(kine, s, stream, dispatch)} onDelete={(id) => void deleteEntry(kine, id, stream, dispatch)} onClose={onClose} onWriteManifest={() => void writeManifest(kine, dispatch)} />
      </Dialog>
    </Modal>
  );
}
