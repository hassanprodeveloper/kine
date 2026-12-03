// Film tabs (V14-T14, Q19): one engine project is open at a time (Q-V14-10); a tab switch is project.close + project.open.
import type { StoreApi } from 'zustand/vanilla';
import type { KineClient } from '@kine/schema/client';
import { closeProject, kineStore, openProject } from './index';
import type { KineState } from './types';

type Client = Pick<KineClient, 'command' | 'query'>;

/** Makes `id` the open film: closes the current one in the engine, opens `id`. */
export async function switchTab(client: Client, id: string, store: StoreApi<KineState> = kineStore): Promise<void> {
  const cur = store.getState().ui.projectId;
  if (cur === id) return;
  if (cur !== null) await client.command('project.close', { id: cur });
  await client.command('project.open', { id });
  openProject(id, store);
}

/** Closes a tab; closing the open one moves to its left neighbour, or Home when there is none. */
export async function closeTab(client: Client, id: string, store: StoreApi<KineState> = kineStore): Promise<void> {
  const { openTabs, projectId } = store.getState().ui;
  const rest = openTabs.filter((t) => t !== id);
  const left = rest[openTabs.indexOf(id) - 1];
  const setTabs = (): void => store.setState((s) => ({ ui: { ...s.ui, openTabs: rest } }));
  if (projectId !== id) return setTabs();
  await client.command('project.close', { id });
  setTabs();
  if (left === undefined) return closeProject(store);
  try {
    await client.command('project.open', { id: left });
    openProject(left, store);
  } catch {
    closeProject(store);
  }
}

/** On start: drops tabs whose film was trashed or is gone. */
export async function pruneTabs(client: Client, store: StoreApi<KineState> = kineStore): Promise<void> {
  const { projects } = await client.query('projects.list', {});
  const live = new Set(projects.map((p) => p.id));
  store.setState((s) => (s.ui.openTabs.every((t) => live.has(t)) ? s : { ui: { ...s.ui, openTabs: s.ui.openTabs.filter((t) => live.has(t)) } }));
}
