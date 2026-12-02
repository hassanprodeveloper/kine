// Status bar items from the app slice the store already holds (no new data flow).
import type { ConnectivityChangedEvent, LlmUsageLimits } from '@kine/schema';
import { useCallback, useEffect, useState } from 'react';
import { getKine } from '../kine';
import { formatBytes } from '../onboarding/StorageStep';
import { reopenSetup, useKine } from '../store';
import type { AppSlice } from '../store/types';
import type { BannerSpec } from './Banner';
import type { StatusItem } from './StatusBar';

/** One `provider.list` row, as far as the status bar reads it. */
export interface StatusProvider {
  name: string;
  state: 'connected' | 'paused' | 'rejected' | 'not_connected';
}

/**
 * Claude Code health, then one item per provider from `provider.list`: the name alone when the key works,
 * "<name>: paused" when paused or rejected (its jobs are paused too, A-26); a provider with no key gets no item (DL-78, U41).
 */
export function liveStatusItems(llm: AppSlice['llm'], providers: readonly StatusProvider[], usage: LlmUsageLimits | null = null): StatusItem[] {
  const items: StatusItem[] = [];
  if (llm !== null) {
    const ok = llm.installed && (llm.auth === 'signed_in' || llm.auth === 'not_required');
    // Say why it is not ready, so a warning dot is never unexplained (the dot alone was green while runs failed signed out).
    const why = !llm.installed ? 'not installed' : llm.auth === 'signed_out' ? 'signed out' : llm.auth === 'limited' ? 'limit reached' : llm.compatibility === 'outdated' ? 'update needed' : '';
    const ready = ok && llm.compatibility !== 'outdated';
    items.push({ label: ready ? `Claude Code${usageSuffix(usage)}` : `Claude Code: ${why || 'check needed'}`, tone: ready ? 'success' : 'warning', usage: true });
  }
  for (const p of providers) {
    if (p.state === 'connected') items.push({ label: p.name, tone: 'success' });
    else if (p.state !== 'not_connected') items.push({ label: `${p.name}: paused`, tone: 'warning' });
  }
  return items;
}

/** Whole percent for display (DL-81). */
export const usagePercent = (usedPercent: number): number => Math.round(usedPercent);

/** " · 42% · 61% wk" for the windows a reading holds, "" before the first reading (DL-81, M3). */
export function usageSuffix(usage: LlmUsageLimits | null): string {
  if (usage === null) return '';
  const session = usage.windows.find((w) => w.id === 'session');
  const weekly = usage.windows.find((w) => w.id === 'weekly');
  return `${session ? ` · ${usagePercent(session.usedPercent)}%` : ''}${weekly ? ` · ${usagePercent(weekly.usedPercent)}% wk` : ''}`;
}

/** "resets in 42m" (under an hour), "resets in 2h 14m" (under a day), "resets in 3d 4h"; a past time reads 0m. */
export function resetsInLabel(resetsAt: number, now: number): string {
  const mins = Math.max(0, Math.floor((resetsAt - now) / 60_000));
  if (mins < 60) return `resets in ${mins}m`;
  if (mins < 24 * 60) return `resets in ${Math.floor(mins / 60)}h ${mins % 60}m`;
  return `resets in ${Math.floor(mins / (24 * 60))}d ${Math.floor((mins % (24 * 60)) / 60)}h`;
}

/** "Updated 3 min ago". */
export const updatedAgoLabel = (observedAt: number, now: number): string => `Updated ${Math.max(0, Math.floor((now - observedAt) / 60_000))} min ago`;

/** "412 GB free" (decimal GB, as the setup storage step counts). */
export const freeSpaceLabel = (freeBytes: number): string => `${formatBytes(freeBytes)} free`;

/** "1 generation running", "<n> generations running", "0 generations running". */
export const runningLabel = (running: number): string => `${running} generation${running === 1 ? '' : 's'} running`;

/** The right side of the status bar; an item whose value is not read yet is left out. */
export function statusRight(freeBytes: number | null, running: number | null): string[] {
  return [...(freeBytes === null ? [] : [freeSpaceLabel(freeBytes)]), ...(running === null ? [] : [runningLabel(running)])];
}

/**
 * The whole status bar for a screen: Claude Code, provider labels, free space, running generations. Disk is read when the
 * screen mounts and after a `projectsRoot` change (no polling); running is re-read on each attempt event the store receives.
 */
