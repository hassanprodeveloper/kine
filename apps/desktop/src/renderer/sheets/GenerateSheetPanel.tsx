// "Generate with AI" side panel (W12, reference/canvas-node-spec.html "New look · <name>" / "New variant · <name>"): name,
// description, reference images, Generation (Model, Skills, Output), Cancel and Generate sheet. Generate sheet first asks
// Claude for the prompt (`sheet.writePrompt`, nothing is created); the written prompt then shows in an editable field of the
// description's `k-input` type (A-9) and the same button sends `sheet.generate` for a new named variant (A-32).
// Shown in the shared dialog shell so G1 holds: focus moves in, Tab stays inside, Esc closes, focus returns to the opener.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CatalogModelsResult } from '@kine/schema';
import { getKine } from '../kine';
import { Icon } from '../shell/icons';
import { SkillPicker } from '../skills/SkillPicker';
import { Badge, Input, TextArea } from '../ui';
import { Dialog } from './Dialog';

/** Output line per type (reference/canvas-node-spec.html). */
export const OUTPUT: Record<string, string> = {
  character: 'One image: front (no head), back, face',
  prop: 'One image: front, side, back, detail',
  location: 'One wide establishing image, 16:9',
};

/** Panel title and field labels: a character gets a look, the other types a variant. */
export const panelCopy = (kind: string, subjectName: string) =>
  kind === 'character'
    ? { title: `New look · ${subjectName}`, nameLabel: 'Look name', descLabel: 'Describe the look' }
    : { title: `New variant · ${subjectName}`, nameLabel: 'Variant name', descLabel: 'Describe the variant' };

export interface GenerateSheetPanelViewProps {
  kind: string;
  subjectName: string;
  name: string;
  description: string;
  /** The prompt Claude wrote; null until then. */
  prompt: string | null;
  modelName: string;
  /** The Skills row picker (`sheet.writePrompt`, saved per sheet node); the drawn "Sheet rules" chip when absent. */
  skills?: ReactNode;
  /** Names of the subject's locked variants, attached automatically. */
  lockedNames: string[];
  busy: boolean;
  error: string | null;
  onName(v: string): void;
  onDescription(v: string): void;
  onPrompt(v: string): void;
  onCancel(): void;
  onGenerate(): void;
}

/** The first available image model; a model switched off (PV2) or without a valid key is never picked (A-32). */
export function pickSheetModel(r: CatalogModelsResult) {
  const usable = new Set(r.availability.filter((a) => a.available).map((a) => a.modelId));
  return r.models.find((m) => m.modality === 'image' && usable.has(m.id));
}

export function GenerateSheetPanelView(p: GenerateSheetPanelViewProps) {
  const copy = panelCopy(p.kind, p.subjectName);
  const prompt = p.prompt;
  return (
    <>
      <div className="k-section">
        <div className="k-field">
          <label className="k-field__label" htmlFor="generate-sheet-name">
            {copy.nameLabel}
          </label>
          <Input id="generate-sheet-name" value={p.name} disabled={p.busy} onChange={(e) => p.onName(e.target.value)} />
        </div>
        <div className="k-field">
          <label className="k-field__label" htmlFor="generate-sheet-description">
            {copy.descLabel}
          </label>
          <TextArea id="generate-sheet-description" rows={4} value={p.description} disabled={p.busy} onChange={(e) => p.onDescription(e.target.value)} />
          <span className="k-field__help">Claude turns this into the sheet prompt. You can edit it before generating.</span>
        </div>
        {prompt !== null ? (
          <div className="k-field">
            <label className="k-field__label" htmlFor="generate-sheet-prompt">
              Sheet prompt
            </label>
            <TextArea id="generate-sheet-prompt" rows={6} value={prompt} disabled={p.busy} onChange={(e) => p.onPrompt(e.target.value)} />
          </div>
        ) : null}
      </div>
      <div className="k-section">
        <div className="k-overline">Reference images</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            className="k-btn k-btn--outline k-btn--sm"
            type="button"
            disabled
          >
            <Icon name="plus" size={16} />
            Add
          </button>
        </div>
        <span className="k-field__help">
          {p.lockedNames.length === 0
            ? 'Add as many as you need.'
            : `Add as many as you need. The locked ${p.lockedNames.join(', ')} ${p.lockedNames.length === 1 ? 'sheet is' : 'sheets are'} attached automatically.`}
        </span>
      </div>
      <div className="k-section">
        <div className="k-overline">Generation</div>
        <div className="k-prop">
          <span className="k-prop__label">Model</span>
          <span className="k-prop__value">{p.modelName}</span>
        </div>
        <div className="k-prop">
          <span className="k-prop__label">Skills</span>
          {p.skills ?? (
            <span style={{ display: 'flex', gap: 6 }}>
              <span className="k-mini k-mini--on">Sheet rules</span>
            </span>
          )}
        </div>
        <div className="k-prop">
          <span className="k-prop__label">Output</span>
          <span className="k-prop__value">{OUTPUT[p.kind] ?? OUTPUT['character']}</span>
        </div>
      </div>
      {p.error !== null ? (
        <div className="k-section" role="alert">
          <Badge tone="danger">{p.error}</Badge>
        </div>
      ) : null}
      <div className="k-dialog__actions">
        <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={p.onCancel}>
          Cancel
        </button>
        <button
          className="k-btn k-btn--primary k-btn--sm"
          type="button"
          disabled={p.busy || p.name.trim() === '' || (prompt !== null && prompt.trim() === '')}
          onClick={p.onGenerate}
        >
          <Icon name="sparkle" size={15} />
          Generate sheet
        </button>
      </div>
    </>
  );
}

