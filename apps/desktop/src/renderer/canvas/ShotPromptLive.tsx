// The "Next prompt" section of the shot card inspector (V7-T06, A-V7-T06-1): reads `shot.promptPreview` (what Generate would
// send next), shows its character count and lint, and offers "Use formatted prompt" (`shot.update {clearOverride: true}`) on an override.
import { useEffect, useState } from 'react';
import type { QueryMap } from '@kine/schema';
import { getKine } from '../kine';
import { useKine } from '../store';
import { Button } from '../ui/kit';
import { InspectorPrompt, InspectorSection } from './design/Inspector';

type ShotPromptPreviewResult = QueryMap['shot.promptPreview']['result'];
const message = (err: unknown): string => (err instanceof Error ? err.message : String(err));

type Send = (name: 'shot.update', payload: { shotId: string; clearOverride: true }) => Promise<unknown>;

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

export function ShotPromptView({ preview, error, busy = false, onUseFormatted }: { preview: ShotPromptPreviewResult | null; error: string | null; busy?: boolean; onUseFormatted?: () => void }) {
  if (preview === null && error === null) return null;
  return (
    <InspectorSection title="Next prompt">
      {preview === null ? null : (
        <>
          <InspectorPrompt title="Next prompt">{preview.prompt}</InspectorPrompt>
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
  return <ShotPromptView preview={preview} error={error} busy={busy} onUseFormatted={() => void useFormatted()} />;
}
