// The Brain dialog (FB1-T03, DL-134 (2), spec 18 §2 "UI"): Provider, Model and Effort as kit Selects over `brain.options`.
// `film` mode sends `film.setBrain` with the changed fields; `draft` mode hands the value back (New film).
import { memo, useEffect, useRef, useState, type RefObject } from 'react';
import type { BrainSettings, QueryMap } from '@kine/schema';
import { getKine } from '../kine';
import { useKine } from '../store';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal, Select, SelectItem, Separator, TextField } from '../ui/kit';
import styles from './BrainDialog.module.css';

export type BrainOptions = QueryMap['brain.options']['result'];
type Provider = Omit<BrainOptions['providers'][number], 'status'> & { status: BrainOptions['providers'][number]['status'] | 'unavailable' };

/** "<provider displayName> · <model label> · <effort>" (spec 18 §2); an unlisted id shows as itself. */
export function brainSummary(brain: BrainSettings, options: BrainOptions): string {
  const p = options.providers.find((x) => x.id === brain.backend);
  const model = p === undefined || p.models === 'free-text' ? brain.model : (p.models.find((m) => m.id === brain.model)?.label ?? brain.model);
  return `${p?.displayName ?? brain.backend} · ${model} · ${brain.effort}`;
}

export type BrainState = QueryMap['brain.state']['result'];

/** The context state wording shared by the Brain row and dialog (spec 18 §4.6). */
export function brainStateText(session: BrainState['session']): string {
  if (session.state === 'none') return 'Not started';
  if (session.state === 'reset') return 'Reset';
  if (session.state === 'stale') return `Stale: ${session.rebuildReason ?? ''}`.trimEnd();
  return session.rebuildReason !== undefined ? `Rebuilt: ${session.rebuildReason}` : `Warm · ${session.turns} turns`;
}

/** The film's backend is listed by `brain.options` (spec 18 §5 "Unavailable backend"). */
export function brainAvailable(brain: BrainSettings, options: BrainOptions): boolean {
  return options.providers.some((p) => p.id === brain.backend);
}

/** The summary plus ` · ` and the context state, and why steps are paused when the backend is not available (the Film settings Brain row). */
export function brainRowText(brain: BrainSettings, options: BrainOptions, session: BrainState['session']): string {
  const text = `${brainSummary(brain, options)} · ${brainStateText(session)}`;
  return brainAvailable(brain, options) ? text : `${text} · Not available: film steps are paused`;
}

/** The Provider select item text (A-FB3-T02b-2). */
function providerLabel(p: Provider): string {
  if (p.status === 'unavailable') return `${p.id} (not available)`;
  return p.status === 'outdated' ? `${p.displayName} (update needed)` : p.displayName;
}

/** The film's brain session is warm: the store entry, else `brain.state` fetched once on open (A-FB2-T05-1). */
export function useBrainWarm(): boolean {
  const projectId = useKine((s) => s.ui.projectId) ?? '';
  const stored = useKine((s) => (s.entities['brain']?.[projectId] as { state?: string } | undefined)?.state);
  const [fetched, setFetched] = useState<string | null>(null);
  useEffect(() => {
    if (stored !== undefined) return;
    try {
      getKine()
        .query('brain.state', {}, `project:${projectId}`)
        .then((r) => setFetched(r.session.state), () => undefined);
    } catch {
      /* no client: no note */
    }
  }, [stored, projectId]);
  return (stored ?? fetched) === 'warm';
}

/** One static line under the editor of a dialog whose save rebuilds a warm session. */
export function WarmNote({ children }: { children: string }) {
  return <p className={styles.note}>{children}</p>;
}

/** The provider rows: the listed ones plus the film's current backend when it is not listed. */
function providersFor(options: BrainOptions, current: BrainSettings): Provider[] {
  const listed = options.providers;
  return listed.some((p) => p.id === current.backend) ? listed : [...listed, { id: current.backend, displayName: current.backend, status: 'unavailable', models: 'free-text', effortLevels: [current.effort] }];
}

