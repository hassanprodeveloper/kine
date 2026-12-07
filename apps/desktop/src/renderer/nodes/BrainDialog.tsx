// The Brain dialog (FB1-T03, DL-134 (2), spec 18 §2 "UI"): Provider, Model and Effort as kit Selects over `brain.options`.
// `film` mode sends `film.setBrain` with the changed fields; `draft` mode hands the value back (New film).
import { memo, useEffect, useState } from 'react';
import type { BrainSettings, QueryMap } from '@kine/schema';
import { getKine } from '../kine';
import { useKine } from '../store';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal, Select, SelectItem, TextField } from '../ui/kit';
import styles from './BrainDialog.module.css';

export type BrainOptions = QueryMap['brain.options']['result'];
type Provider = BrainOptions['providers'][number];

/** "<provider displayName> · <model label> · <effort>" (spec 18 §2); an unlisted id shows as itself. */
export function brainSummary(brain: BrainSettings, options: BrainOptions): string {
  const p = options.providers.find((x) => x.id === brain.backend);
  const model = p === undefined || p.models === 'free-text' ? brain.model : (p.models.find((m) => m.id === brain.model)?.label ?? brain.model);
  return `${p?.displayName ?? brain.backend} · ${model} · ${brain.effort}`;
}

/** The provider rows: the listed ones plus the film's current backend when it is not listed. */
function providersFor(options: BrainOptions, current: BrainSettings): Provider[] {
  const listed = options.providers;
  return listed.some((p) => p.id === current.backend) ? listed : [...listed, { id: current.backend, displayName: current.backend, models: 'free-text', effortLevels: [current.effort] }];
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
}

export function BrainDialog({ mode, brain, options, onSaved, onClose }: BrainDialogProps) {
  const [draft, setDraft] = useState<BrainSettings>(brain);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // A-FB1-T03-1: a step of this film is running when any `llmRuns` entity of the store is running.
  const running = useKine((s) => Object.values(s.entities['llmRuns'] ?? {}).some((r) => (r as Record<string, unknown>)['status'] === 'running'));
  const providers = providersFor(options, brain);
  const provider = providers.find((p) => p.id === draft.backend) ?? providers[0]!;
  const off = running || saving;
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
                {p.displayName}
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
