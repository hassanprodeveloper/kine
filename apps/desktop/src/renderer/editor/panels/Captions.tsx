// Captions tab (E8-T01d, DL-134 (8), A-E8-2, A-E8-3): pick a model and a language, download the model after a size dialog, transcribe the timeline's audio on this computer.
// E8-T02b (A-E8-6): turn the transcript into a caption track, import .srt/.ass, edit each caption, restyle the track.
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatTimecode, type EditorElement } from '@kine/schema';
import type { QueryMap } from '@kine/schema';
import { TRANSCRIBE_LANGUAGES } from '@kine/schema';
import { useStore } from 'zustand';
import { getKine } from '../../kine';
import { kineStore } from '../../store';
import { Button, Dialog, DialogBody, DialogFooter, FileTrigger, FormMessage, GridList, GridListItem, Heading, Modal, NumberField, ProgressBar, Select, SelectItem, Text, TextField, ToggleButton } from '../../ui/kit';
import { allElements } from '../store/selectors';
import { useEditor } from '../store/context';
import { clockLabel, languageName, modelLabel, NO_AUDIO_TEXT, sizeLabel, transcribeTargets, type TranscribeLanguage } from '../captions/run';
import { buildCaptionChunks, DEFAULT_WORDS_PER_CAPTION } from '../captions/chunk';
import { mapTranscripts } from '../captions/map';
import { insertCaptionsCommand } from '../captions/insert';
import { referenceStage } from '../captions/build';
import { captionTracks, styleCaptionsCommand, type CaptionStylePatch } from '../captions/style';
import { parseSubtitleFile } from '../captions/subtitles/parse';
import { updateElementCommand } from '../overlays/update';
import { SYSTEM_FONTS } from '../render/text/fonts';
import { getTranscripts, setTranscripts, type SessionTranscript } from '../captions/state';
import styles from './panels.module.css';

