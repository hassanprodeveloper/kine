// The film look a scene shows, read-only: a scene override with at least one field replaces the project style
// (Q-2-2, `05-provider-layer.md:297`); an empty override is no override (same rule as `styleBlockText`).
import type { SceneDetailResult } from '@kine/schema';
import { normalizeStyle, parseStyleBlock } from '../../domain/style';

const parse = (json: string | null): unknown => {
  if (json === null) return null;
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
};

export function sceneFilmLook(projectStyleJson: string | null, overrideJson: string | null): SceneDetailResult['filmLook'] {
  const override = normalizeStyle(parseStyleBlock(parse(overrideJson)) ?? {});
  const overridden = Object.keys(override).length > 0;
  const block = overridden ? override : normalizeStyle(parseStyleBlock(parse(projectStyleJson)) ?? {});
  return {
    overridden,
    lens: block['lens'] ?? null,
    lighting: block['lighting'] ?? null,
    palette: block['palette'] ?? null,
    filmLook: block['filmLook'] ?? null,
    freeText: block['freeText'] ?? null,
  };
}
