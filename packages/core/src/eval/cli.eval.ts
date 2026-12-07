// V10-T01: the command line of the harness, run by `tooling/eval/run.sh` through vitest (Vite globs need it). Not part of `pnpm verify`.
// KINE_EVAL_CMD = prepare | collect | ci, KINE_EVAL_CONFIG = path of a RunConfig JSON file.
import { mkdtempSync, readFileSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'vitest';
import { checkBudget, type Quote } from './budget';
import { RunConfigSchema } from './config';
import { cellsOf, collectRun, createEvalRig, prepareRun } from './harness';
import { planMarkdown, resultsMarkdown } from './table';

const quoteLines = (q: Quote): string =>
  ['Quote:', ...q.lines.map((l) => `- ${l.label}: ${l.takes} × ${l.modelId} = ${l.amount} ${l.unit} (${l.source})`), `- total: ${q.amount} ${q.unit}`].join('\n');

it('eval harness', async () => {
  const cmd = process.env['KINE_EVAL_CMD'];
  const file = process.env['KINE_EVAL_CONFIG'];
  if (cmd === undefined || !['prepare', 'collect', 'ci'].includes(cmd)) throw new Error('KINE_EVAL_CMD must be prepare, collect or ci');
  if (file === undefined) throw new Error('KINE_EVAL_CONFIG is not set');
  const parsed = RunConfigSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
  const scratch = mkdtempSync(join(tmpdir(), 'kine-eval-cli-'));
  // The CI mode runs on a temp dir and never touches the configured outDir.
  const config = cmd === 'ci' ? { ...parsed, mode: 'ci' as const, outDir: join(scratch, 'out') } : parsed;
  try {
    if (cmd !== 'collect') {
      const envConfirm = process.env['KINE_EVAL_CONFIRM'];
      const check = checkBudget(config, cellsOf(config), envConfirm === undefined || envConfirm === '' ? null : Number(envConfirm));
      // The CI mode confirms its own quote.
      const confirm = cmd === 'ci' && check.quote !== null ? check.quote.amount : envConfirm === undefined || envConfirm === '' ? null : Number(envConfirm);
      if (!check.ok && check.reason === 'not_confirmed' && cmd !== 'ci') {
        const q = check.quote!;
        writeSync(1, `${quoteLines(q)}\nRe-run with: bash tooling/eval/run.sh prepare ${file} --confirm ${q.amount}\n`);
      }
      const rig = await createEvalRig(join(scratch, 'rig'));
      try {
        const { cells, quote } = await prepareRun(rig, config, confirm);
        if (rig.hostCalls.spawn !== 0) throw new Error('the harness made a process call');
        const plan = planMarkdown(cells, { amount: quote.amount, unit: quote.unit, cap: config.cap }).replace('\n## ', `\n${quoteLines(quote)}\n\n## `);
        writeFileSync(join(config.outDir, 'plan.md'), plan);
        writeSync(1, plan);
      } finally {
        await rig.stop();
      }
    }
    if (cmd !== 'prepare') {
      const results = resultsMarkdown(collectRun(config));
      writeFileSync(join(config.outDir, 'results.md'), results);
      writeSync(1, results);
    }
  } finally {
    rmSync(join(scratch, 'rig'), { recursive: true, force: true });
    if (cmd === 'ci') rmSync(scratch, { recursive: true, force: true });
  }
}, 120_000);
