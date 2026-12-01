import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { ProjectRegistryEntry } from '@kine/schema';
import { getKine } from '../kine';
import { openProject } from '../store';
import { AppShell } from '../shell/AppShell';
import { useStatusBar } from '../shell/live-status';
import { projectMeta, Sidebar } from '../shell/Sidebar';
import { Button, Input, Panel } from '../ui';
import styles from './HomeScreen.module.css';
import { isTakeOverQuestion, messageOf } from './ProjectList';
import { HomeA } from './studio/HomeA';
import { modelForType, setTag } from './studio/logic';
import type { MediaType, StudioModel, StudioRef } from './studio/types';
import { useStudioHistory } from './studio/useStudio';

const NO_MODELS: readonly StudioModel[] = [];

const HOME_TABS = [{ id: 'home', label: 'Home', kind: 'home' }] as const;

export default function HomeScreen() {
  const [projects, setProjects] = useState<ProjectRegistryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [takeOver, setTakeOver] = useState<{ id: string; question: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const status = useStatusBar();
  const [newName, setNewName] = useState('');
  const history = useStudioHistory();
  // Today's composer (S5-T11b wires it): local state, no models until the live list lands.
  const [type, setType] = useState<MediaType>('video');
  const [modelId, setModelId] = useState<string | null>(null);
  const [refs, setRefs] = useState<StudioRef[]>([]);
  const [prompt, setPrompt] = useState('');

  const refresh = useCallback(async (): Promise<void> => {
    try {
      setProjects((await getKine().query('projects.list', {})).projects);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Runs a mutation, shows its failure inline, and reloads the registry on success. */
  const run = useCallback(
    async (action: () => Promise<unknown>): Promise<boolean> => {
      setError(null);
      try {
        await action();
        await refresh();
        return true;
      } catch (err) {
        setError(messageOf(err));
        return false;
      }
    },
    [refresh],
  );

  const open = useCallback(async (id: string, confirmed = false): Promise<void> => {
    setError(null);
    setTakeOver(null);
    try {
      await getKine().command('project.open', confirmed ? { id, takeOver: true } : { id });
      openProject(id);
    } catch (err) {
      if (isTakeOverQuestion(err)) setTakeOver({ id, question: messageOf(err) });
      else setError(messageOf(err));
    }
  }, []);

  const create = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    const name = newName.trim();
    if (name === '') return;
    // project.create leaves the project closed; opening is a separate, explicit step (Q-1-77).
    if (await run(() => getKine().command('project.create', { name }))) {
      setNewName('');
      setCreating(false);
    }
  };

  const list = projects ?? [];

  return (
    <AppShell
      titleBar={{ cellWidth: 280, tabs: HOME_TABS, activeId: 'home', onSelect: () => undefined, onClose: () => undefined }}
      left={
        <Sidebar
          active="home"
          projects={list.map((p) => ({ id: p.id, name: p.name, meta: projectMeta(p.progress) }))}
          onOpenProject={(id) => void open(id)}
          onNewProject={() => setCreating(true)}
          onImportProject={() => undefined}
        />
      }
      status={status}
    >
      <div className={styles['page']} data-screen="home">
        {creating ? (
          <form className={styles['create']} onSubmit={(e) => void create(e)}>
            <Input
              aria-label="Project name"
              placeholder="Project name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setCreating(false)}
              autoFocus
            />
            <Button type="submit" variant="primary" disabled={newName.trim() === ''}>
              Create
            </Button>
            <Button variant="ghost" onClick={() => setCreating(false)}>
              Cancel
            </Button>
          </form>
        ) : null}
        {error !== null ? (
          <Panel role="alert" className={styles['error']}>
            <span>{error}</span>
            <Button variant="ghost" onClick={() => setError(null)}>
              Dismiss
            </Button>
          </Panel>
        ) : null}
        {takeOver !== null ? (
          <Panel role="alert" className={styles['error']}>
            <span>{takeOver.question}</span>
            <Button variant="primary" onClick={() => void open(takeOver.id, true)}>
              Open anyway
            </Button>
          </Panel>
        ) : null}
        <HomeA
          composer={{
            type,
            onType: (t) => {
              setType(t);
              setModelId((id) => modelForType(NO_MODELS, id, t));
            },
            models: NO_MODELS,
            modelId,
            onModel: setModelId,
            refs,
            onRemoveRef: (id) => setRefs((r) => r.filter((x) => x.id !== id)),
            onTagRef: (id, tag) => setRefs((r) => setTag(r, id, tag)),
            prompt,
            onPrompt: setPrompt,
          }}
          history={history.items}
          filter={history.filter}
          onFilter={history.setFilter}
          countOf={() => history.total}
          onToggleFavorite={history.toggleFavorite}
          onNewProject={() => setCreating(true)}
        />
      </div>
    </AppShell>
  );
}
