// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ScriptVersionEntry } from '@kine/schema';
import { clearOnSuccess, createPositionCommitter, toFlowNodes } from '../canvas/RootCanvas';
import { createScriptSession, isScriptLocked, scriptSkillScope, ScriptNodeView, shownVersion, type ScriptNodeViewProps } from './ScriptNode';

const v = (version: number, text: string, approvedAt: number | null = null): ScriptVersionEntry => ({
  id: `0000000000000000000000000${version}`,
  version,
  source: 'pasted',
  sha256: 'x',
  createdAt: 1,
  approvedAt,
  text,
});

const base: ScriptNodeViewProps = {
  state: 'ready',
  approval: 'none',
  versions: [],
  selectedId: null,
  mode: 'view',
  draft: '',
  busy: false,
  error: null,
  onSelect: () => undefined,
  onMode: () => undefined,
  onDraft: () => undefined,
  onSave: () => undefined,
  onApprove: () => undefined,
};
const html = (over: Partial<ScriptNodeViewProps>) => renderToStaticMarkup(<ScriptNodeView {...base} {...over} />);

describe('ScriptNode view Retry (C6, W4)', () => {
  const view = (state: string, onRetry?: () => void): string =>
    renderToStaticMarkup(
      <ScriptNodeView state={state} approval={undefined} versions={[]} selectedId={null} mode="view" draft="" busy={false} error={null} onSelect={vi.fn()} onMode={vi.fn()} onDraft={vi.fn()} onSave={vi.fn()} onApprove={vi.fn()} {...(onRetry === undefined ? {} : { onRetry })} />,
    );
  it('failed and interrupted show the frame and Retry in the footer; ready shows none', () => {
    for (const frame of ['failed', 'interrupted']) {
      const out = view(frame, vi.fn());
      expect(out).toContain(`k-node--${frame}`);
      expect(out).toMatch(/k-node__foot[\s\S]*Retry/);
    }
    expect(view('ready', vi.fn())).not.toContain('Retry');
  });
});

