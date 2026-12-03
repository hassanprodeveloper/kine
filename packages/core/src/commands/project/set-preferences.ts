// project.setPreferences (V3-T01, DL-111 (3)): given fields are stored with source `user`, the rest are untouched.
// `aspectRatio` writes through to brief_json and `language` to settings_json.dialogueLanguage (one value for DL-97 and Seedance readers).
import { parsePreferencesJson, ProjectSetPreferencesPayloadSchema, ProjectSetPreferencesResultSchema, type ProjectPreferences, type VideoType } from '@kine/schema';
import { kineError } from '../../errors';
import { effectiveProfile, isProfileSettingKey } from '../../director/profiles';
import { inputsFor, validateGiven } from '../../project/preferences';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'project.setPreferences',
  payload: ProjectSetPreferencesPayloadSchema,
  result: ProjectSetPreferencesResultSchema,
  stream: 'project',
  handle(ctx, { fields = {}, custom, profileOverrides }) {
    const open = openUnlockedProject(ctx);
    const type = (open.db.sqlite.prepare('SELECT video_type AS v FROM project').get() as { v: VideoType }).v;
    const inputs = inputsFor(effectiveProfile(type));
    validateGiven(fields, inputs, ctx.now);
    const badOverride = Object.keys(profileOverrides ?? {}).find((k) => !isProfileSettingKey(k));
    if (badOverride !== undefined) throw kineError('invalid_request', `Unknown profile setting: ${badOverride}`, { at: ctx.now });
    if (profileOverrides !== undefined) effectiveProfile(type, profileOverrides); // a bad value fails the profile schema
    if (custom !== undefined) {
      const keys = custom.map((c) => c.key);
      const dup = keys.find((k, i) => keys.indexOf(k) !== i) ?? keys.find((k) => inputs.some((i) => i.key === k));
      if (dup !== undefined) throw kineError('invalid_request', `Custom field key is duplicated or reserved: ${dup}`, { at: ctx.now });
    }
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT id, preferences_json AS p, settings_json AS s, brief_json AS b FROM project').get() as { id: string; p: string; s: string; b: string | null };
      const prev = parsePreferencesJson(row.p);
      const next: ProjectPreferences = {
        fields: { ...prev.fields, ...Object.fromEntries(Object.entries(fields).map(([k, value]) => [k, { value, source: 'user' as const }])) },
        custom: custom === undefined ? prev.custom : custom.map((c) => ({ key: c.key, label: c.label, value: { value: c.value ?? null, source: 'user' as const } })),
        profileOverrides: profileOverrides ?? prev.profileOverrides,
      };
      const data: Record<string, unknown> = { preferences: next };
      let settings: Record<string, unknown> = JSON.parse(row.s) as Record<string, unknown>;
      let brief = row.b === null ? null : (JSON.parse(row.b) as Record<string, unknown>);
      if (typeof fields['language'] === 'string') {
        settings = { ...settings, dialogueLanguage: fields['language'] };
        data['settings'] = settings;
      }
      if (typeof fields['aspectRatio'] === 'string' && brief !== null) {
        brief = { ...brief, aspectRatio: fields['aspectRatio'] };
        data['brief'] = brief;
      }
      tx.sqlite
        .prepare('UPDATE project SET preferences_json = ?, settings_json = ?, brief_json = ?, updated_at = ?')
        .run(JSON.stringify(next), JSON.stringify(settings), brief === null ? null : JSON.stringify(brief), ctx.now);
      open.events.emit([{ type: 'project.updated', entityId: row.id, data }], emitCtx);
      return {};
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
