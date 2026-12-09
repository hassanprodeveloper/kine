// brain.options (DL-134, spec 18 §2 "Provider list"): the registered backends that are installed, with their models
// and effort levels. The film's current backend is added by the dialog.
import type * as z from 'zod';
import { BrainOptionsPayloadSchema, BrainOptionsResultSchema } from '@kine/schema';
import { DEFAULT_BRAIN } from '../llm/registry';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'brain.options',
  payload: BrainOptionsPayloadSchema,
  result: BrainOptionsResultSchema,
  stream: 'app',
  async handle(ctx): Promise<z.output<typeof BrainOptionsResultSchema>> {
    const providers: z.output<typeof BrainOptionsResultSchema>['providers'] = [];
    for (const b of ctx.engine.get('llmRegistry').list()) {
      const { status } = await b.detect();
      if (status === 'not_installed') continue;
      const caps = await b.capabilities();
      providers.push({
        id: b.id,
        status,
        displayName: b.displayName,
        models: caps.models === 'free-text' ? 'free-text' : caps.models.map((id) => ({ id, label: caps.modelLabels?.[id] ?? id })),
        effortLevels: caps.effortLevels ?? [],
      });
    }
    return { providers, default: DEFAULT_BRAIN };
  },
});
