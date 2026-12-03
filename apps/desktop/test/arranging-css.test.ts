import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// M5 (DL-74): Tidy up's one transform transition is 200 ms ease-out and absent under reduced motion.
describe('arranging css', () => {
  it('transitions only transform, only without reduced motion', () => {
    const css = readFileSync(new URL('../src/renderer/canvas/live/arranging.module.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\)\s*\{[^}]*react-flow__node[^}]*transition: transform 200ms ease-out/);
    expect(css.match(/transition/g)).toHaveLength(1);
  });
});
