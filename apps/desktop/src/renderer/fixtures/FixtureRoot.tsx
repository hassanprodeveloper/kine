import { lazy, Suspense, useMemo } from 'react';
import { FIXTURES, fixtureName } from './index';

/** Renders the fixture named by `?fixture=`; an unknown name lists the known ones. */
export default function FixtureRoot() {
  const name = fixtureName(window.location.search);
  const Screen = useMemo(() => {
    const load = name === null ? undefined : FIXTURES[name];
    return load === undefined ? null : lazy(load);
  }, [name]);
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
