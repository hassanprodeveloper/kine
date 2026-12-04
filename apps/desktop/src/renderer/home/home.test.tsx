import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ProjectRegistryEntry } from '@kine/schema';
import HomeScreen, { createPayload, exportFilmFolder } from './HomeScreen';
import { formatLastOpened, isTakeOverQuestion, messageOf, ProjectRow, ProjectsBody, progressLabel, type ProjectRowProps } from './ProjectList';

// No DOM: while `h.on`, HomeScreen runs as a plain function with `useState` shimmed, effects off, and the bridge and studio hooks stubbed.
const h = vi.hoisted(() => ({ on: false, slots: [] as unknown[], idx: 0, sent: [] as string[], importError: null as Error | null }));
vi.mock('react', async (orig) => {
  const real = await orig<typeof import('react')>();
  return {
    ...real,
    useState: (init: unknown) => {
      if (!h.on) return real.useState(init as never);
      const i = h.idx++;
      if (!(i in h.slots)) h.slots[i] = typeof init === 'function' ? (init as () => unknown)() : init;
      return [h.slots[i], (v: unknown) => { h.slots[i] = typeof v === 'function' ? (v as (x: unknown) => unknown)(h.slots[i]) : v; }];
    },
    useEffect: (fn: () => void) => { if (!h.on) real.useEffect(fn); },
    useCallback: (fn: unknown, deps: unknown[]) => (h.on ? fn : real.useCallback(fn as never, deps)),
  };
});
vi.mock('../kine', async (orig) => {
  const real = await orig<typeof import('../kine')>();
  return {
    ...real,
    getKine: () => (h.on ? { query: (t: string) => (h.sent.push(t), Promise.resolve({ projects: [] })), command: (t: string) => { h.sent.push(t); return h.importError ? Promise.reject(h.importError) : Promise.resolve({ projectId: null }); } } : real.getKine()),
  };
});
vi.mock('./studio/useStudio', async (orig) => {
  const real = await orig<typeof import('./studio/useStudio')>();
  return {
    ...real,
    useStudioHistory: (...a: never[]) => (h.on ? ({ items: [], filter: 'all', total: 0, setFilter: () => undefined, reload: () => undefined, toggleFavorite: () => undefined } as never) : (real.useStudioHistory as (...x: never[]) => unknown)(...a)),
    useStudioComposer: (...a: never[]) => (h.on ? ({} as never) : (real.useStudioComposer as (...x: never[]) => unknown)(...a)),
  };
});
vi.mock('../shell/live-status', async (orig) => {
  const real = await orig<typeof import('../shell/live-status')>();
  return { ...real, useStatusBar: (...a: never[]) => (h.on ? (undefined as never) : (real.useStatusBar as (...x: never[]) => unknown)(...a)), useAppBanners: (...a: never[]) => (h.on ? ([] as never) : (real.useAppBanners as (...x: never[]) => unknown)(...a)) };
});

const project: ProjectRegistryEntry = {
  id: '01JZ0000000000000000000000',
  name: 'Night Train',
  absPath: '/p/night-train',
  lastOpenedAt: null,
  thumbnailRel: null,
  progress: null,
  pausedReason: null,
  missing: false,
};

const noop = (): void => undefined;
const row = (over: Partial<ProjectRowProps> = {}, p: Partial<ProjectRegistryEntry> = {}): string =>
  renderToStaticMarkup(
    <ProjectRow
      project={{ ...project, ...p }}
      mode="view"
      draft="Night Train"
      onDraft={noop}
      onOpen={noop}
      onStartRename={noop}
      onStartTrash={noop}
      onCancel={noop}
      onSubmitRename={noop}
      onConfirmTrash={noop}
      {...over}
    />,
  );

describe('project row', () => {
  it('shows the name as the open control, with rename and trash actions', () => {
    const html = row();
    expect(html).toContain('aria-label="Open Night Train"');
    expect(html).toContain('aria-label="Rename Night Train"');
    expect(html).toContain('aria-label="Move Night Train to trash"');
    expect(html).toContain('Never opened');
    expect(html).toContain('No shots yet');
  });

  it('shows progress, the paused badge and the missing badge', () => {
    const html = row({}, { progress: { approved: 3, total: 8 }, pausedReason: 'quota', missing: true });
    expect(html).toContain('3 of 8 shots approved');
    expect(html).toContain('Paused: quota');
    expect(html).toContain('Missing');
  });

  it('rename mode swaps the name for an input holding the draft', () => {
    const html = row({ mode: 'rename', draft: 'New Title' });
    expect(html).toContain('value="New Title"');
    expect(html).not.toContain('aria-label="Open Night Train"');
    expect(html).not.toContain('aria-label="Rename Night Train"');
  });

  it('trash mode asks for confirmation instead of showing the actions', () => {
    const html = row({ mode: 'trash' });
    expect(html).toContain('Move to trash?');
    expect(html).not.toContain('aria-label="Rename Night Train"');
  });

  it('does not offer a Duplicate action (DL-11)', () => {
    expect(row()).not.toMatch(/duplicate/i);
  });
});

describe('formatting', () => {
  it('formats last opened and progress', () => {
    expect(formatLastOpened(null)).toBe('Never opened');
    expect(formatLastOpened(Date.UTC(2026, 0, 2, 12))).toMatch(/^Opened .*2026/);
    expect(progressLabel({ approved: 0, total: 0 })).toBe('0 of 0 shots approved');
  });
});

