// `?fixture=<name>&source=live` for the S6 screens (Setup, Providers, Skills): the live screen on the store, fed by a stub port that
// answers from the S6 seed. Dev and test builds only (FixtureRoot is gated in App.tsx; this module is reached only through its lazy branch).
import { createKineClient } from '@kine/schema/client';
import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react';
import { kineStore, loadAppSnapshot, openDestination, useKine } from '../../store';
import { S6_SEEDS, s6FixtureNames, type S6Seed, type SetupStepName } from './seed';
import { createS6StubPort } from './stub';
import type { StubPort } from '../live/stub-client';

const OnboardingScreen = lazy(() => import('../../onboarding/OnboardingScreen'));
const HomeScreen = lazy(() => import('../../home/HomeScreen'));
const ProvidersScreen = lazy(() => import('../../providers/ProvidersScreen'));
const SkillsScreen = lazy(() => import('../../skills/SkillsScreen'));
const SettingsScreen = lazy(() => import('../../settings/SettingsScreen'));
const SPECIMENS: Record<string, ReturnType<typeof lazy>> = {
  'setup-spec': lazy(() => import('./setup-spec')),
  'providers-skills-spec': lazy(() => import('./providers-skills-spec')),
};

/** Opens the editor as drawn: clicks the seeded skill's row once the list has loaded (the page keeps its selection in its own state). */
function SelectSkill({ name }: { name: string }) {
  useEffect(() => {
    const t = setInterval(() => {
      const row = Array.from(document.querySelectorAll<HTMLElement>('[data-skill-row]')).find((e) => e.dataset.skillRow === name);
      if (row === undefined) return;
      row.click();
      clearInterval(t);
    }, 20);
    return () => clearInterval(t);
  }, [name]);
  return null;
}

/** What the setup opens with, from the screen name (S6 rule 5); the app never passes these. */
export interface SetupOpening {
  initialStep: SetupStepName;
  initialValues?: Record<string, string>;
}

/** `setup-a1-welcome` opens the welcome step, `-a2-` Claude Code, `-a3-` Providers, `-a5-` Ready; other names have no setup. */
export function setupOpeningFor(name: string, seed: S6Seed = S6_SEEDS[name] as S6Seed): SetupOpening | null {
  if (!name.startsWith('setup-')) return null;
  const step = /^setup-a([1-5])-/.exec(name)?.[1];
  const steps: Record<string, SetupStepName> = { '1': 'welcome', '2': 'cli', '3': 'providers', '5': 'done' };
  const initialStep = step === undefined ? undefined : steps[step];
  if (initialStep === undefined) return null;
  return { initialStep, ...(seed.initialValues ? { initialValues: seed.initialValues } : {}) };
}

/** Installs the stub port as `window.kine` (before the first `getKine()`) and loads the seeded app snapshot into the store. */
async function install(name: string): Promise<boolean> {
  const seed = S6_SEEDS[name];
  if (seed === undefined) return false;
  const port = createS6StubPort(seed);
  const w = window as unknown as { kine: StubPort; __kineFixtureCommands?: StubPort['commands'] };
  w.kine = port;
  // Behavior specs read the recorded commands here.
  w.__kineFixtureCommands = port.commands;
  await loadAppSnapshot(createKineClient(port), kineStore);
  if (seed.usage !== undefined) kineStore.setState((s) => ({ app: { ...s.app, usage: seed.usage ?? null } }));
  if (name.startsWith('providers-') && S6_SEEDS[name]?.specimen !== true) openDestination('providers');
  if (name.startsWith('skills-')) openDestination('skills');
  if (name.startsWith('settings-')) openDestination('settings');
  return true;
}

export default function S6LiveFixture({ name }: { name: string }) {
  const [ok, setOk] = useState<boolean | null>(null);
  const screen = useKine((s) => s.ui.screen);
  useLayoutEffect(() => {
    let live = true;
    void install(name).then((r) => {
      if (live) setOk(r);
    });
    return () => {
      live = false;
    };
  }, [name]);
  if (ok === null) return null;
  if (!ok) {
    return (
      <ul data-fixture="unknown">
        {s6FixtureNames().map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    );
  }
  const opening = setupOpeningFor(name);
  const Specimen = SPECIMENS[name];
  if (Specimen !== undefined) {
    return (
      <Suspense fallback={null}>
        <Specimen />
      </Suspense>
    );
  }
  if (name === 'skills-list-editor' || name === 'skills-from-claude' || name === 'skills-from-claude-unavailable') {
    const selectedSkill = S6_SEEDS[name]?.selectedSkill;
    return (
      <Suspense fallback={null}>
        <SkillsScreen />
        {selectedSkill !== undefined ? <SelectSkill name={selectedSkill} /> : null}
      </Suspense>
    );
  }
  // The Add provider dialog opens from the page's buttons (S6-T18).
  if (name === 'providers-list' || name === 'providers-empty' || name === 'providers-add-dialog') {
    return (
      <Suspense fallback={null}>
        <ProvidersScreen />
      </Suspense>
    );
  }
  // Settings page (DL-102): Run setup again leaves for the wizard at Welcome.
  if (name === 'settings-page') {
    return <Suspense fallback={null}>{screen === 'onboarding' ? <OnboardingScreen /> : <SettingsScreen />}</Suspense>;
  }
  if (opening === null) return null;
  // Skip for now (O3) and Open Kine leave the setup: show the Home they open, with its banners.
  if (screen === 'home') {
    return (
      <Suspense fallback={null}>
        <HomeScreen />
      </Suspense>
    );
  }
  return (
    <Suspense fallback={null}>
      <OnboardingScreen {...opening} />
    </Suspense>
  );
}
