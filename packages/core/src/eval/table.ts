// V10-T01: pure Markdown for the evaluation: the results table and the plan. Same input, same bytes.
import { RUBRIC_AXES, type RubricAxis } from '@kine/schema';

export interface ResultRow {
  cellId: string;
  caseId: string;
  settingId: string;
  hypothesis: 'H1' | 'H2' | 'H3' | null;
  takesReviewed: number;
  meanScores: Record<RubricAxis, number | null>;
  passRate: number | null;
  qcErrors: number;
  status: 'ok' | 'not run' | 'not measurable';
}

export interface PlanCell {
  cellId: string;
  root: string;
  promptPreview: string;
}

export interface PlanQuote {
  amount: number;
  unit: string;
  cap: { amount: number; unit: string };
}

const num = (v: number | null): string => (v === null ? '-' : v.toFixed(2));

export function resultsMarkdown(rows: readonly ResultRow[]): string {
  const head = ['Cell', 'Hypothesis', 'Takes', ...RUBRIC_AXES, 'Pass rate', 'QC errors', 'Status'];
  const lines = ['# Evaluation results', '', `| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`];
  for (const r of rows) {
    const cols = [r.cellId, r.hypothesis ?? '-', String(r.takesReviewed), ...RUBRIC_AXES.map((a) => num(r.meanScores[a])), num(r.passRate), String(r.qcErrors), r.status];
    lines.push(`| ${cols.join(' | ')} |`);
  }
  return `${lines.join('\n')}\n`;
}

export function planMarkdown(cells: readonly PlanCell[], quote: PlanQuote | null): string {
  const lines = ['# Evaluation plan', '', `Cells: ${cells.length}`];
  lines.push(quote === null ? 'Cost: not quoted' : `Cost: ${quote.amount} ${quote.unit} (cap ${quote.cap.amount} ${quote.cap.unit})`);
  for (const c of cells) lines.push('', `## ${c.cellId}`, '', `Folder: ${c.root}`, '', '```', c.promptPreview, '```');
  return `${lines.join('\n')}\n`;
}
