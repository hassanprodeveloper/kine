// "Upload sheet" panel (W12, reference/canvas-node-spec.html "Upload sheet"): a dashed "Choose file" well, the
// selected file with its size, Cancel and Add. The file comes from `sheet.probeUpload` (the engine opens the host file
// dialog, A-31); Add sends `sheet.upload {lookId, path}` for the variant the dialog opened for (DL-84, DL-85: no name field). Shown in the shared
// dialog shell so G1 holds: focus moves in, Tab stays inside, Esc closes, focus returns to the opener.
import { useState } from 'react';
import { getKine } from '../kine';
import { Icon } from '../shell/icons';
import { Badge } from '../ui';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal } from '../ui/kit';
import styles from './SheetPanels.module.css';

export interface PickedFile {
  path: string;
  width: number | null;
  height: number | null;
  ok: boolean;
}

/** G9: the reason, then the next step. */
export const UPLOAD_REFUSED = 'That file is not a PNG or JPG image. Choose a PNG or JPG file.';

const baseName = (path: string): string => path.split(/[\\/]/).pop() ?? path;

export interface UploadSheetPanelViewProps {
  file: PickedFile | null;
  busy: boolean;
  error: string | null;
  onChoose(): void;
  onCancel(): void;
  onAdd(): void;
}

export function UploadSheetPanelView(p: UploadSheetPanelViewProps) {
  const ready = p.file !== null && p.file.ok;
  return (
    <>
      <DialogBody className={styles['body']}>
        <div className={styles['well']}>
          <Icon name="upload" size={26} />
          <div>Choose a sheet from this computer</div>
          <span className="k-field__help">PNG or JPG. One image holding every view.</span>
          <Button variant="secondary" size="sm" isDisabled={p.busy} onPress={p.onChoose}>
            <Icon name="image" size={15} />
            <span>Choose file</span>
          </Button>
        </div>
        {p.file !== null && p.file.ok ? (
          <div className={styles['section']} data-testid="upload-selected">
            <div className="k-overline">Selected file</div>
            <div>
              <div className="k-code">{baseName(p.file.path)}</div>
              <div className="k-node__sub" style={{ marginTop: 'var(--spacing-1)' }}>
                {p.file.width !== null && p.file.height !== null ? `${p.file.width} × ${p.file.height} · ` : ''}copied into the film folder
              </div>
            </div>
          </div>
        ) : null}
        {p.error !== null ? (
          <div role="alert">
            <Badge tone="danger">{p.error}</Badge>
          </div>
        ) : null}
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onPress={p.onCancel}>
          Cancel
        </Button>
        <Button variant="primary" isDisabled={p.busy || !ready} onPress={p.onAdd}>
          Add
        </Button>
      </DialogFooter>
    </>
  );
}

export interface UploadSheetPanelProps {
  projectId: string;
  /** The variant the sheet is uploaded into (DL-84). */
  lookId: string;
  onClose(): void;
}

export function UploadSheetPanel({ projectId, lookId, onClose }: UploadSheetPanelProps) {
  const stream = `project:${projectId}` as const;
  const [file, setFile] = useState<PickedFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

  const choose = (): void => {
    setError(null);
    getKine()
      .query('sheet.probeUpload', {}, stream)
      .then((r) => {
        if (r.path === null) return; // the dialog was cancelled: keep what was chosen before
        setFile({ path: r.path, width: r.width, height: r.height, ok: r.ok });
        if (!r.ok) setError(UPLOAD_REFUSED);
      })
      .catch((err: unknown) => setError(message(err)));
  };
  const add = (): void => {
    if (file === null || !file.ok) return;
    setBusy(true);
    setError(null);
    getKine()
      .command('sheet.upload', { lookId, path: file.path }, stream)
      .then(() => onClose())
      .catch((err: unknown) => {
        setError(message(err));
        setBusy(false);
      });
  };
  return (
    <Modal isOpen isDirty={file !== null && file.ok} className={`react-aria-Modal ${styles['modal']}`} onOpenChange={(o) => { if (!o) onClose(); }}>
      <Dialog>
        <Heading slot="title">Upload sheet</Heading>
        <UploadSheetPanelView file={file} busy={busy} error={error} onChoose={choose} onCancel={onClose} onAdd={add} />
      </Dialog>
    </Modal>
  );
}
