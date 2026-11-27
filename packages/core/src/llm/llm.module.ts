import { defineModule } from '../modules';
import { createClaudeCliBackend } from './backends/claude-cli';
import { createLlmRegistry, type LlmRegistry } from './registry';

declare module '../modules' {
  interface EngineServices {
    llmRegistry: LlmRegistry;
  }
}

export const llmModule = defineModule({
  id: 'llm',
  dependsOn: ['app-db'],
  init(ctx) {
    const registry = createLlmRegistry();
    registry.register(
      createClaudeCliBackend({
        runner: ctx.host.process,
        getOverridePath: () => ctx.get('settings').get('llm.claude-cli').path,
        now: () => ctx.now(),
      }),
    );
    ctx.provide('llmRegistry', registry);
  },
});

export default llmModule;
