import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { TakeDetailResult } from '@kine/schema';
import type { KineState } from '../store';
import type { CatalogModelsResult } from '@kine/schema';
import { defaultOptionLabel, InspectorCardView, inspectorBadge, qualityLabel, selectInspectorCard, sharedShotModel } from './InspectorLive';

vi.mock('./ShotCutsLive', () => ({ ShotCutsLive: () => <i data-mock="cuts" /> }));
vi.mock('./ShotLookPicker', () => ({ ShotLookPicker: () => <i data-mock="looks" /> }));

const state = (entities: KineState['entities']): KineState => ({ entities, ui: { projectId: 'p' } }) as unknown as KineState;
const entities = {
  scenes: { sc1: { order_key: 'a' }, sc2: { order_key: 'b' } },
  shots: { sh: { scene_id: 'sc2', folder_name: 'SH02', duration_sec: 10, model_id: 'seedance-2.5' } },
  cards: { c1: { shot_id: 'sh', node_id: 'n', kind: 'shot_video', selected_take_id: 't2', current_take_id: 't2', take_count: 2 } },
  takes: {
    t1: { card_id: 'c1', number: 1, kind: 'draft', status: 'ready' },
    t2: { card_id: 'c1', number: 2, kind: 'draft', status: 'ready', model_id: 'seedance-2.5', approved_at: null },
  },
  subjects: { s1: { name: 'Ali' }, s2: { name: 'Mara' } },
  looks: { l1: { name: 'Jacket' }, l2: { name: 'Coat' } },
  shotLooks: { a: { shot_id: 'sh', subject_id: 's2', look_id: 'l2' }, b: { shot_id: 'sh', subject_id: 's1', look_id: 'l1' } },
};
const detail = {
  take: { modelId: 'seedance-2.5' },
  request: { prompt: 'Close on Mara', durationSec: 10, settings: { resolution: '480p', ratio: '16:9', seed: 48213907 } },
} as unknown as TakeDetailResult;

