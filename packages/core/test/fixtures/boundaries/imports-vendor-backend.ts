// Violates `llm-vendor-only-in-backends` (Q-1-45): code outside core/llm/backends/ importing a vendor backend.
import { CLAUDE_CLI_CAPABILITIES } from '../../../src/llm/backends/claude-cli';

export const leaked = CLAUDE_CLI_CAPABILITIES;
