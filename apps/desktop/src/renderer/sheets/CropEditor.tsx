// Panel crop editor (V14-T03, PLAN 2.09; A-V14-T03-3): the locked sheet with the headshot / front / back boxes outlined and the
// numbers editable in percent. Save sends `look.setCrops`; the engine checks the boxes lie inside the image.
import { useState } from 'react';
import type { PanelCrops } from '@kine/schema';
import { imageUrl } from '../cards/GenerationCard';
import { getKine } from '../kine';
import { Badge } from '../ui';
import { Button, NumberField } from '../ui/kit';
import { Dialog } from './Dialog';
import css from './CropEditor.module.css';

export const PANELS = [
  ['headshot', 'Headshot'],
  ['front', 'Front body'],
  ['back', 'Back'],
] as const;
type Panel = (typeof PANELS)[number][0];
const FIELDS = ['x', 'y', 'w', 'h'] as const;

/** Thirds, left to right front | back | headshot; same as the engine's `defaultCrops`. */
export const DEFAULT_CROPS: PanelCrops = {
  front: { x: 0, y: 0, w: 1 / 3, h: 1 },
  back: { x: 1 / 3, y: 0, w: 1 / 3, h: 1 },
  headshot: { x: 2 / 3, y: 0, w: 1 / 3, h: 1 },
};

export const cropsPayload = (lookId: string, crops: PanelCrops) => ({ lookId, crops });
const pct = (v: number): number => Math.round(v * 1000) / 10;

export interface CropEditorViewProps {
  src: string;
  crops: PanelCrops;
  busy: boolean;
  error: string | null;
  onChange(panel: Panel, field: (typeof FIELDS)[number], fraction: number): void;
  onReset(): void;
  onSave(): void;
  onCancel(): void;
}

export function CropEditorView(p: CropEditorViewProps) {
  return (
    <>
      <div className="k-dialog__text">
        <div className={css['stage']}>
          <img className={css['image']} src={p.src} alt="Locked sheet" />
          {PANELS.map(([key, label]) => {
            const b = p.crops[key];
            return <div key={key} className={css['box']} data-testid="crop-box" aria-label={label} style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }} />;
          })}
        </div>
        {PANELS.map(([key, label]) => (
          <div key={key} className={css['row']}>
            <span>{label}</span>
            {FIELDS.map((f) => (
              <NumberField
                key={f}
                label={f}
                aria-label={`${label} ${f} %`}
                minValue={0}
                maxValue={100}
                step={0.1}
                value={pct(p.crops[key][f])}
                isDisabled={p.busy}
                onChange={(n) => {
                  if (Number.isFinite(n)) p.onChange(key, f, n / 100);
                }}
              />
            ))}
          </div>
        ))}
        {p.error !== null ? (
          <div role="alert">
            <Badge tone="danger">{p.error}</Badge>
          </div>
        ) : null}
      </div>
      <div className="k-dialog__actions">
        <Button variant="secondary" isDisabled={p.busy} onPress={p.onReset}>
          Reset to thirds
        </Button>
        <Button variant="secondary" onPress={p.onCancel}>
          Cancel
        </Button>
        <Button variant="primary" isDisabled={p.busy} onPress={p.onSave}>
          Save
        </Button>
      </div>
    </>
  );
}

export interface CropEditorProps {
  projectId: string;
  lookId: string;
  assetId: string;
  initial: PanelCrops | null;
  onClose(): void;
}

export function CropEditor(p: CropEditorProps) {
  const [crops, setCrops] = useState<PanelCrops>(p.initial ?? DEFAULT_CROPS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const opening = p.initial ?? DEFAULT_CROPS;
  const dirty = PANELS.some(([k]) => FIELDS.some((f) => crops[k][f] !== opening[k][f]));
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await getKine().command('look.setCrops', cropsPayload(p.lookId, crops), `project:${p.projectId}`);
      p.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };
  return (
    <Dialog title="Crop panels" onClose={p.onClose} dirty={dirty} width={760}>
      <CropEditorView
        src={imageUrl(p.projectId, p.assetId)}
        crops={crops}
        busy={busy}
        error={error}
        onChange={(panel, field, v) => setCrops((c) => ({ ...c, [panel]: { ...c[panel], [field]: v } }))}
        onReset={() => setCrops(DEFAULT_CROPS)}
        onSave={() => void save()}
        onCancel={p.onClose}
      />
    </Dialog>
  );
}
