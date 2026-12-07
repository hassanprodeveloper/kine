// Triage of pending skills (18 §6 "Relevance (triage)"): each new or changed skill is judged once, in batches of at
// most 40, on the source owner's backend with the source's cheap model. The model sets `relevant` and a reason only.
import type { AppDb } from '../../app/db';
import type { LlmBackend, LlmBackendId } from '../../llm/backend';
import type { AppStepResult } from '../../llm/app-step';
import { TRIAGE_BATCH, TRIAGE_DESCRIPTION_MAX, type SkillsTriageInput, type SkillsTriageOutput } from '../../llm/steps/skills-triage';
import type { SkillSource } from '../sources/types.js';
import { counts, type Counts } from './index.js';
import { KINE_PURPOSE } from './purpose.js';

export interface TriageDeps {
  db: Pick<AppDb, 'sqlite'>;
  sources: () => SkillSource[];
  registry: { get(id: LlmBackendId): LlmBackend };
  /** Runs the `skills.triage` step (`runAppStep` bound to the step and the working folder). */
  runAppStep: (input: SkillsTriageInput, opts: { backend: LlmBackend; model: string }) => Promise<AppStepResult<SkillsTriageOutput>>;
  now: () => number;
  /** One call per applied batch (`skill.index.updated {scanning: false, counts}`). */
  emit: (counts: Counts) => void;
}

interface PendingRow {
  id: string;
  source: string;
  name: string;
  description: string;
  sha256: string;
}

export interface Triager {
  /** Starts a triage, or joins the one running. Never rejects. */
  run(): Promise<void>;
  /** Resolves when no triage is running. */
  whenIdle(): Promise<void>;
}

export function createTriager(deps: TriageDeps): Triager {
  let inflight: Promise<void> | null = null;

  async function batch(source: SkillSource, backend: LlmBackend, rows: PendingRow[]): Promise<void> {
    const input: SkillsTriageInput = {
      purpose: KINE_PURPOSE,
      skills: rows.map((r) => ({ id: r.id, name: r.name, description: r.description.slice(0, TRIAGE_DESCRIPTION_MAX) })),
    };
    const r = await deps.runAppStep(input, { backend, model: source.triageModel });
    if (!r.ok) return;
    const byId = new Map(rows.map((x) => [x.id, x]));
    const at = new Date(deps.now()).toISOString();
    const q = deps.db.sqlite;
    const update = q.prepare(
      `UPDATE skill_index SET relevance = ?, reason = ?, triaged_sha = ?, triaged_at = ? WHERE id = ? AND sha256 = ?`,
    );
    q.transaction(() => {
      for (const res of r.output.results) {
        const row = byId.get(res.id);
        if (row === undefined) continue;
        update.run(res.relevant ? 'relevant' : 'hidden', res.reason, row.sha256, at, row.id, row.sha256);
      }
    })();
    deps.emit(counts(deps.db));
  }

  async function pass(): Promise<void> {
    const rows = deps.db.sqlite
      .prepare('SELECT id, source, name, description, sha256 FROM skill_index WHERE triaged_sha IS NULL OR triaged_sha <> sha256 ORDER BY name, id')
      .all() as PendingRow[];
    for (const source of deps.sources()) {
      const mine = rows.filter((r) => r.source === source.id);
      if (mine.length === 0) continue;
      let backend: LlmBackend;
      try {
        backend = deps.registry.get(source.owner);
        if ((await backend.detect()).status === 'not_installed') continue;
      } catch {
        continue; // missing backend: the rows stay pending
      }
      for (let i = 0; i < mine.length; i += TRIAGE_BATCH) {
        try {
          await batch(source, backend, mine.slice(i, i + TRIAGE_BATCH));
        } catch {
          // a failed batch leaves its rows pending; the next one still runs
        }
      }
    }
  }

  return {
    run() {
      if (inflight === null) {
        const p = pass().finally(() => {
          if (inflight === p) inflight = null;
        });
        inflight = p;
      }
      return inflight;
    },
    whenIdle: () => inflight ?? Promise.resolve(),
  };
}

/** One triage over the pending rows (card signature); joins nothing. Use `createTriager` to share the in-flight run. */
export const triagePending = (deps: TriageDeps): Promise<void> => createTriager(deps).run();
