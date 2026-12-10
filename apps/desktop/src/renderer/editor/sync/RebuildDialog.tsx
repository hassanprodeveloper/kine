// "Rebuild from canvas" (DL-134 (4), E2-T04, A-E2-11): a toolbar button; the dry run lists what the rebuild would change, then a confirm.
import { useRef, useState } from 'react';
import type { EditorSyncChange } from '@kine/schema';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal, Text } from '../../ui/kit';
import { useEditorStore } from '../store/context';
import styles from './RebuildDialog.module.css';

const GROUPS: { kind: EditorSyncChange['kind']; label: string }[] = [
  { kind: 'remove', label: 'Removed' },
  { kind: 'replace', label: 'Replaced' },
  { kind: 'move', label: 'Moved' },
  { kind: 'insert', label: 'Added' },
];

export default function RebuildDialog() {
  const store = useEditorStore();
  const [changes, setChanges] = useState<EditorSyncChange[] | null>(null);
  const trigger = useRef<HTMLSpanElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const message = (e: unknown): string => (e instanceof Error ? e.message : 'Could not rebuild the timeline');
  const open = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      setChanges(await store.getState().rebuild(true));
    } catch (e) {
      setError(message(e));
      setChanges([]);
    } finally {
      setBusy(false);
    }
  };
  const close = (): void => {
    setChanges(null);
    setError(null);
    // The modal has no trigger of its own, so focus goes back to the toolbar button once the dialog is gone.
    setTimeout(() => trigger.current?.querySelector('button')?.focus(), 0);
  };
  const confirm = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await store.getState().rebuild(false);
      close();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const empty = changes !== null && changes.length === 0 && error === null;
  return (
    <>
      <span ref={trigger} className={styles['trigger']}>
        <Button variant="quiet" isDisabled={busy} onPress={() => void open()}>
          Rebuild from canvas
        </Button>
      </span>
      <Modal isOpen={changes !== null} onOpenChange={(o) => { if (!o) close(); }} className={`react-aria-Modal ${styles['confirm'] ?? ''}`}>
        <Dialog role="alertdialog" className="react-aria-Dialog">
          <Heading slot="title">Rebuild from canvas?</Heading>
          <DialogBody>
            <div className={styles['groups']}>
              {empty ? (
                <Text>The timeline already matches the canvas.</Text>
              ) : (
                <>
                  <Text>The timeline is rebuilt from the selected takes. Your edits to these clips are lost:</Text>
                  {GROUPS.map((g) => {
                    const items = (changes ?? []).filter((c) => c.kind === g.kind);
                    return items.length === 0 ? null : (
                      <div key={g.kind}>
                        <Text>{g.label}</Text>
                        <ul className={styles['list']}>
                          {items.map((c) => (
                            <li key={`${c.kind}-${c.elementId}`}>{c.name}</li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </>
              )}
              {error === null ? null : <Text role="alert">{error}</Text>}
            </div>
          </DialogBody>
          <DialogFooter>
            {empty ? (
              <Button variant="secondary" autoFocus onPress={close}>
                Close
              </Button>
            ) : (
              <>
                <Button variant="secondary" autoFocus onPress={close}>
                  Cancel
                </Button>
                <Button variant="primary" isDisabled={busy} onPress={() => void confirm()}>
                  Rebuild
                </Button>
              </>
            )}
          </DialogFooter>
        </Dialog>
      </Modal>
    </>
  );
}