describe('ScriptNode view', () => {
  it('empty (ready, no version): paste field, no approval controls (Q-1-93)', () => {
    const out = html({});
    expect(out).toContain('Paste script');
    expect(out).toContain('Save script');
    expect(out).not.toContain('Approve');
    expect(out).not.toContain('script-lock');
    expect(out).toContain('Ready');
    expect(out).toContain('k-node k-node--script');
  });

  it('with a version: plain-text preview, Approve and Edit', () => {
    const out = html({ versions: [v(1, 'INT. ROOM')] });
    expect(out).toContain('INT. ROOM');
    expect(out).toContain('Approve');
    expect(out).toContain('Edit');
    expect(out).toContain('v1');
    expect(out).not.toContain('script-lock');
  });

  it('shows a version picker when there are several versions', () => {
    const out = html({ versions: [v(1, 'a'), v(2, 'b')], selectedId: v(1, '').id });
    expect(out).toContain('aria-label="Versions"');
    expect(out).toContain('>a<');
  });

  it('never renders script text as HTML (12 §1)', () => {
    const out = html({ versions: [v(1, '<img src=x onerror=alert(1)><b>hi</b>')] });
    expect(out).not.toContain('<img');
    expect(out).toContain('&lt;img');
  });

  it('edit mode loads the editor lazily (Suspense fallback first) with a new-version save', async () => {
    const props = { versions: [v(1, 'a')], mode: 'edit' as const, draft: 'a' };
    expect(html(props)).toContain('Save as new version');
    await vi.waitFor(() => expect(html(props)).toContain('aria-label="Edit script"'));
  });

  it('an older version without text shows a loading hint and cannot be edited yet', () => {
    const old = bare(1);
    vi.useFakeTimers();
    const { container } = render(<ScriptNodeView {...base} versions={[old]} selectedId={old.id} />);
    expect(container.textContent).not.toContain('Loading…');
    act(() => { vi.advanceTimersByTime(200); });
    expect(container.textContent).toContain('Loading…');
    vi.useRealTimers();
    const out = html({ versions: [old], selectedId: old.id });
    expect(out).toMatch(/<button[^>]*disabled[^>]*>Edit<\/button>/);
  });

  it('below 40% zoom only the header renders (C7)', () => {
    const out = html({ versions: [v(1, 'INT. ROOM')], lod: true });
    expect(out).toContain('k-node__head');
    expect(out).toContain('Script');
    expect(out).not.toContain('k-node__body');
    expect(out).not.toContain('k-node__foot');
    expect(out).not.toContain('INT. ROOM');
  });

  it('selected adds the selected frame', () => {
    expect(html({ selected: true })).toContain('k-node--selected');
    expect(html({})).not.toContain('k-node--selected');
  });

  it('approved: lock icon, read-only text, no controls, no editor', () => {
    const out = html({ approval: 'locked', versions: [v(1, 'old'), v(2, 'final', 10)], mode: 'edit' });
    expect(out).toContain('script-lock');
    expect(out).toContain('final');
    expect(out).not.toContain('old');
    expect(out).not.toContain('<textarea');
    expect(out).not.toContain('Approve</button>');
    expect(out).not.toContain('Edit</button>');
  });

  it('approved: the design view with counts, the read-only note and Open only (no Duplicate button without a handler)', () => {
    const out = html({ approval: 'locked', versions: [v(1, 'INT. DECK - DAWN\nAli waits.', 10)], counts: ['2 scenes', '1 character', '1 location'] });
    expect(out).toContain('k-node k-node--script');
    expect(out).toContain('<div class="k-doc" data-testid="script-preview"><b>INT. DECK - DAWN</b>\nAli waits.</div>');
    for (const c of ['2 scenes', '1 character', '1 location']) expect(out).toContain(`<span class="k-mini" data-part="mini">${c}</span>`);
    expect(out).toContain('Read-only after approval. Duplicate to change the story.');
    expect(out).toContain('Approved');
    expect(out).toContain('>Open</button>');
    expect(out).not.toContain('Duplicate as new version');
    expect(out).not.toContain('k-seg');
    expect(out).not.toContain('k-node__sub');
    expect((out.match(/<button/g) ?? []).length).toBe(1);
  });

  it('approved with a handler: Duplicate as new version is drawn and calls onDuplicate (W6, DL-69)', () => {
    const onDuplicate = vi.fn();
    const props = { ...base, approval: 'locked', versions: [v(1, 'a', 10)], onDuplicate };
    expect(renderToStaticMarkup(<ScriptNodeView {...props} />)).toContain('Duplicate as new version</button>');
    const el = ScriptNodeView(props);
    const design = (el.props as { children: { props: Record<string, unknown> } }).children;
    expect(design.props['duplicate']).toBeUndefined();
    (design.props['onDuplicate'] as () => void)();
    expect(onDuplicate).toHaveBeenCalledTimes(1);
  });

  it('after a duplicate the newest version is unapproved: editable again, the old approved version does not lock', () => {
    const out = html({ approval: 'none', versions: [v(1, 'old', 10), v(2, 'old')] });
    expect(out).not.toContain('script-lock');
    expect(out).toContain('Approve</button>');
    expect(out).toContain('Edit</button>');
  });

  const long = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join('\n');

  it('a 30-line script renders in full, in the bounded scroll box, before and after approval', () => {
    for (const approval of ['none', 'locked']) {
      const out = html({ approval, versions: [v(1, long, approval === 'locked' ? 10 : null)] });
      for (const n of [1, 7, 8, 30]) expect(out).toContain(`line ${n}`);
      expect(out).toMatch(/class="[^"]*preview[^"]*nodrag nowheel"/);
    }
  });

  it('before approval, sluglines and cues are bold and the whole text is present (A-18)', () => {
    const text = `INT. DECK - DAWN\nMARA\n${long}`;
    const out = html({ approval: 'none', versions: [v(1, text)] });
    expect(out).toContain('<b>INT. DECK - DAWN</b>');
    expect(out).toContain('<b>MARA</b>');
    expect(out).toContain('line 30');
  });

  it('approved: Open calls its handler (no aria-expanded)', () => {
    const onApprove = vi.fn();
    const onSave = vi.fn();
    const onOpen = vi.fn();
    const el = ScriptNodeView({ ...base, approval: 'locked', versions: [v(1, 'a', 10)], onApprove, onSave, onOpen });
    const design = (el.props as { children: { props: Record<string, unknown> } }).children;
    expect(design.props['duplicate']).toBe(false);
    expect(design.props['locked']).toBe(true);
    (design.props['onOpen'] as () => void)();
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(design.props['onDuplicate']).toBeUndefined();
    const out = html({ approval: 'locked', versions: [v(1, 'a', 10)] });
    expect(out).toContain('>Open</button>');
    expect(out).not.toContain('aria-expanded');
    expect(onApprove).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('approved below 40% zoom: header only (C7)', () => {
    const out = html({ approval: 'locked', versions: [v(1, 'INT. ROOM', 10)], lod: true });
    expect(out).toContain('k-node__head');
    expect(out).not.toContain('k-node__body');
    expect(out).not.toContain('k-node__foot');
    expect(out).not.toContain('INT. ROOM');
  });

  it('lock and shown-version rules', () => {
    expect(isScriptLocked('none', [v(1, 'a')])).toBe(false);
    expect(isScriptLocked('locked', [])).toBe(true);
    expect(isScriptLocked('none', [v(1, 'a', 5)])).toBe(true);
    expect(shownVersion([v(1, 'a'), v(2, 'b')], null)?.version).toBe(2);
    expect(shownVersion([v(1, 'a'), v(2, 'b')], v(1, '').id)?.version).toBe(1);
  });
});

describe('root canvas with event-created nodes', () => {
  it('uses the record key as the id when the entity holds only a patch', () => {
    const nodes = toFlowNodes({ b: { type: 'scenes', canvas: 'root', x: 600, y: 0 }, a: { id: 'a', type: 'script', canvas: 'root', x: 0, y: 0 } });
    expect(nodes.map((n) => [n.id, n.type, n.data])).toEqual([['a', 'script', { id: 'a' }], ['b', 'scenes', { id: 'b' }]]);
  });
});

type Frame = { events: { type: string }[] };
function fakeClient(table: (payload: { versionId?: string }) => ScriptVersionEntry[]) {
  const sinks: ((f: Frame) => void)[] = [];
  const query = vi.fn((_type: string, payload: { versionId?: string }) => Promise.resolve(table(payload)));
  const off = vi.fn();
  const client = {
    query,
    subscribe: (_s: string, _from: number | null, cb: (f: Frame) => void) => (sinks.push(cb), off),
  };
  return { client: client as unknown as Parameters<typeof createScriptSession>[0], query, off, emit: (type: string) => sinks.forEach((s) => s({ events: [{ type }] })) };
}
const bare = (n: number): ScriptVersionEntry => ({ ...v(n, ''), text: undefined });

describe('script session (reload and version picker)', () => {
  const table = ({ versionId }: { versionId?: string }): ScriptVersionEntry[] => [
    versionId === v(1, '').id ? v(1, 'one') : bare(1),
    v(2, 'two'),
  ];

  it('reloads on script.* events only and stops after dispose', async () => {
    const f = fakeClient(table);
    const seen: ScriptVersionEntry[][] = [];
    const session = createScriptSession(f.client, 'P1', 7, (list) => seen.push(list));
    await session.reload();
    expect(f.query).toHaveBeenLastCalledWith('script.versions', {}, 'project:P1');
    f.emit('node.upserted');
    expect(f.query).toHaveBeenCalledTimes(1);
    f.emit('script.version.added');
    await vi.waitFor(() => expect(f.query).toHaveBeenCalledTimes(2));
    session.dispose();
    expect(f.off).toHaveBeenCalled();
    const n = seen.length;
    f.emit('script.approved');
    await Promise.resolve();
    expect(seen.length).toBe(n);
  });

  it('fetches an older version once, keeps its text across reloads and reports errors', async () => {
    const f = fakeClient(table);
    let last: ScriptVersionEntry[] = [];
    let err: string | null = null;
    const session = createScriptSession(f.client, 'P1', null, (list, e) => ((last = list), (err = e)));
    await session.reload();
    expect(last[0]!.text).toBeUndefined();
    await session.loadText(v(1, '').id);
    expect(f.query).toHaveBeenLastCalledWith('script.versions', { versionId: v(1, '').id }, 'project:P1');
    expect(last[0]!.text).toBe('one');
    await session.loadText(v(1, '').id); // cached: no second request
    expect(f.query).toHaveBeenCalledTimes(2);
    await session.reload();
    expect(last[0]!.text).toBe('one'); // survives a reload whose row has no text
    f.query.mockRejectedValueOnce(new Error('boom'));
    await session.reload();
    expect(err).toBe('boom');
  });
});

describe('position commit alert (1.19 minor)', () => {
  const queued: (() => void)[] = [];
  const timers = { setTimeout: (cb: () => void) => (queued.push(cb), 0), clearTimeout: () => undefined };
  it('clears the alert after a successful commit', async () => {
    const onOk = vi.fn();
    const onError = vi.fn();
    const c = createPositionCommitter(clearOnSuccess(() => Promise.resolve('ok'), onOk), timers, 0, onError);
    c.schedule('a', 1, 2);
    queued.shift()!();
    await vi.waitFor(() => expect(onOk).toHaveBeenCalledTimes(1));
    expect(onError).not.toHaveBeenCalled();
  });

  it('still reports a rejected commit through onError and does not clear the alert', async () => {
    const onOk = vi.fn();
    const onError = vi.fn();
    const c = createPositionCommitter(clearOnSuccess(() => Promise.reject(new Error('rejected')), onOk), timers, 0, onError);
    c.schedule('a', 1, 2);
    queued.shift()!();
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect((onError.mock.calls[0]![0] as Error).message).toBe('rejected');
    expect(onOk).not.toHaveBeenCalled();
  });
});

describe('toFlowNodes render stability (Q-1-106)', () => {
  const store = (n: number, moved?: { id: string; x: number }) =>
    Object.fromEntries(
      Array.from({ length: n }, (_, i) => {
        const id = `n${String(i).padStart(3, '0')}`;
        return [id, { id, type: 'script', canvas: 'root', x: id === moved?.id ? moved.x : i, y: 0 }];
      }),
    );

  it('one moved node among 500 gets a new object; the other 499 (and their data) keep identity', () => {
    const first = toFlowNodes(store(500));
    const next = toFlowNodes(store(500, { id: 'n250', x: 9999 }), first);
    const changed = next.filter((n, i) => n !== first[i]);
    expect(changed.map((n) => n.id)).toEqual(['n250']);
    expect(next.filter((n, i) => n.data === first[i]!.data)).toHaveLength(499);
    expect(changed[0]!.position.x).toBe(9999);
  });

  it('an unrelated store change re-renders nothing', () => {
    const first = toFlowNodes(store(50));
    const next = toFlowNodes(store(50), first);
    expect(next.every((n, i) => n === first[i])).toBe(true);
  });
});

describe('ScriptNode skills (SK1, W3, Q21)', () => {
  it('the picker sits beside Approve before approval; target is the node, step script.extract', () => {
    const out = html({ versions: [v(1, 'INT. A')], skillPicker: <span data-testid="picker">Scenes skill · 1</span> });
    expect(out).toMatch(/data-testid="picker"[\s\S]*>Approve</);
    expect(scriptSkillScope('p1', 'n1')).toEqual({ projectId: 'p1', targetId: 'n1', stepId: 'script.extract' });
  });
  it('the approved node shows "N skills" only when N > 0, and no picker', () => {
    const locked = { approval: 'locked', versions: [v(1, 'INT. A', 5)], skillPicker: <span data-testid="picker" /> };
    const two = html({ ...locked, skillCount: 2 });
    expect(two).toContain('2 skills');
    expect(two).not.toContain('picker');
    expect(html({ ...locked, skillCount: 0 })).not.toMatch(/\d skills?</);
    expect(html({ ...locked })).not.toMatch(/\d skills?</);
  });
});
