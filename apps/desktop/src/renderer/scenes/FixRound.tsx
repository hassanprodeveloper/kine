// Fix round in the scene panel (V9-T11, DL-117). Not drawn in the handoff (A-V9-T11-1): a `k-section` like the spend line.
// The controller holds the flow over the bridge; the view is plain markup so both are tested with a stubbed bridge.
import { useEffect, useRef, useState } from 'react';
import { quoteLabel, type LadderRung, type SceneFixRoundQuoteResult } from '@kine/schema';
import { getKine } from '../kine';
import { useKine } from '../store';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal, FormMessage } from '../ui/kit';
import styles from './SceneSections.module.css';

const ALERT = 'alertdialog' as const;

export const RUNG_LABELS: Record<LadderRung, string> = {
  prompt_edit: 'Edit the prompt',
  reference_swap: 'Swap a reference',
  model_change: 'Change the model',
  reopen_upstream: 'Reopen the plan or scene',
};
export const QUOTE_CHANGED_TEXT = 'The price changed. Check it and confirm again.';
export const NOT_READY_TEXT = 'Wait until the new takes are ready.';
export const EMPTY_TEXT = 'Nothing to fix in this scene.';

export interface FixRoundBridge {
  loadQuote(sceneId: string): Promise<SceneFixRoundQuoteResult>;
  run(payload: { sceneId: string; takeIds: string[]; expectedQuote: unknown }): Promise<unknown>;
  recheck(payload: { sceneId: string; roundId: string }): Promise<unknown>;
}

export interface FixRoundState {
  quote: SceneFixRoundQuoteResult | null;
  confirming: boolean;
  message: string | null;
  busy: boolean;
}
export const INITIAL_FIX_ROUND: FixRoundState = { quote: null, confirming: false, message: null, busy: false };

const refusal = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The flow of one scene: `open` loads the quote; `run` sends only after `confirm`; `recheck` sends once. */
export function fixRoundController(sceneId: string, bridge: FixRoundBridge, onChange: (s: FixRoundState) => void) {
  let state = INITIAL_FIX_ROUND;
  const set = (patch: Partial<FixRoundState>) => {
    state = { ...state, ...patch };
    onChange(state);
  };
  const reload = async () => {
    try {
      set({ quote: await bridge.loadQuote(sceneId) });
    } catch (e) {
      set({ message: refusal(e) });
    }
  };
  return {
    open: () => reload(),
    askRun: () => set({ confirming: true, message: null }),
    cancel: () => set({ confirming: false }),
    async confirm() {
      const q = state.quote;
      if (state.busy || q === null || q.items.length === 0) return;
      set({ busy: true });
      try {
        await bridge.run({ sceneId, takeIds: q.items.map((i) => i.takeId), expectedQuote: q.quote });
        set({ confirming: false, message: null });
      } catch (e) {
        const text = refusal(e);
        set({ confirming: false, message: text.includes('quote_changed:') ? QUOTE_CHANGED_TEXT : text });
      } finally {
        set({ busy: false });
      }
      await reload();
    },
    async recheck() {
      const round = state.quote?.openRound;
      if (state.busy || !round) return;
      set({ busy: true, message: null });
      try {
        await bridge.recheck({ sceneId, roundId: round.roundId });
      } catch (e) {
        const text = refusal(e);
        if (text.includes('not_ready:')) set({ message: NOT_READY_TEXT });
        else if (!text.includes('already_rechecked:')) set({ message: text });
      } finally {
        set({ busy: false });
      }
      await reload();
    },
  };
}

const shotLabel = (shotId: string) => `Shot ${shotId.slice(-4)}`;

export interface FixRoundViewProps {
  state: FixRoundState;
  opened: boolean;
  onOpen(): void;
  onAskRun(): void;
  onCancel(): void;
  onConfirm(): void;
  onRecheck(): void;
}

export function FixRoundView({ state, opened, onOpen, onAskRun, onCancel, onConfirm, onRecheck }: FixRoundViewProps) {
  const q = state.quote;
  return (
    <div className="k-section" data-scene="fix-round">
      <div className="k-overline">Fix round</div>
      {!opened ? (
        <Button variant="secondary" size="sm" onPress={onOpen}>
          Fix round
        </Button>
      ) : q === null ? null : (
        <>
          {q.items.length === 0 && q.needsYou.length === 0 && q.openRound === null ? <div>{EMPTY_TEXT}</div> : null}
          {q.items.map((i) => (
            <div key={i.takeId}>
              {shotLabel(i.shotId)} <span className="k-badge">{i.issueIds.length} {i.issueIds.length === 1 ? 'issue' : 'issues'}</span>
            </div>
          ))}
          {q.needsYou.length > 0 ? <div className="k-overline">Needs you</div> : null}
          {q.needsYou.map((n) => (
            <div key={n.takeId}>
              {shotLabel(n.shotId)} <span className="k-badge">{RUNG_LABELS[n.rung]}</span>
            </div>
          ))}
          {q.items.length > 0 ? <div>{quoteLabel(q.quote)}</div> : null}
          {q.openRound !== null ? (
            <>
              <div>Fix round running</div>
              <Button variant="secondary" size="sm" isDisabled={state.busy} onPress={onRecheck}>
                Re-check
              </Button>
            </>
          ) : q.items.length > 0 ? (
            <Button variant="primary" size="sm" isDisabled={state.busy} onPress={onAskRun}>
              Run fix round
            </Button>
          ) : null}
        </>
      )}
      {state.message !== null ? <FormMessage>{state.message}</FormMessage> : null}
      {state.confirming && q !== null ? (
        <Modal isOpen onOpenChange={(o) => { if (!o) onCancel(); }} className={`react-aria-Modal ${styles.confirm}`}>
          <Dialog role={ALERT}>
            <Heading slot="title">Run fix round?</Heading>
            <DialogBody>
              This revises {q.items.length} {q.items.length === 1 ? 'take' : 'takes'} and spends {quoteLabel(q.quote)}.
            </DialogBody>
            <DialogFooter>
              <Button variant="secondary" size="sm" autoFocus onPress={onCancel}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" isDisabled={state.busy} onPress={onConfirm}>
                Run fix round
              </Button>
            </DialogFooter>
          </Dialog>
        </Modal>
      ) : null}
    </div>
  );
}

export function FixRoundSection({ sceneId }: { sceneId: string }) {
  const projectId = useKine((s) => s.ui.projectId);
  const [state, setState] = useState(INITIAL_FIX_ROUND);
  const [opened, setOpened] = useState(false);
  const ctl = useRef<ReturnType<typeof fixRoundController> | null>(null);
  useEffect(() => {
    if (projectId === null) return;
    const scope = `project:${projectId}` as const;
    ctl.current = fixRoundController(
      sceneId,
      {
        loadQuote: (id) => getKine().query('scene.fixRoundQuote', { sceneId: id }, scope),
        run: (p) => getKine().command('scene.runFixRound', p as never, scope),
        recheck: (p) => getKine().command('scene.recheckFixRound', p, scope),
      },
      setState,
    );
    setOpened(false);
    setState(INITIAL_FIX_ROUND);
  }, [projectId, sceneId]);
  return (
    <FixRoundView
      state={state}
      opened={opened}
      onOpen={() => {
        setOpened(true);
        void ctl.current?.open();
      }}
      onAskRun={() => ctl.current?.askRun()}
      onCancel={() => ctl.current?.cancel()}
      onConfirm={() => void ctl.current?.confirm()}
      onRecheck={() => void ctl.current?.recheck()}
    />
  );
}
