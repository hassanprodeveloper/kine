// `?fixture=<name>&source=live`: the live ProjectScreen on the store, fed by a stub port that answers from the seed.
import { lazy, Suspense, useLayoutEffect, useState } from 'react';
import { kineStore, rightPanelFor } from '../../store';
import { setTickerClock } from '../../store/ticker';
import { setOpeningViewport } from '../../canvas/live/flow';
import toneUrl from '../../../../../../tooling/fake-provider/media/tone.wav?url';
import clipUrl from '../../../../../../tooling/fake-provider/media/clip.mp4?url';
import { setEditorMediaResolver } from '../../editor/media/url';
import { hexColor } from '../../editor/render/graphics/params';
import { installMedia, watchTheme } from './media';
import { LIVE_PROJECT_ID, LIVE_SEEDS } from './seed';
import { createStubPort, type StubPort } from './stub-client';
import { openingViewFor } from './view';

let fixtureImage: string | null = null;
/** A 400 × 400 blue square with a white diagonal, as a PNG data URL. */
function fixtureImageUrl(): string {
  if (fixtureImage === null) {
    const c = document.createElement('canvas');
    c.width = 400;
    c.height = 400;
    const g = c.getContext('2d')!;
    g.fillStyle = hexColor(0x2255cc);
    g.fillRect(0, 0, 400, 400);
    g.strokeStyle = hexColor(0xffffff);
    g.lineWidth = 24;
    g.beginPath();
    g.moveTo(40, 40);
    g.lineTo(360, 360);
    g.stroke();
    fixtureImage = c.toDataURL('image/png');
  }
  return fixtureImage;
}

const ProjectScreen = lazy(() => import('../../canvas/ProjectScreen'));
const HomeScreen = lazy(() => import('../../home/HomeScreen'));

/** Installs the stub port as `window.kine` (before the first `getKine()`) and opens the seeded project. */
function install(name: string): boolean {
  const seed = LIVE_SEEDS[name];
  if (seed === undefined) return false;
  // Zoom 1 like the reference artboards, at the reference's own pan (tests/visual/regions/<name>.view.txt, S2-T10e; 60,80 when
  // the screen has no view file); the real app still fits to content.
  setOpeningViewport({ ...openingViewFor(name), zoom: 1 });
  const port = createStubPort(seed);
  const w = window as unknown as { kine: StubPort; __kineFixtureCommands?: StubPort['commands']; __kineFixtureEditorStep?: () => void };
  w.kine = port;
  // E4-T04: the render path's six calls, recorded here; the fixture has no encoder behind them.
  if (seed.editorExportPath === 'render') {
    const calls: string[] = [];
    (window as unknown as { __kineFixtureRenderCalls: string[] }).__kineFixtureRenderCalls = calls;
    const rec = (name: string, answer?: unknown) => (): Promise<unknown> => (calls.push(name), Promise.resolve(answer));
    (port as unknown as { exportRender: unknown }).exportRender = {
      open: rec('open', { width: 2, height: 2, fps: 24, durationFrames: 1, sampleRate: 48000, channels: 2 }),
      writeAudio: rec('writeAudio'),
      startVideo: rec('startVideo'),
      writeFrame: rec('writeFrame'),
      finish: rec('finish'),
      abort: rec('abort'),
    };
  }
  // Behavior specs read the recorded commands here.
  w.__kineFixtureCommands = port.commands;
  // E2-T03b: a behavior spec releases the next seeded engine step here.
  w.__kineFixtureEditorStep = () => port.step?.();
  // A fixed clock for the generating card's elapsed time (S4-T09); without one the ticker reads Date.now().
  setTickerClock(seed.clock ?? null);
  const scriptPanel = seed.ui?.scriptPanel ?? null;
  const selection = scriptPanel !== null ? { kind: 'node' as const, id: scriptPanel.nodeId } : (seed.selection ?? null);
  // The seed's `ui` partial (the open approve confirmation) is applied after `selection` and `rightPanel` and cannot overwrite them.
  // A behavior spec may set `window.__kineLiveSettings` (before load) to seed the app settings, e.g. the Settings defaults (DL-102).
  // Claude Code is healthy in every reference status bar (S5-T09b); the stub has no `app.snapshot`, so the slice is seeded here.
  kineStore.setState((s) => ({
    app: { ...s.app, settings: (globalThis as { __kineLiveSettings?: typeof s.app.settings }).__kineLiveSettings ?? s.app.settings, llm: { backend: 'claude-cli', installed: true, auth: 'signed_in' }, usage: seed.usage ?? null },
    entities: { ...s.entities, ideas: seed.ideas ?? {} },
    ui: {
      ...s.ui,
      screen: seed.projects === undefined ? 'project' : 'home',
      projectId: seed.projects === undefined ? LIVE_PROJECT_ID : null,
      overlayTakeId: null,
      selection,
      rightPanel: scriptPanel !== null ? 'script' : rightPanelFor(selection),
      elementSubjectId: selection?.kind === 'element' ? selection.id : null,
      approveSceneId: seed.ui?.approveSceneId ?? null,
      scriptPanel,
      view: seed.ui?.view ?? 'canvas',
      sceneEditDraft: seed.ui?.sceneEditDraft ?? null,
    },
  }));
  return true;
}

export default function LiveFixture({ name }: { name: string }) {
  // Installed after the first render commits (the store must not change while App renders), before any paint.
  const [ok, setOk] = useState<boolean | null>(null);
  useLayoutEffect(() => {
    // The seeded placeholder media are decoded and the resolver is installed before the screen mounts (PLAN §3 rule 8).
    let live = true;
    void installMedia(LIVE_SEEDS[name]?.media).then(() => live && setOk(install(name)));
    return () => {
      live = false;
    };
  }, [name]);
  // The sheet fill is the `--surface-hover` of the theme rendered; when the theme changes the media are rebuilt and the screen remounts.
  const [themeRev, setThemeRev] = useState(0);
  useLayoutEffect(() => {
    let live = true;
    const stop = watchTheme(document.documentElement, () => {
      void installMedia(LIVE_SEEDS[name]?.media).then(() => live && setThemeRev((r) => r + 1));
    });
    return () => {
      live = false;
      stop();
    };
  }, [name]);
  // E1-T02b (A-E1-6): every editor video asset plays clip.mp4.
  useLayoutEffect(() => {
    // E6-T01d: the still image `img-fixture` is a generated PNG (CSP allows data:).
    setEditorMediaResolver((_projectId, assetId) => (assetId === 'img-fixture' ? fixtureImageUrl() : assetId === 'audio-fixture' ? toneUrl : clipUrl));
    return () => setEditorMediaResolver(null);
  }, []);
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
      {LIVE_SEEDS[name]?.projects === undefined ? <ProjectScreen key={themeRev} /> : <HomeScreen key={themeRev} />}
    </Suspense>
  );
}
