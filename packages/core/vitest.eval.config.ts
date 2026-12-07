import { defineConfig } from 'vitest/config';

// The evaluation CLI (tooling/eval/run.sh) only; `pnpm verify` never runs it.
export default defineConfig({ test: { include: ['src/eval/**/*.eval.ts'] } });
