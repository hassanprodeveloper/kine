// shot.promptPreview (03 §4, DL-113, Q-V7-2): what Generate would send for a shot (override or formatted text) with its lint. Read-only, free.
import { ShotPromptPreviewPayloadSchema, ShotPromptPreviewResultSchema, type PromptLintIssue } from '@kine/schema';
import { lintPrompt } from '../lint/prompt';
import { kineError, KineErrorException } from '../errors';
import { resolveVideoModelFor } from '../domain/video-model';
import { formatShotPrompt } from '../prompt/format';
import { shotFormatContext, shotRequestRefs } from '../prompt/context';
import type { FormattedPrompt } from '../providers/types';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'shot.promptPreview',
  payload: ShotPromptPreviewPayloadSchema,
  result: ShotPromptPreviewResultSchema,
  stream: 'project',
  handle(ctx, { shotId }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const sqlite = open.db.sqlite;
    const row = sqlite.prepare('SELECT model_id FROM shot WHERE id = ?').get(shotId) as { model_id: string | null } | undefined;
    if (row === undefined) throw kineError('invalid_request', `unknown shot ${shotId}`, { at: ctx.now });
    const manifest = resolveVideoModelFor(ctx.engine, sqlite, row.model_id);
    const built = shotFormatContext(sqlite, shotId, manifest);
    if (built === null) throw kineError('invalid_request', `unknown shot ${shotId}`, { at: ctx.now });
    const { spec, cuts, ctx: fctx } = built;
    const { maxChars } = manifest.capabilities.prompt;
    const lintCtx = { manifest, refs: fctx.refs };

    // A formatter result that is still too long is reported as a too_long issue with the untrimmed text, not thrown (Q-V7-2).
    const tryFormat = (override: string | null): { out: FormattedPrompt; failed: string | null } => {
      try {
        return { out: formatShotPrompt(spec, cuts, { ...fctx, promptOverride: override }), failed: null };
      } catch (e) {
        if (e instanceof KineErrorException && e.kine.code === 'preflight_failed') {
          const text = override ?? formatShotPrompt(spec, cuts, { ...fctx, promptOverride: null, manifest: { capabilities: { ...manifest.capabilities, prompt: { ...manifest.capabilities.prompt, maxChars: Number.MAX_SAFE_INTEGER } } } }).prompt;
          return { out: { prompt: text, refsOrdered: [], truncatedFields: [], chars: text.length }, failed: e.kine.message };
        }
        throw e;
      }
    };

    const formatted = tryFormat(null);
    const hasOverride = fctx.promptOverride !== null && fctx.promptOverride.trim() !== '';
    const shown = hasOverride ? tryFormat(fctx.promptOverride) : formatted;
    const lint: PromptLintIssue[] = lintPrompt(shown.out, lintCtx);
    if (shown.failed !== null && !lint.some((i) => i.code === 'too_long' && i.severity === 'error')) {
      lint.unshift({ code: 'too_long', severity: 'error', message: shown.failed, match: null });
    }
    const missing = shotRequestRefs(sqlite, shotId, manifest).chainMissing;
    if (missing !== null) lint.push({ code: 'unowned_ref', severity: 'warn', message: `The last frame of ${missing.folderName} is not ready yet.`, match: missing.folderName });
    return {
      source: hasOverride ? ('override' as const) : ('formatted' as const),
      prompt: shown.out.prompt,
      formatted: formatted.out.prompt,
      negative: shown.out.negative ?? formatted.out.negative ?? null,
      truncatedFields: formatted.out.truncatedFields,
      chars: shown.out.chars,
      maxChars,
      modelId: manifest.id,
      lint,
    };
  },
});
