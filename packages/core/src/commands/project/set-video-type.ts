// project.setVideoType (V3-T08, DL-111 (1)): re-defaults only `default`-sourced fields from the new profile, keeps `user` and `inferred`
// ones (also those of inputs the new profile lacks), drops overrides for settings it lacks, marks the director-plan stages `needs_review`.
// Redoes nothing: no job, no attempt, no take change.
import { parsePreferencesJson, type FilmBrief, ProjectSetVideoTypePayloadSchema, ProjectSetVideoTypeResultSchema, type PreferenceValue, type ProjectPreferences, type VideoType } from '@kine/schema';
import { effectiveProfile, isProfileSettingKey, profileFor } from '../../director/profiles';
import { inputsFor, withDefaults } from '../../project/preferences';
import { invalidateForVideoType } from '../../stages/invalidate';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'project.setVideoType',
  payload: ProjectSetVideoTypePayloadSchema,
  result: ProjectSetVideoTypeResultSchema,
  stream: 'project',
  handle(ctx, { videoType }) {
    const open = openUnlockedProject(ctx);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT id, video_type AS v, preferences_json AS p, brief_json AS b FROM project').get() as { id: string; v: VideoType; p: string; b: string | null };
      if (row.v === videoType) return { invalidatedCount: 0 };
      const prev = parsePreferencesJson(row.p);
      const fresh = withDefaults({}, inputsFor(profileFor(videoType)));
      const fields: Record<string, PreferenceValue> = { ...prev.fields };
      for (const [k, v] of Object.entries(fresh)) if (fields[k] === undefined || fields[k]?.source === 'default') fields[k] = v;
      const overrides = Object.fromEntries(Object.entries(prev.profileOverrides).filter(([k]) => isProfileSettingKey(k)));
      const next: ProjectPreferences = { ...prev, fields, profileOverrides: overrides };
      let brief = row.b === null ? null : (JSON.parse(row.b) as FilmBrief);
      const aspect = fields['aspectRatio']?.value;
      if (brief !== null && typeof aspect === 'string' && prev.fields['aspectRatio']?.source !== 'user') brief = { ...brief, aspectRatio: aspect as FilmBrief['aspectRatio'] };
      tx.sqlite.prepare('UPDATE project SET video_type = ?, preferences_json = ?, brief_json = ?, updated_at = ?').run(videoType, JSON.stringify(next), brief === null ? null : JSON.stringify(brief), ctx.now);
      const env = { projectId: row.id, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => open.events.emit(i, emitCtx) };
      const invalidatedCount = invalidateForVideoType(tx.orm, env);
      effectiveProfile(videoType, overrides);
      open.events.emit([{ type: 'project.updated', entityId: row.id, data: { videoType, preferences: next, ...(brief === null ? {} : { brief }) } }], emitCtx);
      return { invalidatedCount };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
