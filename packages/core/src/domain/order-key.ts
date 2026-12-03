// Fractional order keys (02 §1 "Ordering"): a reorder or insert writes one row. Keys are strings over the base-62
// alphabet below, compared bytewise (the SQLite TEXT default), and never end in the lowest digit so there is always
// room before any key. Midpoint algorithm after David Greenspan's "Implementing Fractional Indexing", without the
// integer head: every key is a fraction in [0, 1) written in base 62.
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const BASE = DIGITS.length;
const ZERO = DIGITS[0]!;

const digit = (c: string | undefined): number => (c === undefined ? 0 : DIGITS.indexOf(c));

/** A key strictly between `a` and `b` (`null` = no neighbour on that side). Requires a < b. */
function midpoint(a: string, b: string | null): string {
  if (b !== null) {
    let n = 0;
    while ((a[n] ?? ZERO) === b[n]) n++;
    if (n > 0) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
  }
  const da = digit(a[0]);
  const db = b === null ? BASE : digit(b[0]);
  if (db - da > 1) return DIGITS[Math.round((da + db) / 2)]!;
  if (b !== null && b.length > 1) return b.slice(0, 1);
  return DIGITS[da]! + midpoint(a.slice(1), null);
}

function check(k: string | null): void {
  if (k === null) return;
  if (k === '' || k.endsWith(ZERO) || [...k].some((c) => !DIGITS.includes(c))) throw new Error(`invalid order key "${k}"`);
}

/** One key strictly between `a` and `b`; `null` bounds mean the start / end of the list. */
export function orderKeyBetween(a: string | null, b: string | null): string {
  check(a);
  check(b);
  if (a !== null && b !== null && a >= b) throw new Error(`order keys out of order: ${a} >= ${b}`);
  return midpoint(a ?? '', b);
}

/** `n` ascending keys strictly between `a` and `b`, spread evenly so they stay short. */
export function orderKeysBetween(a: string | null, b: string | null, n: number): string[] {
  if (n <= 0) return [];
  const mid = orderKeyBetween(a, b);
  const left = Math.floor((n - 1) / 2);
  return [...orderKeysBetween(a, mid, left), mid, ...orderKeysBetween(mid, b, n - 1 - left)];
}