describe('InspectorLive', () => {
  it('reads title, takes and frozen looks from the store', () => {
    const d = selectInspectorCard(state(entities), 'c1')!;
    expect(d.title).toBe('S02 · SH02');
    expect(d.takes).toEqual([{ id: 't1', number: 1, selected: false }, { id: 't2', number: 2, selected: true }]);
    expect(d.references).toEqual(['Ali · Jacket', 'Mara · Coat']);
    expect(selectInspectorCard(state(entities), 'nope')).toBeNull();
  });
  it('badge and quality words', () => {
    expect(inspectorBadge({ state: 'ready', approved: true }).label).toBe('Approved');
    expect(inspectorBadge({ state: 'generating', approved: false })).toMatchObject({ tone: 'brand', label: 'Generating' });
    expect(qualityLabel('draft', { resolution: '480p', ratio: '16:9' })).toBe('Draft · 480p · 16:9');
  });
  it('renders the sections and gates the actions', () => {
    const d = selectInspectorCard(state(entities), 'c1')!;
    const html = renderToStaticMarkup(<InspectorCardView data={d} detail={detail} busy={false} error={null} onApprove={() => undefined} onFinalize={() => undefined} />);
    for (const w of ['S02 · SH02',  'Close on Mara', 'Image1', 'Ali · Jacket', 'Draft · 480p · 16:9', '10 s', '48213907', 'Approve take', 'Finalize']) expect(html).toContain(w);
    expect(html).toMatch(/Finalize/);
    expect(html).not.toContain('Takes'); // the Takes section is hidden for now, see PLAN Open items
    expect(html).not.toContain('Re-roll'); // Re-roll and Compare are hidden for now, see PLAN Open items
    expect(html).not.toContain('Compare');
    expect(html.match(/disabled=""/g)).toHaveLength(1); // approved=false: Finalize disabled, Approve enabled
  });
  it('draws the Model and param selects from the catalog, only for usable models and enum resolution/ratio', () => {
    const catalog = {
      models: [
        { id: 'seedance-2.5', displayName: 'Seedance 2.5', modality: 'video', rules: [], params: [{ key: 'resolution', type: 'enum', label: 'Resolution', default: '720p', providerField: 'r', options: [{ value: '480p', label: '480p' }, { value: '720p', label: '720p' }] }, { key: 'audio', type: 'bool', label: 'Audio', default: true, providerField: 'a' }] },
        { id: 'kling-3.0', displayName: 'Kling 3.0', modality: 'video' },
        { id: 'hailuo-02', displayName: 'Hailuo 02', modality: 'video' },
      ],
      availability: [
        { modelId: 'seedance-2.5', available: true },
        { modelId: 'kling-3.0', available: true },
        { modelId: 'hailuo-02', available: false },
      ],
      optionSpecs: {
        'seedance-2.5': [
          { key: 'resolution', type: 'enum', label: 'Resolution', default: '720p', options: [{ value: '480p', label: '480p' }, { value: '720p', label: '720p' }] },
          { key: 'audio', type: 'bool', label: 'Audio', default: true },
        ],
      },
    } as unknown as CatalogModelsResult;
    const d = selectInspectorCard(state(entities), 'c1')!;
    const html = renderToStaticMarkup(<InspectorCardView data={d} catalog={catalog} detail={detail} busy={false} error={null} onApprove={() => undefined} onFinalize={() => undefined} />);
    expect(html).toContain('Seedance 2.5');
    expect(html).toContain('Kling 3.0');
    expect(html).not.toContain('Hailuo 02');
    expect(html).toContain('aria-label="Resolution"');
    expect(html).toContain('aria-label="Audio"'); // every user-facing param, not only resolution and ratio (V13-T08)
    expect(html.match(/aria-label="Model"/g)?.length).toBeGreaterThan(0); // the kit Select
    expect(html).not.toContain('<select aria-label="Model"');
    expect(html).not.toContain('class="k-sel"'); // Resolution is a kit Select too (U6-T01)
    expect(html).toMatch(/aria-label="Resolution"/);
  });
  it('mounts the Cuts section after Generation (renders nothing until shot.cuts loads)', () => {
    const d = selectInspectorCard(state(entities), 'c1')!;
    const html = renderToStaticMarkup(<InspectorCardView data={d} detail={detail} busy={false} error={null} onApprove={() => undefined} onFinalize={() => undefined} />);
    expect(html).toContain('Generation');
    expect(html).not.toContain('Total');
  });
  it('mounts the shot sections only for a real shot id (A-O22)', () => {
    const d = { ...selectInspectorCard(state(entities), 'c1')!, shotId: '' };
    const html = renderToStaticMarkup(<InspectorCardView data={d} detail={detail} busy={false} error={null} onApprove={() => undefined} onFinalize={() => undefined} />);
    expect(html).toContain('Generation');
    expect(html).not.toContain('data-mock="cuts"');
    expect(html).not.toContain('data-mock="looks"');
    const real = renderToStaticMarkup(<InspectorCardView data={{ ...d, shotId: 'sh' }} detail={detail} busy={false} error={null} onApprove={() => undefined} onFinalize={() => undefined} />);
    expect(real).toContain('data-mock="cuts"');
    expect(real).toContain('data-mock="looks"');
  });
  it('shows a refusal in the alert section', () => {
    const d = selectInspectorCard(state(entities), 'c1')!;
    const html = renderToStaticMarkup(<InspectorCardView data={d} detail={detail} busy={false} error="not a usable model" onApprove={() => undefined} onFinalize={() => undefined} />);
    expect(html).toContain('role="alert"');
    expect(html).toContain('not a usable model');
  });
});

describe('sharedShotModel (DL-93)', () => {
  it('is the model every shot of the scene uses, mixed when they differ, empty with no shots', () => {
    const shots = { a: { scene_id: 's1', model_id: 'kling-3.0' }, b: { scene_id: 's1', model_id: 'kling-3.0' }, c: { scene_id: 's2', model_id: 'seedance-2.5' } };
    expect(sharedShotModel(shots, 's1')).toBe('kling-3.0');
    expect(sharedShotModel({ ...shots, d: { scene_id: 's1', model_id: 'seedance-2.5' } }, 's1')).toBe('mixed');
    expect(sharedShotModel(shots, 's3')).toBe('');
    expect(sharedShotModel(undefined, 's1')).toBe('');
  });
});

describe('defaultOptionLabel (DL-93 (1))', () => {
  const models = [{ id: 'a', name: 'A' }, { id: 'c', name: 'C' }];
  it('names the film default, then the app default, then the first usable', () => {
    expect(defaultOptionLabel(models, { film: 'c', app: 'a' })).toBe('Default · C');
    expect(defaultOptionLabel(models, { film: 'zz', app: 'c' })).toBe('Default · C');
    expect(defaultOptionLabel(models)).toBe('Default · A');
  });
  it('is plain "Default" with no usable model', () => {
    expect(defaultOptionLabel([])).toBe('Default');
  });
});
