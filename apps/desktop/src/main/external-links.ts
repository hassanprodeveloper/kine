// `shell.openExternal` allow-list (12 §3, Q-1-4, PL-6): `https:` only, exact host match, hosts the
// slice-1 UI links to. One constant list; anything else is dropped and logged (host only, no query).
export const ALLOWED_EXTERNAL_HOSTS: readonly string[] = [
  'code.claude.com',
  'claude.ai',
  'docs.byteplus.com',
  'github.com',
  'freesound.org',
];

export function isAllowedExternalUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:') return false;
  if (u.username !== '' || u.password !== '') return false;
  // `host` includes a non-default port, so `github.com:8443` is not `github.com`.
  return ALLOWED_EXTERNAL_HOSTS.includes(u.host);
}

export interface OpenExternalDeps {
  openExternal(url: string): Promise<void>;
  warn?(message: string): void;
}

/** Opens the URL when allowed; returns whether it was opened. Dropped URLs are logged without their query. */
export async function openExternalChecked(raw: string, deps: OpenExternalDeps): Promise<boolean> {
  if (!isAllowedExternalUrl(raw)) {
    let shown = 'unparseable url';
    try {
      const u = new URL(raw);
      shown = `${u.protocol}//${u.host}`;
    } catch {
      /* keep placeholder */
    }
    deps.warn?.(`openExternal dropped: ${shown}`);
    return false;
  }
  await deps.openExternal(raw);
  return true;
}
