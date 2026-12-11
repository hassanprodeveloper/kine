// Captions tab (E8-T01d, DL-134 (8), A-E8-2, A-E8-3): pick a model and a language, download the model after a size dialog, transcribe the timeline's audio on this computer.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { QueryMap } from '@kine/schema';
import { TRANSCRIBE_LANGUAGES } from '@kine/schema';
import { useStore } from 'zustand';
import { getKine } from '../../kine';
import { kineStore } from '../../store';
import { Button, Dialog, DialogBody, DialogFooter, FormMessage, GridList, GridListItem, Heading, Modal, ProgressBar, Select, SelectItem, Text } from '../../ui/kit';
import { allElements } from '../store/selectors';
import { useEditor } from '../store/context';
import { clockLabel, languageName, modelLabel, NO_AUDIO_TEXT, sizeLabel, transcribeTargets, type TranscribeLanguage } from '../captions/run';
import { getTranscripts, setTranscripts, type SessionTranscript } from '../captions/state';
import styles from './panels.module.css';

type Model = QueryMap['transcribe.models']['result']['models'][number];
type ModelState = Model['state'];
type Live = { state: ModelState; receivedBytes: number; totalBytes: number; error?: string | undefined };

const STATE_TEXT: Record<ModelState, string> = { absent: 'Not downloaded', downloading: 'Downloading', ready: 'Ready', failed: 'Download failed' };
const pctOf = (l: { receivedBytes: number; totalBytes: number }): number => (l.totalBytes > 0 ? Math.min(100, Math.round((l.receivedBytes / l.totalBytes) * 100)) : 0);

