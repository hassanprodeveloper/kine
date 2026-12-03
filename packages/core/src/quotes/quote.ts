// Quote math (V2-T06): demo manifests cost demo credits (exact); a real manifest is priced only from a sourced fact.
import { DEMO_CREDITS_UNIT, type ModelManifest, type Quote } from '@kine/schema';

/** Sourced price facts (05 §price facts) by model id: `{amount, unit}` per take. None are sourced yet, so real models stay unknown. */
export const PRICE_FACTS: Readonly<Record<string, { amount: number; unit: string }>> = {};

/** Demo manifests state `demo: true` (CONVENTIONS "Grounding"); the manifest schema has no such field yet, so read it loosely. */
const isDemo = (m: ModelManifest): boolean => (m as { demo?: boolean }).demo === true;

const UNKNOWN = { amount: null, unit: 'unknown', confidence: 'unknown' } as const;

/** One take's price line for a manifest. */
export function takeLine(m: ModelManifest): { amount: number | null; unit: string; confidence: 'exact' | 'unknown' } {
  if (isDemo(m)) return { amount: 1, unit: DEMO_CREDITS_UNIT, confidence: 'exact' };
  const fact = PRICE_FACTS[m.id];
  return fact === undefined ? UNKNOWN : { amount: fact.amount, unit: fact.unit, confidence: 'exact' };
}

/** `lines` are (manifest, takes) pairs; any unknown line makes the total unknown (never a partial sum). */
export function quoteFor(lines: { label: string; manifest: ModelManifest; takes: number }[]): Quote {
  const items = lines.map((l) => {
    const t = takeLine(l.manifest);
    return { label: l.label, amount: t.amount === null ? null : t.amount * l.takes, unit: t.unit, confidence: t.confidence };
  });
  if (items.length === 0) return { amount: 0, unit: DEMO_CREDITS_UNIT, confidence: 'exact', items };
  if (items.some((i) => i.amount === null)) return { ...UNKNOWN, items };
  const units = new Set(items.map((i) => i.unit));
  if (units.size > 1) return { ...UNKNOWN, items };
  return { amount: items.reduce((s, i) => s + (i.amount ?? 0), 0), unit: items[0]!.unit, confidence: 'exact', items };
}
