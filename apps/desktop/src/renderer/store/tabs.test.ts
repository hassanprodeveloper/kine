import { describe, expect, it } from 'vitest';
import { createKineStore, openProject } from './index';
import { closeTab, pruneTabs, switchTab } from './tabs';

const fake = (projects: string[] = []) => {
  const calls: string[] = [];
  const client = {
    command: async (n: string, p: { id: string }) => void calls.push(`${n}:${p.id}`),
    query: async () => ({ projects: projects.map((id) => ({ id })) }),
  };
  return { calls, client: client as never };
};

describe('film tabs (Q19)', () => {
  it('opening a second film keeps the first tab', () => {
    const s = createKineStore();
    openProject('a', s);
    openProject('b', s);
    expect(s.getState().ui.openTabs).toEqual(['a', 'b']);
  });
  it('switching closes the open film then opens the other', async () => {
    const s = createKineStore();
    const { calls, client } = fake();
    openProject('a', s);
    openProject('b', s);
    await switchTab(client, 'a', s);
    expect(calls).toEqual(['project.close:b', 'project.open:a']);
    expect(s.getState().ui).toMatchObject({ projectId: 'a', openTabs: ['a', 'b'] });
  });
  it('closing the active tab moves to the left neighbour, or Home', async () => {
    const s = createKineStore();
    const { client } = fake();
    openProject('a', s);
    openProject('b', s);
    await closeTab(client, 'b', s);
    expect(s.getState().ui).toMatchObject({ projectId: 'a', openTabs: ['a'] });
    await closeTab(client, 'a', s);
    expect(s.getState().ui).toMatchObject({ screen: 'home', projectId: null, openTabs: [] });
  });
  it('closing a background tab leaves the open film alone', async () => {
    const s = createKineStore();
    const { calls, client } = fake();
    openProject('a', s);
    openProject('b', s);
    await closeTab(client, 'a', s);
    expect(calls).toEqual([]);
    expect(s.getState().ui).toMatchObject({ projectId: 'b', openTabs: ['b'] });
  });
  it('drops a trashed or missing film on start', async () => {
    const s = createKineStore();
    s.setState((x) => ({ ui: { ...x.ui, openTabs: ['a', 'gone'] } }));
    await pruneTabs(fake(['a']).client, s);
    expect(s.getState().ui.openTabs).toEqual(['a']);
  });
});