export default function Captions() {
  const project = useEditor((s) => s.project);
  const ready = useEditor((s) => s.status === 'ready');
  const projectId = useStore(kineStore, (s) => s.ui.projectId) ?? '';
  const [models, setModels] = useState<Model[]>([]);
  const [modelId, setModelId] = useState<string | null>(null);
  const [live, setLive] = useState<Record<string, Live>>({});
  const [language, setLanguage] = useState<TranscribeLanguage>('auto');
  const [confirming, setConfirming] = useState(false);
  const [runId, setRunId] = useState<string | null>(null);
  const [runPct, setRunPct] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [transcripts, setLocal] = useState<SessionTranscript[]>(() => getTranscripts(projectId));
  const runIdRef = useRefValue(runId);
  const targets = transcribeTargets(project);

  const fail = (e: unknown): void => setError(e instanceof Error ? e.message : String(e));

  useEffect(() => {
    let alive = true;
    getKine()
      .query('transcribe.models', {})
      .then((r) => {
        if (!alive) return;
        setModels(r.models);
        setModelId((cur) => cur ?? r.defaultModelId);
        setLive(Object.fromEntries(r.models.map((m) => [m.id, { state: m.state, receivedBytes: m.receivedBytes, totalBytes: m.totalBytes, error: m.error }])));
      })
      .catch(fail);
    return () => {
      alive = false;
    };
  }, []);

  const finish = useCallback(
    (id: string) => {
      getKine()
        .query('transcribe.result', { runId: id })
        .then((r) => {
          if (r.state === 'done') {
            setTranscripts(projectId, r.transcripts);
            setLocal(r.transcripts);
          } else if (r.state === 'failed') setError(r.error ?? 'Transcription failed');
        })
        .catch(fail)
        .finally(() => setRunId(null));
    },
    [projectId],
  );

  useEffect(() => {
    const onFrame = (f: { events: { type: string; data?: unknown }[] }): void => {
      for (const ev of f.events) {
        if (ev.type === 'transcribe.model') {
          const d = ev.data as { modelId: string } & Live;
          setLive((cur) => ({ ...cur, [d.modelId]: { state: d.state, receivedBytes: d.receivedBytes, totalBytes: d.totalBytes, error: d.error } }));
        } else if (ev.type === 'transcribe.progress') {
          const d = ev.data as { runId: string; state: string; pct: number };
          if (d.runId !== runIdRef.current) continue;
          setRunPct(Math.round(d.pct));
          if (d.state === 'done') finish(d.runId);
          else if (d.state === 'failed' || d.state === 'cancelled') finish(d.runId);
        }
      }
    };
    const offs = [getKine().subscribe('app', null, onFrame), getKine().subscribe(`project:${projectId}`, null, onFrame)];
    return () => offs.forEach((off) => off());
  }, [projectId, finish]);

  const model = models.find((m) => m.id === modelId);
  const state: Live | undefined = modelId === null ? undefined : live[modelId];
  const mState: ModelState = state?.state ?? 'absent';
  const running = runId !== null;
  const stateText = mState === 'downloading' && state !== undefined ? `Downloading ${pctOf(state)}%` : STATE_TEXT[mState];

  const download = (): void => {
    setConfirming(false);
    if (modelId === null) return;
    setError(null);
    getKine().command('transcribe.downloadModel', { modelId: modelId as never }).catch(fail);
  };
  const run = (): void => {
    if (modelId === null) return;
    setError(null);
    setRunPct(0);
    getKine()
      .command('transcribe.run', { assetIds: targets, modelId: modelId as never, language }, `project:${projectId}`)
      .then((r) => setRunId(r.runId))
      .catch(fail);
  };

  const nameOf = (assetId: string): string => {
    const el = allElements(project).find((e) => 'assetId' in e && e.assetId === assetId);
    return el?.name ?? assetId;
  };
  const rows = transcripts.flatMap((t) => t.segments.map((s, i) => ({ id: `${t.assetId}:${i}`, clip: nameOf(t.assetId), startMs: s.startMs, text: s.text })));

  return (
    <>
      <div role="group" aria-label="Model" className={styles.group}>
        <Heading level={3} className={styles.groupTitle}>Model</Heading>
        <Select
          className={`react-aria-Select ${styles.field}`}
          label="Model"
          isDisabled={mState === 'downloading'}
          selectedKey={modelId}
          onSelectionChange={(k) => k !== null && setModelId(String(k))}
        >
          {models.map((m) => (
            <SelectItem key={m.id} id={m.id} textValue={modelLabel(m)}>{modelLabel(m)}</SelectItem>
          ))}
        </Select>
        <Text className={styles.quiet}>{stateText}</Text>
        {mState === 'downloading' && state !== undefined ? (
          <>
            <ProgressBar aria-label="Model download" value={pctOf(state)} showValue={false} />
            <Button variant="secondary" onPress={() => modelId !== null && void getKine().command('transcribe.cancelDownload', { modelId: modelId as never }).catch(fail)}>Cancel download</Button>
          </>
        ) : null}
        {mState === 'absent' || mState === 'failed' ? (
          <Button variant="secondary" isDisabled={model === undefined} onPress={() => setConfirming(true)}>Download model</Button>
        ) : null}
        {mState === 'failed' && state?.error !== undefined ? <FormMessage>{state.error}</FormMessage> : null}
        {mState === 'ready' ? (
          <Button variant="secondary" onPress={() => modelId !== null && void getKine().command('transcribe.removeModel', { modelId: modelId as never }).catch(fail)}>Remove model</Button>
        ) : null}
      </div>

      <div role="group" aria-label="Transcribe" className={styles.group}>
        <Heading level={3} className={styles.groupTitle}>Transcribe</Heading>
        <Select className={`react-aria-Select ${styles.field}`} label="Language" selectedKey={language} onSelectionChange={(k) => k !== null && setLanguage(String(k) as TranscribeLanguage)}>
          {TRANSCRIBE_LANGUAGES.map((l) => (
            <SelectItem key={l} id={l} textValue={languageName(l)}>{languageName(l)}</SelectItem>
          ))}
        </Select>
        {running ? (
          <>
            <ProgressBar aria-label="Transcribing" value={runPct} showValue={false} />
            <Button variant="secondary" onPress={() => runId !== null && void getKine().command('transcribe.cancel', { runId }, `project:${projectId}`).catch(fail)}>Cancel</Button>
          </>
        ) : (
          <Button variant="primary" isDisabled={!ready || mState !== 'ready' || targets.length === 0} onPress={run}>Transcribe</Button>
        )}
        {targets.length === 0 ? <FormMessage>{NO_AUDIO_TEXT}</FormMessage> : null}
        {error === null ? null : <FormMessage>{error}</FormMessage>}
      </div>

      <GridList aria-label="Transcript" layout="stack" selectionMode="none" renderEmptyState={() => <Text className={styles.quiet}>No transcript yet</Text>} className={`react-aria-GridList ${styles.list}`}>
        {rows.map((r) => (
          <GridListItem key={r.id} id={r.id} textValue={`${r.clip}, ${clockLabel(r.startMs)}, ${r.text}`} className={`react-aria-GridListItem ${styles.row}`}>
            <span className={styles.text}>
              <Text className={styles.duration}>{`${r.clip} · ${clockLabel(r.startMs)}`}</Text>
              <Text className={styles.segment}>{r.text}</Text>
            </span>
          </GridListItem>
        ))}
      </GridList>

      {confirming && model !== undefined ? (
        <Modal isOpen onOpenChange={(o) => { if (!o) setConfirming(false); }} className={`react-aria-Modal ${styles.confirm}`}>
          <Dialog role="alertdialog" className="react-aria-Dialog">
            <Heading slot="title">{`Download ${model.name} model?`}</Heading>
            <DialogBody>
              <Text>{`${sizeLabel(model.totalBytes)} will be downloaded from Hugging Face (huggingface.co). Transcription then runs on this computer; your audio never leaves it.`}</Text>
            </DialogBody>
            <DialogFooter>
              <Button variant="secondary" autoFocus onPress={() => setConfirming(false)}>Cancel</Button>
              <Button variant="primary" onPress={download}>Download</Button>
            </DialogFooter>
          </Dialog>
        </Modal>
      ) : null}
    </>
  );
}

/** The latest value in a ref, so one event subscription serves every run. */
function useRefValue<T>(v: T) {
  const r = useRef(v);
  r.current = v;
  return r;
}
