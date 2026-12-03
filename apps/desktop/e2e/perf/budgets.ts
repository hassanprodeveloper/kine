// The spec 13 §10 / 14 §8 perf budgets as constants, and the assert helper the perf specs use (PLAN 3.21).
export const BUDGETS = {
  frameP95Ms: 16.7,
  cardRerenders: 1,
  applyFrame200Ms: 4,
  inputLatencyMs: 50,
  openMs: 1500,
  overlayMs: 150,
  rendererSoakBytes: 1.5 * 1024 ** 3,
  engineRssGrowthBytes: 50 * 1024 * 1024,
} as const;

export interface Metric {
  name: string;
  value: number;
  unit: string;
  budget: number;
  withinBudget: boolean;
}

export function metric(name: string, value: number, unit: string, budget: number): Metric {
  return { name, value: Math.round(value * 100) / 100, unit, budget, withinBudget: value <= budget };
}

/** Throws one error naming every metric over its budget (or not a finite number). */
export function assertWithinBudgets(metrics: readonly Metric[]): void {
  const bad = metrics.filter((m) => !Number.isFinite(m.value) || !m.withinBudget);
  if (bad.length === 0) return;
  throw new Error(`perf budget exceeded: ${bad.map((m) => `${m.name} ${m.value} ${m.unit} > ${m.budget}`).join('; ')}`);
}
