// Download links come from the latest public GitHub release (DL-30), read once at build time.
// If the repo is still private or the API is unreachable, every link falls back to the Releases page.
export const REPO = 'hassanprodeveloper/kine';
export const RELEASES_URL = `https://github.com/${REPO}/releases/latest`;
export const REPO_URL = `https://github.com/${REPO}`;

export type Target = 'mac-arm64' | 'mac-x64' | 'win-x64';
export interface Release {
  version: string | null;
  url: Record<Target, string>;
  checksums: string | null;
}

const NAMES: Record<Target, RegExp> = {
  'mac-arm64': /-mac-arm64\.dmg$/,
  'mac-x64': /-mac-x64\.dmg$/,
  'win-x64': /-win-x64\.exe$/,
};

export async function latestRelease(): Promise<Release> {
  const fallback: Release = {
    version: null,
    url: { 'mac-arm64': RELEASES_URL, 'mac-x64': RELEASES_URL, 'win-x64': RELEASES_URL },
    checksums: null,
  };
  try {
    const token = process.env.GITHUB_TOKEN;
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    if (!res.ok) return fallback;
    const rel = (await res.json()) as { tag_name: string; assets: { name: string; browser_download_url: string }[] };
    const out: Release = { ...fallback, url: { ...fallback.url }, version: rel.tag_name.replace(/^v/, '') };
    for (const t of Object.keys(NAMES) as Target[]) {
      const a = rel.assets.find((x) => NAMES[t].test(x.name));
      if (a) out.url[t] = a.browser_download_url;
    }
    out.checksums = rel.assets.find((x) => x.name === 'SHA256SUMS.txt')?.browser_download_url ?? null;
    return out;
  } catch {
    return fallback;
  }
}
