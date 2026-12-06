// Providers page (providers-list.html, providers-empty.html; PV1-PV6): one row per provider from `provider.list`, the detail panel of the
// selected one (Test key, Replace, Remove key, model switches, usage), the app-wide pause banner and the empty state when no key is saved.
// Add provider and Add key open the Add provider dialog (PV7).
import type { ModelManifest } from '@kine/schema';
import { useCallback, useEffect, useState } from 'react';
import { getKine } from '../kine';
import { messageOf } from '../home/ProjectList';
import { testProviderKey } from '../onboarding/ProvidersStep';
import { Icon } from '../shell/icons';
import { Button } from '../ui/kit';
import { providerPausedBanner } from '../shell/live-status';
import { useKine } from '../store';
import { AddProviderDialog } from './AddProviderDialog';
import { DestinationShell, PageHead } from './DestinationShell';
import { ProviderDetail, type DetailModel } from './ProviderDetail';
import type { ProviderSettingsPatch } from './ProviderSettingsSection';
import { ProviderList, ProvidersEmpty, type ProviderRowData } from './ProviderList';
import { RemoveKeyDialog } from './RemoveKeyDialog';

export const PROVIDERS_HELP = 'Bring your own keys. Kine lists only the models from providers you connect.';

/** The app-wide banner of the first paused provider (G4, priority 3; a rejected key per A-26). */
export const pausedBanner = providerPausedBanner;

const isOffline = (r: unknown): boolean => r !== null && typeof r === 'object' && 'paused' in r;

/** The provider's models as the detail lists them: the manifest name, its kind, and the `models.disabled` switch. */
export function detailModels(models: readonly Pick<ModelManifest, 'id' | 'provider' | 'displayName' | 'modality'>[], provider: string, disabled: readonly string[]): DetailModel[] {
  return models
    .filter((m) => m.provider === provider)
    .map((m) => ({ id: m.id, name: m.displayName, kind: m.modality === 'video' ? ('Video' as const) : ('Image' as const), on: !disabled.includes(m.id) }))
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'Video' ? -1 : 1));
}

export default function ProvidersScreen() {
  const [rows, setRows] = useState<ProviderRowData[] | null>(null);
  const [models, setModels] = useState<Pick<ModelManifest, 'id' | 'provider' | 'displayName' | 'modality'>[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [offline, setOffline] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<'test' | 'replace' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  /** The Add provider dialog: closed (null), or open on a provider id ('' = the first one without a key). */
  const [adding, setAdding] = useState<string | null>(null);
  const savedKeys = useKine((s) => s.app.providers);
  const stored = useKine((s) => s.app.settings?.['models.disabled']);
  const [disabled, setDisabled] = useState<readonly string[]>(stored ?? []);
  useEffect(() => setDisabled(stored ?? []), [stored]);

  const load = useCallback(async (): Promise<void> => {
    try {
      setRows((await getKine().query('provider.list', {})).providers);
    } catch {
      setRows([]);
    }
  }, []);
  useEffect(() => {
    void load();
    getKine()
      .query('catalog.models', {})
      .then((r) => setModels(r.models))
      .catch(() => undefined);
  }, [load]);

  const mark = useCallback((id: string, off: boolean): void => {
    setOffline((cur) => {
      const n = new Set(cur);
      if (off) n.add(id);
      else n.delete(id);
      return n;
    });
  }, []);

  // PV4: Resume re-tests the key and releases the waiting jobs; offline it only says so.
  const resume = useCallback(
    async (id: string): Promise<void> => {
      try {
        mark(id, isOffline(await getKine().command('provider.resume', { provider: id })));
      } catch (e) {
        setError(messageOf(e));
      } finally {
        await load();
      }
    },
    [load, mark],
  );

  const list = rows ?? [];
  // A-62: empty means no key is saved (the app snapshot's key list), whatever the rows say.
  const empty = rows !== null && savedKeys.length === 0;
  const selectedId = selected ?? list.find((r) => r.state !== 'not_connected')?.id ?? null;
  const row = list.find((r) => r.id === selectedId && r.state !== 'not_connected');
  const detail = row === undefined ? [] : detailModels(models, row.id, disabled);

  const test = async (r: ProviderRowData): Promise<void> => {
    setBusy('test');
    setError(null);
    try {
      mark(r.id, isOffline(await getKine().command('provider.testKey', { provider: r.id })));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(null);
      await load();
    }
  };
  const replace = async (r: ProviderRowData, value: string): Promise<void> => {
    setBusy('replace');
    setError(null);
    const out = await testProviderKey(getKine(), r.id, value, { clearDraft: () => undefined, restoreDraft: () => undefined });
    mark(r.id, out.kind === 'offline');
    if (out.kind === 'failed') setError(out.message);
    setBusy(null);
    await load();
  };
  const toggle = async (id: string, on: boolean): Promise<void> => {
    const next = on ? disabled.filter((x) => x !== id) : [...disabled.filter((x) => x !== id), id];
    setDisabled(next);
    try {
      await getKine().command('settings.update', { patch: { 'models.disabled': next } });
    } catch (e) {
      setDisabled(disabled);
      setError(messageOf(e));
    }
  };
  const remove = async (r: ProviderRowData): Promise<void> => {
    setRemoving(false);
    try {
      await getKine().command('provider.removeKey', { provider: r.id, kind: 'api_key' });
    } catch (e) {
      setError(messageOf(e));
    }
    await load();
  };

  const updateSettings = async (provider: string, family: string, patch: ProviderSettingsPatch): Promise<void> => {
    setError(null);
    try {
      await getKine().command('provider.updateSettings', { provider, family, ...patch });
    } catch (e) {
      setError(messageOf(e));
    }
    await load();
  };

  return (
    <DestinationShell
      destination="providers"
      banners={[providerPausedBanner(list, (id) => void resume(id))]}
      aside={
        empty || row === undefined ? undefined : (
          <ProviderDetail
            key={row.id}
            row={row}
            models={detail}
            offline={offline.has(row.id)}
            busy={busy}
            error={error}
            onTest={() => void test(row)}
            onReplace={(v) => void replace(row, v)}
            onRemove={() => setRemoving(true)}
            onToggleModel={(id, on) => void toggle(id, on)}
            onUpdateSettings={(family, patch) => void updateSettings(row.id, family, patch)}
          />
        )
      }
    >
      <PageHead
        title="Providers"
        text={PROVIDERS_HELP}
        action={
          empty ? undefined : (
            <Button variant="primary" size="sm" onPress={() => setAdding('')}>
              <Icon name="plus" size={16} />
              <span>Add provider</span>
            </Button>
          )
        }
      />
      {rows === null ? null : empty ? (
        <ProvidersEmpty available={list.map((r) => r.name)} onAdd={() => setAdding('')} />
      ) : (
        <ProviderList rows={list} selectedId={selectedId} offlineIds={offline} onSelect={setSelected} onResume={(id) => void resume(id)} onAddKey={setAdding} />
      )}
      {adding !== null ? (
        <AddProviderDialog
          providers={list.filter((r) => r.state === 'not_connected')}
          {...(adding === '' ? {} : { initialId: adding })}
          onClose={() => setAdding(null)}
          onSaved={() => {
            setAdding(null);
            void load();
          }}
        />
      ) : null}
      {removing && row !== undefined ? (
        <RemoveKeyDialog provider={row.name} models={detail.filter((m) => m.on).map((m) => m.name)} onCancel={() => setRemoving(false)} onConfirm={() => void remove(row)} />
      ) : null}
    </DestinationShell>
  );
}
