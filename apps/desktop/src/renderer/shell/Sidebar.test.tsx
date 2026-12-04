import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
// No DOM: while `h.on`, hooks are shimmed so Sidebar runs as a plain function and its element tree can be walked.
const h = vi.hoisted(() => ({ on: false, slots: [] as unknown[], idx: 0 }));
vi.mock('react', async (orig) => {
  const real = await orig<typeof import('react')>();
  return {
    ...real,
    useState: (init: unknown) => {
      if (!h.on) return real.useState(init as never);
      const i = h.idx++;
      if (!(i in h.slots)) h.slots[i] = init;
      return [h.slots[i], (v: unknown) => { h.slots[i] = v; }];
    },
    useRef: (init: unknown) => (h.on ? { current: init } : real.useRef(init as never)),
  };
});
vi.mock('../ui/useDismiss', () => ({ useDismiss: () => undefined }));
import { FilmRowMenu, RenameField, Sidebar, TrashConfirm } from './Sidebar';

describe('film row menu (PL-58)', () => {
  it('shows Rename film, Export film folder… and Move film to trash, not Locate on a film that is present', () => {
    const html = renderToStaticMarkup(<FilmRowMenu name="A" onRename={() => undefined} onExportFolder={() => undefined} onTrash={() => undefined} />);
    expect(html).toContain('Rename film');
    expect(html).toContain('Export film folder…');
    expect(html).toContain('Move film to trash');
    expect(html).not.toContain('Locate');
  });
  it('hides an action that has no handler', () => {
    const html = renderToStaticMarkup(<FilmRowMenu name="A" onRename={() => undefined} />);
    expect(html).not.toContain('Move film to trash');
    expect(renderToStaticMarkup(<FilmRowMenu name="A" onRename={() => undefined} />)).not.toContain('Export film folder');
    expect(renderToStaticMarkup(<FilmRowMenu name="A" />)).toBe('');
  });
  it('rename is an inline field and trash asks for confirmation', () => {
    expect(renderToStaticMarkup(<RenameField name="Old" onSave={() => undefined} onCancel={() => undefined} />)).toContain('value="Old"');
    const confirm = renderToStaticMarkup(<TrashConfirm name="Old" onConfirm={() => undefined} onCancel={() => undefined} />);
    expect(confirm).toContain('Move to trash');
    expect(confirm).toContain('Cancel');
  });
});

describe('import and locate (DL-96)', () => {
  it('the menu offers Locate… when a handler is given', () => {
    expect(renderToStaticMarkup(<FilmRowMenu name="A" onLocate={() => undefined} />)).toContain('Locate…');
  });
  it('Import film is enabled with a handler; a missing film shows its badge', () => {
    const html = renderToStaticMarkup(
      <Sidebar active="home" projects={[{ id: 'a', name: 'Gone', meta: '10%', missing: true }, { id: 'b', name: 'Here', meta: '20%' }]} onOpenProject={() => undefined} onImportProject={() => undefined} />,
    );
    expect(html).toMatch(/aria-label="Import film"(?![^>]*disabled)/);
    expect(html).toContain('Missing');
    expect(html).not.toContain('10%');
    expect(html).toContain('20%');
  });
});

describe('sidebar +', () => {
  it('New film is enabled when a handler is given', () => {
    const on = renderToStaticMarkup(<Sidebar active="providers" projects={[]} onOpenProject={() => undefined} onNewProject={() => undefined} />);
    expect(on).toMatch(/aria-label="New film"(?![^>]*disabled)/);
  });
});

type El = { type: unknown; props: Record<string, unknown> };
/** Expands function components and collects every element (host or not) with its props. */
function collect(node: unknown, out: El[] = []): El[] {
  if (node === null || typeof node !== 'object') return out;
  if (Array.isArray(node)) { node.forEach((n) => collect(n, out)); return out; }
  const e = node as El;
  if (e.props === undefined) return out;
  out.push(e);
  if (typeof e.type === 'function') collect((e.type as (p: unknown) => unknown)(e.props), out);
  else collect(e.props['children'], out);
  return out;
}
const textOf = (n: unknown): string => (typeof n === 'string' ? n : Array.isArray(n) ? n.map(textOf).join('') : n !== null && typeof n === 'object' ? textOf((n as El).props?.['children']) : '');
const click = (els: El[], pred: (e: El) => boolean): void => {
  const hit = els.find(pred);
  expect(hit).toBeDefined();
  (hit!.props['onClick'] as () => void)();
};
const withHooks = <T,>(fn: () => T): T => { h.on = true; h.slots = []; try { return fn(); } finally { h.on = false; } };
const render = (props: Partial<Parameters<typeof Sidebar>[0]>) => { h.idx = 0; return collect(Sidebar({ active: 'home', projects: [{ id: 'a', name: 'Night', meta: null, pausedReason: 'quota' }], onOpenProject: () => undefined, ...props })); };

