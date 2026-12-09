// Config dir order, same as `childEnv` (claude-cli/env.ts): setting, then CLAUDE_CONFIG_DIR, then <home>/.claude.
import { join } from 'node:path';

export function resolveConfigDir(p: {
  setting: string;
  env: Record<string, string | undefined>;
  homedir: string;
}): string {
  if (p.setting !== '') return p.setting;
  const env = p.env.CLAUDE_CONFIG_DIR;
  if (env !== undefined && env !== '') return env;
  return join(p.homedir, '.claude');
}
