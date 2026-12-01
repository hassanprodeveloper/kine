// Engine module for the step runner (Q-1-21): provides `llmRunner`, selects the backend by `settings.llm.default`,
// cancels in-flight runs when a project closes and sweeps orphaned `running` rows when one opens (08 §6).
import { defineModule } from '../modules';
import { createStepRunner, type StepRunner } from './runner';
import { resolveSkills } from '../skills/resolve';
import { HOME_STEP, readProjectSelection } from '../skills/selection';
import { listSkills } from '../skills/store';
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
      skills: (project, nodeId, stepId) => {
        const names = stepId === HOME_STEP ? settings.get('skills.selection.studio.refinePrompt') : readProjectSelection(project.db, nodeId, stepId);
        if (names.length === 0) return [];
        const rows = listSkills(
          { userData: ctx.paths.userData, resources: ctx.paths.resources },
          { added: settings.get('skills.added'), disabled: settings.get('skills.disabled') },
        );
        return resolveSkills(rows, names);
      },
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
