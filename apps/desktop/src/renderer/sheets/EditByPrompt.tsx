// Edit an element by prompt (V4-T04, DL-98 (3)(4)(5), A-V4-T04-1): under a locked variant's version strip, one instruction field and
// an **Edit** button sending `sheet.revise {lookId, instruction, mode: 'revise'}` (no `fromTakeId`: the engine revises from the locked
// sheet and adds a new version; the locked one stays locked until "Use this version"). The kit Model select lists reference-capable
// image models as in `RevisePanel`; the `sheet.quote` label shows the cost.
import { useEffect, useState } from 'react';
import { quoteLabel } from '@kine/schema';
import { getKine } from '../kine';
import { Button, Select, SelectItem, TextArea } from '../ui/kit';
import { referenceModels } from './RevisePanel';
import css from './VariantSection.module.css';

export const LOCK_FIRST = 'Lock a version first.';
export const NO_REFERENCE_MODEL = 'Pick a model that takes a reference image';

/** Why Edit is disabled for a reason other than an empty instruction or a busy engine (V4-T07, A-12). */
export const editDisabledReason = (locked: boolean, modelCount: number): string | null => (!locked ? LOCK_FIRST : modelCount === 0 ? NO_REFERENCE_MODEL : null);

/** The `sheet.revise` payload of an edit by prompt: no `fromTakeId`. */
export function editPayload(lookId: string, instruction: string, modelId: string | null) {
  return { lookId, instruction: instruction.trim(), mode: 'revise' as const, ...(modelId !== null ? { modelId } : {}) };
}

export interface EditByPromptViewProps {
  locked: boolean;
  instruction: string;
  models: { id: string; name: string }[];
  modelId: string | null;
  quote: string | null;
  busy: boolean;
  error: string | null;
  onInstruction(v: string): void;
  onModel(id: string): void;
  onEdit(): void;
}

export function EditByPromptView(p: EditByPromptViewProps) {
  const reason = editDisabledReason(p.locked, p.models.length);
  const ready = reason === null && p.instruction.trim() !== '' && !p.busy;
  return (
    <div className={`nodrag ${css['stack']}`} data-testid="edit-by-prompt">
      <div className="k-overline">Edit by prompt</div>
      <TextArea id="edit-by-prompt-text" label="Describe the change" value={p.instruction} isDisabled={!p.locked || p.busy} onChange={p.onInstruction} />
      <Select aria-label="Model" items={p.models} selectedKey={p.modelId} isDisabled={!p.locked || p.models.length === 0 || p.busy} onSelectionChange={(k) => { if (k !== null) p.onModel(String(k)); }}>
        {(m) => <SelectItem id={m.id} textValue={m.name}>{m.name}</SelectItem>}
      </Select>
      <div className={css['actions']}>
        <Button variant="secondary" isDisabled={!ready} aria-describedby={reason !== null ? 'edit-by-prompt-reason' : undefined} onPress={p.onEdit}>
          Edit
        </Button>
        {p.quote !== null ? <span className="k-field__help">{p.quote}</span> : null}
      </div>
      {reason !== null ? (
        <span id="edit-by-prompt-reason" className="k-field__help">
          {reason}
        </span>
      ) : null}
      {p.error !== null ? (
        <span className="k-field__help" role="alert">
          {p.error}
        </span>
      ) : null}
    </div>
  );
}

export interface EditByPromptProps {
  projectId: string;
  lookId: string;
  locked: boolean;
}

export function EditByPrompt({ projectId, lookId, locked }: EditByPromptProps) {
  const [instruction, setInstruction] = useState('');
  const [models, setModels] = useState<{ id: string; name: string }[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [quote, setQuote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stream = `project:${projectId}` as const;
  const modelId = chosen !== null && models.some((m) => m.id === chosen) ? chosen : (models[0]?.id ?? null);

  useEffect(() => {
    let live = true;
    getKine()
      .query('catalog.models', {}, 'app')
      .then((r) => {
        if (live) setModels(referenceModels(r));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!locked) return;
    let live = true;
    getKine()
      .query('sheet.quote', { lookId, ...(modelId !== null ? { modelId } : {}) }, stream)
      .then((q) => {
        if (live) setQuote(quoteLabel(q));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [lookId, modelId, locked]);

  const edit = (): void => {
    setBusy(true);
    setError(null);
    getKine()
      .command('sheet.revise', editPayload(lookId, instruction, modelId), stream)
      .then(() => setInstruction(''))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };

  return <EditByPromptView locked={locked} instruction={instruction} models={models} modelId={modelId} quote={quote} busy={busy} error={error} onInstruction={setInstruction} onModel={setChosen} onEdit={edit} />;
}
