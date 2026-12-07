import { describe, expect, it } from 'vitest';
import type { CreditsLedger } from '@kine/schema';
import { buildTimeline } from '../timeline/build';
import { writeCreditsText } from './credits-text';
import { writeCueList } from './cue-list';
import { srtTime, writeSrt } from './subtitles';

const tl = buildTimeline({
  scenes: [{
    id: 'A',
    sound: { entries: [{ shotId: 's1', cutOrd: 1, sound: 'rain' }, { shotId: 's2', cutOrd: 1, sound: 'door, slam' }], transitions: [], silences: [] } as never,
    shots: [
      { id: 's1', durationSec: 4, cuts: [{ ord: 1, startSec: 0, endSec: 4, dialogue: 'Hello' }] },
      { id: 's2', durationSec: 3.5, cuts: [{ ord: 1, startSec: 0, endSec: 3.5, dialogue: 'Bye' }] },
    ],
  }],
});

describe('sidecars', () => {
  it('SRT times follow the cut the subtitle belongs to', () => {
    expect(srtTime(3723.456)).toBe('01:02:03,456');
    expect(writeSrt(tl)).toBe('1\n00:00:00,000 --> 00:00:04,000\nHello\n\n2\n00:00:04,000 --> 00:00:07,500\nBye\n');
    expect(writeSrt(buildTimeline({ scenes: [] }))).toBeNull();
  });
  it('cue list has every sound cue in order, with cuts and subtitles on the same clock', () => {
    const rows = writeCueList(tl).trim().split('\n');
    expect(rows[0]).toBe('start_sec,end_sec,kind,scene,shot,cut,text');
    expect(rows.filter((r) => r.includes(',cue,'))).toEqual(['0.000,4.000,cue,A,s1,1,rain', '4.000,7.500,cue,A,s2,1,"door, slam"']);
    expect(rows.some((r) => r.startsWith('4.000,7.500,cut,'))).toBe(true);
  });
  it('credits name each entry with source and licence; missing ones say so', () => {
    const base = { stored: true, id: 'x', assetId: null, modelId: null, cleared: true, ownership: 'third_party' as const };
    const ledger = { flags: [], entries: [
      { ...base, key: 'k1', kind: 'model', name: 'seedance', source: 'ByteDance', licence: 'Commercial', note: null },
      { ...base, key: 'k2', kind: 'music', name: 'Theme', source: null, licence: null, note: 'TBD' },
    ] } as CreditsLedger;
    const t = writeCreditsText('Film', ledger);
    expect(t).toContain('- model: seedance | source: ByteDance | licence: Commercial');
    expect(t).toContain('- music: Theme | source: not recorded | licence: not recorded | note: TBD');
  });
});
