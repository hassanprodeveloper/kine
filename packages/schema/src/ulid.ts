// Dependency-free monotonic ULID (Q-1-23): Crockford base32, 48-bit ms time + 80 random bits.
// @kine/schema may import only zod (01 §2), so core's `ulid` package is not used here.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const TIME_LEN = 10;
const RAND_LEN = 16;

let lastTime = -1;
let lastRand: number[] = [];

function randomDigits(): number[] {
  const c = (globalThis as unknown as { crypto: { getRandomValues(a: Uint8Array): Uint8Array } }).crypto;
  const bytes = c.getRandomValues(new Uint8Array(RAND_LEN));
  return Array.from(bytes, (b) => b & 31);
}

function encodeTime(ms: number): string {
  let out = "";
  let rest = ms;
  for (let i = 0; i < TIME_LEN; i++) {
    out = ALPHABET[rest % 32]! + out;
    rest = Math.floor(rest / 32);
  }
  return out;
}

/** New ULID; strictly increasing for calls with the same or an older `now` than the previous call. */
export function ulid(now: number = Date.now()): string {
  if (now > lastTime) {
    lastTime = now;
    lastRand = randomDigits();
  } else {
    // Same millisecond (or clock went backwards): increment the random part for monotonic order.
    let i = RAND_LEN - 1;
    while (i >= 0 && lastRand[i] === 31) {
      lastRand[i] = 0;
      i--;
    }
    if (i >= 0) lastRand[i] = lastRand[i]! + 1;
  }
  return encodeTime(lastTime) + lastRand.map((d) => ALPHABET[d]!).join("");
}
