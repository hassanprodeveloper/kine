import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createKineStore } from '../store';
import { FilmNodeView, type FilmNodeViewProps } from '../canvas/design/FilmNodeView';
import { DirectorReviewView, groupFixes, initialState, openReviewTarget, loadLast, reduce, runReview, type Action, type DirectorClient, type DirectorState, type Review } from './DirectorReviewDialog';

const review = (): Review => ({
  summary: 'Solid film, two gaps.',
  fixes: [
    { area: 'sound', target: { kind: 'film', id: null }, problem: 'No music', fix: 'Add a theme', severity: 'minor' },
    { area: 'story', target: { kind: 'scene', id: 's1' }, problem: 'Weak start', fix: 'Open on action', severity: 'minor' },
    { area: 'shots', target: { kind: 'shot', id: 'h1' }, problem: 'Flat framing', fix: 'Vary the lens', severity: 'major' },
    { area: 'story', target: { kind: 'scene', id: 's2' }, problem: 'Lost thread', fix: 'Recap', severity: 'major' },
  ],
});
const stub = (last: unknown = null) => {
  const query = vi.fn(() => Promise.resolve(last));
  const command = vi.fn(() => Promise.resolve({ runId: 'r1', review: review() }));
  return { kine: { query, command } as unknown as DirectorClient, query, command };
};
const drive = () => {
  let s: DirectorState = initialState;
  return { get: () => s, dispatch: (a: Action): void => { s = reduce(s, a); } };
};
const html = (el: ReactElement): string => renderToStaticMarkup(el);
const view = (s: DirectorState, onOpen = vi.fn()): string => html(<DirectorReviewView s={s} now={1_000_000} onRun={() => undefined} onOpen={onOpen} onDismiss={() => undefined} onClose={() => undefined} />);

describe('Director review dialog', () => {
  it('reads the last review once on open: none → No review yet', async () => {
    const { kine, query } = stub(null);
    const d = drive();
    await loadLast(kine, 'project:p', d.dispatch);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith('director.lastReview', {}, 'project:p');
    const h = view(d.get());
    expect(h).toContain('No review yet.');
    expect(h).toContain('Run review');
  });

  it('shows the stored summary, time and Run again', async () => {
    const { kine } = stub({ runId: 'r0', review: review(), finishedAt: 1_000_000 - 120_000 });
    const d = drive();
    await loadLast(kine, 'project:p', d.dispatch);
    const h = view(d.get());
    expect(h).toContain('Solid film, two gaps.');
    expect(h).toContain('Reviewed 2 min ago');
    expect(h).toContain('Run again');
  });

  it('Run sends director.review {} once and lists the fixes grouped, major first', async () => {
    const { kine, command } = stub();
    const d = drive();
    await runReview(kine, () => 5, d.dispatch);
    expect(command).toHaveBeenCalledTimes(1);
    expect(command).toHaveBeenCalledWith('director.review', {});
    const groups = groupFixes(d.get().review as Review, []);
    expect(groups.map((g) => g.area)).toEqual(['story', 'shots', 'sound']);
    expect(groups[0]?.items.map((x) => x.fix.problem)).toEqual(['Lost thread', 'Weak start']);
    const h = view(d.get());
    expect(h.indexOf('Story')).toBeLessThan(h.indexOf('Shots'));
    expect(h.indexOf('Shots')).toBeLessThan(h.indexOf('Sound'));
  });

  it('is busy and disabled while running', () => {
    const h = view(reduce(initialState, { t: 'running' }).running ? { ...initialState, loaded: true, running: true } : initialState);
    expect(h).toContain('disabled');
    expect(h).toContain('aria-busy="true"');
  });

  it('Open links only scene and shot targets', () => {
    const h = view({ ...initialState, loaded: true, review: review(), finishedAt: 1 });
    expect(h.match(/>Open</g)).toHaveLength(3);
    expect(h.match(/>Dismiss</g)).toHaveLength(4);
  });

  it('Dismiss hides the item and sends nothing', () => {
    const { command, query } = stub();
    const d = drive();
    d.dispatch({ t: 'done', review: review(), finishedAt: 1 });
    d.dispatch({ t: 'dismiss', index: 2 });
    expect(view(d.get())).not.toContain('Flat framing');
    expect(command).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });

  it('shows an invalid_request message', async () => {
    const command = vi.fn(() => Promise.reject(new Error('no_scenes: the film has no scenes to review')));
    const d = drive();
    await runReview({ query: vi.fn(), command } as unknown as DirectorClient, () => 1, d.dispatch);
    const h = view(d.get());
    expect(h).toContain('no_scenes: the film has no scenes to review');
    expect(h).toContain('react-aria-FormMessage');
  });
});

describe('FilmNodeView Director review button', () => {
  const base: FilmNodeViewProps = { sub: 's', badge: { tone: 'brand', icon: 'loader', label: 'In progress' }, rows: [], onEditBrief: () => undefined, style: { label: 'Style: Not locked', onOpen: () => undefined }, onCredits: () => undefined };
  it('is absent without onDirectorReview, present with it', () => {
    const without = html(<FilmNodeView {...base} />);
    expect(without).not.toContain('Director review');
    const withIt = html(<FilmNodeView {...base} onDirectorReview={() => undefined} />);
    expect(withIt).toContain('Director review');
    expect(withIt.indexOf('Credits')).toBeLessThan(withIt.indexOf('Director review'));
  });
});

describe('openReviewTarget', () => {
  it('selects the scene, and the shot card of a shot id', () => {
    const store = createKineStore();
    store.setState((s) => ({ entities: { ...s.entities, cards: { c9: { kind: 'shot_video', shot_id: 'h1' } } } }));
    openReviewTarget({ kind: 'scene', id: 's1' }, store);
    expect(store.getState().ui.selection).toEqual({ kind: 'scene', id: 's1' });
    openReviewTarget({ kind: 'shot', id: 'h1' }, store);
    expect(store.getState().ui.selection).toEqual({ kind: 'card', id: 'c9' });
  });
  it('leaves the selection unchanged for a shot with no card', () => {
    const store = createKineStore();
    openReviewTarget({ kind: 'shot', id: 'nope' }, store);
    expect(store.getState().ui.selection).toBeNull();
  });
});