/** Provider change: the first listed model and `medium` when listed, else the first level. */
function resetFor(p: Provider): { model: string; effort: string } {
  return { model: p.models === 'free-text' ? '' : (p.models[0]?.id ?? ''), effort: p.effortLevels.includes('medium') ? 'medium' : (p.effortLevels[0] ?? '') };
}

export interface BrainDialogProps {
  mode: 'film' | 'draft';
  brain: BrainSettings;
  options: BrainOptions;
  /** film mode: after `film.setBrain` resolved; draft mode: the chosen value. */
  onSaved(brain: BrainSettings): void;
  onClose(): void;
  /** film mode: the fetched `brain.state` (Context section); absent hides it. */
  state?: BrainState;
  /** film mode: after `brain.reset` resolved. */
  onReset?(): void;
}

export function BrainDialog({ mode, brain, options, onSaved, onClose, state, onReset }: BrainDialogProps) {
  const [draft, setDraft] = useState<BrainSettings>(brain);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // A-FB1-T03-1: a step of this film is running when any `llmRuns` entity of the store is running.
  const running = useKine((s) => Object.values(s.entities['llmRuns'] ?? {}).some((r) => (r as Record<string, unknown>)['status'] === 'running'));
  const bodyRef = useRef<HTMLDivElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const providers = providersFor(options, brain);
  const provider = providers.find((p) => p.id === draft.backend) ?? providers[0]!;
  const off = running || saving;
  const warm = mode === 'film' && state?.session.state === 'warm';
  const providerChanged = draft.backend !== brain.backend || draft.model !== brain.model;
  const reset = (): void => {
    setResetting(true);
    setResetError(null);
    getKine()
      .command('brain.reset', {})
      .then(
        () => {
          setResetting(false);
          setConfirming(false);
          // The pressed Reset context button is disabled now; focus the dialog's first control so Escape still closes it.
          requestAnimationFrame(() => bodyRef.current?.closest('[role=dialog]')?.querySelector('button')?.focus());
          onReset?.();
        },
        (err: unknown) => {
          setResetting(false);
          setResetError(err instanceof Error && err.message !== '' ? err.message : 'The context could not be reset');
        },
      );
  };
  const save = (): void => {
    if (mode === 'draft') {
      onSaved(draft);
      return;
    }
    const changed: Partial<BrainSettings> = {};
    if (draft.backend !== brain.backend) changed.backend = draft.backend;
    if (draft.model !== brain.model) changed.model = draft.model;
    if (draft.effort !== brain.effort) changed.effort = draft.effort;
    setSaving(true);
    setError(null);
    getKine()
      .command('film.setBrain', changed)
      .then(
        (r) => onSaved(r.brain),
        (err: unknown) => {
          setSaving(false);
          setError(err instanceof Error && err.message !== '' ? err.message : 'The brain could not be saved');
        },
      );
  };
  return (
    <>
    <Modal isOpen className={`react-aria-Modal ${styles.modal}`} onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog>
        <Heading slot="title">Brain</Heading>
        <DialogBody className={styles.body}>
          {running ? <p className={styles.note}>A step is running. Change the brain when it finishes.</p> : null}
          <Select
            label="Provider"
            selectedKey={provider.id}
            isDisabled={off}
            onSelectionChange={(k) => {
              const next = providers.find((p) => p.id === String(k));
              if (next !== undefined) setDraft({ backend: next.id, ...resetFor(next) });
            }}
          >
            {providers.map((p) => (
              <SelectItem key={p.id} id={p.id}>
                {providerLabel(p)}
              </SelectItem>
            ))}
          </Select>
          {provider.models === 'free-text' ? (
            <TextField label="Model" value={draft.model} isDisabled={off} onChange={(v) => setDraft({ ...draft, model: v })} />
          ) : (
            <Select label="Model" selectedKey={draft.model} isDisabled={off} onSelectionChange={(k) => setDraft({ ...draft, model: String(k) })}>
              {provider.models.map((m) => (
                <SelectItem key={m.id} id={m.id}>
                  {m.label}
                </SelectItem>
              ))}
            </Select>
          )}
          <Select
            label="Effort"
            description="Steps with their own effort keep it"
            selectedKey={draft.effort}
            isDisabled={off}
            onSelectionChange={(k) => setDraft({ ...draft, effort: String(k) })}
          >
            {provider.effortLevels.map((e) => (
              <SelectItem key={e} id={e}>
                {e}
              </SelectItem>
            ))}
          </Select>
          {warm && providerChanged ? <p className={styles.note}>Changing the provider or model starts a new session at the next step.</p> : null}
          {mode === 'film' && state !== undefined ? <ContextSection anchor={bodyRef} state={state} disabled={running || state.session.state === 'none' || state.session.state === 'reset'} onReset={() => { setResetError(null); setConfirming(true); }} /> : null}
          {error === null ? null : (
            <span className={styles.error} role="alert">
              {error}
            </span>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onPress={onClose}>
            Cancel
          </Button>
          <Button variant="primary" isDisabled={off || draft.model.trim() === ''} onPress={save}>
            Save
          </Button>
        </DialogFooter>
      </Dialog>
    </Modal>
      {confirming ? (
        <Modal isOpen className={`react-aria-Modal ${styles.modal}`} onOpenChange={(open) => { if (!open) setConfirming(false); }}>
          <Dialog role="alertdialog">
            <Heading slot="title">Reset context?</Heading>
            <DialogBody className={styles.body}>
              <p className={styles.note}>The next step starts a new session with the film's context and a short summary of earlier steps. Nothing in the film is deleted.</p>
              {resetError === null ? null : (
                <span className={styles.error} role="alert">
                  {resetError}
                </span>
              )}
            </DialogBody>
            <DialogFooter>
              <Button variant="secondary" onPress={() => setConfirming(false)}>
                Cancel
              </Button>
              <Button variant="primary" isDisabled={resetting} onPress={reset}>
                Reset
              </Button>
            </DialogFooter>
          </Dialog>
        </Modal>
      ) : null}
    </>
  );
}

/** The Context section (spec 18 §4.6): state, turns, estimated tokens, totals and the last cache hit, then Reset context. */
function ContextSection({ state, disabled, onReset, anchor }: { state: BrainState; disabled: boolean; onReset(): void; anchor: RefObject<HTMLDivElement | null> }) {
  const n = (v: number): string => v.toLocaleString();
  const rows: [string, string][] = [
    ['State', brainStateText(state.session)],
    ['Turns', n(state.session.turns)],
    ['Estimated tokens', n(state.session.estTokens)],
    ['Input', n(state.totals.input)],
    ['Output', n(state.totals.output)],
    ['Cache read', n(state.totals.cacheRead)],
    ['Cache write', n(state.totals.cacheWrite)],
    ['Last cache hit', state.lastHitRatio === null ? 'not reported' : `${Math.round(state.lastHitRatio * 100)}%`],
  ];
  return (
    <>
      <Separator className={`react-aria-Separator ${styles.sep}`} />
      <Heading level={3} className={styles.heading}>
        Context
      </Heading>
      <dl className={styles.rows}>
        {rows.map(([label, value]) => (
          <div key={label} className={styles.stat}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div ref={anchor}>
        <Button size="sm" isDisabled={disabled} onPress={onReset}>
          Reset context
        </Button>
      </div>
    </>
  );
}

/** The New film dialog's Brain row (DL-134): the summary at `brain.options.default` until changed, and the Brain button (draft mode). */
export const BrainRow = memo(function BrainRow({ brain, onChange }: { brain: BrainSettings | null; onChange(brain: BrainSettings | null): void }) {
  const [options, setOptions] = useState<BrainOptions | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    getKine()
      .query('brain.options', {})
      .then(setOptions, () => undefined);
  }, []);
  if (options === null) return null;
  const shown = brain ?? options.default;
  return (
    <div className={styles.row}>
      <span data-testid="new-film-brain">{brainSummary(shown, options)}</span>
      <Button size="sm" onPress={() => setOpen(true)}>
        Brain
      </Button>
      {open ? (
        <BrainDialog
          mode="draft"
          brain={shown}
          options={options}
          onSaved={(b) => {
            onChange(JSON.stringify(b) === JSON.stringify(options.default) ? null : b);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
  );
});
