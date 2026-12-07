// "Generate with AI" dialog (W12, DL-85; reference/canvas-node-spec.html "New look" panel, changed by DL-85): opens for one variant
// (`lookId`), no name field. Step 1: a kit Model select of the usable image models, "Describe the look" (required), "Generate prompt"
// (`sheet.writePrompt`, the prompt field shows "Claude is writing the prompt…" with an indeterminate bar). Step 2: edit the prompt,
// "Generate sheet" (`sheet.generate`) and close. The draft lives in the store (`sheet-drafts.ts`), so closing keeps Claude writing.
// Shown in the shared dialog shell so G1 holds: focus moves in, Tab stays inside, Esc closes, focus returns to the opener.
// A-xx (S12-T04): the no-usable-model hint is "Add an image provider key in Settings → Providers" (DL-85 (2)) (nearest `k-field__help`).
import { useEffect, useState, type ReactNode } from 'react';
import type { CatalogModelsResult } from '@kine/schema';
import { getKine } from '../kine';
import { Icon } from '../shell/icons';
import { SkillPicker } from '../skills/SkillPicker';
import { useKine } from '../store';
import { clearSheetDraft, lastSheetModelId, patchSheetDraft, rememberSheetModel, selectSheetDraft, writeSheetPrompt, type SheetDraft } from '../store/sheet-drafts';
import { Badge } from '../ui';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal, ProgressBar, Select, SelectItem, TextArea } from '../ui/kit';
import styles from './SheetPanels.module.css';
import { DraftFirstCheck, draftOverride, draftQuoteLines, NO_DRAFT_SIZE_HINT, useDraftDefault } from '../canvas/GenerationForm';
import { quoteLabel } from '@kine/schema';

/** Output line per type (reference/canvas-node-spec.html). */
export const OUTPUT: Record<string, string> = {
  character: 'One image: front (no head), back, face',
  prop: 'One image: front, side, back, detail',
  location: 'One wide establishing image, 16:9',
};

export const NO_IMAGE_MODEL = 'No image model chosen';
export const NO_MODEL_HINT = 'Add an image provider key in Settings → Providers';
export const WRITING_PLACEHOLDER = 'Claude is writing the prompt…';

/** Dialog title and the description label: a character gets a look, the other types a variant. */
export const panelCopy = (kind: string, subjectName: string, variantName: string) => ({
  title: `Generate sheet · ${subjectName} · ${variantName}`,
  descLabel: kind === 'character' ? 'Describe the look' : 'Describe the variant',
});

export interface SheetModelOption {
  id: string;
  name: string;
}

export interface GenerateSheetPanelViewProps {
  kind: string;
  draft: SheetDraft;
  /** Usable image models; empty = none (hint shown, both buttons disabled). */
  models: SheetModelOption[];
  /** The model shown selected. */
  modelId: string | null;
  /** The Skills row picker; the drawn "Sheet rules" chip when absent. */
  skills?: ReactNode;
  /** Names of the subject's locked variants, attached automatically. */
  lockedNames: string[];
  onDescription(v: string): void;
  onModel(v: string): void;
  onPrompt(v: string): void;
  onCancel(): void;
  onWritePrompt(): void;
  onGenerate(): void;
  /** Draft first (DL-115): the box, whether the model has a `size` param (else the hint) and the quote lines. */
  draftFirst?: { checked: boolean; hasSize: boolean; lines: string[]; onChange(v: boolean): void };
  /** `sheet.generate` failure, shown with the draft's own error. */
  sendError?: string | null;
}

/** The usable image models of the catalog: not switched off (PV2), with a valid key. */
export function usableSheetModels(r: CatalogModelsResult): SheetModelOption[] {
  const usable = new Set(r.availability.filter((a) => a.available).map((a) => a.modelId));
  return r.models.filter((m) => m.modality === 'image' && usable.has(m.id)).map((m) => ({ id: m.id, name: m.displayName }));
}

/** The first available image model; a model switched off (PV2) or without a valid key is never picked (A-32). */
export function pickSheetModel(r: CatalogModelsResult) {
  const first = usableSheetModels(r)[0];
  return first === undefined ? undefined : r.models.find((m) => m.id === first.id);
}

