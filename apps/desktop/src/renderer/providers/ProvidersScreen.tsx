// Providers page (providers-list.html, providers-empty.html; PV1): one row per provider from `provider.list`, the empty state when no key is saved.
// The detail panel, Add provider dialog and Remove key are S6-T14's.
import { useCallback, useEffect, useState } from 'react';
import { getKine } from '../kine';
import type { BannerSpec } from '../shell/Banner';
import { Icon } from '../shell/icons';
import { useKine } from '../store';
import { DestinationShell, PageHead } from './DestinationShell';
import { ProviderList, ProvidersEmpty, type ProviderRowData } from './ProviderList';

export const PROVIDERS_HELP = 'Bring your own keys. Kine lists only the models from providers you connect.';

/** The app-wide banner of the first paused provider (G4, priority 3): "Kling is paused: out of credits. 3 jobs are waiting." */
export function pausedBanner(rows: readonly ProviderRowData[], onResume: (id: string) => void): BannerSpec | null {
  const r = rows.find((x) => x.state === 'paused');
  if (r === undefined) return null;
  const why = r.reason === 'quota_exhausted' ? ': out of credits' : '';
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

export default function ProvidersScreen() {
  const [rows, setRows] = useState<ProviderRowData[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const savedKeys = useKine((s) => s.app.providers);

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
      } finally {
        await load();
      }
    },
    [load],
  );

  const list = rows ?? [];
  // A-62: empty means no key is saved (the app snapshot's key list), whatever the rows say.
  const empty = rows !== null && savedKeys.length === 0;
  const selectedId = selected ?? list.find((r) => r.state !== 'not_connected')?.id ?? null;
  return (
    <DestinationShell destination="providers" banners={[pausedBanner(list, (id) => void resume(id))]}>
      <PageHead
        title="Providers"
        text={PROVIDERS_HELP}
        action={
          empty ? undefined : (
            <button type="button" className="k-btn k-btn--primary k-btn--sm">
              <Icon name="plus" size={16} />
              Add provider
            </button>
          )
        }
      />
      {rows === null ? null : empty ? (
        <ProvidersEmpty available={list.map((r) => r.name)} />
      ) : (
        <ProviderList rows={list} selectedId={selectedId} onSelect={setSelected} onResume={(id) => void resume(id)} />
      )}
    </DestinationShell>
  );
}
