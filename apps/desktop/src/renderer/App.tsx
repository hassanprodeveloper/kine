import { lazy, Suspense, useEffect, useState } from 'react';
import { EngineStopped } from './app/EngineStopped';
import { getKine } from './kine';
import { watchEngineFatal } from './app/watchEngineFatal';
import { kineStore, useKine } from './store';
import { pruneTabs } from './store/tabs';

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
  const loaded = useKine((s) => s.app.loaded);
  const openTabs = useKine((s) => s.ui.openTabs);
  const [engineFatal, setEngineFatal] = useState(false);
  useEffect(() => watchEngineFatal(window.kine, () => setEngineFatal(true)), []);
  // V14-T14: drop tabs of trashed or missing films once on start, then persist every change of the tab list.
  useEffect(() => {
    if (loaded) void pruneTabs(getKine(), kineStore).catch(() => undefined);
  }, [loaded]);
  useEffect(() => {
    const saved = kineStore.getState().app.settings?.['ui.openTabs'];
    if (loaded && saved !== undefined && saved.join() !== openTabs.join()) {
      void getKine().command('settings.update', { patch: { 'ui.openTabs': openTabs } }).catch(() => undefined);
    }
  }, [loaded, openTabs]);
  if (engineFatal) return <EngineStopped onRestart={() => window.kine.relaunch?.()} />;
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