/** Default model (DL-85, DL-102): the last one used this session if still usable, else the Settings default image model if usable, else the first usable. */
export const defaultSheetModel = (models: SheetModelOption[], last: string | null, configured: string | null = null): string | null =>
  (models.find((m) => m.id === last) ?? models.find((m) => m.id === configured) ?? models[0])?.id ?? null;

/** The `sheet.generate` / `sheet.quote` payload parts for the Draft first box (only when it differs from the project default). */
export const sheetDraftPart = draftOverride;

export function GenerateSheetPanelView(p: GenerateSheetPanelViewProps) {
  const d = p.draft;
  const writing = d.status === 'writing';
  const noModel = p.models.length === 0;
  const showPrompt = writing || d.prompt !== null;
  const error = p.sendError ?? d.error;
  return (
    <>
      <DialogBody className={styles['body']}>
        <div className={styles['section']}>
          <Select
            id="generate-sheet-model"
            label="Model"
            items={p.models}
            selectedKey={p.modelId}
            isDisabled={noModel || writing}
            onSelectionChange={(k) => { if (k !== null) p.onModel(String(k)); }}
          >
            {(m) => <SelectItem id={m.id} textValue={m.name}>{m.name}</SelectItem>}
          </Select>
          {noModel ? <span id="generate-sheet-no-model" className="k-field__help">{NO_MODEL_HINT}</span> : null}
          <TextArea
            id="generate-sheet-description"
            label={p.kind === 'character' ? 'Describe the look' : 'Describe the variant'}
            isRequired
            value={d.description}
            isDisabled={writing}
            onChange={p.onDescription}
            description="Claude turns this into the sheet prompt. You can edit it before generating."
          />
          {showPrompt ? (
            <>
              <TextArea
                id="generate-sheet-prompt"
                label="Sheet prompt"
                value={writing ? '' : (d.prompt ?? '')}
                placeholder={writing ? WRITING_PLACEHOLDER : undefined}
                isDisabled={writing}
                onChange={p.onPrompt}
              />
              {writing ? <ProgressBar aria-label={WRITING_PLACEHOLDER} showValue={false} isIndeterminate /> : null}
            </>
          ) : null}
        </div>
        <div className={styles['section']}>
          <div className="k-overline">Reference images</div>
          <div style={{ display: 'flex', gap: 'var(--spacing-2)', flexWrap: 'wrap' }}>
            <Button variant="secondary" size="sm" isDisabled>
              <Icon name="plus" size={16} />
              <span>Add</span>
            </Button>
          </div>
          <span className="k-field__help">
            {p.lockedNames.length === 0
              ? 'Add as many as you need.'
              : `Add as many as you need. The locked ${p.lockedNames.join(', ')} ${p.lockedNames.length === 1 ? 'sheet is' : 'sheets are'} attached automatically.`}
          </span>
        </div>
        <div className={styles['section']}>
          <div className="k-overline">Generation</div>
          <div className="k-prop">
            <span className="k-prop__label">Skills</span>
            <span className="k-prop__value">
              {p.skills ?? (
                <span style={{ display: 'flex', gap: 'var(--spacing-2)' }}>
                  <span className="k-mini k-mini--on">Sheet rules</span>
                </span>
              )}
            </span>
          </div>
          {p.draftFirst === undefined ? null : (
            <DraftFirstCheck
              checked={p.draftFirst.hasSize && p.draftFirst.checked}
              onChange={p.draftFirst.onChange}
              lines={p.draftFirst.lines}
              {...(p.draftFirst.hasSize ? {} : { hint: NO_DRAFT_SIZE_HINT })}
            />
          )}
          <div className="k-prop">
            <span className="k-prop__label">Output</span>
            <span className="k-prop__value">{OUTPUT[p.kind] ?? OUTPUT['character']}</span>
          </div>
        </div>
        {error !== null ? (
          <div className={styles['section']} role="alert">
            <Badge tone="danger">{error}</Badge>
          </div>
        ) : null}
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onPress={p.onCancel}>
          Cancel
        </Button>
        <Button variant="secondary" isDisabled={noModel || writing || d.description.trim() === ''} onPress={p.onWritePrompt}>
          Generate prompt
        </Button>
        <Button
          variant="primary"
          aria-describedby={noModel ? 'generate-sheet-no-model' : undefined}
          title={noModel ? NO_IMAGE_MODEL : undefined}
          isDisabled={noModel || writing || d.prompt === null || d.prompt.trim() === ''}
          onPress={p.onGenerate}
        >
          <Icon name="sparkle" size={15} />
          <span>Generate sheet</span>
        </Button>
      </DialogFooter>
    </>
  );
}

