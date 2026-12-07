import { defineModule } from '../modules';
import { createClaudeCliBackend } from './backends/claude-cli';
import { createLlmRegistry, type LlmRegistry } from './registry';
import { LlmStatusService } from './status';

declare module '../modules' {
  interface EngineServices {
    llmRegistry: LlmRegistry;
    /** Detect/auth/test + `llm.status` cache and event (1.12). */
    llmStatus: LlmStatusService;
  }
}

export const llmModule = defineModule({
  id: 'llm',
  dependsOn: ['app-db'],
  async init(ctx) {
    const registry = createLlmRegistry();
    registry.register(
      createClaudeCliBackend({
        runner: ctx.host.process,
        getOverridePath: () => ctx.get('settings').get('llm.claude-cli').path,
        getConfigDir: () => ctx.get('settings').get('llm.claude-cli').configDir,
        // model, effort and inheritUserConfig reach the argv (08 §4, Q-1-103)
        getSettings: () => ctx.get('settings').get('llm.claude-cli'),
        tempDir: ctx.paths.temp,
        now: () => ctx.now(),
        onUsageLimits: (l) => ctx.get('llmStatus').noteUsageLimits(l), // lazy: llmStatus is provided below
        // Q-1-113: only test builds may run a `.mjs` claude stand-in through node (never in release builds).
        ...(ctx.boot.testMode ? { scriptHost: process.execPath } : {}),
      }),
    );
    await registry.verify(); // a declared capability without its implementation fails engine start (18 §5)
    ctx.provide('llmRegistry', registry);
    ctx.provide(
      'llmStatus',
      new LlmStatusService({
        backend: () => registry.default(),
        settings: ctx.get('settings'),
        events: () => ctx.get('appEvents'), // lazy: provided by 1.08b's module
        tx: (fn) => ctx.get('appDb').sqlite.transaction(fn)(),
        now: () => ctx.now(),
      }),
    );
  },
});

export default llmModule;
