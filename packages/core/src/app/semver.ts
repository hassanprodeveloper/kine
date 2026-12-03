// SemVer 2.0.0 precedence (https://semver.org/#spec-item-11) for the update check. Build metadata is ignored.
export interface Semver {
  major: number;
  minor: number;
  patch: number;
  pre: string[];
}

const RE = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

/** Parses `1.2.3`, `v1.2.3-beta.1+build`; null when it is not SemVer. */
export function parseSemver(raw: string): Semver | null {
  const m = RE.exec(raw.trim());
  if (m === null) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre: m[4] === undefined ? [] : m[4].split('.') };
}

const cmp = (a: number, b: number): -1 | 0 | 1 => (a < b ? -1 : a > b ? 1 : 0);
const isNum = (s: string): boolean => /^\d+$/.test(s);

/** -1 when a < b, 0 when equal in precedence, 1 when a > b. Throws on a non-SemVer input. */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const x = parseSemver(a);
  const y = parseSemver(b);
  if (x === null || y === null) throw new Error(`not a semantic version: ${x === null ? a : b}`);
  const core = cmp(x.major, y.major) || cmp(x.minor, y.minor) || cmp(x.patch, y.patch);
  if (core !== 0) return core as -1 | 1;
  if (x.pre.length === 0 && y.pre.length === 0) return 0;
  if (x.pre.length === 0) return 1;
  if (y.pre.length === 0) return -1;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i];
    const q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    if (p === q) continue;
    const pn = isNum(p);
    const qn = isNum(q);
    if (pn && qn) return cmp(Number(p), Number(q));
    if (pn) return -1;
    if (qn) return 1;
    return p < q ? -1 : 1;
  }
  return 0;
}
