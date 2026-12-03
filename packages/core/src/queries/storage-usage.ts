// storage.usage (03 §4, 10 §11): bytes by category and per scene for a project.
import { StorageUsagePayloadSchema, StorageUsageResultSchema } from '@kine/schema';
import { kineError } from '../errors';
import { measureUsage } from '../storage/usage';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'storage.usage',
  payload: StorageUsagePayloadSchema,
  result: StorageUsageResultSchema,
  stream: 'app',
  handle(ctx, { projectId }) {
    const open = ctx.engine.get('projects').current(projectId);
    if (open === undefined) throw kineError('invalid_request', 'Open the film to measure its storage', { at: ctx.now });
    return measureUsage(open.root);
  },
});
