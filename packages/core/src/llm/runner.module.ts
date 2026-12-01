// Engine module for the step runner (Q-1-21): provides `llmRunner`, selects the backend by `settings.llm.default`,
// cancels in-flight runs when a project closes and sweeps orphaned `running` rows when one opens (08 §6).
import { defineModule } from '../modules';
import { createStepRunner, type StepRunner } from './runner';
import { discoverSteps } from './steps/registry';

declare module '../modules' {
  interface EngineServices {
    llmRunner: StepRunner;
  }
}

export const llmRunnerModule = defineModule({
  id: 'llm-runner',
  dependsOn: ['project', 'llm'],
  init(ctx) {
    const registry = ctx.get('llmRegistry');
    const settings = ctx.get('settings');
    const runner = createStepRunner({
      backend: () => registry.get(settings.get('llm.default')),
      steps: discoverSteps(),
      clock: ctx.host.clock,
      timers: ctx.host.timers,
      onBackendError: (e) => ctx.get('llmStatus').noteRunError(e),
    });
    runner.attach(ctx.get('projects'));
    ctx.provide('llmRunner', runner);
  },
  stop(ctx) {
    if (ctx.has('llmRunner')) ctx.get('llmRunner').dispose();
  },
});

export default llmRunnerModule;