describe('home screen shell', () => {
  it('renders the brand mark with empty alt beside the name, and the Films section header', () => {
    vi.stubGlobal('window', { kine: undefined });
    const html = renderToStaticMarkup(<HomeScreen />);
    expect(html).toContain('alt=""');
    expect(html).toContain('Kine');
    expect(html).toContain('Films');
    expect(html).toContain('data-screen="home"');
    vi.unstubAllGlobals();
  });
});

describe('projects body branches', () => {
  const handlers = { onOpen: noop, onRename: () => Promise.resolve(true), onTrash: () => Promise.resolve(true) };
  it('loading: neither the empty state nor the list', () => {
    const html = renderToStaticMarkup(<ProjectsBody projects={null} {...handlers} />);
    expect(html).toContain('data-state="loading"');
    expect(html).not.toContain('No films yet');
    expect(html).not.toContain('role="list"');
  });
  it('empty: the EmptyState', () => {
    const html = renderToStaticMarkup(<ProjectsBody projects={[]} {...handlers} />);
    expect(html).toContain('No films yet');
    expect(html).not.toContain('role="list"');
  });
  it('list: the virtualized list container (rows need a layout, so none render under SSR)', () => {
    const html = renderToStaticMarkup(<ProjectsBody projects={[project]} {...handlers} />);
    expect(html).toContain('role="list"');
    expect(html).not.toContain('No films yet');
  });
});

describe('error helpers', () => {
  const locked = (message: string): Error => Object.assign(new Error(message), { code: 'locked' });
  it('recognises the "Open anyway?" question only for a locked error ending with it', () => {
    expect(isTakeOverQuestion(locked('Last opened on mac at 2026-01-01T00:00:00.000Z. Open anyway?'))).toBe(true);
    expect(isTakeOverQuestion(locked('Open in another window'))).toBe(false);
    expect(isTakeOverQuestion(Object.assign(new Error('Open anyway?'), { code: 'invalid_request' }))).toBe(false);
    expect(isTakeOverQuestion('Open anyway?')).toBe(false);
  });
  it('messageOf falls back for non-errors and empty messages', () => {
    expect(messageOf(new Error('boom'))).toBe('boom');
    expect(messageOf(new Error(''))).toBe('Something went wrong');
    expect(messageOf(42)).toBe('Something went wrong');
  });
});

describe('createPayload (V3-T07)', () => {
  const brief = { type: 'drama', style: 'noir', aspectRatio: '9:16', tone: [], length: 'short' } as never;
  const values = { name: 'N', brief, videoType: 'short_video' as const, preferences: { lengthSec: 45 }, custom: [{ key: 'mood', label: 'Mood', value: 'calm' }] };
  it('sends videoType and the touched preferences, never custom', () => {
    expect(createPayload(values, true)).toEqual({ name: 'N', brief, videoType: 'short_video', preferences: { lengthSec: 45 } });
  });
  it('sends neither before the profiles loaded', () => {
    expect(createPayload(values, false)).toEqual({ name: 'N', brief });
  });
});

describe('Export film folder… (DL-101 (4))', () => {
  const rig = (picked: string | null) => {
    const sent: [string, unknown][] = [];
    const client = { command: (t: string, p: unknown) => (sent.push([t, p]), Promise.resolve(t === 'export.chooseDestination' ? { path: picked } : { path: '/Out/film_film_x' })) };
    return { sent, client: client as unknown as Parameters<typeof exportFilmFolder>[0] };
  };
  it('picks a folder, then copies the film there', async () => {
    const t = rig('/Out');
    expect(await exportFilmFolder(t.client, 'p1')).toBe('/Out/film_film_x');
    expect(t.sent).toEqual([['export.chooseDestination', {}], ['project.exportFolder', { projectId: 'p1', destination: '/Out' }]]);
  });
  it('a cancelled pick sends no copy', async () => {
    const t = rig(null);
    expect(await exportFilmFolder(t.client, 'p1')).toBeNull();
    expect(t.sent.map((s) => s[0])).toEqual(['export.chooseDestination']);
  });
});

describe('Import film refusal (Q-V16-4)', () => {
  type El = { type: unknown; props: Record<string, ReactNode & Record<string, unknown>> };
  const render = (): El => {
    h.idx = 0;
    return (HomeScreen as unknown as () => El)();
  };
  const alertText = (root: El): string | null => {
    const page = (root.props['children'] as unknown as El);
    const kids = ([] as unknown[]).concat(page.props['children']) as Array<El | null>;
    const panel = kids.find((k) => k !== null && typeof k === 'object' && (k.props as Record<string, unknown>)['role'] === 'alert');
    if (panel === undefined || panel === null) return null;
    const span = ([] as unknown[]).concat(panel.props['children'] as never)[0] as El;
    return String(span.props['children']);
  };

  it('puts the refusal message in the Home error line and does not refresh', async () => {
    h.on = true;
    h.slots = [];
    h.sent = [];
    h.importError = new Error('This film is already in your list');
    try {
      const sidebar = (render().props['left'] as unknown as El);
      expect(alertText(render())).toBeNull();
      (sidebar.props['onImportProject'] as unknown as () => void)();
      await new Promise((r) => setTimeout(r, 0));
      expect(alertText(render())).toBe('This film is already in your list');
      expect(h.sent).toEqual(['project.import']);
    } finally {
      h.on = false;
      h.importError = null;
    }
  });
});
