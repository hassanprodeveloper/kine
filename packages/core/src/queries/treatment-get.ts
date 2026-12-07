// treatment.get (V5-T02, DL-121): the stored treatment with its source and time, or null. Read-only.
import { TreatmentGetPayloadSchema, TreatmentGetResultSchema } from '@kine/schema';
import { kineError } from '../errors';
import { readTreatment } from '../treatment/store';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'treatment.get',
  payload: TreatmentGetPayloadSchema,
  result: TreatmentGetResultSchema,
  stream: 'project',
  handle(ctx) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const file = readTreatment(open.root);
    return file === null ? null : { treatment: file.treatment, source: file.source, updatedAt: file.updatedAt };
  },
});
