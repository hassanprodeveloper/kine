import { FolderOpen, House, Plus } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { ProjectRegistryEntry } from '@kine/schema';
import mark from '../assets/brand/kine-icon.svg';
import { getKine } from '../kine';
import { openProject } from '../store';
import { AppFrame, Button, Input, NavRow, Panel, SectionHeader } from '../ui';
import styles from './HomeScreen.module.css';
import { isTakeOverQuestion, messageOf, ProjectsBody } from './ProjectList';

const ICON = { size: 16, strokeWidth: 1.5 } as const;

export default function HomeScreen() {
  const [projects, setProjects] = useState<ProjectRegistryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [takeOver, setTakeOver] = useState<{ id: string; question: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');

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
  const sidebar = (
    <>
      <div className={styles['brand']}>
        <img src={mark} alt="" height={24} />
        <span>Kine</span>
      </div>
      <NavRow icon={<House {...ICON} />} selected>
        Home
      </NavRow>
      <SectionHeader>Projects</SectionHeader>
      {list.map((p) => (
        <NavRow key={p.id} icon={<FolderOpen {...ICON} />} onClick={() => void open(p.id)}>
          {p.name}
        </NavRow>
      ))}
    </>
  );

  return (
    <AppFrame
      sidebar={sidebar}
      topBar={<span className={styles['crumb']}>Home</span>}
      statusBar={projects === null ? 'Loading projects' : `${list.length} ${list.length === 1 ? 'project' : 'projects'}`}
    >
      <div className={styles['page']} data-screen="home">
        <div className={styles['head']}>
          <h1 className={styles['title']}>Projects</h1>
          {creating ? null : (
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus {...ICON} />
              New project
            </Button>
          )}
        </div>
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
        <div className={styles['body']}>
          <ProjectsBody
            projects={projects}
            onOpen={(id) => void open(id)}
            onRename={(id, name) => run(() => getKine().command('project.rename', { id, name }))}
            onTrash={(id) => run(() => getKine().command('project.trash', { id }))}
          />
        </div>
      </div>
    </AppFrame>
  );
}
