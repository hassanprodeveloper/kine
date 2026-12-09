import { chmodSync, cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

export interface ClaudeLayout {
  /** Fake Claude config dir (a copy of `layout/` plus the test-time extras). */
  dir: string;
  /** Sibling dir holding the symlink target; the scanner must never read it. */
  outside: string;
  symlink: boolean;
  unreadable: boolean;
  cleanup: () => void;
}

function restorePermissions(dir: string): void {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const p = join(dir, e.name);
    chmodSync(p, 0o755);
    restorePermissions(p);
  }
}

/** Copies `layout/` to a temp dir and adds what git cannot carry: a symlinked skill and an unreadable folder. */
export function makeClaudeLayout(): ClaudeLayout {
  const root = mkdtempSync(join(tmpdir(), 'kine-claude-layout-'));
  const dir = join(root, 'config');
  const outside = join(root, 'outside');
  cpSync(join(here, 'layout'), dir, { recursive: true });
  mkdirSync(join(outside, 'linked-skill'), { recursive: true });
  writeFileSync(
    join(outside, 'linked-skill', 'SKILL.md'),
    '---\nname: outside-secret-skill\ndescription: Must never be read through the symlink.\n---\n',
  );
  const canChmod = process.platform !== 'win32' && !(process.getuid && process.getuid() === 0);
  let symlink = false;
  let unreadable = false;
  if (canChmod) {
    symlinkSync(join(outside, 'linked-skill'), join(dir, 'skills', 'linked-skill'), 'dir');
    symlink = true;
    mkdirSync(join(dir, 'skills', 'locked'));
    chmodSync(join(dir, 'skills', 'locked'), 0o000);
    unreadable = true;
  }
  return {
    dir,
    outside,
    symlink,
    unreadable,
    cleanup: () => {
      restorePermissions(dir);
      rmSync(root, { recursive: true, force: true });
    },
  };
}
