import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const here = path.resolve(import.meta.dirname, '../renderer');
const read = (rel: string): string => readFileSync(path.resolve(here, rel), 'utf8');

function ruleBody(css: string, cls: string): string {
  return new RegExp(`\\.${cls}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
}

describe('route roots carry the background token', () => {
  it.each([
    ['project', 'canvas/ProjectLayout.module.css', 'root'],
    ['home', 'home/HomeScreen.module.css', 'page'],
  ])('%s root sets background: var(--bg)', (_n, file, cls) => {
    const css = read(file);
    expect(ruleBody(css, cls)).toMatch(/background:\s*var\(--bg\)/);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
  it('html, body and #root paint --bg from first paint', () => {
    expect(read('styles/base.css')).toMatch(/html,\s*body,\s*#root\s*\{[^}]*background:\s*var\(--bg\)/);
    expect(read('index.html')).toMatch(/html,\s*body\s*\{\s*background:\s*var\(--bg\)/);
  });
  it('destination screens (providers, skills, settings) have no root module: they sit on the #root background', () => {
    for (const f of ['providers/ProvidersScreen.tsx', 'skills/SkillsScreen.tsx', 'settings/SettingsScreen.tsx']) {
      expect(read(f)).not.toMatch(/\.module\.css/);
    }
  });
});
