// Capability probe (08 §1, P10-e): `claude --help` must list every flag Kine uses (§4).
// `--max-turns` is excluded: accepted by 2.1.330 but absent from its help (P10-e).

/** Long flags checked against `--help` (08 §4, minus `--max-turns`). */
export const REQUIRED_LONG_FLAGS = [
  '--input-format',
  '--output-format',
  '--verbose',
  '--session-id',
  '--resume',
  '--json-schema',
  '--tools',
  '--disallowedTools',
  '--permission-mode',
  '--safe-mode',
  '--strict-mcp-config',
  '--append-system-prompt-file',
  '--model',
  '--effort',
] as const;

/** Flags the help text must list: `-p` plus the long flags above. */
export const REQUIRED_FLAGS = ['-p', ...REQUIRED_LONG_FLAGS] as const;

/** Collect every long flag in a help text; `--x[-y]` expands to `--x` and `--x-y`; comma aliases are separate tokens. */
export function parseHelpFlags(help: string): Set<string> {
  const flags = new Set<string>();
  for (const m of help.matchAll(/--[A-Za-z][A-Za-z0-9-]*(?:\[-[A-Za-z0-9-]+\])?/g)) {
    const tok = m[0];
    const b = /^(.*)\[(-[^\]]+)\]$/.exec(tok);
    if (b?.[1] !== undefined && b[2] !== undefined) {
      flags.add(b[1]);
      flags.add(b[1] + b[2]);
    } else flags.add(tok);
  }
  if (/(^|[\s,/])-p([\s,/]|$)/m.test(help)) flags.add('-p');
  return flags;
}

export function missingFlags(help: string, required: readonly string[] = REQUIRED_FLAGS): string[] {
  const have = parseHelpFlags(help);
  return required.filter((f) => !have.has(f));
}
