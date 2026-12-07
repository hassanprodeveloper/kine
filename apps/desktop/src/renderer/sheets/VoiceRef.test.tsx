import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { LookSetVoiceRefPayloadSchema } from '@kine/schema';
import { VoiceRefView, formatDuration, setVoiceRef } from './VoiceRef';

const L = '01JZZZZZZZZZZZZZZZZZZZZZZ1';
const noop = () => undefined;
const view = (o: Partial<Parameters<typeof VoiceRefView>[0]> = {}) =>
  renderToStaticMarkup(<VoiceRefView hasRef={false} durationSec={null} recording={false} busy={false} error={null} onUpload={noop} onRecord={noop} {...o} />);

describe('VoiceRef (V14-T04)', () => {
  it('shows the length line only with a reference; Upload and Record are offered', () => {
    expect(view()).not.toContain('voice-reference');
    expect(view()).toContain('Upload voice');
    expect(view()).toContain('Record voice');
    const h = view({ hasRef: true, durationSec: 7 });
    expect(h).toContain('Voice reference · 0:07');
    expect(h).toContain('Replace voice');
    expect(view({ recording: true })).toContain('Stop');
    expect(formatDuration(75)).toBe('1:15');
  });
  it('upload sends look.setVoiceRef with the file bytes as base64 and returns the length', async () => {
    const send = vi.fn(async () => ({ durationSec: 6.5 }));
    expect(await setVoiceRef(send, L, new Blob([new Uint8Array([1, 2, 3])]))).toBe(6.5);
    const [type, payload] = send.mock.calls[0] as unknown as [string, unknown];
    expect(type).toBe('look.setVoiceRef');
    expect(LookSetVoiceRefPayloadSchema.safeParse(payload).success).toBe(true);
    expect(payload).toEqual({ lookId: L, recordingBase64: 'AQID' });
  });
  it('an engine refusal reaches the caller as its plain message', async () => {
    await expect(setVoiceRef(async () => Promise.reject(new Error('That clip is 1 s, too short.')), L, new Blob([new Uint8Array([1])]))).rejects.toThrow('too short');
  });
});
