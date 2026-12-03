// script.edit (Q-1-47): an edit before approval is a new version with source `edited`; nothing is changed in place.
import { ScriptEditPayloadSchema, ScriptSaveResultSchema } from '@kine/schema';
import { defineCommand } from '../define';
import { saveScriptVersion } from './paste';

export const command = defineCommand({
  type: 'script.edit',
  payload: ScriptEditPayloadSchema,
  result: ScriptSaveResultSchema,
  stream: 'project',
  handle: (ctx, { text }) => saveScriptVersion(ctx, text, 'edited'),
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
