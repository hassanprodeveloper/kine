// Sounds tab (E5-T05b, A-E5-10): a Freesound key saved to the vault, then search, preview and add with the credit stored on the clip.
import { useEffect, useState } from 'react';
import type { FreesoundResult } from '@kine/schema';
import { useStore } from 'zustand';
import { getKine } from '../../kine';
import { kineStore } from '../../store';
import { Button, FormMessage, GridList, GridListItem, SearchField, Text, TextField } from '../../ui/kit';
import { insertAudioCommand } from '../audio/insert';
import { useEditor } from '../store/context';
import styles from './panels.module.css';

export const FREESOUND_DOCS_URL = 'https://freesound.org/docs/api/authentication.html';
const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));
export const licenceLabel = (l: FreesoundResult['license']): string => (l === 'cc0' ? 'CC0' : 'CC BY');
export function mmss(ms: number): string {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Re-reads the key status from `app.snapshot` into the kine store (only `providers`: the screen and settings stay as they are). */
async function refreshProviders(): Promise<void> {
  const { providers } = await getKine().query('app.snapshot', {});
  kineStore.setState((s) => ({ app: { ...s.app, providers } }));
}

function KeyForm() {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (): Promise<void> => {
    if (value.trim() === '' || busy) return;
    setBusy(true);
    setError(null);
    try {
      await getKine().command('provider.saveKey', { provider: 'freesound', kind: 'api_key', value: value.trim() });
      setValue('');
      await refreshProviders();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Text className={styles.quiet}>Add your own Freesound API key to search CC0 and CC-BY sounds.</Text>
      <TextField label="Freesound API key" type="password" value={value} onChange={setValue} autoComplete="off" />
      <Button variant="primary" isPending={busy} isDisabled={value.trim() === ''} onPress={() => void save()}>Save key</Button>
      <Button variant="quiet" onPress={() => void getKine().command('shell.openUrl', { url: FREESOUND_DOCS_URL }).catch(() => undefined)}>How to get a key</Button>
      {error === null ? null : <FormMessage>{error}</FormMessage>}
    </>
  );
}

function Search() {
  const ready = useEditor((s) => s.status === 'ready');
  const execute = useEditor((s) => s.execute);
  const projectId = useStore(kineStore, (s) => s.ui.projectId) ?? '';
  const [query, setQuery] = useState('');
  const [asked, setAsked] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<FreesoundResult[]>([]);
  const [next, setNext] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<{ soundId: number; src: string } | null>(null);
  // One preview at a time: a single <audio> element, removed (and so stopped) when the preview ends or the tab unmounts.

  const run = async (q: string, p: number): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const r = await getKine().command('sound.search', { query: q, page: p });
      setRows((cur) => (p === 1 ? r.results : [...cur, ...r.results]));
      setNext(r.next);
      setPage(p);
      setAsked(q);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  const importSound = (r: FreesoundResult) => getKine().command('sound.import', { soundId: r.soundId });
  const preview = (r: FreesoundResult): void => {
    if (playing?.soundId === r.soundId) {
      setPlaying(null);
      return;
    }
    setError(null);
    importSound(r)
      .then((a) => setPlaying({ soundId: r.soundId, src: `app-media://p/${projectId}/${a.assetId}` }))
      .catch((e: unknown) => setError(messageOf(e)));
  };
  const add = (r: FreesoundResult): void => {
    setError(null);
    importSound(r)
      .then((a) => execute(insertAudioCommand({ assetId: a.assetId, name: a.name, durationMs: a.durationMs, credit: a.credit })))
      .catch((e: unknown) => setError(messageOf(e)));
  };
  const removeKey = (): void => {
    setError(null);
    getKine()
      .command('provider.removeKey', { provider: 'freesound', kind: 'api_key' })
      .then(refreshProviders)
      .catch((e: unknown) => setError(messageOf(e)));
  };

  return (
    <>
      <SearchField aria-label="Search sounds" placeholder="Search sounds" value={query} onChange={setQuery} onSubmit={(v) => v.trim() !== '' && void run(v.trim(), 1)} />
      {error === null ? null : <FormMessage>{error}</FormMessage>}
      <GridList aria-label="Sounds" layout="stack" selectionMode="none" renderEmptyState={() => <Text className={styles.quiet}>{asked === '' ? 'Search for a sound' : 'No matches'}</Text>} className={`react-aria-GridList ${styles.list}`}>
        {rows.map((r) => {
          const on = playing?.soundId === r.soundId;
          return (
            <GridListItem key={r.soundId} id={r.soundId} textValue={r.name} className={`react-aria-GridListItem ${styles.effectItem}`}>
              <span className={styles.text}>
                <Text className={styles.name}>{r.name}</Text>
                <Text className={styles.duration}>{`${r.author} · ${licenceLabel(r.license)} · ${mmss(r.durationMs)}`}</Text>
              </span>
              <Button variant="secondary" onPress={() => preview(r)}>{on ? `Stop ${r.name}` : `Preview ${r.name}`}</Button>
              <Button variant="secondary" isDisabled={!ready} onPress={() => add(r)}>{`Add ${r.name}`}</Button>
            </GridListItem>
          );
        })}
      </GridList>
      {next ? <Button variant="secondary" isPending={busy} onPress={() => void run(asked, page + 1)}>Load more</Button> : null}
      {playing === null ? null : <audio src={playing.src} autoPlay onEnded={() => setPlaying(null)} />}
      <Button variant="quiet" onPress={removeKey}>Remove key</Button>
    </>
  );
}

export default function SoundLibrary() {
  const hasKey = useStore(kineStore, (s) => s.app.providers.some((p) => p.provider === 'freesound'));
  // The tab reads the key status when it opens (the editor can open before the app snapshot lists the provider).
  useEffect(() => {
    void refreshProviders().catch(() => undefined);
  }, []);
  return hasKey ? <Search /> : <KeyForm />;
}
