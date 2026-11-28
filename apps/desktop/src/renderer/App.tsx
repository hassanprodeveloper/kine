import { lazy, Suspense } from 'react';
import logo from './assets/brand/kine-logo.svg';
import { flagOn, THIN_PATH_FLAG, useKine } from './store';

const OnboardingScreen = lazy(() => import('./onboarding/OnboardingScreen'));
const HomeScreen = lazy(() => import('./home/HomeScreen'));
const ProjectScreen = lazy(() => import('./canvas/ProjectScreen'));

function Placeholder() {
  return (
    <header>
      <img src={logo} alt="Kine" height={32} />
      <h1>Kine</h1>
    </header>
  );
}

export function App() {
  const thinPath = useKine((s) => flagOn(s, THIN_PATH_FLAG));
  const screen = useKine((s) => s.ui.screen);
  if (!thinPath) return <Placeholder />;
  return (
    <Suspense fallback={null}>
      {screen === 'onboarding' ? <OnboardingScreen /> : screen === 'project' ? <ProjectScreen /> : <HomeScreen />}
    </Suspense>
  );
}
