// V10-T02: the quote and the cap check before any real run. Pure. Prices come only from the owner's run config (Q-V10-3);
// nothing is guessed and `PRICE_FACTS` is not used. Same rule as `quotes/quote.ts`: an unknown line gives no total.
export interface BudgetPrice {
  amount: number;
  unit: string;
  source: string;
}
export interface BudgetConfig {
  videoModelId: string;
  imageModelId: string;
  takesPerCell: number;
  cap: { amount: number; unit: string };
  prices: Record<string, BudgetPrice>;
}
export interface BudgetCell {
  evalCase: { subjects: readonly unknown[] };
  setting: { stylePolicy: { inAssetImages: boolean } };
}
export interface QuoteLine {
  label: string;
  modelId: string;
  takes: number;
  amount: number;
  unit: string;
  source: string;
}
export interface Quote {
  lines: QuoteLine[];
  amount: number;
  unit: string;
}
export type BudgetReason = 'price_missing' | 'unit_mismatch' | 'over_cap' | 'not_confirmed';
export type BudgetResult = { ok: true; quote: Quote } | { ok: false; reason: BudgetReason; message: string; quote: Quote | null };

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

function takesOf(config: BudgetConfig, cells: readonly BudgetCell[]): { video: number; image: number } {
  let image = 0;
  for (const c of cells) if (c.setting.stylePolicy.inAssetImages) image += c.evalCase.subjects.length;
  return { video: cells.length * config.takesPerCell, image };
}

/** Assumes both prices are present; use `checkBudget` for the refusals. */
export function quoteRun(config: BudgetConfig, cells: readonly BudgetCell[]): Quote {
  const t = takesOf(config, cells);
  const line = (label: string, modelId: string, takes: number): QuoteLine => {
    const p = config.prices[modelId]!;
    return { label, modelId, takes, amount: round2(takes * p.amount), unit: p.unit, source: p.source };
  };
  const lines = [line('video takes', config.videoModelId, t.video), line('look-sheet takes', config.imageModelId, t.image)];
  const total = round2(lines.reduce((s, l) => s + l.takes * config.prices[l.modelId]!.amount, 0));
  return { lines, amount: total, unit: lines[0]!.unit };
}

export function checkBudget(config: BudgetConfig, cells: readonly BudgetCell[], confirm: number | null): BudgetResult {
  for (const id of [config.videoModelId, config.imageModelId]) {
    const p = config.prices[id];
    if (p === undefined) return { ok: false, reason: 'price_missing', message: `no price for model ${id}; add it to the run config with an https source`, quote: null };
    if (!p.source.startsWith('https://')) return { ok: false, reason: 'price_missing', message: `the price for model ${id} has no https source`, quote: null };
  }
  const units = new Set([config.prices[config.videoModelId]!.unit, config.prices[config.imageModelId]!.unit]);
  if (units.size > 1) return { ok: false, reason: 'unit_mismatch', message: `prices use different units: ${[...units].join(', ')}`, quote: null };
  const quote = quoteRun(config, cells);
  if (quote.unit !== config.cap.unit) return { ok: false, reason: 'unit_mismatch', message: `prices are in ${quote.unit} but the cap is in ${config.cap.unit}`, quote: null };
  if (quote.amount > config.cap.amount) return { ok: false, reason: 'over_cap', message: `quote ${quote.amount} ${quote.unit} is over the cap ${config.cap.amount} ${config.cap.unit}`, quote };
  if (confirm !== quote.amount) return { ok: false, reason: 'not_confirmed', message: `quote is ${quote.amount} ${quote.unit}; confirm it with --confirm ${quote.amount}`, quote };
  return { ok: true, quote };
}