type CaptionEl = Extract<EditorElement, { type: 'text' }>;
type Position = 'bottom' | 'middle' | 'top';
const HEX = /^#[0-9a-fA-F]{6}$/;
const COLOR_ERROR = 'Use a colour as #rrggbb';
const POSITIONS: { id: Position; name: string }[] = [{ id: 'bottom', name: 'Bottom' }, { id: 'middle', name: 'Middle' }, { id: 'top', name: 'Top' }];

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
  const execute = useEditor((s) => s.execute);
  const select = useEditor((s) => s.select);
  const seek = useEditor((s) => s.seek);
  const fps = useEditor((s) => s.fps);
  const aspect = useEditor((s) => s.aspect);
  const selectedId = useEditor((s) => s.selectedId);
  const [words, setWords] = useState(DEFAULT_WORDS_PER_CAPTION);
  const [alert, setAlert] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [trackPick, setTrackPick] = useState<string | null>(null);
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

  const addCaptions = (): void => {
    setAlert(null);
    setNotes([]);
    const chunks = buildCaptionChunks(mapTranscripts(project, transcripts), { wordsPerChunk: words });
    const cmd = insertCaptionsCommand(chunks, { aspect });
    if (cmd === null) return setAlert('No captions were generated');
    execute(cmd);
    const r = cmd.result;
    if (r === null || r.inserted === 0) return setAlert('No captions were generated');
    if (r.skipped > 0) setNotes([`Added ${r.inserted} captions, skipped ${r.skipped}`]);
  };
  const importFile = (file: File | undefined): void => {
    if (file === undefined) return;
    setAlert(null);
    setNotes([]);
    file
      .text()
      .then((input) => {
        const parsed = parseSubtitleFile({ fileName: file.name, input });
        const cmd = insertCaptionsCommand(parsed.captions, { aspect });
        if (cmd === null) return setAlert('No valid subtitle cues were found in the subtitle file');
        execute(cmd);
        const r = cmd.result;
        if (r === null || r.inserted === 0) return setAlert('No valid subtitle cues were found in the subtitle file');
        setNotes([`Imported ${r.inserted} subtitle cue(s) and skipped ${parsed.skippedCueCount + r.skipped} malformed cue(s).`, ...parsed.warnings]);
      })
      .catch(fail);
  };

  const tracks = captionTracks(project);
  const track = tracks.find((t) => t.id === trackPick) ?? tracks[0];
  const captions = (track?.elements ?? []).filter((e): e is CaptionEl => e.type === 'text' && e.id.startsWith('caption-')).sort((a, b) => a.startTime - b.startTime);
  const first = captions[0];
  const style = first?.style;
  const stageH = referenceStage(aspect).height;
  const position: Position = first === undefined ? 'bottom' : (first.transform?.y ?? 0) < -stageH / 6 ? 'top' : (first.transform?.y ?? 0) > stageH / 6 ? 'bottom' : 'middle';
  const restyle = (patch: CaptionStylePatch): void => {
    if (track !== undefined) execute(styleCaptionsCommand(track.id, patch, { aspect }));
  };
  const fonts = style === undefined ? SYSTEM_FONTS : SYSTEM_FONTS.includes(style.fontFamily) ? SYSTEM_FONTS : [style.fontFamily, ...SYSTEM_FONTS];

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

      <div role="group" aria-label="Add captions" className={styles.group}>
        <Heading level={3} className={styles.groupTitle}>Add captions</Heading>
        <NumberField label="Words per caption" minValue={1} maxValue={12} value={words} onChange={(v) => { if (Number.isFinite(v)) setWords(v); }} />
        <Button variant="primary" isDisabled={!ready || rows.length === 0} onPress={addCaptions}>Add captions</Button>
        <FileTrigger acceptedFileTypes={['.srt', '.ass']} onSelect={(files) => importFile(files?.[0])}>
          <Button variant="secondary" isDisabled={!ready}>Import subtitles</Button>
        </FileTrigger>
        {alert === null ? null : <FormMessage role="alert">{alert}</FormMessage>}
        {notes.map((n, i) => <Text key={i} role="status" className={styles.quiet}>{n}</Text>)}
      </div>

      {track === undefined ? null : (
        <div role="group" aria-label="Captions" className={styles.group}>
          <Heading level={3} className={styles.groupTitle}>Captions</Heading>
          {tracks.length > 1 ? (
            <Select className={`react-aria-Select ${styles.field}`} label="Caption track" selectedKey={track.id} onSelectionChange={(k) => k !== null && setTrackPick(String(k))}>
              {tracks.map((t) => <SelectItem key={t.id} id={t.id} textValue={t.name}>{t.name}</SelectItem>)}
            </Select>
          ) : null}
          <GridList
            aria-label="Captions"
            layout="stack"
            keyboardNavigationBehavior="tab"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={selectedId !== null && captions.some((c) => c.id === selectedId) ? [selectedId] : []}
            onSelectionChange={(keys) => {
              const id = [...keys][0];
              const el = captions.find((c) => c.id === id);
              if (el === undefined) return;
              select(el.id);
              seek(el.startTime);
            }}
            className={`react-aria-GridList ${styles.list}`}
          >
            {captions.map((c) => (
              <GridListItem key={c.id} id={c.id} textValue={`${c.name}, ${formatTimecode(c.startTime, fps)}`} className={`react-aria-GridListItem ${styles.row}`}>
                <span className={`${styles.text} ${styles.captionText}`}>
                  <Text className={styles.duration}>{formatTimecode(c.startTime, fps)}</Text>
                  <CaptionText element={c} onCommit={(content) => execute(updateElementCommand(c.id, { content }, 'Edit caption'))} />
                </span>
              </GridListItem>
            ))}
          </GridList>
        </div>
      )}

      {track === undefined || style === undefined ? null : (
        <div role="group" aria-label="Caption style" className={styles.group}>
          <Heading level={3} className={styles.groupTitle}>Caption style</Heading>
          <Select className={`react-aria-Select ${styles.field}`} label="Font" selectedKey={style.fontFamily} onSelectionChange={(k) => { if (k !== null && String(k) !== style.fontFamily) restyle({ fontFamily: String(k) }); }}>
            {fonts.map((f) => <SelectItem key={f} id={f} textValue={f}><span style={{ fontFamily: f }}>{f}</span></SelectItem>)}
          </Select>
          <NumberField label="Size" minValue={5} maxValue={300} value={style.fontSize} onChange={(v) => { if (Number.isFinite(v) && v !== style.fontSize) restyle({ fontSize: v }); }} />
          <ColorField label="Colour" value={style.color} onCommit={(v) => restyle({ color: v })} />
          <ToggleButton variant="secondary" isSelected={style.fontWeight === 'bold'} onChange={(on) => restyle({ fontWeight: on ? 'bold' : 'normal' })}>Bold</ToggleButton>
          <ToggleButton variant="secondary" isSelected={style.background.enabled} onChange={(on) => restyle({ background: { enabled: on } })}>Background</ToggleButton>
          <ColorField label="Background colour" value={style.background.color} onCommit={(v) => restyle({ background: { color: v } })} />
          <Select className={`react-aria-Select ${styles.field}`} label="Position" selectedKey={position} onSelectionChange={(k) => { if (k !== null && String(k) !== position) restyle({ position: String(k) as Position }); }}>
            {POSITIONS.map((p) => <SelectItem key={p.id} id={p.id} textValue={p.name}>{p.name}</SelectItem>)}
          </Select>
        </div>
      )}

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

/** A colour field: commits on blur or Enter when valid; an invalid draft shows the kit error and commits nothing. */
function ColorField({ label, value, onCommit }: { label: string; value: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setDraft(value);
  }
  const invalid = !HEX.test(draft);
  const commit = (): void => {
    if (!invalid && draft.toLowerCase() !== value.toLowerCase()) onCommit(draft.toLowerCase());
  };
  return <TextField label={label} value={draft} onChange={setDraft} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} isInvalid={invalid} errorMessage={COLOR_ERROR} validationBehavior="aria" />;
}

/** One caption's text: commits on blur or Enter as one command. */
function CaptionText({ element, onCommit }: { element: CaptionEl; onCommit: (content: string) => void }) {
  const [draft, setDraft] = useState(element.content);
  const [prev, setPrev] = useState(element.content);
  if (prev !== element.content) {
    setPrev(element.content);
    setDraft(element.content);
  }
  const commit = (): void => {
    if (draft !== element.content && draft.trim() !== '') onCommit(draft);
  };
  return <TextField aria-label={`Caption ${element.id.slice('caption-'.length)} text`} value={draft} onChange={setDraft} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />;
}
