// Panel crop editor (02 §3 panel_crops_json, Q-2-29): three draggable / resizable boxes (front, back, headshot) over the
// sheet image. Boxes are fractions 0..1 of the sheet; Save sends `look.update {lookId, panelCrops}` (allowed on locked
// looks). No crop image files are produced here (consumers arrive in slice 9).
import { useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { clampPanelCrops, defaultPanelCrops, MIN_CROP_SIZE, type CropBox, type PanelCrops } from '@kine/schema';
import { RotateCcw } from 'lucide-react';
import { getKine } from '../kine';
import { Badge, Button, ICON } from '../ui';
import { Dialog, dialogStyles as d } from './Dialog';
import styles from './CropEditor.module.css';

export type PanelName = keyof PanelCrops;
export const PANELS: readonly PanelName[] = ['front', 'back', 'headshot'];
export const PANEL_LABEL: Record<PanelName, string> = { front: 'Front', back: 'Back', headshot: 'Headshot' };
export type DragMode = 'move' | 'resize';

const bound = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** The box after dragging by (dx, dy) fractions of the sheet: `move` shifts it, `resize` moves its bottom-right corner. Always inside the sheet. */
export function dragBox(box: CropBox, mode: DragMode, dx: number, dy: number): CropBox {
  if (mode === 'move') return { ...box, x: bound(box.x + dx, 0, 1 - box.w), y: bound(box.y + dy, 0, 1 - box.h) };
  return { ...box, w: bound(box.w + dx, MIN_CROP_SIZE, 1 - box.x), h: bound(box.h + dy, MIN_CROP_SIZE, 1 - box.y) };
}

const pct = (v: number): string => `${v * 100}%`;

export interface CropEditorViewProps {
  imageUrl: string;
  crops: PanelCrops;
  busy: boolean;
  error: string | null;
  stageRef?: RefObject<HTMLDivElement | null>;
  onDragStart?(panel: PanelName, mode: DragMode, e: ReactPointerEvent<HTMLElement>): void;
  onDragMove?(e: ReactPointerEvent<HTMLElement>): void;
  onDragEnd?(): void;
  onSave(): void;
  onReset(): void;
  onCancel(): void;
}

export function CropEditorView(p: CropEditorViewProps) {
  return (
    <>
      <div className={d['body']}>
        <div className={`${styles['stage']} nodrag nowheel`} ref={p.stageRef} data-testid="crop-stage" onPointerMove={p.onDragMove} onPointerUp={p.onDragEnd} onPointerCancel={p.onDragEnd}>
          <img className={styles['image']} src={p.imageUrl} alt="Sheet" draggable={false} />
          {PANELS.map((name) => {
            const b = p.crops[name];
            return (
              <div
                key={name}
                className={`${styles['box']} ${styles[name] ?? ''}`}
                data-testid={`crop-${name}`}
                data-box={`${b.x},${b.y},${b.w},${b.h}`}
                style={{ left: pct(b.x), top: pct(b.y), width: pct(b.w), height: pct(b.h) }}
                onPointerDown={(e) => p.onDragStart?.(name, 'move', e)}
              >
                <span className={styles['label']}>{PANEL_LABEL[name]}</span>
                <span
                  className={styles['handle']}
                  data-testid={`crop-${name}-handle`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    p.onDragStart?.(name, 'resize', e);
                  }}
                />
              </div>
            );
          })}
        </div>
        {p.error !== null ? (
          <div role="alert">
            <Badge tone="danger">{p.error}</Badge>
          </div>
        ) : null}
      </div>
      <div className={d['actions']}>
        <Button variant="ghost" disabled={p.busy} onClick={p.onReset}>
          <RotateCcw {...ICON} /> Reset
        </Button>
        <Button variant="ghost" onClick={p.onCancel}>
          Cancel
        </Button>
        <Button variant="primary" disabled={p.busy} onClick={p.onSave}>
          Save
        </Button>
      </div>
    </>
  );
}

/** Persists the crops (clamped into the sheet) in `panel_crops_json` via `look.update`. */
export async function saveCrops(projectId: string, lookId: string, crops: PanelCrops): Promise<void> {
  await getKine().command('look.update', { lookId, panelCrops: clampPanelCrops(crops) }, `project:${projectId}`);
}

export interface CropEditorProps {
  projectId: string;
  lookId: string;
  /** `app-media://` URL of the sheet image. */
  imageUrl: string;
  /** Crops in effect (saved, or the default thirds). */
  initial: PanelCrops;
  onClose(): void;
}

interface Drag {
  panel: PanelName;
  mode: DragMode;
  x: number;
  y: number;
  start: CropBox;
}

export function CropEditor(p: CropEditorProps) {
  const [crops, setCrops] = useState<PanelCrops>(p.initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<Drag | null>(null);

  const onDragStart = (panel: PanelName, mode: DragMode, e: ReactPointerEvent<HTMLElement>): void => {
    drag.current = { panel, mode, x: e.clientX, y: e.clientY, start: crops[panel] };
    stageRef.current?.setPointerCapture?.(e.pointerId);
  };
  const onDragMove = (e: ReactPointerEvent<HTMLElement>): void => {
    const g = drag.current;
    const rect = stageRef.current?.getBoundingClientRect();
    if (g === null || rect === undefined || rect.width === 0 || rect.height === 0) return;
    const next = dragBox(g.start, g.mode, (e.clientX - g.x) / rect.width, (e.clientY - g.y) / rect.height);
    setCrops((c) => ({ ...c, [g.panel]: next }));
  };
  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await saveCrops(p.projectId, p.lookId, crops);
      p.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };
  return (
    <Dialog title="Panel crops" onClose={p.onClose}>
      <CropEditorView
        imageUrl={p.imageUrl}
        crops={crops}
        busy={busy}
        error={error}
        stageRef={stageRef}
        onDragStart={onDragStart}
        onDragMove={onDragMove}
        onDragEnd={() => {
          drag.current = null;
        }}
        onSave={() => void save()}
        onReset={() => setCrops(defaultPanelCrops())}
        onCancel={p.onClose}
      />
    </Dialog>
  );
}
