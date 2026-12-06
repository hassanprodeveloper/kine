import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { applyFrame, createKineStore } from '../store';
import { GenerationCard } from './GenerationCard';

// SSR reads a zustand store's initial state, so `useKine` is pointed at a seeded store for this file.
const seeded = vi.hoisted(() => ({ store: null as null | { getState(): unknown } }));
vi.mock('../store', async (orig) => ({
  ...(await orig<typeof import('../store')>()),
  useKine: (sel: (s: unknown) => unknown) => sel(seeded.store!.getState()),
}));

const events = (e: object[]) => ({ stream: 'project:p1' as never, fromSeq: 1, toSeq: 1, events: e as never[] });
// No flow provider: the card takes its level of detail as a prop, so it renders on its own.
const render = renderToStaticMarkup;

describe('GenerationCard on a sheet card (Q-2-57)', () => {
  const sheet = [
    { type: 'card.upserted', entityId: 'sc1', data: { node_id: 'n1', kind: 'sheet', look_id: 'l1', current_take_id: 'st1', take_count: 1 } },
    { type: 'take.upserted', entityId: 'st1', data: { card_id: 'sc1', status: 'ready', output_asset_id: 'as7' } },
    { type: 'card.upserted', entityId: 'vc1', data: { node_id: 'n2', kind: 'shot_video', current_take_id: 'vt1', take_count: 1 } },
    { type: 'take.upserted', entityId: 'vt1', data: { card_id: 'vc1', status: 'ready', output_asset_id: 'as8' } },
  ];
  const store = createKineStore();
  store.setState((s) => ({ ui: { ...s.ui, projectId: 'p1' } }));
  applyFrame(store, events(sheet));
  seeded.store = store;

  it('previews the take image through app-media with no variant', () => {
    const html = render(<GenerationCard cardId="sc1" />);
    expect(html).toContain('src="app-media://p/p1/as7"');
    expect(html).toContain('aria-label="Sheet"');
  });

  it('a shot card still asks for the poster variant', () => {
    const html = render(<GenerationCard cardId="vc1" />);
    expect(html).toContain('aria-label="Shot video"');
    expect(html).not.toContain('src="app-media://p/p1/as8"');
  });

  it('a shot card is the design video card: no badge unless approved (DL-131), duration pill, shot id and prompt', () => {
    const html = render(<GenerationCard cardId="vc1" shotId="SH01" prompt="A paper crane lands." durationSec={4} />);
    expect(html).toMatch(/<div class="k-vcard k-vcard--ready" data-shot="SH01" data-card-state="ready" data-selected="false" data-testid="generation-card"/);
    expect(html).not.toContain('card-badge'); // a ready (not approved) card shows no state badge
    expect(html).toContain('<span class="k-pill k-pill--l">4 s</span>');
    expect(html).toContain('data-testid="card-meta">1 take</span>'); // DL-131: the take count is in the meta line, not a pill
    expect(html).toContain('<span class="k-vcard__id">SH01</span>');
    expect(html).toContain('<div class="k-vcard__prompt">A paper crane lands.</div>');
  });

  it('below 40% zoom draws no poster image, play glyph or pills, but keeps the badge (C7)', () => {
    const html = render(<GenerationCard cardId="vc1" shotId="SH01" durationSec={4} lod />);
    expect(html).not.toContain('<img');
    expect(html).not.toContain('k-play');
    expect(html).not.toContain('k-pill');
    expect(html).toContain('data-testid="card-badge"');
  });

  it('Regenerate is disabled while the sheet look is locked (PL-34)', () => {
    const mk = (locked: boolean) => {
      const st = createKineStore();
      st.setState((x) => ({ ui: { ...x.ui, projectId: 'p1' } }));
      applyFrame(st, events([
        { type: 'card.upserted', entityId: 'sc1', data: { node_id: 'n1', kind: 'sheet', look_id: 'l1', current_take_id: 'st1', take_count: 1 } },
        { type: 'take.upserted', entityId: 'st1', data: { card_id: 'sc1', status: 'cancelled' } },
        { type: 'look.upserted', entityId: 'l1', data: locked ? { locked_at: 5 } : {} },
      ]));
      seeded.store = st;
      return render(<GenerationCard cardId="sc1" />);
    };
    expect(mk(true)).toMatch(/<button[^>]*disabled[^>]*>Regenerate/);
    expect(mk(false)).not.toMatch(/<button[^>]*disabled[^>]*>Regenerate/);
  });
});
