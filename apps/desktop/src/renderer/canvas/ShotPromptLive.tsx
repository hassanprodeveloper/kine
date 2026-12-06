// The "Next prompt" section of the shot card inspector (V7-T06, A-V7-T06-1): reads `shot.promptPreview` (what Generate would
// send next), shows its character count and lint, and offers "Use formatted prompt" (`shot.update {clearOverride: true}`) on an override.
import { useEffect, useState, type ReactNode } from 'react';
import type { QueryMap } from '@kine/schema';
import { getKine } from '../kine';
import { useKine } from '../store';
import { Button } from '../ui/kit';
import { InspectorPrompt, InspectorSection } from './design/Inspector';

type ShotPromptPreviewResult = QueryMap['shot.promptPreview']['result'];
const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

type Send = (name: 'shot.update', payload: { shotId: string; clearOverride: true }) => Promise<unknown>;
type SendWrite = (name: 'shot.writePrompts', payload: { sceneId: string; shotIds: string[] }) => Promise<unknown>;

/** SA1-T02 (DL-131 (1)): a shot has a spec when `spec.subjectAction` holds text; `{}` or an empty action is no spec. */
export function hasShotSpec(spec: unknown): boolean {
  const action = (spec as { subjectAction?: unknown } | null | undefined)?.subjectAction;
  return typeof action === 'string' && action.trim() !== '';
}

/** `shot.writePrompts {sceneId, shotIds:[shotId]}`; the refetch follows the `shot.upserted` event, not this result. */
export async function writePromptFlow(sceneId: string, shotId: string, send: SendWrite): Promise<{ error: string } | { ok: true }> {
  try {
    await send('shot.writePrompts', { sceneId, shotIds: [shotId] });
  } catch (err) {
    return { error: message(err) };
  }
  return { ok: true };
}

export const CLAUDE_UNAVAILABLE = 'Claude unavailable';
export const NO_TAKE_YET = 'No take yet; Generate sends the Next prompt below';

/** The "Write prompt" button with its busy state (spinner after 200 ms, DUX19), the unavailable note and the error caption. */
export function WritePromptView({ busy, spinner, unavailable, error, onPress }: { busy: boolean; spinner: boolean; unavailable: boolean; error: string | null; onPress?: () => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 'var(--spacing-2)' }}>
      <Button variant="quiet" size="sm" isDisabled={unavailable} isPending={busy && spinner} aria-busy={busy} onPress={onPress}>
        Write prompt
      </Button>
      {unavailable && <div className="caption">{CLAUDE_UNAVAILABLE}</div>}
      {error === null ? null : (
        <div className="caption" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}

/** Sends `shot.writePrompts` for one shot of its scene on the project stream; the Next prompt refetches on `shot.upserted`. */
export function WritePromptButton({ shotId }: { shotId: string }) {
  const projectId = useKine((s) => s.ui.projectId);
  const sceneId = useKine((s) => String((s.entities['shots']?.[shotId] as Record<string, unknown> | undefined)?.['scene_id'] ?? ''));
  const llm = useKine((s) => s.app.llm);
  const unavailable = llm !== null && !(llm.installed && (llm.auth === 'signed_in' || llm.auth === 'not_required'));
  const [busy, setBusy] = useState(false);
  const [spinner, setSpinner] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!busy) {
      setSpinner(false);
      return;
    }
    const t = setTimeout(() => setSpinner(true), 200);
    return () => clearTimeout(t);
  }, [busy]);
  const press = async (): Promise<void> => {
    if (busy || projectId === null || sceneId === '') return;
    setBusy(true);
    setError(null);
    const r = await writePromptFlow(sceneId, shotId, (name, payload) => getKine().command(name, payload, `project:${projectId}`));
    setBusy(false);
    if ('error' in r) setError(r.error);
  };
  return <WritePromptView busy={busy} spinner={spinner} unavailable={unavailable} error={error} onPress={() => void press()} />;
}

