// Inspect and revise a sheet (DL-98 (2), (3); A-106): one `Dialog` on the shared shell. "Inspect" runs `sheet.inspect` (Claude looks at the
// sheet; `Progress` indeterminate and "Claude is inspecting…" while it runs) and lists the issues as a checklist with the suggestions.
// The instruction is a kit TextArea; the extend presets are one kit ToggleButtonGroup (a preset sends mode `extend`); the kit Model select
// lists image models that take a reference image. "Revise sheet" sends `sheet.revise`.
import { useEffect, useState } from 'react';
import type { CatalogModelsResult, SheetInspectOutput } from '@kine/schema';
import { getKine } from '../kine';
import { Badge } from '../ui';
import { Button, Checkbox, Dialog, DialogBody, DialogFooter, Heading, Modal, ProgressBar, Select, SelectItem, TextArea, ToggleButton, ToggleButtonGroup } from '../ui/kit';
import css from './VariantSection.module.css';
import styles from './SheetPanels.module.css';

export const INSPECTING = 'Claude is inspecting…';

/** The extend presets (ids as `SHEET_EXTEND_PRESETS` in core; the engine expands the id into its text). */
export const EXTEND_PRESETS = [
  { id: 'expressions', label: 'Expressions' },
  { id: 'poses', label: 'Poses' },
  { id: 'turnaround', label: 'Turnaround' },
  { id: 'detail', label: 'Detail panel' },
] as const;

/** Image models that take a reference image and are usable (A-106). */
export function referenceModels(r: CatalogModelsResult): { id: string; name: string }[] {
  const usable = new Set(r.availability.filter((a) => a.available).map((a) => a.modelId));
  return r.models.filter((m) => m.modality === 'image' && m.capabilities.refs.images > 0 && usable.has(m.id)).map((m) => ({ id: m.id, name: m.displayName }));
}

export interface TickedIssue {
  category: string;
  note: string;
  region?: string | undefined;
}

/** The typed instruction, then one `- <category>: <note>` line per ticked issue (` (region: <region>)` when present). Until S20 stores issues (DL-98). */
export function instructionWithIssues(typed: string, issues: TickedIssue[]): string {
  const lines = issues.map((x) => `- ${x.category}: ${x.note}${x.region !== undefined && x.region !== '' ? ` (region: ${x.region})` : ''}`);
  return [typed.trim(), ...lines].filter((x) => x !== '').join('\n');
}

export interface RevisePayloadInput {
  lookId: string;
  fromTakeId: string;
  instruction: string;
  preset: string | null;
  issues: TickedIssue[];
  modelId: string | null;
}

/** The `sheet.revise` payload: a preset is an extend, otherwise a revise. */
export function revisePayload(i: RevisePayloadInput) {
  return {
    lookId: i.lookId,
    fromTakeId: i.fromTakeId,
    instruction: i.preset ?? instructionWithIssues(i.instruction, i.issues),
    mode: i.preset !== null ? ('extend' as const) : ('revise' as const),
    ...(i.modelId !== null ? { modelId: i.modelId } : {}),
  };
}

export interface RevisePanelViewProps {
  inspecting: boolean;
  result: SheetInspectOutput | null;
  inspectError: string | null;
  ticked: ReadonlySet<number>;
  instruction: string;
  preset: string | null;
  models: { id: string; name: string }[];
  modelId: string | null;
  busy: boolean;
  error: string | null;
  onInspect(): void;
  onTick(n: number, on: boolean): void;
  onInstruction(v: string): void;
  onPreset(id: string | null): void;
  onModel(id: string): void;
  onCancel(): void;
  onRevise(): void;
}

