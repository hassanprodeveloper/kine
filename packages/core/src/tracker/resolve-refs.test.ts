import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { encodeRefs } from './resolve-refs';

let root: string;
beforeEach(() => void (root = mkdtempSync(join(tmpdir(), 'kine-refs-'))));
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('encodeRefs', () => {
  it('numbers tokens per kind and encodes files as data URIs', async () => {
    writeFileSync(join(root, 'a.png'), 'AA');
    const out = await encodeRefs(root, [{ kind: 'image', relPath: 'a.png', mime: 'image/png' }, { kind: 'image', relPath: 'a.png' }], {});
    expect(out.map((r) => r.token)).toEqual(['Image 1', 'Image 2']);
    expect(out[0]).toMatchObject({ url: `data:image/png;base64,${Buffer.from('AA').toString('base64')}`, bytes: 2 });
  });

  it('rejects a path outside the project and a missing file in plain words', async () => {
    await expect(encodeRefs(root, [{ kind: 'image', relPath: '../x.png' }], {})).rejects.toMatchObject({ kine: { message: 'Image 1 points outside the project' } });
    await expect(encodeRefs(root, [{ kind: 'image', relPath: 'nope.png' }], {})).rejects.toMatchObject({ kine: { message: 'Image 1 is missing on disk, so the request was not sent' } });
  });
});
