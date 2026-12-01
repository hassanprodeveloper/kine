// SKILL.md = YAML frontmatter + body (11 §1). No YAML library is a dependency, so this reads the small subset a
// skill needs: top-level `key: value` lines (plain, quoted, or a `>`/`|` block), kept verbatim apart from `name` and
// `description`. Every other key (and its continuation lines) is carried through untouched on save.

export type ParsedSkillMd =
  | { ok: true; name: string | undefined; description: string | undefined; extra: string; body: string }
  | { ok: false };

const KEY_LINE = /^([A-Za-z0-9_-]+):(?:[ \t]+(.*))?$/;

function decodeScalar(raw: string, continuation: string[]): string | null {
  const v = raw.trim();
  if (v.startsWith('"')) {
    try {
      const out: unknown = JSON.parse(v);
      return typeof out === 'string' ? out : null;
    } catch {
      return null;
    }
  }
  if (v.startsWith("'")) return v.length >= 2 && v.endsWith("'") ? v.slice(1, -1).replaceAll("''", "'") : null;
  const lines = continuation.map((l) => l.trim());
  if (/^[>|][+-]?$/.test(v)) {
    const text = lines.join(/^>/.test(v) ? ' ' : '\n').trim();
    return text;
  }
  return [v, ...lines].filter((l) => l !== '').join(' ');
}

export function parseSkillMd(text: string): ParsedSkillMd {
  const src = text.replace(/^﻿/, '');
  if (!/^---[ \t]*\r?\n/.test(src)) return { ok: true, name: undefined, description: undefined, extra: '', body: src };
  const lines = src.split('\n');
  let close = -1;
  for (let i = 1; i < lines.length; i++) {
    if (/^---[ \t]*\r?$/.test(lines[i] ?? '')) {
      close = i;
      break;
    }
  }
  if (close < 0) return { ok: false };
  const entries: { key: string; first: string; rest: string[]; raw: string[] }[] = [];
  for (const line of lines.slice(1, close)) {
    const clean = line.replace(/\r$/, '');
    const m = KEY_LINE.exec(clean);
    if (m !== null) {
      entries.push({ key: m[1] ?? '', first: m[2] ?? '', rest: [], raw: [line] });
      continue;
    }
    const last = entries[entries.length - 1];
    const isCont = /^[ \t]/.test(clean) || clean === '' || clean.startsWith('#') || clean.startsWith('- ');
    if (!isCont || last === undefined) {
      if (clean === '' || clean.startsWith('#')) {
        if (last !== undefined) last.raw.push(line);
        continue;
      }
      return { ok: false };
    }
    last.rest.push(clean);
    last.raw.push(line);
  }
  let name: string | undefined;
  let description: string | undefined;
  let extra = '';
  for (const e of entries) {
    if (e.key === 'name' || e.key === 'description') {
      const v = decodeScalar(e.first, e.rest);
      if (v === null) return { ok: false };
      if (e.key === 'name') name = v;
      else description = v;
    } else extra += e.raw.map((l) => `${l}\n`).join('');
  }
  return { ok: true, name, description, extra, body: lines.slice(close + 1).join('\n') };
}

const PLAIN_SAFE = /^[A-Za-z][A-Za-z0-9 .,()/_-]*$/;
const YAML_WORD = /^(true|false|null|yes|no|on|off|y|n)$/i;

function encodeScalar(v: string): string {
  return PLAIN_SAFE.test(v) && !YAML_WORD.test(v) && v === v.trim() ? v : JSON.stringify(v);
}

export function buildSkillMd(p: { name: string; description: string; extra: string; body: string }): string {
  const extra = p.extra === '' || p.extra.endsWith('\n') ? p.extra : `${p.extra}\n`;
  return `---\nname: ${encodeScalar(p.name)}\ndescription: ${encodeScalar(p.description)}\n${extra}---\n${p.body}`;
}
