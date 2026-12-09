// The only place Claude model IDs and effort levels live (FB CONVENTIONS "Grounding").
export interface ClaudeModel {
  id: string;
  label: string;
  source: string;
}

const CLI_REF = 'https://code.claude.com/docs/en/cli-reference';
const MODEL_CONFIG = 'https://code.claude.com/docs/en/model-config';

export const CLAUDE_MODELS: ClaudeModel[] = [
  { id: 'opus', label: 'Opus', source: `${CLI_REF} ${MODEL_CONFIG}` },
  { id: 'sonnet', label: 'Sonnet', source: `${CLI_REF} ${MODEL_CONFIG}` },
  { id: 'haiku', label: 'Haiku', source: `${CLI_REF} ${MODEL_CONFIG}` },
  { id: 'fable', label: 'Fable', source: `${CLI_REF} ${MODEL_CONFIG}` },
  { id: 'claude-opus-5-5', label: 'Opus 5.5', source: MODEL_CONFIG },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5', source: MODEL_CONFIG },
  { id: 'claude-fable-5-2', label: 'Fable 5.2', source: MODEL_CONFIG },
  { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', source: 'https://code.claude.com/docs/en/prompt-caching' },
];

/** `--effort` values for Fable, Opus 5.5, Sonnet 5.5, Haiku 5.5 (model-config). */
export const CLAUDE_EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];

export const CLAUDE_DEFAULT_MODEL = 'opus';
export const CLAUDE_DEFAULT_EFFORT = 'medium';
