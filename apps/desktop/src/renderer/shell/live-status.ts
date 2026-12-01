// Status bar items from the app slice the store already holds (no new data flow).
import type { ConnectivityChangedEvent } from '@kine/schema';
import type { AppSlice } from '../store/types';
import type { BannerSpec } from './Banner';
import type { StatusItem } from './StatusBar';

const PROVIDER_NAMES: Record<string, string> = { byteplus: 'BytePlus' };

/** Claude Code health, then each provider with a saved API key: success when usable, warning otherwise. */
export function liveStatusItems(app: Pick<AppSlice, 'llm' | 'providers'>): StatusItem[] {
  const items: StatusItem[] = [];
  if (app.llm !== null) {
    const ok = app.llm.installed && (app.llm.auth === 'signed_in' || app.llm.auth === 'not_required');
    items.push({ label: 'Claude Code', tone: ok ? 'success' : 'warning' });
  }
  for (const p of app.providers) {
    if (p.kind !== 'api_key') continue;
    items.push({ label: PROVIDER_NAMES[p.provider] ?? p.provider, tone: p.status === 'valid' ? 'success' : 'warning' });
  }
  return items;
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
