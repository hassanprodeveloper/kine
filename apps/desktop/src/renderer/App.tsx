import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import { EngineStopped } from './app/EngineStopped';
import { getKine } from './kine';
import { watchEngineFatal } from './app/watchEngineFatal';
import { kineStore, useKine } from './store';
import { pruneTabs } from './store/tabs';

// Screens are code-split, but a first visit must not blank the window: every screen draws its own shell, so a suspended
// screen under the root <Suspense fallback={null}> hides the sidebar too. The chunks are preloaded once the app mounts and
// a loaded screen renders synchronously (no suspend); before that, a visit falls back to `lazy` as before.
type ScreenName = 'onboarding' | 'home' | 'providers' | 'skills' | 'settings' | 'project';
const loaders: Record<ScreenName, () => Promise<{ default: ComponentType }>> = {
  onboarding: () => import('./onboarding/OnboardingScreen'),
  home: () => import('./home/HomeScreen'),
  providers: () => import('./providers/ProvidersScreen'),
  skills: () => import('./skills/SkillsScreen'),
  settings: () => import('./settings/SettingsScreen'),
  project: () => import('./canvas/ProjectScreen'),
};
const loaded: Partial<Record<ScreenName, ComponentType>> = {};
const lazies: Partial<Record<ScreenName, ComponentType>> = {};
function preloadScreens(): void {
  for (const name of Object.keys(loaders) as ScreenName[]) {
    void loaders[name]().then((m) => {
      loaded[name] = m.default;
    }).catch(() => undefined);
  }
}
function Screen({ name }: { name: ScreenName }) {
  const Ready = loaded[name];
  if (Ready) return <Ready />;
  const Lazy = (lazies[name] ??= lazy(loaders[name]));
  return <Lazy />;
}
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
  useEffect(() => {
    const id = window.setTimeout(preloadScreens, 0);
    return () => window.clearTimeout(id);
  }, []);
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
      <Screen name={screen === 'onboarding' || screen === 'project' || screen === 'providers' || screen === 'skills' || screen === 'settings' ? screen : 'home'} />
    </Suspense>
  );
}
