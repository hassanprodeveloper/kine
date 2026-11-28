// `?fixture=<name>&source=live`: the live ProjectScreen on the store, fed by a stub port that answers from the seed.
import { lazy, Suspense, useLayoutEffect, useState } from 'react';
import { kineStore, rightPanelFor } from '../../store';
import { setOpeningViewport } from '../../canvas/live/flow';
import { LIVE_PROJECT_ID, LIVE_SEEDS } from './seed';
import { createStubPort, type StubPort } from './stub-client';

const ProjectScreen = lazy(() => import('../../canvas/ProjectScreen'));

/** Installs the stub port as `window.kine` (before the first `getKine()`) and opens the seeded project. */
function install(name: string): boolean {
  const seed = LIVE_SEEDS[name];
  if (seed === undefined) return false;
  // Zoom 1 like the reference artboards (the node layer sits at 60,80 there); the real app still fits to content.
  setOpeningViewport({ x: 60, y: 80, zoom: 1 });
  const port = createStubPort(seed);
  const w = window as unknown as { kine: StubPort; __kineFixtureCommands?: StubPort['commands'] };
  w.kine = port;
  // Behavior specs read the recorded commands here.
  w.__kineFixtureCommands = port.commands;
  const selection = seed.selection ?? null;
  kineStore.setState((s) => ({
    ui: { ...s.ui, screen: 'project', projectId: LIVE_PROJECT_ID, overlayTakeId: null, selection, rightPanel: rightPanelFor(selection) },
  }));
  return true;
}

export default function LiveFixture({ name }: { name: string }) {
  // Installed after the first render commits (the store must not change while App renders), before any paint.
  const [ok, setOk] = useState<boolean | null>(null);
  useLayoutEffect(() => setOk(install(name)), [name]);
  if (ok === null) return null;
  if (!ok) {
    return (
      <ul data-fixture="unknown">
        {Object.keys(LIVE_SEEDS).map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    );
  }
  return (
    <Suspense fallback={null}>
      <ProjectScreen />
    </Suspense>
  );
}
