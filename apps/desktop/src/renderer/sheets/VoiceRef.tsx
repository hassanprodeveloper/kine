// Voice reference of a character look (V14-T04, PLAN 5.01; A-V14-T04-1): the "Voice reference · m:ss" line plus Upload and Record.
// The renderer writes nothing: a picked or recorded clip goes to the engine as base64 in `look.setVoiceRef` (OPEN Q-V14-3); the engine
// converts it to WAV and refuses a clip outside 2-15 s with a plain message.
import { useRef, useState, type ChangeEvent } from 'react';
import { LookSetVoiceRefPayloadSchema } from '@kine/schema';
import { getKine } from '../kine';
import { Icon } from '../shell/icons';
import { Badge } from '../ui';

/** Same bound the engine enforces (core `VOICE_MAX_SEC`); recording stops here. */
export const VOICE_MAX_SEC = 15;

export const formatDuration = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;

export function bytesToBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export const voiceRefPayload = (lookId: string, bytes: Uint8Array) => LookSetVoiceRefPayloadSchema.parse({ lookId, recordingBase64: bytesToBase64(bytes) });

export type SendCommand = (type: 'look.setVoiceRef', payload: ReturnType<typeof voiceRefPayload>) => Promise<{ durationSec: number }>;

/** Upload and Record both end here: the bytes become the look's voice reference; resolves with its length in seconds. */
export async function setVoiceRef(send: SendCommand, lookId: string, blob: Blob): Promise<number> {
  const r = await send('look.setVoiceRef', voiceRefPayload(lookId, new Uint8Array(await blob.arrayBuffer())));
  return r.durationSec;
}

export interface VoiceRefViewProps {
  hasRef: boolean;
  durationSec: number | null;
  recording: boolean;
  busy: boolean;
  error: string | null;
  onUpload(file: File): void;
  onRecord(): void;
}

export function VoiceRefView(p: VoiceRefViewProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      {p.hasRef ? (
        <div className="k-node__line" data-testid="voice-reference">
          <Icon name="mic" size={13} />
          {p.durationSec !== null ? `Voice reference · ${formatDuration(p.durationSec)}` : 'Voice reference'}
        </div>
      ) : null}
      <div className="k-node__line">
        <input
          ref={input}
          hidden
          type="file"
          accept=".wav,.mp3,.m4a,audio/wav,audio/mpeg,audio/mp4"
          aria-label="Voice file"
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f !== undefined) p.onUpload(f);
          }}
        />
        <button className="k-btn k-btn--secondary k-btn--sm" type="button" disabled={p.busy || p.recording} onClick={() => input.current?.click()}>
          <Icon name="upload" size={15} />
          {p.hasRef ? 'Replace voice' : 'Upload voice'}
        </button>
        <button className="k-btn k-btn--secondary k-btn--sm" type="button" disabled={p.busy} onClick={p.onRecord}>
          <Icon name="mic" size={15} />
          {p.recording ? 'Stop' : 'Record voice'}
        </button>
      </div>
      {p.error !== null ? (
        <div role="alert">
          <Badge tone="danger">{p.error}</Badge>
        </div>
      ) : null}
    </>
  );
}

export interface VoiceRefProps {
  projectId: string;
  lookId: string;
  /** The look's current voice reference asset; '' = none. */
  assetId: string;
}

export function VoiceRef({ projectId, lookId, assetId }: VoiceRefProps) {
  const stream = `project:${projectId}` as const;
  const [durationSec, setDuration] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<{ recorder: MediaRecorder; timer: ReturnType<typeof setTimeout> } | null>(null);
  const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
  const send: SendCommand = (type, payload) => getKine().command(type, payload, stream) as Promise<{ durationSec: number }>;
  const apply = (blob: Blob): void => {
    setBusy(true);
    setError(null);
    setVoiceRef(send, lookId, blob)
      .then(setDuration)
      .catch((e: unknown) => setError(message(e)))
      .finally(() => setBusy(false));
  };
  const record = (): void => {
    if (rec.current !== null) {
      rec.current.recorder.stop();
      return;
    }
    setError(null);
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((media) => {
        const recorder = new MediaRecorder(media);
        const chunks: Blob[] = [];
        recorder.ondataavailable = (e) => chunks.push(e.data);
        recorder.onstop = () => {
          clearTimeout(rec.current?.timer);
          rec.current = null;
          media.getTracks().forEach((t) => t.stop());
          setRecording(false);
          apply(new Blob(chunks, { type: recorder.mimeType }));
        };
        recorder.start();
        rec.current = { recorder, timer: setTimeout(() => recorder.stop(), VOICE_MAX_SEC * 1000) };
        setRecording(true);
      })
      .catch(() => setError('The microphone is not available. Allow microphone access for Kine, or upload a file.'));
  };
  return <VoiceRefView hasRef={assetId !== ''} durationSec={durationSec} recording={recording} busy={busy} error={error} onUpload={apply} onRecord={record} />;
}
