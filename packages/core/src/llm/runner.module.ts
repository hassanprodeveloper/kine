// Engine module for the step runner (Q-1-21): provides `llmRunner`, resolves the backend per scope (a film's brain for `film` steps, `settings.llm.default` otherwise),
// cancels in-flight runs when a project closes and sweeps orphaned `running` rows when one opens (08 §6).
import { defineModule } from '../modules';
import { createStepRunner, type StepRunner } from './runner';
import { enabledModelLessons } from '../lessons/model-lessons';
import { stepSkills } from '../skills/step-skills';
import { listSkills } from '../skills/store';
import { discoverSteps } from './steps/registry';

declare module '../modules' {
  interface EngineServices {
    llmRunner: StepRunner;
  }
}

export const llmRunnerModule = defineModule({
  id: 'llm-runner',
  dependsOn: ['project', 'llm', 'app-db'],
  init(ctx) {
    const registry = ctx.get('llmRegistry');
    const settings = ctx.get('settings');
    const runner = createStepRunner({
      backend: (id) => registry.get(id ?? settings.get('llm.default')),
      steps: discoverSteps(),
      concurrency: () => settings.get('llm.concurrency'),
      clock: ctx.host.clock,
      timers: ctx.host.timers,
      skills: (project, nodeId, stepId) =>
        stepSkills(project, nodeId, stepId, {
          homeSelection: () => settings.get('skills.selection.studio.refinePrompt'),
          rows: () =>
            listSkills({ userData: ctx.paths.userData, resources: ctx.paths.resources }, { added: settings.get('skills.added'), disabled: settings.get('skills.disabled') }),
        }),
      appLessons: (modelId) => enabledModelLessons(ctx.get('appDb'), modelId),
      onBackendError: (e) => ctx.get('llmStatus').noteRunError(e),
      onUsageLimits: (l) => ctx.get('llmStatus').noteUsageLimits(l),
    });
    runner.attach(ctx.get('projects'));
    ctx.provide('llmRunner', runner);
  },
  stop(ctx) {
    if (ctx.has('llmRunner')) ctx.get('llmRunner').dispose();
  },
});

export default llmRunnerModule;
