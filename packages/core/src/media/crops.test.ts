import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PanelCropsSchema } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { cropFilter, cropsVersion, defaultCrops, writeCropFiles } from './crops';

describe('crops', () => {
  it('defaults are valid thirds of the sheet', () => {
    const d = defaultCrops();
    expect(PanelCropsSchema.safeParse(d).success).toBe(true);
    expect(cropFilter(d.front, 900, 600)).toBe('crop=300:600:0:0');
    expect(cropFilter(d.headshot, 900, 600)).toBe('crop=300:600:600:0');
  });
  it('writes each crop once per version', async () => {
    const dirAbs = mkdtempSync(join(tmpdir(), 'kine-crops-'));
    const calls: string[][] = [];
    const runner = { run: async (args: string[]) => { calls.push(args); writeFileSync(args[args.length - 1]!, 'png'); } };
    const a = { sheetAbs: '/s.png', width: 900, height: 600, crops: defaultCrops(), dirAbs };
    const first = await writeCropFiles(runner, a);
    expect(first.reused).toBe(false);
    expect(calls).toHaveLength(3);
    expect((await writeCropFiles(runner, a)).reused).toBe(true);
    expect(calls).toHaveLength(3);
    const moved = { ...defaultCrops(), headshot: { x: 0.5, y: 0, w: 0.25, h: 0.5 } };
    expect(cropsVersion(moved)).not.toBe(first.version);
  });
});
