import { describe, expect, it } from 'vitest';
import type { Node } from '@xyflow/react';
import { FILM_SETTINGS_NODE_ID, isFilmSettingsNode, withFilmSettings } from './film-settings';

const idea: Node = { id: 'a', type: 'idea', position: { x: 0, y: 0 }, data: { id: 'a' } };

describe('withFilmSettings', () => {
  it('leaves an empty canvas empty', () => {
    expect(withFilmSettings([])).toEqual([]);
  });
  it('appends exactly one Film settings node', () => {
    const out = withFilmSettings([idea]);
    expect(out).toHaveLength(2);
    expect(out[1]).toEqual({ id: 'film-settings:root', type: 'filmSettings', position: { x: -380, y: 0 }, data: { id: 'film-settings:root' }, deletable: false });
    expect(isFilmSettingsNode(FILM_SETTINGS_NODE_ID)).toBe(true);
    expect(isFilmSettingsNode('a')).toBe(false);
  });
  it('keeps the previous object while unchanged', () => {
    const first = withFilmSettings([idea]);
    const second = withFilmSettings([idea], first);
    expect(second[1]).toBe(first[1]);
  });
  it('keeps the previous object while dragging', () => {
    const first = withFilmSettings([idea]);
    const dragged = { ...first[1]!, dragging: true, position: { x: -500, y: 20 } };
    expect(withFilmSettings([idea], [idea, dragged])[1]).toBe(dragged);
  });
});