export function useStatusBar(): { items: StatusItem[]; right: string[] } {
  const llm = useKine((s) => s.app.llm);
  const usage = useKine((s) => s.app.usage);
  const projectsRoot = useKine((s) => s.app.settings?.projectsRoot);
  const attempts = useKine((s) => s.entities['attempts']);
  const [providers, setProviders] = useState<StatusProvider[]>([]);
  const [freeBytes, setFreeBytes] = useState<number | null>(null);
  const [running, setRunning] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    getKine()
      .query('provider.list', {})
      .then((r) => alive && setProviders(r.providers))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    let alive = true;
    getKine()
      .query('storage.freeSpace', {})
      .then((r) => alive && setFreeBytes(r.freeBytes))
      .catch(() => alive && setFreeBytes(null));
    return () => {
      alive = false;
    };
  }, [projectsRoot]);
  useEffect(() => {
    let alive = true;
    getKine()
      .query('tracker.activity', {})
      .then((r) => alive && setRunning(r.running))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [attempts]);

  return { items: liveStatusItems(llm, providers, usage), right: statusRight(freeBytes, running) };
}

/** The provider fields a banner reads. */
export interface BannerProvider {
  id: string;
  name: string;
  state: 'connected' | 'paused' | 'rejected' | 'not_connected';
  reason: 'quota_exhausted' | 'auth_invalid' | null;
  waitingJobs: number;
}

/**
 * G4, priority 3: the app-wide banner of the first paused provider (PV4): "Kling is paused: out of credits. 3 jobs are waiting."
 * A rejected key pauses its provider too (A-26): "<Provider> is paused: key rejected. <n> jobs are waiting."
 */
export function providerPausedBanner(rows: readonly BannerProvider[], onResume: (id: string) => void): BannerSpec | null {
  const r = rows.find((x) => x.state === 'paused' || x.state === 'rejected');
  if (r === undefined) return null;
  const why = r.state === 'rejected' || r.reason === 'auth_invalid' ? ': key rejected' : r.reason === 'quota_exhausted' ? ': out of credits' : '';
  const n = r.waitingJobs;
  return {
    id: `provider-paused-${r.id}`,
    priority: 3,
    tone: 'warning',
    icon: 'pause',
    text: `${r.name} is paused${why}. ${n} ${n === 1 ? 'job is' : 'jobs are'} waiting.`,
    action: { label: 'Resume', onClick: () => onResume(r.id) },
  };
}

/** O3: after Skip for now, Home shows "Setup is not finished." with the link "Finish setup" (setup-spec.html). Lowest priority. */
export function setupBanner(skipped: boolean, completedAt: unknown, onFinish: () => void): BannerSpec | null {
  if (!skipped || completedAt != null) return null;
  return { id: 'setup-unfinished', priority: 6, tone: 'warning', icon: 'alert', text: 'Setup is not finished.', action: { label: 'Finish setup', onClick: onFinish } };
}

/**
 * The app-wide banners of Home and the project screen: the paused-provider banner (Resume calls `provider.resume`, then the list is read
 * again) and, on Home, the Skip banner. `pickBanner` shows one at a time.
 */
export function useAppBanners(opts: { setup?: boolean } = {}): (BannerSpec | null)[] {
  const [rows, setRows] = useState<BannerProvider[]>([]);
  const skipped = useKine((s) => s.ui.setupSkipped);
  const completedAt = useKine((s) => s.app.settings?.['onboarding.completedAt']);
  const load = useCallback(async (): Promise<void> => {
    try {
      setRows((await getKine().query('provider.list', {})).providers);
    } catch {
      setRows([]);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const resume = useCallback(
    async (id: string): Promise<void> => {
      try {
        await getKine().command('provider.resume', { provider: id });
      } catch {
        // the banner stays until the list says otherwise
      } finally {
        await load();
      }
    },
    [load],
  );
  return [providerPausedBanner(rows, (id) => void resume(id)), opts.setup === true ? setupBanner(skipped, completedAt, () => reopenSetup()) : null];
}

/**
 * H15 / G4: the offline banner, fed by the `connectivity.changed` payload (09 §3 copy). Offline is priority 2 (Banner.tsx);
 * recovering still counts as offline until the 5 s stable window ends, so there is one banner and no flicker.
 */
export function offlineBanner(c: ConnectivityChangedEvent | null): BannerSpec | null {
  if (c === null || c.device === 'online') return null;
  const paused = c.paused > 0 ? ` · ${c.paused} paused` : '';
  return {
    id: 'offline',
    priority: 2,
    tone: 'warning',
    icon: 'wifioff',
    text: `You're offline. Generations will resume when you're back online.${paused}`,
  };
}
