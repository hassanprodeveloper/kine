// Builds the site, serves it, and runs the Impeccable design detector on every page. Exits non-zero on findings.
import { spawn, spawnSync } from 'node:child_process';

const PORT = 4398;
const pages = ['/', '/download', '/404'];
const build = spawnSync('npx', ['astro', 'build'], { stdio: 'inherit' });
if (build.status !== 0) process.exit(build.status ?? 1);

spawnSync('npx', ['astro', 'preview', 'stop'], { stdio: 'ignore' }); // Astro allows one preview server per project
const server = spawn('npx', ['astro', 'preview', '--port', String(PORT), '--host', '127.0.0.1'], { stdio: ['ignore', 'ignore', 'inherit'] });
const up = async () => {
  for (let i = 0; i < 40; i++) {
    try { if ((await fetch(`http://127.0.0.1:${PORT}/`)).ok) return true; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
};
let status = 1;
try {
  if (!(await up())) throw new Error('preview server did not start');
  status = 0;
  for (const p of pages) {
    const r = spawnSync('npx', ['--yes', 'impeccable', 'detect', `http://127.0.0.1:${PORT}${p}`], { stdio: 'inherit' });
    if (r.status !== 0) status = r.status ?? 1;
  }
} finally {
  server.kill();
  spawnSync('npx', ['astro', 'preview', 'stop'], { stdio: 'ignore' });
}
process.exit(status);
