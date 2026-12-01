// Remove key confirmation (providers-skills-spec.html "Remove key dialog", PV3): nothing is sent until Remove key is pressed.
import { Dialog } from '../sheets/Dialog';

/** "A", "A and B", "A, B and C". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1] ?? ''}`;
}

export const removeKeyTitle = (provider: string): string => `Remove ${provider} key?`;

/** "Seedance 2.5 and Seedream 4.0 will disappear from the model menus. History stays. You can add the key again any time." */
export function removeKeyText(models: readonly string[]): string {
  const gone = models.length === 0 ? '' : `${joinNames(models)} will disappear from the model menus. `;
  return `${gone}History stays. You can add the key again any time.`;
}

export interface RemoveKeyDialogProps {
  provider: string;
  /** Display names of the provider's models that are on now (they disappear from the menus). */
  models: readonly string[];
  busy?: boolean;
  onCancel(): void;
  onConfirm(): void;
}

export function RemoveKeyDialog({ provider, models, busy = false, onCancel, onConfirm }: RemoveKeyDialogProps) {
  return (
    <Dialog title={removeKeyTitle(provider)} onClose={onCancel} width={440}>
      <div className="k-dialog__text">{removeKeyText(models)}</div>
      <div className="k-dialog__actions">
        <button type="button" className="k-btn k-btn--ghost k-btn--sm" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="k-btn k-btn--danger k-btn--sm" disabled={busy} onClick={onConfirm}>
          Remove key
        </button>
      </div>
    </Dialog>
  );
}
