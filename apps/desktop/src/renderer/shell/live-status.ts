// Status bar items from the app slice the store already holds (no new data flow).
import type { ConnectivityChangedEvent } from '@kine/schema';
import { useEffect, useState } from 'react';
import { getKine } from '../kine';
import { formatBytes } from '../onboarding/StorageStep';
import { useKine } from '../store';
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
 * "<name>: paused" when paused or rejected (its jobs are paused too, A-26), "<name>: no key" otherwise (U41).
 */
export function liveStatusItems(llm: AppSlice['llm'], providers: readonly StatusProvider[]): StatusItem[] {
  const items: StatusItem[] = [];
  if (llm !== null) {
    const ok = llm.installed && (llm.auth === 'signed_in' || llm.auth === 'not_required');
    // Say why it is not ready, so a warning dot is never unexplained (the dot alone was green while runs failed signed out).
    const why = !llm.installed ? 'not installed' : llm.auth === 'signed_out' ? 'signed out' : llm.auth === 'limited' ? 'limit reached' : llm.compatibility === 'outdated' ? 'update needed' : '';
    items.push({ label: ok && llm.compatibility !== 'outdated' ? 'Claude Code' : `Claude Code: ${why || 'check needed'}`, tone: ok && llm.compatibility !== 'outdated' ? 'success' : 'warning' });
  }
  for (const p of providers) {
    if (p.state === 'connected') items.push({ label: p.name, tone: 'success' });
    else if (p.state === 'not_connected') items.push({ label: `${p.name}: no key`, tone: 'warning' });
    else items.push({ label: `${p.name}: paused`, tone: 'warning' });
  }
  return items;
}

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

  return { items: liveStatusItems(llm, providers), right: statusRight(freeBytes, running) };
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