export interface GenerateSheetPanelProps {
  projectId: string;
  subjectId: string;
  subjectName: string;
  kind: string;
  /** The variant this dialog makes the sheet of (DL-84). */
  lookId: string;
  variantName: string;
  lockedNames: string[];
  onClose(): void;
}

export function GenerateSheetPanel({ projectId, subjectId, subjectName, kind, lookId, variantName, lockedNames, onClose }: GenerateSheetPanelProps) {
  const draft = useKine((s) => selectSheetDraft(s, lookId));
  const [models, setModels] = useState<SheetModelOption[]>([]);
  const [sendError, setSendError] = useState<string | null>(null);
  const configured = useKine((s) => s.app.settings?.defaults?.imageModel ?? null);

  useEffect(() => {
    let live = true;
    getKine()
      .query('catalog.models', {}, 'app')
      .then((r) => {
        if (live) setModels(usableSheetModels(r));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const projectDefault = useDraftDefault();
  const [draftPick, setDraftPick] = useState<boolean | null>(null);
  const [hasSize, setHasSize] = useState(true);
  const [lines, setLines] = useState<string[]>([]);
  const draftOn = hasSize && (draftPick ?? projectDefault);
  const modelId = draft.modelId !== null && models.some((m) => m.id === draft.modelId) ? draft.modelId : defaultSheetModel(models, lastSheetModelId(), configured);
  useEffect(() => {
    if (modelId === null) return;
    let live = true;
    const k = getKine();
    void k.query('catalog.models', {}, 'app').then((r) => live && setHasSize(r.models.find((m) => m.id === modelId)?.params.some((x) => x.key === 'size') ?? true), () => undefined);
    k.query('sheet.quote', { lookId, modelId, ...draftOverride(draftOn, projectDefault) }, `project:${projectId}`).then(
      (q) => live && setLines(draftQuoteLines(q, draftOn).length > 0 ? draftQuoteLines(q, draftOn) : [quoteLabel(q)]),
      () => live && setLines([]),
    );
    return () => {
      live = false;
    };
  }, [lookId, modelId, draftOn, projectDefault, projectId]);
  const send = (): void => {
    if (modelId === null || draft.prompt === null) return;
    setSendError(null);
    getKine()
      .command('sheet.generate', { lookId, modelId, description: draft.description.trim(), prompt: draft.prompt.trim(), ...draftOverride(draftOn, projectDefault) }, `project:${projectId}`)
      .then(() => {
        rememberSheetModel(modelId);
        clearSheetDraft(lookId);
        onClose();
      })
      .catch((err: unknown) => setSendError(err instanceof Error ? err.message : String(err)));
  };
  return (
    <Modal isOpen isDirty={false} className={`react-aria-Modal ${styles['modal']}`} onOpenChange={(o) => { if (!o) onClose(); }}>
      <Dialog>
        <Heading slot="title">{panelCopy(kind, subjectName, variantName).title}</Heading>
        <GenerateSheetPanelView
        kind={kind}
        draft={draft}
        models={models}
        modelId={modelId}
        skills={<SkillPicker label="Skills" variant="chips" scope={{ projectId, targetId: subjectId, stepId: 'sheet.writePrompt' }} />}
        lockedNames={lockedNames}
        sendError={sendError}
        onDescription={(v) => patchSheetDraft(lookId, { description: v })}
        onModel={(v) => patchSheetDraft(lookId, { modelId: v })}
        onPrompt={(v) => patchSheetDraft(lookId, { prompt: v })}
        onCancel={onClose}
        onWritePrompt={() => {
          if (modelId !== null) void writeSheetPrompt(projectId, lookId, modelId);
        }}
        onGenerate={send}
        draftFirst={{ checked: draftOn, hasSize, lines, onChange: setDraftPick }}
      />
      </Dialog>
    </Modal>
  );
}
