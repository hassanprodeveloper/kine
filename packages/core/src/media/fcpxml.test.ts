import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeFcpxml } from './fcpxml';
import { fixture } from './__fixtures__/timeline';

const dtd = process.env.KINE_FCPXML_DTD;
const hasXmllint = spawnSync('xmllint', ['--version']).error === undefined;

describe('fcpxml validity', () => {
  it.skipIf(!dtd || !hasXmllint)('validates against the user-supplied DTD', () => {
    const f = join(mkdtempSync(join(tmpdir(), 'kine-fcpxml-')), 't.fcpxml');
    writeFileSync(f, writeFcpxml(fixture()));
    execFileSync('xmllint', ['--noout', '--dtdvalid', dtd!, f]);
  });
  it.skipIf(!hasXmllint)('is well-formed XML', () => {
    const f = join(mkdtempSync(join(tmpdir(), 'kine-fcpxml-')), 't.fcpxml');
    writeFileSync(f, writeFcpxml(fixture()));
    expect(() => execFileSync('xmllint', ['--noout', f])).not.toThrow();
  });
});
