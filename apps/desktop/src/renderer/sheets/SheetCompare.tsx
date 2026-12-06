// Compare two sheet versions and switch (DL-98 (1), (4), (5)): a `k-dialog` showing the chosen version beside the locked one, with
// "Use this version" and "Keep current"; and the confirm a replace needs when shots use the look ("Replace sheet?"). Both sit on the
// shared `Dialog` (reference/scene-approve-confirm.html pattern, A-85).
import { Button } from '../ui/kit';
import { Dialog } from './Dialog';
import css from './VariantSection.module.css';

export interface SheetVersion {
  id: string;
  number: number;
  assetId: string;
  /** The model that made it, '' when imported (the snapshot's takes carry no prompt, A-105). */
  model: string;
}

/** "v01" for take number 1 (DL-98: the files are `sheet_v01`, `sheet_v02`…). */
export const versionLabel = (n: number): string => `v${String(n).padStart(2, '0')}`;

/** Hover text of a version in the strip: its label and the model. */
export const versionTitle = (v: SheetVersion): string => (v.model === '' ? versionLabel(v.number) : `${versionLabel(v.number)} · ${v.model}`);

export interface SheetCompareViewProps {
  chosen: SheetVersion;
  /** The locked version, null when the look is not locked. */
  locked: SheetVersion | null;
  src(assetId: string): string;
  busy: boolean;
  error: string | null;
  /** False for a companion version (view and compare only, S19-T09). Default true. */
  canUse?: boolean;
  onUse(): void;
  onKeep(): void;
}

function Side({ label, v, src }: { label: string; v: SheetVersion; src: string }) {
  return (
    <figure className={css['stack']} data-testid="compare-side" data-version={versionLabel(v.number)}>
      <figcaption className="k-node__line">{label}</figcaption>
      <img className={css['image']} src={src} alt={`${label} ${versionLabel(v.number)}`} />
    </figure>
  );
}

export function SheetCompareView(p: SheetCompareViewProps) {
  return (
    <>
      <div className={css['compare']}>
        <Side label="This version" v={p.chosen} src={p.src(p.chosen.assetId)} />
        {p.locked !== null ? <Side label="Locked" v={p.locked} src={p.src(p.locked.assetId)} /> : null}
      </div>
      {p.error !== null ? (
        <p className="k-dialog__text" role="alert">
          {p.error}
        </p>
      ) : null}
      <div className="k-dialog__actions">
        <Button variant="secondary" onPress={p.onKeep}>
          Keep current
        </Button>
        {p.canUse === false ? null : (
          <Button variant="primary" isDisabled={p.busy} onPress={p.onUse}>
            Use this version
          </Button>
        )}
      </div>
    </>
  );
}

export function SheetCompare(p: SheetCompareViewProps & { title: string }) {
  return (
    <Dialog title={p.title} onClose={p.onKeep}>
      <SheetCompareView {...p} />
    </Dialog>
  );
}

export interface ReplaceSheetViewProps {
  /** Folder names of the shots that use the look. */
  shots: string[];
  busy: boolean;
  onCancel(): void;
  onReplace(): void;
}

export function ReplaceSheetView(p: ReplaceSheetViewProps) {
  return (
    <>
      <p className="k-dialog__text">Replace sheet? These shots keep their finished takes; new generations use the new sheet.</p>
      <ul className="k-dialog__text" data-testid="affected-shots">
        {p.shots.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
      <div className="k-dialog__actions">
        <Button variant="secondary" onPress={p.onCancel}>
          Cancel
        </Button>
        <Button variant="primary" isDisabled={p.busy} onPress={p.onReplace}>
          Replace
        </Button>
      </div>
    </>
  );
}

export function ReplaceSheetDialog(p: ReplaceSheetViewProps) {
  return (
    <Dialog title="Replace sheet" onClose={p.onCancel} role="alertdialog">
      <ReplaceSheetView {...p} />
    </Dialog>
  );
}
