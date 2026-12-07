import { lazy, Suspense, useMemo } from 'react';
import { FIXTURES, fixtureName } from './index';
import { isS6Name } from './s6';

// Start the two web fonts at once: `font-display: swap` otherwise lets a screenshot of a lazily loaded fixture catch the narrower fallback (flaky scene-review rows).
void document.fonts.load('400 14px Inter');
void document.fonts.load('400 13px "JetBrains Mono"');

// `&source=live`: the live screen on a seeded store (fixtures/live), loaded only when asked for.
const LiveFixture = lazy(() => import('./live/LiveFixture'));
// S6 screens (setup, providers, skills) have their own live root (S6 rule 5).
const S6LiveFixture = lazy(() => import('./s6/S6LiveFixture'));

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
          {isS6Name(name) ? <S6LiveFixture name={name} /> : <LiveFixture name={name} />}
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
