// DL-131: the "Video" section of a shot video card's details panel. The card shows only the poster; what used to sit on it lives
// here: Generate / Regenerate / Retry with the pre-flight block reason and the command's error, the model health flag, the
// start and end frame slots, and Move left / Move right / Delete shot.
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { getKine } from '../kine';
import { Icon } from '../shell/icons';
import { Button } from '../ui/kit';
import { useKine, type KineState } from '../store';
import { FrameSlots, ModelHealthRow, blockingMessage, selectCardView, sendCardCommand, useShotFrames, useShotPreflight } from '../cards/GenerationCard';
import { videoStateOf } from '../cards/badge';
import { ShotModelWarning } from '../cards/ShotModel';
import { ShotActions, canDeleteShot, createShotEditing, type ShotMove } from '../nodes/ShotsNode';
import { InspectorSection } from './design/Inspector';

type Entity = Record<string, unknown>;
const NOWRAP = { whiteSpace: 'nowrap' } as const;

/** What the section's main button does for a card state; null while the card is busy or has nothing to send. */
export function videoAction(state: string, preparing: boolean, waitingOn: string): { label: string; what: 'generate' | 'retry'; disabled: boolean } | null {
  const s = videoStateOf(state, preparing);
  if (s === 'empty') return { label: 'Generate', what: 'generate', disabled: waitingOn !== '' };
  if (s === 'failed') return { label: 'Retry', what: 'retry', disabled: false };
  if (s === 'ready' || state === 'cancelled' || state === 'lost') return { label: 'Regenerate', what: 'generate', disabled: false };
  return null;
}

const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export function ShotVideoLive({ cardId }: { cardId: string }) {
  const v = useKine(useShallow((s: KineState) => selectCardView(s, cardId)));
  const on = v.kind === 'shot_video' && v.shotKey !== '';
  const frames = useShotFrames(v, on);
  const [error, setError] = useState<string | null>(null);
  // The scene's shots in order, for the Move left and Move right ends.
  const order = useKine(
    useShallow((s: KineState) => {
      const shots = s.entities['shots'] ?? {};
      const scene = (shots[v.shotKey] as Entity | undefined)?.['scene_id'];
      return Object.entries(shots)
        .filter(([, h]) => (h as Entity)['scene_id'] === scene)
        .sort(([ia, a], [ib, b]) => String((a as Entity)['order_key']).localeCompare(String((b as Entity)['order_key'])) || ia.localeCompare(ib))
        .map(([id]) => id);
    }),
  );
  const deletable = useKine((s) => canDeleteShot(s.entities['shots']?.[v.shotKey] as { approved_at?: number | null } | undefined, s.entities['cards']?.[cardId] as { take_count?: number } | undefined));
  const stream = `project:${v.projectId}` as const;
  const editing = (): ReturnType<typeof createShotEditing> => createShotEditing(getKine(), stream, null, () => order);
  if (!on) return null;
  const run = (work: Promise<unknown>): void => {
    setError(null);
    work.catch((err: unknown) => setError(message(err)));
  };
  const at = order.indexOf(v.shotKey);
  return (
    <InspectorSection title="Video">
      <FrameSlots {...frames} />
      <ShotActions
        first={at <= 0}
        last={at < 0 || at === order.length - 1}
        deletable={deletable}
        onMove={(dir: ShotMove) => run(editing().move(v.shotKey, dir))}
        onDelete={() => run(editing().remove(v.shotKey))}
      />
      {error === null ? null : (
        <div className="caption" role="alert">
          {error}
        </div>
      )}
    </InspectorSection>
  );
}

/** DL-131: the Generate / Regenerate / Retry button of a shot video card, pinned at the bottom of the details panel with its block reason, model warning and error. */
export function ShotGenerateLive({ cardId }: { cardId: string }) {
  const v = useKine(useShallow((s: KineState) => selectCardView(s, cardId)));
  const on = v.kind === 'shot_video' && v.shotKey !== '';
  const preflight = useShotPreflight(v.shotKey, v.projectId, on);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  if (!on) return null;
  const action = videoAction(v.state, v.preparing, v.waitingOn);
  const blocked = action?.label === 'Generate' ? blockingMessage(preflight) : null;
  const run = (work: Promise<unknown>): void => {
    setBusy(true);
    setError(null);
    setErrorCode(null);
    work
      .catch((err: unknown) => {
        setError(message(err));
        setErrorCode((err as { code?: unknown } | null)?.code === 'model_unavailable' ? 'model_unavailable' : null);
      })
      .finally(() => setBusy(false));
  };
  return (
    <div style={{ flexBasis: '100%', display: 'flex', flexDirection: 'column', gap: 'var(--spacing-2)' }} data-testid="shot-generate-bar">
      <ShotModelWarning modelId={v.shotModelId} unavailable={error !== null && errorCode === 'model_unavailable' ? error : null} />
      {v.modelHealth !== 'ok' ? <ModelHealthRow v={v} disabled={busy} /> : null}
      {error === null || errorCode === 'model_unavailable' ? null : (
        <div className="caption" role="alert">
          {error}
        </div>
      )}
      {action === null ? null : (
        <Button
          variant="primary"
          style={{ ...NOWRAP, width: '100%' }}
          isDisabled={busy || action.disabled || blocked !== null}
          data-testid={blocked === null ? 'shot-generate' : 'generate-blocked'}
          {...(blocked === null ? {} : { title: blocked })}
          onPress={() => run(sendCardCommand(v, cardId, action.what))}
        >
          <Icon name={action.what === 'retry' ? 'refresh' : 'sparkle'} size={15} />
          <span>{action.label}</span>
        </Button>
      )}
    </div>
  );
}
