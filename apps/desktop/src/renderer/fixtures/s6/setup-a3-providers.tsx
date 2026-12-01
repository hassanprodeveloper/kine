// Static view of reference/setup-a3-providers.html (1440x1080): the setup frame around the Providers step: BytePlus works, Kling no key, MiniMax rejected.
import { ProvidersStepView, type SetupProvider } from '../../onboarding/ProvidersStep';
import { SetupFrame } from '../../onboarding/SetupFrame';
import { S6_SEEDS } from './seed';

const rows = (S6_SEEDS['setup-a3-providers'] as { providers: SetupProvider[] }).providers;

export default function SetupA3Providers() {
  return (
    <SetupFrame step="providers">
      <ProvidersStepView rows={rows} drafts={{}} platform="mac" />
    </SetupFrame>
  );
}
