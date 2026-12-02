import { lazy, Suspense } from 'react';
import { useKine } from './store';

const OnboardingScreen = lazy(() => import('./onboarding/OnboardingScreen'));
const HomeScreen = lazy(() => import('./home/HomeScreen'));
const ProvidersScreen = lazy(() => import('./providers/ProvidersScreen'));
const SkillsScreen = lazy(() => import('./skills/SkillsScreen'));
const SettingsScreen = lazy(() => import('./settings/SettingsScreen'));
const ProjectScreen = lazy(() => import('./canvas/ProjectScreen'));
// Compile-time test flag (Q-1-26, Q-1-81): true only for KINE_TEST_MODE=1 builds; release builds drop the chunk.
declare const __KINE_TEST_MODE__: boolean;
// Test-only primitive showcase (e2e/ui.spec.ts), reachable at #ui-gallery.
const Gallery = __KINE_TEST_MODE__ ? lazy(() => import('./ui/Gallery')) : null;
// Reference fixtures (DL-48): `?fixture=<name>`, dev and test builds only.
const FixtureRoot = __KINE_TEST_MODE__ || import.meta.env.DEV ? lazy(() => import('./fixtures/FixtureRoot')) : null;

export function App() {
  const screen = useKine((s) => s.ui.screen);
  if (FixtureRoot && new URLSearchParams(window.location.search).has('fixture')) {
    return (
      <Suspense fallback={null}>
        <FixtureRoot />
      </Suspense>
    );
  }
  if (Gallery && window.location.hash === '#ui-gallery') {
    return (
      <Suspense fallback={null}>
        <Gallery />
      </Suspense>
    );
  }
  return (
    <Suspense fallback={null}>
      {screen === 'onboarding' ? (
        <OnboardingScreen />
      ) : screen === 'project' ? (
        <ProjectScreen />
      ) : screen === 'providers' ? (
        <ProvidersScreen />
      ) : screen === 'skills' ? (
        <SkillsScreen />
      ) : screen === 'settings' ? (
        <SettingsScreen />
      ) : (
        <HomeScreen />
      )}
    </Suspense>
  );
}
