// The core layout heights (packages/core/src/domain/layout.ts) are copied from the reference boxes S1-T04 measured into
// regions/canvas-full-pipeline.txt (`<name> <x> <y> <w> <h>`). A re-measure that changes a height fails here (S2-T03).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SHEET_NODE_H, SHOTS_NODE_H } from '../../../../packages/core/src/domain/layout';

const REGIONS = join(__dirname, 'regions', 'canvas-full-pipeline.txt');

function boxHeight(name: string): number {
  const line = readFileSync(REGIONS, 'utf8')
    .split('\n')
    .map((l) => l.trim().split(/\s+/))
    .find((parts) => parts[0] === name);
  if (line === undefined || line.length !== 5) throw new Error(`no box ${name} in ${REGIONS}`);
  return Number(line[4]);
}

describe('W8 stacking heights match the reference boxes', () => {
  it('SHEET_NODE_H equals the height of k-node--sheet.0', () => {
    expect(SHEET_NODE_H).toBe(boxHeight('k-node--sheet.0'));
  });

  it('SHOTS_NODE_H equals the height of k-node--shots.0', () => {
    expect(SHOTS_NODE_H).toBe(boxHeight('k-node--shots.0'));
  });
});
