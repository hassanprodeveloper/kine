// Light/dark token contrast check (G7). Usage: node apps/desktop/tests/visual/contrast.mjs [light|dark]
// Reads H/design/tokens/tokens.json; text pairs need 4.5:1, meaning-carrying marks 3:1 (accessibility.md).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(
  new URL('../../../../docs/kine-system-design-handoff/design/tokens/tokens.json', import.meta.url),
);
const theme = process.argv[2] ?? 'light';
const tokens = Object.fromEntries(
  JSON.parse(readFileSync(file, 'utf8')).color.tokens.map((t) => [t.name, t.value[theme]]),
);

const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (hex) => {
  const n = parseInt(hex.slice(1, 7), 16);
  return 0.2126 * lin((n >> 16) / 255) + 0.7152 * lin(((n >> 8) & 255) / 255) + 0.0722 * lin((n & 255) / 255);
};
const ratio = (a, b) => {
  const [x, y] = [lum(tokens[a]), lum(tokens[b])].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const surfaces = ['bg', 'surface-sidebar', 'surface-card', 'surface-field'];
/** [foreground, background, minimum, note] */
const pairs = [];
for (const s of surfaces) for (const f of ['text', 'text-secondary', 'text-muted']) pairs.push([f, s, 4.5, '']);
pairs.push(['text', 'surface-hover', 4.5, '']);
for (const s of ['bg', 'surface-card', 'surface-sidebar', 'brand-subtle']) pairs.push(['brand-text', s, 4.5, '']);
pairs.push(['on-brand', 'brand', 4.5, 'primary button']);
pairs.push(['on-brand', 'brand-hover', 4.5, 'primary hover']);
for (const k of ['success', 'warning', 'danger']) {
  pairs.push([`${k}-text`, `${k}-subtle`, 4.5, 'badge text']);
  pairs.push([`${k}-text`, 'surface-card', 4.5, '']);
  pairs.push([k, 'surface-card', 3, 'mark']);
  pairs.push([k, 'bg', 3, 'mark']);
}
// bundle.css:319-344 setup and step pairs
pairs.push(['text', 'surface-field', 4.5, 'k-step--current']);
pairs.push(['on-brand', 'brand', 4.5, 'k-step--current .k-step__n']);
pairs.push(['text-muted', 'bg', 4.5, 'k-step']);
pairs.push(['text-secondary', 'bg', 4.5, 'k-step--done']);
pairs.push(['success-text', 'success-subtle', 4.5, 'k-step--done .k-step__n']);
pairs.push(['text-secondary', 'surface-field', 4.5, 'k-setup__status']);
pairs.push(['success-text', 'success-subtle', 4.5, 'k-setup__status--ok']);
pairs.push(['danger-text', 'danger-subtle', 4.5, 'k-setup__status--bad']);
pairs.push(['warning-text', 'warning-subtle', 4.5, 'k-setup__status--warn']);
pairs.push(['brand-text', 'brand-subtle', 4.5, 'k-setup__status--run']);
pairs.push(['text-muted', 'surface-card', 4.5, 'k-setup__sub']);
pairs.push(['danger-text', 'surface-card', 4.5, 'k-setup__sub--bad']);
pairs.push(['danger', 'surface-card', 3, 'k-setup--bad border']);
// marks
for (const s of ['bg', 'surface-card', 'surface-sidebar']) {
  pairs.push(['brand-mark', s, 3, 'mark']);
  pairs.push(['focus-ring', s, 3, 'focus']);
}
pairs.push(['border-control', 'surface-card', 3, 'control outline']);
pairs.push(['border-control', 'bg', 3, 'control outline']);

let bad = 0;
for (const [f, b, min, note] of pairs) {
  const r = ratio(f, b);
  const ok = r >= min;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${r.toFixed(2).padStart(5)} (>=${min}) ${f} on ${b} ${note}`);
}
console.log(`contrast ${theme}: ${pairs.length - bad}/${pairs.length} pass`);
process.exit(bad ? 1 : 0);
