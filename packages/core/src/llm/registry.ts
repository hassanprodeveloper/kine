import { LlmCapabilitiesSchema, type BrainSettings } from '@kine/schema';
import { kineError } from '../errors';
import { CLAUDE_DEFAULT_EFFORT, CLAUDE_DEFAULT_MODEL } from './backends/claude-cli/models';
import type { LlmBackend, LlmBackendId } from './backend';

export interface LlmRegistry {
  register(backend: LlmBackend): void;
  get(id: LlmBackendId): LlmBackend;
  /** The selected default backend (08 "Selection": `claude-cli` in V1). */
  default(): LlmBackend;
  list(): LlmBackend[];
  /** `checkCapabilities` over every registered backend (engine start, 18 §5). */
  verify(): Promise<void>;
}

/** A backend that declares a capability it does not implement cannot be registered (DL-136 (2), 18 §5). */
export async function checkCapabilities(backend: LlmBackend): Promise<void> {
  const caps = LlmCapabilitiesSchema.parse(await backend.capabilities());
  const fail = (what: string): never => {
    throw kineError('internal', `LLM backend "${backend.id}" ${what}`, { scope: 'app' });
  };
  if (caps.sessions && backend.continue === undefined) fail('declares sessions but has no continue()');
  if (caps.contextMode === 'session' && backend.paths?.resume !== true) fail('declares contextMode "session" but has no resume path');
  if (caps.vision && backend.paths?.images !== true) fail('declares vision but has no image path');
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
    async verify() {
      for (const b of backends.values()) await checkCapabilities(b);
    },
  };
}
