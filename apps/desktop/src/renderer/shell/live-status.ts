// Status bar items from the app slice the store already holds (no new data flow).
import type { AppSlice } from '../store/types';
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
