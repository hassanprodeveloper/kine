// Packing preview in the scene panel (V8-T02, DL-119, A-V8-T02-1). Not drawn in the handoff: a `k-section` like the fix round.
import { useEffect, useRef, useState } from 'react';
import { quoteLabel, type CommandMap, type PackFlag, type PackGroup, type QueryMap } from '@kine/schema';
import { getKine } from '../kine';
import { useKine } from '../store';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal, FormMessage } from '../ui/kit';
import styles from './SceneSections.module.css';

const ALERT = 'alertdialog' as const;

type ScenePackPreviewResult = QueryMap['scene.packPreview']['result'];
type ScenePackPayload = CommandMap['scene.pack']['payload'];

export const PACK_FLAG_LABELS: Record<PackFlag, string> = {
  fixed: 'Has takes',
  too_long: 'Too long for the model',
  too_short: 'Shorter than the model allows',
  duration_not_allowed: 'Length not allowed',
};
export const NOTHING_TO_PACK_TEXT = 'Nothing to pack.';
export const PACK_CHANGED_TEXT = 'The shots changed. Check the preview again.';

export interface PackBridge {
  load(sceneId: string): Promise<ScenePackPreviewResult>;
  pack(payload: ScenePackPayload): Promise<unknown>;
}
export interface PackState {
  preview: ScenePackPreviewResult | null;
  confirming: boolean;
  message: string | null;
  busy: boolean;
}
export const INITIAL_PACK: PackState = { preview: null, confirming: false, message: null, busy: false };

const refusal = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function packController(sceneId: string, bridge: PackBridge, onChange: (s: PackState) => void) {
  let state = INITIAL_PACK;
  const set = (patch: Partial<PackState>) => {
    state = { ...state, ...patch };
    onChange(state);
  };
  const reload = async () => {
    try {
      set({ preview: await bridge.load(sceneId) });
    } catch (e) {
      set({ message: refusal(e) });
    }
  };
  return {
    open: () => reload(),
    askPack: () => set({ confirming: true, message: null }),
    cancel: () => set({ confirming: false }),
    async confirm() {
      const p = state.preview;
      if (state.busy || p === null || !p.changed) return;
      set({ busy: true });
      try {
        await bridge.pack({ sceneId, groups: p.groups.map((g) => g.shotIds) });
        set({ confirming: false, message: null });
      } catch (e) {
        const text = refusal(e);
        set({ confirming: false, message: text.includes('pack_changed:') ? PACK_CHANGED_TEXT : text });
      } finally {
        set({ busy: false });
      }
      await reload();
    },
  };
}

const shotLabel = (shotId: string) => `SH${shotId.slice(-4)}`;
const groupLabel = (g: PackGroup) =>
  `${g.shotIds.map(shotLabel).join(' + ')} · ${g.durationSec} s · ${g.cuts} ${g.cuts === 1 ? 'cut' : 'cuts'}`;

export interface PackViewProps {
  state: PackState;
  opened: boolean;
  onOpen(): void;
  onAskPack(): void;
  onCancel(): void;
  onConfirm(): void;
}

export function PackView({ state, opened, onOpen, onAskPack, onCancel, onConfirm }: PackViewProps) {
  const p = state.preview;
  return (
    <div className="k-section" data-scene="pack-preview">
      <div className="k-overline">Pack shots</div>
      {!opened ? (
        <Button variant="secondary" size="sm" onPress={onOpen}>
          Preview packing
        </Button>
      ) : p === null ? null : (
        <>
          {p.groups.map((g) => (
            <div key={g.shotIds.join('+')}>
              {groupLabel(g)}{' '}
              {g.flags.map((f) => (
                <span key={f} className="k-badge">{PACK_FLAG_LABELS[f]}</span>
              ))}
            </div>
          ))}
          <div>Now: {quoteLabel(p.current)}</div>
          <div>Packed: {quoteLabel(p.packed)}</div>
          {p.changed ? (
            <Button variant="primary" size="sm" isDisabled={state.busy} onPress={onAskPack}>
              Pack shots
            </Button>
          ) : (
            <div>{NOTHING_TO_PACK_TEXT}</div>
          )}
        </>
      )}
      {state.message !== null ? <FormMessage>{state.message}</FormMessage> : null}
      {state.confirming && p !== null ? (
        <Modal isOpen onOpenChange={(o) => { if (!o) onCancel(); }} className={`react-aria-Modal ${styles.confirm}`}>
          <Dialog role={ALERT}>
            <Heading slot="title">Pack shots?</Heading>
            <DialogBody>
              Edited prompts of the merged shots are replaced by the formatted prompt. Nothing generates.
            </DialogBody>
            <DialogFooter>
              <Button variant="secondary" size="sm" autoFocus onPress={onCancel}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" isDisabled={state.busy} onPress={onConfirm}>
                Pack shots
              </Button>
            </DialogFooter>
          </Dialog>
        </Modal>
      ) : null}
    </div>
  );
}

export function livePackBridge(scope: `project:${string}`): PackBridge {
  return {
    load: (id) => getKine().query('scene.packPreview', { sceneId: id }, scope),
    pack: (p) => getKine().command('scene.pack', p, scope),
  };
}

export function PackSection({ sceneId }: { sceneId: string }) {
  const projectId = useKine((s) => s.ui.projectId);
  const [state, setState] = useState(INITIAL_PACK);
  const [opened, setOpened] = useState(false);
  const ctl = useRef<ReturnType<typeof packController> | null>(null);
  useEffect(() => {
    if (projectId === null) return;
    const scope = `project:${projectId}` as const;
    ctl.current = packController(sceneId, livePackBridge(scope), setState);
    setOpened(false);
    setState(INITIAL_PACK);
  }, [projectId, sceneId]);
  return (
    <PackView
      state={state}
      opened={opened}
      onOpen={() => {
        setOpened(true);
        void ctl.current?.open();
      }}
      onAskPack={() => ctl.current?.askPack()}
      onCancel={() => ctl.current?.cancel()}
      onConfirm={() => void ctl.current?.confirm()}
    />
  );
}