export function RevisePanelView(p: RevisePanelViewProps) {
  const ready = (p.preset !== null || p.instruction.trim() !== '') && !p.busy;
  return (
    <>
      <DialogBody className={styles['body']}>
        <div className={styles['section']}>
          <div className="k-overline">Inspect</div>
          {p.inspecting ? (
            <div className={css['stack']}>
              <span>{INSPECTING}</span>
              <ProgressBar aria-label={INSPECTING} showValue={false} isIndeterminate />
            </div>
          ) : p.result !== null ? (
            <div className={css['stack']} data-testid="inspect-result">
              {p.result.issues.length === 0 ? <span className="k-field__help">No issues found.</span> : null}
              {p.result.issues.map((issue, n) => (
                <div key={n} className={styles['row']} data-testid="inspect-issue">
                  <Checkbox isSelected={p.ticked.has(n)} onChange={(on) => p.onTick(n, on)}>
                    {issue.note}
                  </Checkbox>
                  <Badge tone={issue.severity === 'high' ? 'danger' : 'neutral'}>{issue.severity}</Badge>
                </div>
              ))}
              {p.result.suggestions.length > 0 ? (
                <ul className="k-field__help" data-testid="inspect-suggestions">
                  {p.result.suggestions.map((s, n) => (
                    <li key={n}>{s}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : (
            <Button variant="secondary" onPress={p.onInspect}>
              Inspect
            </Button>
          )}
          {p.inspectError !== null ? <span className="k-field__help" role="alert">{p.inspectError}</span> : null}
        </div>
        <div className={styles['section']}>
          <TextArea id="revise-instruction" label="What should change?" value={p.instruction} isDisabled={p.preset !== null || p.busy} onChange={p.onInstruction} />
          <div className="k-overline">Extend</div>
          <ToggleButtonGroup
            aria-label="Extend"
            selectionMode="single"
            isDisabled={p.busy}
            selectedKeys={p.preset !== null ? [p.preset] : []}
            onSelectionChange={(keys) => p.onPreset([...keys][0] !== undefined ? String([...keys][0]) : null)}
          >
            {EXTEND_PRESETS.map((x) => (
              <ToggleButton key={x.id} id={x.id} variant="secondary" data-preset={x.id}>
                {x.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <Select id="revise-model" label="Model" items={p.models} selectedKey={p.modelId} isDisabled={p.models.length === 0 || p.busy} onSelectionChange={(k) => { if (k !== null) p.onModel(String(k)); }}>
            {(m) => <SelectItem id={m.id} textValue={m.name}>{m.name}</SelectItem>}
          </Select>
          {p.models.length === 0 ? <span className="k-field__help">No listed image model takes a reference image; the default model is used.</span> : null}
          {p.error !== null ? (
            <span className="k-field__help" role="alert">
              {p.error}
            </span>
          ) : null}
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onPress={p.onCancel}>
          Cancel
        </Button>
        <Button variant="primary" isDisabled={!ready} onPress={p.onRevise}>
          Revise sheet
        </Button>
      </DialogFooter>
    </>
  );
}

export interface RevisePanelProps {
  projectId: string;
  lookId: string;
  /** The version to inspect and revise from. */
  fromTakeId: string;
  variantName: string;
  /** Start the inspection when the dialog opens ("Inspect" button of the variant). */
  autoInspect: boolean;
  onClose(): void;
}

export function RevisePanel({ projectId, lookId, fromTakeId, variantName, autoInspect, onClose }: RevisePanelProps) {
  const [inspecting, setInspecting] = useState(false);
  const [result, setResult] = useState<SheetInspectOutput | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<number>>(new Set());
  const [instruction, setInstruction] = useState('');
  const [preset, setPreset] = useState<string | null>(null);
  const [models, setModels] = useState<{ id: string; name: string }[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stream = `project:${projectId}` as const;

  const inspect = (): void => {
    setInspecting(true);
    setInspectError(null);
    getKine()
      .command('sheet.inspect', { lookId, takeId: fromTakeId }, stream)
      .then((r) => setResult(r))
      .catch((e: unknown) => setInspectError(e instanceof Error ? e.message : String(e)))
      .finally(() => setInspecting(false));
  };

  useEffect(() => {
    let live = true;
    getKine()
      .query('catalog.models', {}, 'app')
      .then((r) => {
        if (live) setModels(referenceModels(r));
      })
      .catch(() => undefined);
    if (autoInspect) inspect();
    return () => {
      live = false;
    };
  }, []);

  const modelId = chosen !== null && models.some((m) => m.id === chosen) ? chosen : (models[0]?.id ?? null);
  const revise = (): void => {
    setBusy(true);
    setError(null);
    const issues = [...ticked].sort((a, b) => a - b).flatMap((n) => result?.issues[n] ?? []);
    getKine()
      .command('sheet.revise', revisePayload({ lookId, fromTakeId, instruction, preset, issues, modelId }), stream)
      .then(onClose)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };

  return (
    <Modal isOpen isDirty={instruction.trim() !== '' || preset !== null || ticked.size > 0} className={`react-aria-Modal ${styles['modal']}`} onOpenChange={(o) => { if (!o) onClose(); }}>
      <Dialog>
        <Heading slot="title">{`Revise sheet · ${variantName}`}</Heading>
        <RevisePanelView
        inspecting={inspecting}
        result={result}
        inspectError={inspectError}
        ticked={ticked}
        instruction={instruction}
        preset={preset}
        models={models}
        modelId={modelId}
        busy={busy}
        error={error}
        onInspect={inspect}
        onTick={(n, on) => setTicked((s) => { const next = new Set(s); if (on) next.add(n); else next.delete(n); return next; })}
        onInstruction={setInstruction}
        onPreset={setPreset}
        onModel={setChosen}
        onCancel={onClose}
        onRevise={revise}
      />
      </Dialog>
    </Modal>
  );
}
