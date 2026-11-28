import { lazy, Suspense, useMemo } from 'react';
import { FIXTURES, fixtureName } from './index';

// `&source=live`: the live screen on a seeded store (fixtures/live), loaded only when asked for.
const LiveFixture = lazy(() => import('./live/LiveFixture'));

/** Renders the fixture named by `?fixture=`; an unknown name lists the known ones. */
export default function FixtureRoot() {
  const name = fixtureName(window.location.search);
  const live = new URLSearchParams(window.location.search).get('source') === 'live';
  const Screen = useMemo(() => {
    const load = name === null || live ? undefined : FIXTURES[name];
    return load === undefined ? null : lazy(load);
  }, [name, live]);
  if (live && name !== null) {
    return (
      <Suspense fallback={null}>
        <div data-fixture={name} data-fixture-source="live" style={{ display: 'contents' }}>
          <LiveFixture name={name} />
        </div>
      </Suspense>
    );
  }
  if (Screen === null) {
    return (
      <ul data-fixture="unknown">
        {Object.keys(FIXTURES).map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    );
  }
  return (
    <Suspense fallback={null}>
      <div data-fixture={name} style={{ display: 'contents' }}>
        <Screen />
      </div>
    </Suspense>
  );
}
