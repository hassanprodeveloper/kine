// Static view of reference/setup-a1-welcome.html (1440x900): the setup frame around the Welcome step.
import { SetupFrame } from '../../onboarding/SetupFrame';
import { WelcomeStep } from '../../onboarding/WelcomeStep';

const noop = (): void => undefined;

export default function SetupA1Welcome() {
  return (
    <SetupFrame step="welcome">
      <WelcomeStep onContinue={noop} onSkip={noop} />
    </SetupFrame>
  );
}
