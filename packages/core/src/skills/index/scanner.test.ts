import { describe, expect, it } from 'vitest';
import { openAppDb } from '../../app/db';
import { resolve } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SkillSource, SourceScan } from '../sources/types.js';
import { createSkillScanner, SKILL_SCAN_TTL_MS } from './scanner.js';

function rig() {
  const dir = mkdtempSync(join(tmpdir(), 'kine-scanner-'));
  const db = openAppDb({ userData: dir, projectsRoot: dir, resources: dir, temp: dir, migrations: resolve(__dirname, '../../../../../migrations') });
  let calls = 0;
  let release: (() => void) | null = null;
  const gate: { wait: Promise<void> | null } = { wait: null };
  const source: SkillSource = {
    id: 's', owner: 'claude-cli', displayName: 'S', triageModel: 'haiku',
    async scan(): Promise<SourceScan> {
      calls += 1;
      if (gate.wait) await gate.wait;
      return { status: 'ok', skills: [], skipped: [] };
    },
  };
  let t = 1_000;
  const scanner = createSkillScanner({ db, sources: () => [source], now: () => t });
  return { scanner, calls: () => calls, advance: (ms: number) => void (t += ms), hold: () => void (gate.wait = new Promise<void>((r) => (release = r))), release: () => release?.(), done: () => { db.close(); rmSync(dir, { recursive: true, force: true }); } };
}

describe('skill scanner', () => {
  it('reuses a scan within the TTL, rescans after it, and on refresh', async () => {
    const r = rig();
    await r.scanner.scan({});
    await r.scanner.scan({});
    expect(r.calls()).toBe(1);
    r.advance(SKILL_SCAN_TTL_MS);
    await r.scanner.scan({});
    expect(r.calls()).toBe(2);
    await r.scanner.scan({ refresh: true });
    expect(r.calls()).toBe(3);
    r.done();
  });
  it('concurrent scans share one source call', async () => {
    const r = rig();
    r.hold();
    const a = r.scanner.scan({});
    const b = r.scanner.scan({});
    r.release();
    const [x, y] = await Promise.all([a, b]);
    expect(r.calls()).toBe(1);
    expect([x.ran, y.ran]).toEqual([true, false]);
    r.done();
  });
});
