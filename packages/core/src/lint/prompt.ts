// Prompt lint (spec 05 §6a, V7-T05). Free, pure, advisory: never calls an LLM, never blocks Generate.
import type { ModelManifest, PromptLintIssue } from '@kine/schema';
import { z } from 'zod';
import type { FormatRef } from '../prompt/format';
import type { FormattedPrompt } from '../providers/types';
import data from './data/prompt.en.json';

export const PromptLintDataSchema = z.object({
  contradictions: z.array(z.tuple([z.string().min(1), z.string().min(1)])),
  vague: z.array(z.string().min(1)),
});

const WORDS = PromptLintDataSchema.parse(data);

export interface PromptLintContext {
  manifest: { capabilities: { prompt: Pick<ModelManifest['capabilities']['prompt'], 'maxChars' | 'recommendedChars' | 'refSyntax'> } };
  /** The refs given to the formatter; used to know which ones need an ownership sentence. */
  refs: readonly FormatRef[];
}

const OWNED_ROLES = new Set(['character', 'prop', 'location']);
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = (w: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}])${esc(w)}(?![\\p{L}\\p{N}])`, 'giu');
const CUT_HEAD = /^\d+(?:\.\d+)?–\d+(?:\.\d+)?s:/gm;

/** One block per cut when the prompt has several cut headers, else the whole text. */
function blocks(text: string): string[] {
  const starts = [...text.matchAll(CUT_HEAD)].map((m) => m.index ?? 0);
  if (starts.length < 2) return [text];
  return starts.map((s, i) => text.slice(s, starts[i + 1] ?? text.length));
}

type Positioned = PromptLintIssue & { pos: number };

function tokenRegex(syntax: string): RegExp | null {
  switch (syntax) {
    case 'image_n_text': return /(?<![\p{L}\p{N}])(?:Image|Video|Audio) \d+(?![\p{L}\p{N}])/gu;
    case 'bracket_image_n': return /\[(?:Image|Video|Audio)\d+\]/g;
    case 'at_name': return /@(?:(?:Image|Video|Audio) \d+|[\p{L}][\p{L}\p{N}_]*)/gu;
    default: return null;
  }
}

export function lintPrompt(formatted: FormattedPrompt, ctx: PromptLintContext): PromptLintIssue[] {
  const text = formatted.prompt;
  const { maxChars, recommendedChars, refSyntax } = ctx.manifest.capabilities.prompt;
  const out: Positioned[] = [];

  if (formatted.chars > maxChars) {
    out.push({ code: 'too_long', severity: 'error', message: `The prompt is ${formatted.chars} characters; this model allows ${maxChars}.`, match: null, pos: 0 });
  } else if (recommendedChars !== undefined && formatted.chars > recommendedChars) {
    out.push({ code: 'too_long', severity: 'warn', message: `The prompt is ${formatted.chars} characters; ${recommendedChars} or fewer works best.`, match: null, pos: 0 });
  }

  for (const block of blocks(text)) {
    for (const [a, b] of WORDS.contradictions) {
      const ma = wordRe(a).exec(block);
      const mb = wordRe(b).exec(block);
      if (ma && mb) {
        out.push({ code: 'contradiction', severity: 'warn', message: `"${a}" and "${b}" contradict each other.`, match: `${a} / ${b}`, pos: Math.min(ma.index, mb.index) + (text.indexOf(block)) });
      }
    }
  }

  if (refSyntax !== 'none') {
    const known = new Set(formatted.refsOrdered.map((r) => r.token).filter((t) => t !== ''));
    const re = tokenRegex(refSyntax);
    if (re) {
      for (const m of text.matchAll(re)) {
        const t = m[0];
        if (known.has(t) || [...known].some((k) => k.startsWith(t))) continue;
        out.push({ code: 'unowned_ref', severity: 'error', message: `"${t}" is in the prompt but no reference has that token.`, match: t, pos: m.index ?? 0 });
      }
    }
    const owned = ctx.refs.filter((r) => OWNED_ROLES.has(r.role));
    const tokens = formatted.refsOrdered.filter((r) => r.token !== '');
    for (const r of owned) {
      const hit = tokens.find((t) => t.kind === r.ref.kind && t.assetId === r.ref.assetId && t.url === r.ref.url);
      if (!hit) continue;
      if (!new RegExp(`The (?:person|object|place) in ${esc(hit.token)}\\b`).test(text)) {
        out.push({ code: 'unowned_ref', severity: 'warn', message: `"${hit.token}" has no sentence saying what it shows.`, match: hit.token, pos: Math.max(0, text.indexOf(hit.token)) });
      }
    }
  }

  for (const w of WORDS.vague) {
    for (const m of text.matchAll(wordRe(w))) {
      out.push({ code: 'vague_word', severity: 'warn', message: `"${m[0]}" is vague; say what is seen.`, match: m[0].toLowerCase(), pos: m.index ?? 0 });
    }
  }

  const rank = { error: 0, warn: 1 } as const;
  out.sort((x, y) => rank[x.severity] - rank[y.severity] || x.pos - y.pos || x.code.localeCompare(y.code));
  return out.map((i) => ({ code: i.code, severity: i.severity, message: i.message, match: i.match }));
}
