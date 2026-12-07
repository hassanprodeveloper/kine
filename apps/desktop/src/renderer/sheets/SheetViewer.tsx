// Sheet viewer (DL-84 (4)): the kit dialog showing the sheet at the largest size that fits the window; the variant name is the title;
// Esc (the Dialog shell) or Close closes it.
import { Button } from '../ui/kit';
import { Dialog } from './Dialog';
import css from './VariantSection.module.css';

export function SheetViewer({ title, src, onClose }: { title: string; src: string; onClose(): void }) {
  return (
    <Dialog title={title} onClose={onClose} width="fit-content">
      <img className={css['viewer']} src={src} alt={title} data-testid="sheet-viewer-image" />
      <div className="k-dialog__actions">
        <Button variant="secondary" onPress={onClose}>
          Close
        </Button>
      </div>
    </Dialog>
  );
}
