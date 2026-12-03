// Film guide trigger (DL-97 (4), plan §6.5): after a film is created (its first open) and after `film.updateBrief`,
// queue `film.writeGuide` when the latest guide is still the template. Queued, never awaited by the command; one
// run per guide revision. A failure or an unavailable backend leaves the template ("Guide: basic").
import { FilmBriefSchema, type FilmBrief } from '@kine/schema';
import { FILM_NODE_POS } from '../../domain/layout';
import { ensureNode } from '../../domain/node';
import { FILM_TYPE_PRESETS, VISUAL_STYLE_PRESETS } from '../../film/presets';
import { readGuide } from '../../film/guide';
import { defineModule } from '../../modules';
import type { OpenProject, ProjectService } from '../../project/service';
import type { StepRunner } from '../runner';
import { FILM_WRITE_GUIDE_STEP_ID } from '../steps/film-write-guide';

function parseBrief(json: string): FilmBrief | undefined {
  try {
    const r = FilmBriefSchema.safeParse(JSON.parse(json));
    return r.success ? r.data : undefined;
  } catch {
    return undefined;
  }
}

export interface FilmGuideDeps {
  projects: Pick<ProjectService, 'onOpened'>;
  runner: Pick<StepRunner, 'runStep'>;
  now(): number;
  onError?(err: unknown): void;
}

export interface FilmGuideListener {
  detach(): void;
  /** Resolves when no guide run started by this listener is in flight (tests, shutdown). */
  idle(): Promise<void>;
}

export function attachFilmGuide(deps: FilmGuideDeps): FilmGuideListener {
  const pending = new Set<Promise<void>>();
  /** `projectId:rev` already queued in this session. */
  const queued = new Set<string>();

  async function handle(project: OpenProject): Promise<void> {
    const row = project.db.sqlite.prepare('SELECT name, brief_json AS briefJson FROM project').get() as { name: string; briefJson: string | null } | undefined;
    if (row === undefined || row.briefJson === null) return;
    const brief = parseBrief(row.briefJson);
    if (brief === undefined) return;
    const revs = project.db.sqlite.prepare('SELECT source FROM guide_rev ORDER BY rowid').all() as { source: string }[];
    const last = revs[revs.length - 1];
    if (last === undefined || last.source !== 'template') return; // an `llm` or `user` guide is never overwritten
    const rev = revs.length;
    const key = `${project.id}:${rev}`;
    if (queued.has(key)) return;
    queued.add(key);
    const guide = readGuide(project);
    if (guide === undefined) return;
    // Node-first (04 §2): the run needs a node; the root `film` node is the one the guide state shows on.
    const nodeId = project.tx((tx) => ensureNode(tx, { now: deps.now(), emit: (i) => project.events.emit(i) }, { type: 'film', canvas: 'root', refId: null, idemKey: 'film:root', state: 'ready', ...FILM_NODE_POS }).nodeId);
    await deps.runner.runStep({ project }, {
      stepId: FILM_WRITE_GUIDE_STEP_ID,
      nodeId,
      input: { name: row.name, brief, typeFragment: FILM_TYPE_PRESETS[brief.type].guide, styleFragment: VISUAL_STYLE_PRESETS[brief.style].guide, guide, rev },
    });
  }

  function queue(project: OpenProject): void {
    const p = handle(project).catch((err: unknown) => deps.onError?.(err));
    pending.add(p);
    void p.finally(() => pending.delete(p));
  }

  const offOpened = deps.projects.onOpened((project) => {
    queue(project);
    project.events.on('project.updated', (e) => {
      if ('brief' in e.data) queue(project);
    });
  });

  return {
    detach: offOpened,
    async idle() {
      while (pending.size > 0) await Promise.all([...pending]);
    },
  };
}

let listener: FilmGuideListener | undefined;

export const filmGuideModule = defineModule({
  id: 'film-guide-trigger',
  dependsOn: ['project', 'llm-runner'],
  init(ctx) {
    listener = attachFilmGuide({ projects: ctx.get('projects'), runner: ctx.get('llmRunner'), now: () => ctx.now() });
  },
  stop() {
    listener?.detach();
  },
});

export default filmGuideModule;
