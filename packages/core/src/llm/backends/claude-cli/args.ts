// argv + stdin for one claude run (08 §4). Pure: no process, no fs.
import type { ClaudeCliSettings, LlmRequest } from '@kine/schema';

/** 08 §4 `--disallowedTools`: belt and braces next to `--tools` and `dontAsk`. */
export const DISALLOWED_TOOLS = 'Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch,Task,mcp__*';
/** 08 §4: image/file steps read project files; text-only steps get no tools. */
export const READ_TOOLS = 'Read,Glob,Grep';

export interface BuildArgsInput {
  req: LlmRequest;
  settings: Pick<ClaudeCliSettings, 'model' | 'effort' | 'inheritUserConfig'>;
  /** `<tmp>/system.md` written by the caller. */
  systemFile: string;
  /** Follow-up turn: `--resume <id>` instead of `--session-id <req.sessionId>`. */
  resume?: string;
}

/** The CLI's validator has no draft 2020-12 meta-schema, so it rejects the `$schema` key zod emits; the rest is accepted. */
function cliSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const rest = { ...schema };
  delete rest.$schema;
  return rest;
}

export function buildArgs({ req, settings, systemFile, resume }: BuildArgsInput): string[] {
  const args = [
    '-p',
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    '--verbose',
    ...(resume !== undefined ? ['--resume', resume] : ['--session-id', req.sessionId]),
    '--json-schema', JSON.stringify(cliSchema(req.outputSchema)),
    '--tools', req.attachments.length > 0 ? READ_TOOLS : '',
    '--disallowedTools', DISALLOWED_TOOLS,
    '--permission-mode', 'dontAsk',
  ];
  // User config is opt-in; the read-only barriers above stay either way (08 §4 "User config").
  if (!settings.inheritUserConfig) args.push('--safe-mode', '--strict-mcp-config');
  if (req.maxTurns !== undefined) args.push('--max-turns', String(req.maxTurns));
  args.push('--append-system-prompt-file', systemFile);
  // Film steps carry the film brain (18 §2) and ignore the settings; otherwise the user's Settings value overrides the step default (08 §4).
  const model = req.fromFilm === true ? req.model : settings.model || req.model;
  if (model) args.push('--model', model);
  const effort = req.fromFilm === true ? req.effort : settings.effort || req.effort;
  if (effort) args.push('--effort', effort);
  return args;
}

/** The single stdin line: a stream-json user message (S2.3 VERIFIED shape), newline-terminated. */
export function userMessageLine(text: string): string {
  return `${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] }, parent_tool_use_id: null })}\n`;
}
