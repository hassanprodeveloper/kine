import { lazy, Suspense } from 'react';
import mark from './assets/brand/kine-icon.svg';
import { Inbox } from 'lucide-react';
import { AppFrame, EmptyState } from './ui';
import { flagOn, THIN_PATH_FLAG, useKine } from './store';

const OnboardingScreen = lazy(() => import('./onboarding/OnboardingScreen'));
const HomeScreen = lazy(() => import('./home/HomeScreen'));
const ProjectScreen = lazy(() => import('./canvas/ProjectScreen'));
// Compile-time test flag (Q-1-26, Q-1-81): true only for KINE_TEST_MODE=1 builds; release builds drop the chunk.
declare const __KINE_TEST_MODE__: boolean;
// Test-only primitive showcase (e2e/ui.spec.ts), reachable at #ui-gallery.
const Gallery = __KINE_TEST_MODE__ ? lazy(() => import('./ui/Gallery')) : null;

function Placeholder() {
  return (
    <AppFrame
      sidebar={
        <header className="brand">
          <img src={mark} alt="Kine" height={24} />
          <h1>Kine</h1>
        </header>
      }
      statusBar="Ready"
    >
      <EmptyState icon={<Inbox size={16} strokeWidth={1.5} />} title="Nothing here yet" subtitle="Projects will appear here." />
    </AppFrame>
  );
}

export function App() {
  const thinPath = useKine((s) => flagOn(s, THIN_PATH_FLAG));
  const screen = useKine((s) => s.ui.screen);
  if (Gallery && window.location.hash === '#ui-gallery') {
    return (
      <Suspense fallback={null}>
        <Gallery />
      </Suspense>
    );
  }
  if (!thinPath) return <Placeholder />;
  return (
    <Suspense fallback={null}>
      {screen === 'onboarding' ? <OnboardingScreen /> : screen === 'project' ? <ProjectScreen /> : <HomeScreen />}
    </Suspense>
  );
}