export interface GenerateSheetPanelProps {
  projectId: string;
  subjectId: string;
  subjectName: string;
  kind: string;
  /** Prefilled variant name (A-30 numbering); the user can change it. */
  defaultName: string;
  lockedNames: string[];
  /** DL-84 (S12-T03): the variant this dialog makes the sheet of; without it a variant is created first (S12-T04 replaces this). */
  lookId?: string;
  onClose(): void;
  /** The new variant is created by the engine, so the node learns of it from the project stream. */
}

export function GenerateSheetPanel({ projectId, subjectId, subjectName, kind, defaultName, lockedNames, lookId: givenLookId, onClose }: GenerateSheetPanelProps) {
  const stream = `project:${projectId}` as const;
  const [name, setName] = useState(defaultName);
  const [description, setDescription] = useState('');
  const [prompt, setPrompt] = useState<string | null>(null);
  const [modelId, setModelId] = useState<string | null>(null);
  const [modelName, setModelName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

  // The image model shown and sent: the first usable image model of the catalog (A-32).
  useEffect(() => {
    let live = true;
    getKine()
      .query('catalog.models', {}, 'app')
      .then((r) => {
        if (!live) return;
        const pick = pickSheetModel(r);
        if (pick !== undefined) {
          setModelId(pick.id);
          setModelName(pick.displayName);
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  // DL-84: the sheet commands target a variant, so the named variant is created first (once), then written and generated.
  // S12-T04 replaces this panel; this keeps the renderer compiling and working meanwhile.
  const lookRef = useRef<string | null>(null);
  const ensureLook = async (): Promise<string> => {
    if (givenLookId !== undefined) return givenLookId;
    if (lookRef.current !== null) return lookRef.current;
    const created = await getKine().command('look.create', { subjectId, name: name.trim(), description }, stream);
    const id = (created as { lookId?: string } | null)?.lookId ?? '';
    lookRef.current = id;
    return id;
  };
  const go = (): void => {
    setBusy(true);
    setError(null);
    if (prompt === null) {
      ensureLook()
        .then((lookId) => getKine().command('sheet.writePrompt', { lookId, referenceAssetIds: [], skillIds: [], ...(modelId !== null ? { modelId } : {}) }, stream))
        .then((r) => {
          setPrompt(r.prompt);
          setBusy(false);
        })
        .catch((err: unknown) => {
          setError(message(err));
          setBusy(false);
        });
      return;
    }
    ensureLook()
      .then((lookId) => getKine().command('sheet.generate', { lookId, prompt: prompt.trim(), ...(modelId !== null ? { modelId } : {}) }, stream))
      .then(() => onClose())
      .catch((err: unknown) => {
        setError(message(err));
        setBusy(false);
      });
  };
  return (
    <Dialog title={panelCopy(kind, subjectName).title} onClose={onClose}>
      <GenerateSheetPanelView
        kind={kind}
        subjectName={subjectName}
        name={name}
        description={description}
        prompt={prompt}
        modelName={modelName}
        skills={<SkillPicker label="Skills" variant="chips" scope={{ projectId, targetId: subjectId, stepId: 'sheet.writePrompt' }} />}
        lockedNames={lockedNames}
        busy={busy}
        error={error}
        onName={setName}
        onDescription={setDescription}
        onPrompt={setPrompt}
        onCancel={onClose}
        onGenerate={go}
      />
    </Dialog>
  );
}
