// Usage: node scripts/lint-tokens.mjs <srcDir> [more dirs]
// Fails on hard-coded colors, font sizes, radii, shadows and font families outside design/tokens.
// Escape hatch for a single line: add the comment  kine-allow: <reason>
import fs from 'fs'; import path from 'path';
const roots = process.argv.slice(2); if (!roots.length) { console.error('usage: lint-tokens.mjs <dir>...'); process.exit(2); }
const EXT = /\.(css|scss|tsx|ts|jsx|js|html)$/; const SKIP = /(node_modules|dist|build|out|\.git|kine-system-design-handoff)/;
const rules = [
  [/#[0-9a-fA-F]{3,8}\b/, 'hard-coded hex color: use a var(--token)'],
  [/\brgba?\(/, 'hard-coded rgb()/rgba(): use a var(--token)'],
  [/\bhsla?\(/, 'hard-coded hsl(): use a var(--token)'],
  [/font-size\s*:\s*\d+(\.\d+)?px|fontSize\s*:\s*['"]?\d+/, 'hard-coded font size: use a type class or token'],
  [/border-radius\s*:\s*\d+px|borderRadius\s*:\s*['"]?\d+/, 'hard-coded radius: use var(--radius-*)'],
  [/box-shadow\s*:\s*(?!none|var\()/, 'hard-coded shadow: use var(--shadow-*)'],
  [/font-family\s*:\s*(?!var\()/, 'hard-coded font-family: use var(--font-sans|--font-mono)'],
  [/\[(#|rgb|\d+px)[^\]]*\]/, 'tailwind arbitrary value: use a token'],
];
let bad = 0;
const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (SKIP.test(p)) continue; const s = fs.statSync(p);
  if (s.isDirectory()) walk(p); else if (EXT.test(f)) check(p); } };
const check = (p) => fs.readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
  if (/kine-allow/.test(line)) return;
  for (const [re, msg] of rules) if (re.test(line)) { bad++; console.log(`${p}:${i + 1}  ${msg}\n    ${line.trim().slice(0, 140)}`); }
});
roots.forEach(walk);
console.log(bad ? `\n${bad} violation(s)` : 'token lint: clean'); process.exit(bad ? 1 : 0);
