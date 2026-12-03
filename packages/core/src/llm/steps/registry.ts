// Step discovery (DL-22): every `core/llm/steps/<name>.ts` exporting `step = defineStep(...)` is registered; nobody
// edits a central list.
import { kineError } from '../../errors';
import type { AnyStep } from './define';

export type StepFile = { step?: AnyStep };

export interface StepRegistry {
  get(id: string): AnyStep;
  has(id: string): boolean;
  list(): AnyStep[];
}

export function buildStepRegistry(files: Record<string, StepFile>): StepRegistry {
  const steps = new Map<string, AnyStep>();
  for (const file of Object.keys(files).sort()) {
    const step = files[file]?.step;
    if (step === undefined) continue;
    if (steps.has(step.id)) throw new Error(`duplicate llm step id "${step.id}" (${file})`);
    steps.set(step.id, step);
  }
  return {
    get(id) {
      const s = steps.get(id);
      if (s === undefined) throw kineError('invalid_request', `unknown llm step "${id}"`, { scope: 'llm' });
      return s;
    },
    has: (id) => steps.has(id),
    list: () => [...steps.values()],
  };
}

export function discoverSteps(): StepRegistry {
  return buildStepRegistry(import.meta.glob<StepFile>(['./*.ts', '!./define.ts', '!./registry.ts', '!./*.test.ts'], { eager: true }));
}