describe('paused films and Resume (V17-T15)', () => {
  it('a paused row shows "Paused: <reason>"; a running one does not', () => {
    const html = renderToStaticMarkup(<Sidebar active="home" projects={[{ id: 'a', name: 'Night', meta: null, pausedReason: 'quota' }, { id: 'b', name: 'Day', meta: null, pausedReason: null }]} onOpenProject={() => undefined} onResumeProject={() => undefined} />);
    expect(html).toContain('Paused: quota');
    expect(html.match(/Paused:/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Resume Night"');
  });
  it('the row Resume button calls onResumeProject once with the film id', () => {
    const onResume = vi.fn();
    withHooks(() => click(render({ onResumeProject: onResume }), (e) => e.props['aria-label'] === 'Resume Night'));
    expect(onResume).toHaveBeenCalledTimes(1);
    expect(onResume).toHaveBeenCalledWith('a');
  });
  it('the row menu offers Resume only for a paused film with a handler', () => {
    expect(renderToStaticMarkup(<FilmRowMenu name="A" onResume={() => undefined} />)).toContain('Resume');
    expect(renderToStaticMarkup(<FilmRowMenu name="A" onRename={() => undefined} />)).not.toContain('Resume');
  });
});

describe('row actions (A-O1)', () => {
  it('Rename saves the trimmed name through onRenameProject', () => {
    const onRename = vi.fn();
    withHooks(() => {
      h.idx = 0;
      const open = collect(Sidebar({ active: 'home', projects: [{ id: 'a', name: 'Night', meta: null }], onOpenProject: () => undefined, onRenameProject: onRename }));
      (open.find((e) => typeof e.props['onContextMenu'] === 'function')!.props['onContextMenu'] as (x: unknown) => void)({ preventDefault: () => undefined });
      h.idx = 0;
      click(collect(Sidebar({ active: 'home', projects: [{ id: 'a', name: 'Night', meta: null }], onOpenProject: () => undefined, onRenameProject: onRename })), (e) => e.props['role'] === 'menuitem' && textOf(e) === 'Rename film');
      h.idx = 0;
      const field = collect(Sidebar({ active: 'home', projects: [{ id: 'a', name: 'Night', meta: null }], onOpenProject: () => undefined, onRenameProject: onRename })).find((e) => e.props['aria-label'] === 'Film name')!;
      (field.props['onKeyDown'] as (x: unknown) => void)({ key: 'Enter' });
    });
    expect(onRename).toHaveBeenCalledWith('a', 'Night');
  });
  it('Move to trash calls onTrashProject only after the confirm', () => {
    const onTrash = vi.fn();
    const sidebar = (): El[] => { h.idx = 0; return collect(Sidebar({ active: 'home', projects: [{ id: 'a', name: 'Night', meta: null }], onOpenProject: () => undefined, onTrashProject: onTrash })); };
    withHooks(() => {
      (sidebar().find((e) => typeof e.props['onContextMenu'] === 'function')!.props['onContextMenu'] as (x: unknown) => void)({ preventDefault: () => undefined });
      click(sidebar(), (e) => e.props['role'] === 'menuitem' && textOf(e) === 'Move film to trash');
      expect(onTrash).not.toHaveBeenCalled();
      click(sidebar(), (e) => textOf(e) === 'Move to trash' && e.props['onClick'] !== undefined);
    });
    expect(onTrash).toHaveBeenCalledWith('a');
  });
  it('the + beside Films calls onNewProject (the Providers destination wires it to the New film dialog)', () => {
    const onNew = vi.fn();
    withHooks(() => click(render({ active: 'providers', projects: [], onNewProject: onNew }), (e) => e.props['aria-label'] === 'New film'));
    expect(onNew).toHaveBeenCalledTimes(1);
  });
});
