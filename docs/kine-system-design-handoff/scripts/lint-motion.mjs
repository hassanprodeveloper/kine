// Usage: node docs/kine-system-design-handoff/scripts/lint-motion.mjs <srcDir>...
// Enforces design/docs/behavior-and-motion.md M1-M6 statically.
import fs from 'fs'; import path from 'path';
const roots = process.argv.slice(2); if (!roots.length) { console.error('usage: lint-motion.mjs <dir>...'); process.exit(2); }
const EXT = /\.(css|scss|tsx|ts|jsx|js|json)$/; const SKIP = /(node_modules|dist|build|out|\.git|kine-system-design-handoff|package-lock\.json)/;
const LIBS = /(framer-motion|react-spring|@react-spring|gsap|motion\/react|animejs|lottie)/;
const ALLOWED_KEYFRAMES = new Set(['k-spin', 'k-slide']);
let bad = 0; const flag = (p, i, m, l) => { bad++; console.log(`${p}:${i}  ${m}\n    ${l.trim().slice(0, 140)}`); };
const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (SKIP.test(p)) continue; const s = fs.statSync(p); s.isDirectory() ? walk(p) : EXT.test(f) && check(p); } };
const secs = (v, u) => (u === 'ms' ? +v / 1000 : +v);
const check = (p) => fs.readFileSync(p, 'utf8').split('\n').forEach((line, n) => {
  const i = n + 1; if (/kine-allow/.test(line)) return;
  if (LIBS.test(line) && /(import|require|"dependencies"|"devDependencies"|\"[a-z@/-]+\":)/.test(line)) flag(p, i, 'M6 animation library is not allowed', line);
  for (const m of line.matchAll(/(?:transition(?:-duration)?|animation(?:-duration)?)\s*:[^;}]*/g))
    for (const t of m[0].matchAll(/(\d*\.?\d+)(ms|s)\b/g)) if (secs(t[1], t[2]) > 0.2 && !/infinite/.test(m[0])) flag(p, i, 'M2 duration over 200 ms', line);
  for (const m of line.matchAll(/@keyframes\s+([\w-]+)/g)) if (!ALLOWED_KEYFRAMES.has(m[1])) flag(p, i, `M3 keyframes "${m[1]}" is not in the design system`, line);
  if (/cubic-bezier|spring|bounce|elastic/i.test(line) && /(transition|animation|ease)/i.test(line)) flag(p, i, 'M4 spring/bounce/custom easing is not allowed', line);
  if (/transition[^;]*\b(transform|width|height|top|left|all)\b/.test(line) && !/k-switch/.test(line)) flag(p, i, 'M1 transition must be color/background only (switch thumb is the only transform)', line);
  if (/\.k-(node|vcard)[^{]*\{[^}]*(transition|animation)/.test(line)) flag(p, i, 'M4 do not animate nodes', line);
});
roots.forEach(walk); console.log(bad ? `\n${bad} violation(s)` : 'motion lint: clean'); process.exit(bad ? 1 : 0);
