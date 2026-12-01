// Static view of reference/setup-a5-ready.html (1440x900): the setup frame around Ready, BytePlus connected, Kling no key, MiniMax rejected.
import { DoneStepView } from '../../onboarding/DoneStep';
import type { SetupProvider } from '../../onboarding/ProvidersStep';
import { SetupFrame } from '../../onboarding/SetupFrame';
import { S6_SEEDS, SEED_PROJECTS_ROOT } from './seed';

const seed = S6_SEEDS['setup-a5-ready'] as { providers: SetupProvider[]; freeSpace: { freeBytes: number; totalBytes: number; writable: boolean } };

export default function SetupA5Ready() {
  return (
    <SetupFrame step="done">
      <DoneStepView claude="ready" providers={seed.providers} projectsRoot={SEED_PROJECTS_ROOT} drive={seed.freeSpace} />
    </SetupFrame>
  );
}