/** The Prompt section's empty state: no spec offers the button; a spec says Generate sends the Next prompt. */
export function PromptEmptyView({ specified, write }: { specified: boolean; write: ReactNode }) {
  return specified ? <>{NO_TAKE_YET}</> : (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 'var(--spacing-2)' }}>
      <span>No prompt yet</span>
      {write}
    </div>
  );
}

export function PromptEmptyLive({ shotId }: { shotId: string }) {
  const spec = useKine((s) => (s.entities['shots']?.[shotId] as Record<string, unknown> | undefined)?.['spec']);
  return <PromptEmptyView specified={hasShotSpec(spec)} write={<WritePromptButton shotId={shotId} />} />;
}

/** The store fields that change what Generate sends; a change of this key refetches the preview. */
export function shotPromptKey(shot: Record<string, unknown> | undefined): string {
  if (shot === undefined) return '';
  return JSON.stringify([shot['spec'], shot['duration_sec'], shot['prompt_override'], shot['model_id']]);
}

/** Back to the formatted prompt: `shot.update {shotId, clearOverride: true}`, then `done` (refetch). */
export async function clearOverrideFlow(shotId: string, send: Send, done: () => void): Promise<{ error: string } | { ok: true }> {
  try {
    await send('shot.update', { shotId, clearOverride: true });
  } catch (err) {
    return { error: message(err) };
  }
  done();
  return { ok: true };
}

export function ShotPromptView({ preview, error, busy = false, onUseFormatted, write }: { preview: ShotPromptPreviewResult | null; error: string | null; busy?: boolean; onUseFormatted?: () => void; write?: ReactNode }) {
  if (preview === null && error === null) return null;
  return (
    <InspectorSection title="Next prompt">
      {preview === null ? null : (
        <>
          <InspectorPrompt title="Next prompt" empty={write === undefined ? undefined : <PromptEmptyView specified={false} write={write} />}>
            {preview.prompt}
          </InspectorPrompt>
          <div className="k-node__sub">
            {preview.chars} / {preview.maxChars} characters
          </div>
          {preview.source === 'override' && (
            <div style={{ display: 'flex', gap: 'var(--spacing-2)', alignItems: 'center' }}>
              <span className="k-badge">Edited</span>
              <Button variant="secondary" size="sm" isDisabled={busy} onPress={onUseFormatted}>
                Use formatted prompt
              </Button>
            </div>
          )}
          {preview.lint.map((issue, i) =>
            issue.severity === 'error' ? (
              <div key={i} className="k-field k-field--error" data-scene="lint-issue">
                <span className="k-field__help">{issue.message}</span>
              </div>
            ) : (
              <div key={i} className="k-node__sub" style={{ whiteSpace: 'normal' }} data-scene="lint-issue">
                <span className="k-badge k-badge--warning">Check</span> {issue.message}
              </div>
            ),
          )}
        </>
      )}
      {error === null ? null : (
        <div className="k-field k-field--error">
          <span className="k-field__help" role="alert">
            {error}
          </span>
        </div>
      )}
    </InspectorSection>
  );
}

export function ShotPromptLive({ shotId }: { shotId: string }) {
  const projectId = useKine((s) => s.ui.projectId);
  const key = useKine((s) => shotPromptKey(s.entities['shots']?.[shotId] as Record<string, unknown> | undefined));
  const [preview, setPreview] = useState<ShotPromptPreviewResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (projectId === null || shotId === '') return;
    let cancelled = false;
    getKine()
      .query('shot.promptPreview', { shotId }, `project:${projectId}`)
      .then((r) => {
        if (cancelled) return;
        setPreview(r);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(message(err));
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, shotId, key, version]);
  const useFormatted = async (): Promise<void> => {
    if (projectId === null) return;
    setBusy(true);
    const r = await clearOverrideFlow(shotId, (name, payload) => getKine().command(name, payload, `project:${projectId}`), () => setVersion((v) => v + 1));
    setBusy(false);
    setError('error' in r ? r.error : null);
  };
  return <ShotPromptView preview={preview} error={error} busy={busy} onUseFormatted={() => void useFormatted()} write={<WritePromptButton shotId={shotId} />} />;
}
