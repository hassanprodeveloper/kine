import { describe, expect, it } from 'vitest';
import { POSTER, POSTER_SHADE } from '../canvas-data';
import { SCENE_REVIEW } from '../scene-data';
import { mediaUrls, posterSvg, sheetSvg } from './media';

const decode = (url: string): string => decodeURIComponent(url.slice(url.indexOf(',') + 1));

describe('live placeholder media', () => {
  it('a sheet is an SVG silhouette at its drawn size, filled with the given token colour', () => {
    const image = SCENE_REVIEW.characters[0]!.image;
    const svg = sheetSvg(image, 'TOKEN');
    expect(svg).toContain(`viewBox="${image.viewBox}" width="${image.width}" height="${image.height}"`);
    expect(svg).toContain('fill="TOKEN"');
    expect(svg.match(/<(rect|circle) /g)).toHaveLength(image.shapes.length);
  });

  it('a poster is the fixture colour with the fixture shade band', () => {
    const svg = posterSvg(POSTER.a, POSTER_SHADE);
    expect(svg).toContain(`fill="${POSTER.a}"`);
    expect(svg).toContain(`fill="${POSTER_SHADE}"`);
  });

  it('serves each seeded asset as a data:image/svg+xml URL', () => {
    const urls = mediaUrls(
      { a1: { kind: 'sheet', image: SCENE_REVIEW.characters[0]!.image }, p1: { kind: 'poster', color: POSTER.b, shade: POSTER_SHADE } },
      'TOKEN',
    );
    expect(urls['a1']).toMatch(/^data:image\/svg\+xml/);
    expect(decode(urls['a1']!)).toContain('fill="TOKEN"');
    expect(decode(urls['p1']!)).toContain(POSTER.b);
  });
});
