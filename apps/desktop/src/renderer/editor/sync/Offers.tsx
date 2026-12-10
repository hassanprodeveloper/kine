// The sync offers banner (DL-134 (4), E2-T04, A-E2-11): a swap, move or removal that touches a clip the user edited is offered, not applied.
// It is a non-modal `role="status"` list in the Timeline panel and never takes focus; Dismiss lasts for this editor session.
import { useState } from 'react';
import type { EditorSyncOffer } from '@kine/schema';
import { Button, Text } from '../../ui/kit';
import { useEditor, useEditorStore } from '../store/context';
import styles from './Offers.module.css';

/** More offers than this collapse behind "Show all (n)". */
export const OFFERS_VISIBLE = 3;

export function offerText(o: EditorSyncOffer): string {
  if (o.kind === 'swap') return `${o.name} was edited. The canvas now selects ${o.newName ?? 'another take'}.`;
  if (o.kind === 'move') return `${o.name} was edited. Its shot moved on the canvas.`;
  return `${o.name} was edited. Its shot or take was removed on the canvas.`;
}

export default function Offers() {
  const store = useEditorStore();
  const offers = useEditor((s) => s.offers);
  const dismissed = useEditor((s) => s.dismissed);
  const [all, setAll] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const live = offers.filter((o) => !dismissed.has(o.id));
  if (live.length === 0) return null;
  const shown = all ? live : live.slice(0, OFFERS_VISIBLE);
  const apply = async (id: string): Promise<void> => {
    setPending(id);
    try {
      await store.getState().acceptOffer(id);
    } catch (e) {
      console.warn('editor offer', e instanceof Error ? e.message : String(e));
    } finally {
      setPending(null);
    }
  };
  return (
    <div role="status" aria-label="Sync offers" className={styles['banner']}>
      {shown.map((o) => (
        <div key={o.id} className={styles['row']}>
          <Text className={styles['text']}>{offerText(o)}</Text>
          <Button variant="secondary" size="sm" isDisabled={pending === o.id} onPress={() => void apply(o.id)}>
            Apply
          </Button>
          <Button variant="quiet" size="sm" onPress={() => store.getState().dismissOffer(o.id)}>
            Dismiss
          </Button>
        </div>
      ))}
      {!all && live.length > OFFERS_VISIBLE ? (
        <div className={styles['row']}>
          <Button variant="quiet" size="sm" onPress={() => setAll(true)}>
            {`Show all (${live.length})`}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
