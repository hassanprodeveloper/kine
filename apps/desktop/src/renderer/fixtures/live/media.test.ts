import { afterEach, describe, expect, it, vi } from 'vitest';
import { POSTER, POSTER_SHADE } from '../canvas-data';
import { SCENE_REVIEW } from '../scene-data';
import { mediaUrls, posterSvg, sheetSvg, watchTheme } from './media';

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

describe('theme-aware fill', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('watchTheme observes only data-theme on the given root and disconnects on dispose', () => {
    const observe = vi.fn();
    const disconnect = vi.fn();
    let fire: () => void = () => undefined;
    vi.stubGlobal(
      'MutationObserver',
      class {
        constructor(cb: () => void) {
          fire = cb;
        }
        observe = observe;
        disconnect = disconnect;
      },
    );
    const root = {} as HTMLElement;
    const onChange = vi.fn();
    const stop = watchTheme(root, onChange);
    expect(observe).toHaveBeenCalledWith(root, { attributes: true, attributeFilter: ['data-theme'] });
    fire();
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('the fill is read from the token of the theme rendered when mediaUrls runs, not cached from an earlier theme', () => {
    const root = { theme: 'light' };
    const tokens: Record<string, string> = { light: 'LIGHT-FILL', dark: 'DARK-FILL' };
    vi.stubGlobal('document', { documentElement: root });
    vi.stubGlobal('getComputedStyle', (el: typeof root) => ({ getPropertyValue: () => ` ${tokens[el.theme]} ` }));
    const media = { a: { kind: 'sheet' as const, image: SCENE_REVIEW.characters[0]!.image } };
    expect(decode(mediaUrls(media)['a']!)).toContain('fill="LIGHT-FILL"');
    root.theme = 'dark';
    expect(decode(mediaUrls(media)['a']!)).toContain('fill="DARK-FILL"');
  });
});
