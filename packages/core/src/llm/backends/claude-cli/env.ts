// Child environment for every claude spawn (08 §3, DL-28): the user's env minus every auth-overriding
// variable, so only the CLI's own signed-in login is used. No opt-out exists.
import type { ClaudeCliSettings } from '@kine/schema';

/**
 * DL-28 / 08 §3 "Strip auth overrides" (Q-1-78): the names copied verbatim from that row, in its order. They are
 * deleted, never blanked. `CLAUDE_CONFIG_DIR` is not stripped. The Test ping's `init.apiKeySource` check backs
 * up what env cannot remove (apiKeyHelper setting, oidc_federation profile).
 */
export const STRIPPED_AUTH_ENV = [
  'CLAUDE_CODE_USE_BEDROCK',
  'CLAUDE_CODE_USE_VERTEX',
  'CLAUDE_CODE_USE_FOUNDRY',
  'ANTHROPIC_AUTH_TOKEN',
  'ANTHROPIC_API_KEY',
  'CLAUDE_CODE_OAUTH_TOKEN',
  'ANTHROPIC_PROFILE',
  'ANTHROPIC_FEDERATION_RULE_ID',
  'ANTHROPIC_ORGANIZATION_ID',
  'ANTHROPIC_IDENTITY_TOKEN_FILE',
  'ANTHROPIC_IDENTITY_TOKEN',
  'ANTHROPIC_SERVICE_ACCOUNT_ID',
  'ANTHROPIC_WORKSPACE_ID',
  'CLAUDE_CODE_USE_MANTLE',
  'CLAUDE_CODE_USE_ANTHROPIC_AWS',
  'CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD',
  'ANTHROPIC_BASE_URL',
  'ANTHROPIC_CUSTOM_HEADERS',
  'ANTHROPIC_BEDROCK_BASE_URL',
  'ANTHROPIC_BEDROCK_MANTLE_BASE_URL',
  'ANTHROPIC_VERTEX_BASE_URL',
  'ANTHROPIC_VERTEX_PROJECT_ID',
  'ANTHROPIC_FOUNDRY_BASE_URL',
  'ANTHROPIC_FOUNDRY_RESOURCE',
  'ANTHROPIC_FOUNDRY_API_KEY',
  'ANTHROPIC_FOUNDRY_AUTH_TOKEN',
  'ANTHROPIC_AWS_API_KEY',
  'ANTHROPIC_AWS_BASE_URL',
  'ANTHROPIC_AWS_WORKSPACE_ID',
  'ANTHROPIC_GOOGLE_CLOUD_BASE_URL',
  'ANTHROPIC_GOOGLE_CLOUD_PROJECT',
  'ANTHROPIC_GOOGLE_CLOUD_WORKSPACE_ID',
  'AWS_BEARER_TOKEN_BEDROCK',
  'CLAUDE_CODE_PROVIDER_MANAGED_BY_HOST',
  'CLAUDE_CODE_SKIP_BEDROCK_AUTH',
  'CLAUDE_CODE_SKIP_VERTEX_AUTH',
  'CLAUDE_CODE_SKIP_FOUNDRY_AUTH',
  'CLAUDE_CODE_SKIP_MANTLE_AUTH',
  'CLAUDE_CODE_SKIP_ANTHROPIC_AWS_AUTH',
  'CLAUDE_CODE_SKIP_ANTHROPIC_GOOGLE_CLOUD_AUTH',
  'CLAUDE_CODE_CLIENT_CERT',
  'CLAUDE_CODE_CLIENT_KEY',
  'CLAUDE_CODE_CLIENT_KEY_PASSPHRASE',
  'CLAUDE_CODE_API_KEY_HELPER_TTL_MS',
  'CLAUDE_CODE_OAUTH_REFRESH_TOKEN',
  'CLAUDE_CODE_OAUTH_SCOPES',
  'CLAUDE_CODE_SIMPLE',
  'ANTHROPIC_CONFIG_DIR',
] as const;

export function childEnv(
  settings: Pick<ClaudeCliSettings, 'configDir'>,
  baseEnv: Record<string, string | undefined>,
  opts: { runId?: string; platform?: NodeJS.Platform } = {},
): Record<string, string> {
  // Windows env names are case-insensitive, so `Anthropic_Api_Key` must be stripped too (Q-1-80).
  const fold = (opts.platform ?? process.platform) === 'win32' ? (k: string) => k.toUpperCase() : (k: string) => k;
  const strip = new Set<string>(STRIPPED_AUTH_ENV.map(fold));
  const setting = settings.configDir !== '';
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(baseEnv)) {
    if (v === undefined || strip.has(fold(k))) continue;
    if (setting && fold(k) === fold('CLAUDE_CONFIG_DIR')) continue;
    env[k] = v;
  }
  if (setting) env.CLAUDE_CONFIG_DIR = settings.configDir;
  if (opts.runId !== undefined) env.KINE_RUN_ID = opts.runId;
  return env;
}
