// Generate dialog (13 §4): the editable sheet prompt, prefilled from `sheet.promptPreview` (Q-2-22), then `sheet.generate`.
import { useEffect, useState } from 'react';
import { getKine } from '../kine';
import { Badge, Button, TextArea } from '../ui';
import { Dialog, dialogStyles as d } from './Dialog';

export interface SheetGenerateDialogViewProps {
  prompt: string;
  modelId: string;
  loading: boolean;
  busy: boolean;
  error: string | null;
  onPrompt(text: string): void;
  onGenerate(): void;
  onCancel(): void;
}

export function SheetGenerateDialogView(p: SheetGenerateDialogViewProps) {
  return (
    <>
      <div className={d['body']}>
        {p.modelId !== '' ? <div>{`Model: ${p.modelId}`}</div> : null}
        <TextArea size="lg" aria-label="Sheet prompt" value={p.prompt} disabled={p.loading || p.busy} onChange={(e) => p.onPrompt(e.target.value)} />
        {p.error !== null ? (
          <div role="alert">
            <Badge tone="danger">{p.error}</Badge>
          </div>
        ) : null}
      </div>
      <div className={d['actions']}>
        <Button variant="ghost" onClick={p.onCancel}>
          Cancel
        </Button>
        <Button variant="primary" disabled={p.loading || p.busy || p.prompt.trim() === ''} onClick={p.onGenerate}>
          Generate
        </Button>
      </div>
    </>
  );
}

export interface SheetGenerateDialogProps {
  projectId: string;
  lookId: string;
  onClose(): void;
}

export function SheetGenerateDialog({ projectId, lookId, onClose }: SheetGenerateDialogProps) {
  const stream = `project:${projectId}` as const;
  const [preview, setPreview] = useState<{ prompt: string; modelId: string } | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    getKine()
      .query('sheet.promptPreview', { lookId }, stream)
      .then((r) => live && setPreview(r))
      .catch((err: unknown) => live && setError(err instanceof Error ? err.message : String(err)));
    return () => {
      live = false;
    };
  }, [lookId, stream]);
  const prompt = edit ?? preview?.prompt ?? '';
  const generate = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      // An untouched prompt is not sent: the engine then uses its own template.
      await getKine().command('sheet.generate', edit === null ? { lookId } : { lookId, prompt: edit }, stream);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };
  return (
    <Dialog title="Generate sheet" onClose={onClose}>
      <SheetGenerateDialogView
        prompt={prompt}
        modelId={preview?.modelId ?? ''}
        loading={preview === null && error === null}
        busy={busy}
        error={error}
        onPrompt={setEdit}
        onGenerate={() => void generate()}
        onCancel={onClose}
      />
    </Dialog>
  );
}
