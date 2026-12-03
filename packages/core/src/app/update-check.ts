// Update check (V15-T02, DL-30, spec 15 §4): reads the public GitHub Releases of the Kine repo at start and every 6 h and
// reports a newer version. Nothing is downloaded or run (12 §1 "Update channel"). Sends no body, no auth header, no user data.
// Endpoint, fields, headers and limits: docs/research/2026-12-04/V15-T02.md (docs.github.com).
import { request, type Dispatcher } from 'undici';
import type { AppUpdateAvailableEvent } from '@kine/schema';
import type { Clock, Timers } from '../host/ports';
import { compareSemver, parseSemver } from './semver';

export const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

export interface UpdateCheckSettings {
  'updates.check': boolean;
  'updates.channel': 'latest' | 'beta';
}

export interface UpdateCheckOptions {
  appVersion: string;
  /** `owner/repo`; null while the repo is not public: the checker does nothing. */
  repo: string | null;
  getSettings(): UpdateCheckSettings;
  clock: Clock;
  timers: Timers;
  http: Dispatcher;
  onUpdate(e: AppUpdateAvailableEvent): void;
}

export interface UpdateCheck {
  checkNow(): Promise<void>;
  stop(): void;
}

interface Release {
  tag_name: string;
  html_url: string;
  prerelease: boolean;
  draft: boolean;
  published_at: string | null;
}

const isRelease = (r: unknown): r is Release => {
  if (typeof r !== 'object' || r === null) return false;
  const o = r as Record<string, unknown>;
  return (
    typeof o.tag_name === 'string' &&
    typeof o.html_url === 'string' &&
    typeof o.prerelease === 'boolean' &&
    typeof o.draft === 'boolean' &&
    (o.published_at === null || typeof o.published_at === 'string')
  );
};

export function startUpdateCheck(o: UpdateCheckOptions): UpdateCheck {
  let notified: string | null = null;
  let timer: unknown;
  let stopped = false;

  const check = async (): Promise<void> => {
    const s = o.getSettings();
    if (o.repo === null || !s['updates.check']) return;
    let releases: unknown;
    try {
      const res = await request(`https://api.github.com/repos/${o.repo}/releases`, {
        method: 'GET',
        dispatcher: o.http,
        headers: { accept: 'application/vnd.github+json', 'user-agent': 'Kine' },
      });
      if (res.statusCode !== 200) {
        await res.body.dump().catch(() => undefined);
        return; // 403/429/other: silent, retried next tick
      }
      releases = await res.body.json();
    } catch {
      return; // offline or malformed: silent, retried next tick
    }
    if (!Array.isArray(releases)) return;
    let best: Release | null = null;
    for (const r of releases) {
      if (!isRelease(r) || r.draft || parseSemver(r.tag_name) === null) continue;
      if (r.prerelease && s['updates.channel'] !== 'beta') continue;
      if (best === null || compareSemver(r.tag_name, best.tag_name) > 0) best = r;
    }
    if (best === null || compareSemver(best.tag_name, o.appVersion) <= 0) return;
    const version = best.tag_name.replace(/^v/, '');
    if (notified !== null && compareSemver(version, notified) <= 0) return;
    notified = version;
    o.onUpdate({ version, url: best.html_url, prerelease: best.prerelease, publishedAt: best.published_at });
  };

  const tick = (): void => {
    if (stopped) return;
    void check().finally(() => {
      if (!stopped) timer = o.timers.setTimeout(tick, UPDATE_CHECK_INTERVAL_MS);
    });
  };
  // Never blocks engine start: the first check runs on the next macrotask.
  timer = o.timers.setTimeout(tick, 0);

  return {
    checkNow: check,
    stop() {
      stopped = true;
      o.timers.clearTimeout(timer);
    },
  };
}
