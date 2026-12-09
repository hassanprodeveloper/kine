// The film's context pack (spec 18 §3): fixed part order, sha256 over the text and over each part.
import { createHash } from 'node:crypto';
import { filmContextParts } from '../context/film-context';
import type { OpenProject } from '../../project/service';
import { STANDING_RULES } from './standing-rules';

export type PackPartId = 'rules' | 'guide' | 'preferences' | 'benchmark' | 'filmMd' | 'style' | 'profile';

export interface Pack {
  text: string;
  hash: string;
  parts: { id: PackPartId; hash: string }[];
}

const sha = (s: string): string => createHash('sha256').update(s).digest('hex');

/** Film-level only: no lessons, treatment summary or scene override (spec 18 §3 "Not in the pack"). */
export function buildPack(project: OpenProject): Pack {
  const c = filmContextParts(project);
  const all: [PackPartId, string | null][] = [
    ['rules', STANDING_RULES],
    ['guide', c.guide],
    ['preferences', c.preferences],
    ['benchmark', c.benchmark],
    ['filmMd', c.filmMd],
    ['style', c.style],
    ['profile', c.profileSummary],
  ];
  const present = all.filter((p): p is [PackPartId, string] => p[1] !== null);
  const text = present.map((p) => p[1]).join('\n\n');
  return { text, hash: sha(text), parts: present.map(([id, t]) => ({ id, hash: sha(t) })) };
}
