// Static view of reference/setup-a2-claude-code.html (1440x900): the setup frame around the Claude Code step, installed and not signed in.
import type { BackendStatus } from '@kine/schema';
import { CliStepView } from '../../onboarding/CliStep';
import { SetupFrame } from '../../onboarding/SetupFrame';
import { S6_SEEDS } from './seed';

const status: BackendStatus = (S6_SEEDS['setup-a2-claude-code'] as { llmDetect: BackendStatus }).llmDetect;

export default function SetupA2ClaudeCode() {
  return (
    <SetupFrame step="cli">
      <CliStepView state="signed_out" status={status} platform="mac" />
    </SetupFrame>
  );
}
