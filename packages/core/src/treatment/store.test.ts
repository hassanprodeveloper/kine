import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Treatment } from '@kine/schema';
import type { OpenProject } from '../project/service';
import { readTreatment, TREATMENT_REL_PATH, writeTreatment } from './store';

const st = { name: 'n', outline: 'o', reason: 'r' };
const t: Treatment = {
  structures: [st, st, st], chosenIndex: 0, chosenReason: 'c', logline: 'l', subject: 's', goal: 'g', openingQuestion: 'q',
  arc: { setup: 'a', turn: 'b', ending: 'c' }, endingAnswer: 'e', benchmark: null, shotList: [], beats: [{ kind: 'hook', atSec: 0, text: 't' }],
};
let root: string;
beforeEach(() => void (root = mkdtempSync(join(tmpdir(), 'kine-tr-'))));
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('treatment store', () => {
  it('reads null when missing; round-trips a write; leaves no temp file', () => {
    expect(readTreatment(root)).toBeNull();
    const f = writeTreatment({ root } as OpenProject, t, 'user', 42);
    expect(f).toMatchObject({ version: 1, source: 'user', updatedAt: 42 });
    expect(readTreatment(root)).toEqual(f);
    expect(readdirSync(join(root, 'tmp'))).toEqual([]);
  });
  it('reads null for corrupt or invalid files', () => {
    mkdirSync(join(root, 'context'));
    writeFileSync(join(root, TREATMENT_REL_PATH), '{not json');
    expect(readTreatment(root)).toBeNull();
    writeFileSync(join(root, TREATMENT_REL_PATH), JSON.stringify({ version: 1, source: 'user', updatedAt: 1, treatment: { ...t, chosenIndex: 3 } }));
    expect(readTreatment(root)).toBeNull();
  });
});
