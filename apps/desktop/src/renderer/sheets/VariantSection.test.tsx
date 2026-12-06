// A companion sheet version opens Compare without "Use this version" (DL-98 (3)/(4), PL-71). No DOM library is installed, so the
// dialog state is forced through a wrapped `useState` (call 1 = dialog, call 2 = picked) and the section renders to static markup.
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { kineStore } from '../store';

const force = vi.hoisted(() => ({ calls: 0, picked: null as unknown }));
vi.mock('react', async (orig) => {
  const actual = await orig<typeof import('react')>();
  return {
    ...actual,
    useState: ((init: unknown) => {
      const n = force.calls++ % 1000;
      if (n === 0) return actual.useState('compare');
      if (n === 1) return actual.useState(force.picked);
      return actual.useState(init);
    }) as typeof actual.useState,
  };
});
// The kit Modal renders nothing on the server (it portals on the client): render the wrapper's children in place.
vi.mock('./Dialog', async () => {
  const { createElement, Fragment } = await import('react');
  return { Dialog: ({ title, children }: { title: string; children: unknown }) => createElement(Fragment, null, createElement('h2', null, title), children as never) };
});
vi.mock('../kine', () => ({ getKine: () => ({ command: () => Promise.resolve({}), query: () => Promise.resolve({}) }) }));

import { finalizableDraft, finalizePayload, VariantSection, variantKindPayload, VARIANT_KIND_OPTIONS } from './VariantSection';

const seed = (patch: Partial<ReturnType<typeof kineStore.getState>>): void => {
  kineStore.setState(patch);
  Object.assign(kineStore.getInitialState(), patch);
};

const entities = {
  looks: { k1: { subject_id: 'c1', name: 'Jacket', locked_sheet_asset_id: 'a1' } },
  cards: { sc: { kind: 'sheet', look_id: 'k1', current_take_id: 't1' }, cc: { kind: 'sheet_companion', look_id: 'k1' } },
  takes: {
    t1: { card_id: 'sc', status: 'ready', output_asset_id: 'a1', number: 1 },
    t2: { card_id: 'sc', status: 'ready', output_asset_id: 'a2', number: 2 },
    t3: { card_id: 'cc', status: 'ready', output_asset_id: 'a3', number: 1 },
  },
  identities: {},
};

const render = (picked: { id: string; number: number; assetId: string; model: string }): string => {
  force.calls = 0;
  force.picked = picked;
  return renderToStaticMarkup(<VariantSection projectId="p1" subjectId="c1" lookId="k1" kind="character" subjectName="Ali" lockedNames={[]} />);
};

describe('VariantSection compare (PL-71)', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { body: {} });
    seed({ entities: { ...kineStore.getState().entities, ...entities } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('a main-sheet version opens Compare with "Use this version"', () => {
    const html = render({ id: 't2', number: 2, assetId: 'a2', model: '' });
    expect(html).toContain('Compare v02');
    expect(html).toContain('Use this version');
  });

  it('a companion version opens Compare without "Use this version"', () => {
    const html = render({ id: 't3', number: 1, assetId: 'a3', model: '' });
    expect(html).toContain('Compare v01');
    expect(html).not.toContain('Use this version');
  });

  it('a locked look shows Edit by prompt under the version strip', () => {
    const html = render({ id: 't2', number: 2, assetId: 'a2', model: '' });
    expect(html).toContain('Edit by prompt');
    expect(html.indexOf('version-strip')).toBeLessThan(html.indexOf('Edit by prompt'));
  });
});

describe('Finalize a sheet draft (V4-T11)', () => {
  it('names the newest ready draft take and sends take.finalize {takeId}', () => {
    const takes = { a: { card_id: 'c', status: 'ready', output_asset_id: 'x', number: 1, kind: 'draft' }, b: { card_id: 'c', status: 'ready', output_asset_id: 'y', number: 2, kind: 'final' } };
    expect(finalizableDraft({ a: takes.a }, 'c')).toBe('a');
    expect(finalizableDraft(takes, 'c')).toBe('');
    expect(finalizePayload('a')).toEqual({ takeId: 'a' });
  });
});

describe('Variant kind (V4-T07)', () => {
  it('Kind select lists Base, Outfit, Age, Condition; a change sends variantKind, Base sends null', () => {
    expect(VARIANT_KIND_OPTIONS.map((o) => o.label)).toEqual(['Base', 'Outfit', 'Age', 'Condition']);
    expect(variantKindPayload('k1', 'age')).toEqual({ lookId: 'k1', variantKind: 'age' });
    expect(variantKindPayload('k1', '')).toEqual({ lookId: 'k1', variantKind: null });
  });
});
