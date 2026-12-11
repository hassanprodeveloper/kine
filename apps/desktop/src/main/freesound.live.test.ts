// E5-T05a live contract test (OPEN §3 Freesound rows): skipped unless KINE_FREESOUND_KEY is set. One real search for "rain";
// every returned row is cc0 or cc-by, and the raw `license` forms Freesound sends are logged so the owner can settle the row.
import { describe, expect, it } from 'vitest';
import { createFreesound } from './freesound';

const key = process.env.KINE_FREESOUND_KEY;

describe.skipIf(key === undefined || key === '')('Freesound live contract', () => {
  it('search "rain" returns only cc0 / cc-by rows', async () => {
    const raw: string[] = [];
    const realFetch: typeof fetch = async (input, init) => {
      const res = await fetch(input, init);
      if (String(input).includes('/apiv2/search/')) {
        const body = (await res.clone().json()) as { results?: { license?: string }[] };
        for (const r of body.results ?? []) if (typeof r.license === 'string') raw.push(r.license);
      }
      return res;
    };
    const fs = createFreesound({ fetch: realFetch, decrypt: async () => key! });
    const out = await fs.search({ ciphertextB64: 'live', query: 'rain', page: 1 });
    console.log('raw license forms seen:', JSON.stringify([...new Set(raw)]));
    expect(out.results.length).toBeGreaterThan(0);
    for (const r of out.results) expect(['cc0', 'cc-by']).toContain(r.license);
  });
});
