// Treatment dialog (spec 13, V5-T13): reads `treatment.get`, writes with `treatment.write`, edits through `treatment.update`,
// and lists the story and differ findings beside it. Advisory only. Opened from the Script node.
import { Delayed } from '../app/useDelayedFlag';
import { useCallback, useEffect, useState } from 'react';
import type { Treatment } from '@kine/schema';
import { getKine } from '../kine';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal } from '../ui/kit';
import styles from './TreatmentDialog.module.css';
import { Findings, useFindings, type DifferFinding, type StoryFinding } from './Findings';
import { TreatmentForm, blankTreatment, saveTreatment } from './TreatmentForm';

export function TreatmentView({ treatment }: { treatment: Treatment }) {
  return (
    <div className="k-section" data-testid="treatment-view">
      <div className="k-overline">Structures</div>
      {treatment.structures.map((s, i) => (
        <div key={i} className="k-node__sub" data-testid="treatment-structure" style={{ whiteSpace: 'normal' }}>
          <b>{s.name}</b>
          {i === treatment.chosenIndex ? <> · Chosen: {treatment.chosenReason}</> : null}
          <div>{s.outline}</div>
          <div>{s.reason}</div>
        </div>
      ))}
      {([
        ['Logline', treatment.logline],
        ['Subject', treatment.subject],
        ['Goal', treatment.goal],
        ['Opening question', treatment.openingQuestion],
        ['Arc: setup', treatment.arc.setup],
        ['Arc: turn', treatment.arc.turn],
        ['Arc: ending', treatment.arc.ending],
        ['Ending answer', treatment.endingAnswer],
      ] as const).map(([label, text]) => (
        <div key={label} className="k-field"><span className="k-field__label">{label}</span><div className="k-node__sub" style={{ whiteSpace: 'normal' }}>{text}</div></div>
      ))}
      {treatment.benchmark === null ? null : (
        <div className="k-field"><span className="k-field__label">Benchmark</span><div className="k-node__sub" style={{ whiteSpace: 'normal' }}>Learn: {treatment.benchmark.learn} · Avoid: {treatment.benchmark.avoid}</div></div>
      )}
      <div className="k-overline">Shot list</div>
      {treatment.shotList.map((s, i) => (
        <div key={i} className="k-node__sub" data-testid="treatment-shot" style={{ whiteSpace: 'normal' }}>{s.shot} — {s.reason}</div>
      ))}
      <div className="k-overline">Beat sheet</div>
      {treatment.beats.map((b, i) => (
        <div key={i} className="k-node__sub" data-testid="treatment-beat" style={{ whiteSpace: 'normal' }}>{b.atSec}s · {b.kind}: {b.text}</div>
      ))}
    </div>
  );
}

export interface TreatmentDialogViewProps {
  treatment: Treatment | null | undefined;
  draft: Treatment | null;
  busy: boolean;
  error: string | null;
  story: readonly StoryFinding[] | null;
  differ: readonly DifferFinding[] | null;
  storyError?: string | null;
  differError?: string | null;
  onWrite(): void;
  onStartBlank(): void;
  onEdit(): void;
  onDraft(t: Treatment): void;
  onSave(): void;
  onCancel(): void;
}

export function TreatmentDialogView(p: TreatmentDialogViewProps) {
  const findings = <Findings story={p.story} differ={p.differ} storyError={p.storyError ?? null} differError={p.differError ?? null} />;
  if (p.draft !== null) {
    return <TreatmentForm draft={p.draft} error={p.error} busy={p.busy} onChange={p.onDraft} onSave={p.onSave} onCancel={p.onCancel}>{findings}</TreatmentForm>;
  }
  const err = p.error !== null ? (
    <div className="k-field k-field--error"><span className="k-field__help" role="alert">{p.error}</span></div>
  ) : null;
  let body;
  let footer = null;
  if (p.treatment === undefined) {
    body = <div className="k-node__sub"><Delayed>Loading…</Delayed></div>;
  } else if (p.treatment === null) {
    body = (
      <div className="k-section" data-testid="treatment-empty">
        <div className="k-node__sub" style={{ whiteSpace: 'normal' }}>No treatment yet.</div>
      </div>
    );
    footer = (
      <DialogFooter className={styles['actions']}>
        <Button variant="secondary" isDisabled={p.busy} onPress={p.onStartBlank}>Start blank</Button>
        <Button variant="primary" isDisabled={p.busy} aria-busy={p.busy} onPress={p.onWrite}>{p.busy ? 'Writing…' : 'Write with Claude'}</Button>
      </DialogFooter>
    );
  } else {
    body = <TreatmentView treatment={p.treatment} />;
    footer = (
      <DialogFooter className={styles['actions']}>
        <Button variant="secondary" isDisabled={p.busy} onPress={p.onEdit}>Edit</Button>
        <Button variant="secondary" isDisabled={p.busy} aria-busy={p.busy} onPress={p.onWrite}>{p.busy ? 'Writing…' : 'Write with Claude'}</Button>
      </DialogFooter>
    );
  }
  return (
    <>
      <DialogBody>
        {body}
        {err}
        {findings}
      </DialogBody>
      {footer}
    </>
  );
}

export function TreatmentDialog({ projectId, onClose }: { projectId: string; onClose(): void }) {
  const stream = `project:${projectId}` as const;
  const [treatment, setTreatment] = useState<Treatment | null | undefined>(undefined);
  const [draft, setDraft] = useState<Treatment | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const findings = useFindings(getKine(), stream, version);
  const load = useCallback(async (): Promise<void> => {
    try {
      setTreatment((await getKine().query('treatment.get', {}, stream))?.treatment ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setTreatment(null);
    }
  }, [stream]);
  useEffect(() => void load(), [load]);
  const refresh = async (): Promise<void> => {
    await load();
    setVersion((v) => v + 1);
  };
  return (
    <Modal isOpen isDirty={draft !== null} onOpenChange={(o) => { if (!o) onClose(); }} className={`react-aria-Modal ${styles['modal']}`}>
      <Dialog aria-label="Treatment">
        <Heading slot="title">Treatment</Heading>
        <TreatmentDialogView
        treatment={treatment}
        draft={draft}
        busy={busy}
        error={error}
        story={findings.story}
        differ={findings.differ}
        storyError={findings.storyError}
        differError={findings.differError}
        onStartBlank={() => setDraft(blankTreatment())}
        onEdit={() => treatment != null && setDraft(treatment)}
        onDraft={setDraft}
        onCancel={() => {
          setDraft(null);
          setError(null);
        }}
        onWrite={() => {
          setBusy(true);
          setError(null);
          getKine()
            .command('treatment.write', {}, stream)
            .then(refresh, (err: unknown) => setError(err instanceof Error ? err.message : String(err)))
            .finally(() => setBusy(false));
        }}
        onSave={() => {
          if (draft === null) return;
          setBusy(true);
          void saveTreatment(draft, (t, pl) => getKine().command(t, pl, stream))
            .then(async (r) => {
              if ('error' in r) setError(r.error);
              else {
                setDraft(null);
                setError(null);
                await refresh();
              }
            })
            .finally(() => setBusy(false));
        }}
        />
      </Dialog>
    </Modal>
  );
}
