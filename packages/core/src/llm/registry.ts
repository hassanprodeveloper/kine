import type { BrainSettings } from '@kine/schema';
import { kineError } from '../errors';
import { CLAUDE_DEFAULT_EFFORT, CLAUDE_DEFAULT_MODEL } from './backends/claude-cli/models';
import type { LlmBackend, LlmBackendId } from './backend';

export interface LlmRegistry {
  register(backend: LlmBackend): void;
  get(id: LlmBackendId): LlmBackend;
  /** The selected default backend (08 "Selection": `claude-cli` in V1). */
  default(): LlmBackend;
  list(): LlmBackend[];
}

export const DEFAULT_BACKEND_ID: LlmBackendId = 'claude-cli';

/** The brain a film gets until the user picks one (DL-134 (1)). */
export const DEFAULT_BRAIN: BrainSettings = { backend: DEFAULT_BACKEND_ID, model: CLAUDE_DEFAULT_MODEL, effort: CLAUDE_DEFAULT_EFFORT };

export function createLlmRegistry(defaultId: LlmBackendId = DEFAULT_BACKEND_ID): LlmRegistry {
  const backends = new Map<LlmBackendId, LlmBackend>();
  const get = (id: LlmBackendId): LlmBackend => {
    const b = backends.get(id);
    if (!b) throw kineError('llm_not_installed', `LLM backend "${id}" is not registered`, { scope: 'llm' });
    return b;
  };
  return {
    register(backend) {
      if (backends.has(backend.id)) throw kineError('internal', `duplicate llm backend: ${backend.id}`, { scope: 'app' });
      backends.set(backend.id, backend);
    },
    get,
    default: () => get(defaultId),
    list: () => [...backends.values()],
  };
}
