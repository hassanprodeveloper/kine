// Seek benchmark: 20 random seeks timing `seeking` -> `seeked`, plus fetch checks.
const SEEKS = 20;
const v = document.getElementById('v');
// Exact CSP violations (what a blocked media/connect load reports), recorded rather than worked around.
const violations = [];
document.addEventListener('securitypolicyviolation', (e) => {
  violations.push({ directive: e.violatedDirective, blocked: e.blockedURI, disposition: e.disposition, original: e.originalPolicy.slice(0, 60) });
});

function once(el, ev) {
  return new Promise((resolve) => el.addEventListener(ev, resolve, { once: true }));
}
const pct = (arr, p) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};

async function fetchCheck(name, url, headers) {
  try {
    const r = await fetch(url, { headers });
    const buf = r.status === 206 || r.status === 200 ? null : await r.text();
    if (r.body && (r.status === 206 || r.status === 200)) await r.body.cancel();
    return { name, status: r.status, contentRange: r.headers.get('content-range'), contentLength: r.headers.get('content-length'), body: buf };
  } catch (e) {
    return { name, error: String(e) };
  }
}

async function main() {
  const out = { renderer: { userAgent: navigator.userAgent, origin: location.origin }, violations };
  // Fetch checks first: they must not depend on the video loading.
  out.fetchChecks = [
    await fetchCheck('416 unsatisfiable', 'app-media://p/spike/video', { Range: 'bytes=99999999999-' }),
    await fetchCheck('404 unknown asset', 'app-media://p/spike/nope', {}),
    await fetchCheck('403 symlink escape', 'app-media://p/spike/link', {}),
  ];
  if (v.readyState < 1) await Promise.race([once(v, 'loadedmetadata'), once(v, 'error').then(() => { throw new Error('video error ' + (v.error && v.error.code)); })]);
  out.duration = v.duration;
  out.videoWidth = v.videoWidth;
  const seeks = [];
  for (let i = 0; i < SEEKS; i++) {
    const target = Math.random() * (v.duration - 1);
    const seeked = once(v, 'seeked');
    const t0 = performance.now();
    v.currentTime = target;
    await once(v, 'seeking').catch(() => {});
    await seeked;
    seeks.push({ target: +target.toFixed(3), ms: +(performance.now() - t0).toFixed(1) });
  }
  const ms = seeks.map((s) => s.ms);
  out.seeks = seeks;
  out.seekStats = { n: ms.length, p50: pct(ms, 50), p95: pct(ms, 95), max: Math.max(...ms) };
  window.spike.report(out);
}

main().catch((e) => window.spike.report({ error: String(e && e.stack || e), violations }));
