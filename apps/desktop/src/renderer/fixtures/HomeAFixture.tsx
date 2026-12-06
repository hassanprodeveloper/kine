// Shared Home A fixture: the Home-tab shell around HomeA, with the state a backend would own held locally (D2).
// `&models=video` drops the image models: H1 "No model" test input.
import { useState, type CSSProperties } from 'react';
import { modelForType, moveRefs, setTag } from '../home/studio/logic';
import { HomeA } from '../home/studio/HomeA';
import type { GenItem, HistoryFilter, MediaType } from '../home/studio/types';
import { AppShell } from '../shell/AppShell';
import { Sidebar } from '../shell/Sidebar';
import { HOME_A_MODELS, HOME_A_REFS, POSTER_SHADE } from './home-a-data';
import { REF_PROJECTS, REF_STATUS, REF_TABS } from './shell-data';

export interface HomeAFixtureProps {
  history: readonly GenItem[];
  prompt: string;
  /** Size of the whole history when only part of it is loaded (count text for the unfiltered view). */
  total?: number;
}

export function HomeAFixture({ history: initialHistory, prompt: initialPrompt, total }: HomeAFixtureProps) {
  const params = new URLSearchParams(window.location.search);
  const models = params.get('models') === 'video' ? HOME_A_MODELS.filter((m) => m.type === 'video') : HOME_A_MODELS;
  const [active, setActive] = useState('home');
  const [tabs, setTabs] = useState(REF_TABS);
  const [type, setType] = useState<MediaType>('video');
  const [modelId, setModelId] = useState<string | null>('seedance-2.5');
  const [refs, setRefs] = useState(HOME_A_REFS);
  const [prompt, setPrompt] = useState(initialPrompt);
  const [history, setHistory] = useState(initialHistory);
  const [filter, setFilter] = useState<HistoryFilter>({ type: 'all', favorites: false });
  const [manageProviders, setManageProviders] = useState(0);
  const [refine, setRefine] = useState(false);

  return (
    <div data-manage-providers={manageProviders} style={{ display: 'contents', '--poster-shade': POSTER_SHADE } as CSSProperties}>
      <AppShell
        titleBar={{
          cellWidth: 280,
          tabs,
          activeId: active,
          onSelect: setActive,
          onClose: (id) => {
            setTabs((t) => t.filter((x) => x.id !== id));
            if (id === active) setActive('home');
          },
        }}
        left={<Sidebar active="home" projects={REF_PROJECTS} onOpenProject={setActive} onNewProject={() => undefined} onImportProject={() => undefined} />}
        status={REF_STATUS}
      >
        <HomeA
          composer={{
            type,
            onType: (t) => {
              setType(t);
              setModelId((id) => modelForType(models, id, t));
            },
            models,
            modelId,
            onModel: setModelId,
            onManageProviders: () => setManageProviders((n) => n + 1),
            refs,
            onRemoveRef: (id) => setRefs((r) => r.filter((x) => x.id !== id)),
            onTagRef: (id, tag) => setRefs((r) => setTag(r, id, tag)),
            onReorderRefs: (keys, target, position) => setRefs((r) => [...moveRefs(r, keys, target, position)]),
            prompt,
            onPrompt: setPrompt,
            refine,
            onRefine: () => setRefine((r) => !r),
            // H7: a card appears at once at the top; prompt and references stay.
            onSend: () => {
              const m = models.find((x) => x.id === modelId);
              setHistory((h) => [{ id: `sent-${h.length}`, state: refine ? 'refining' : 'submitting', type, prompt, meta: m?.name ?? '', time: 'Just now' }, ...h]);
            },
          }}
          history={history}
          filter={filter}
          onFilter={setFilter}
          countOf={(f, filtered) => (total !== undefined && f.type === 'all' && !f.favorites ? total : filtered.length)}
          onToggleFavorite={(id) => setHistory((h) => h.map((g) => (g.id === id ? { ...g, favorite: g.favorite !== true } : g)))}
          onNewProject={() => undefined}
        />
      </AppShell>
    </div>
  );
}
