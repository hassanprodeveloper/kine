// `?fixture=ui-dialog`: an opener button and the shared Dialog, with the copy of reference/scene-approve-confirm.html.
// Drives tests/behavior/G1-dialog-focus.spec.ts and M7-hover-border-surface.spec.ts.
import { useState } from 'react';
import { Dialog } from '../../sheets/Dialog';
import { Button } from '../Button';

export default function DialogFixture() {
  const [open, setOpen] = useState(false);
  return (
    <div className="k-empty">
      <Button variant="primary" onClick={() => setOpen(true)}>
        Approve scene
      </Button>
      {open ? (
        <Dialog title="Approve S05 · Night crossing?" onClose={() => setOpen(false)}>
          <p className="k-dialog__text">
            Approving locks the scene text, characters, looks and location. You can't unapprove or edit the scene afterwards.
            Approving does not start any generation.
          </p>
          <div className="k-dialog__actions">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => setOpen(false)}>
              Approve scene
            </Button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
