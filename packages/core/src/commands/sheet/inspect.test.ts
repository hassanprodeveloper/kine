// sheet.inspect (S19-T05, DL-98 (2)): Claude inspects a ready take; the recorded output comes back, nothing is stored.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { ulid } from "ulid";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from "@kine/schema";
import appDbModule from "../../app/app-db.module";
import catalogModule from "../../catalog.module";
import { createEngine, type Engine } from "../../engine";
import type { HostPorts, Timers, Transport } from "../../host/ports";
import { createFakeBackend } from "../../llm/backends/fake";
import { createStepRunner } from "../../llm/runner";
import { discoverSteps } from "../../llm/steps/registry";
import recorded from "../../llm/steps/__fixtures__/sheet-inspect.json";
import { writeGuide } from "../../film/guide";
import { defineModule } from "../../modules";
import projectModule from "../../project/project.module";
import type { OpenProject, ProjectService } from "../../project/service";

const T1 = "01JZZZZZZZZZZZZZZZZZZZZZZ1";
type Result = Extract<Envelope, { kind: "result" }>;
const migrations = resolve(__dirname, "../../../../../migrations");
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), "kine-inspect-"))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function boot() {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = {
    onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    post: (m) => void sent.push(m as Envelope),
    onReset: () => () => undefined,
  };
  const timers: Timers = {
    setTimeout: () => ({}),
    clearTimeout: () => undefined,
  };
  const host = {
    process: { spawn: () => Promise.reject(new Error("no")) },
    clock: { now: () => 5000 },
    timers,
    transport,
  } as unknown as HostPorts;
  const backend = createFakeBackend({
    script: [{ kind: "ok", output: recorded }],
  });
  let projects!: ProjectService;
  let catalog!: {
    get(id: string): { capabilities: { refs: { images: number } } };
  };
  const probe = defineModule({
    id: "probe",
    dependsOn: ["project", "catalog"],
    init: (c) =>
      void (
        (projects = c.get("projects")),
        (catalog = c.get("catalog") as unknown as typeof catalog)
      ),
  });
  const runnerModule = defineModule({
    id: "llm-runner",
    dependsOn: ["project"],
    init(ctx) {
      const runner = createStepRunner({
        backend: () => backend,
        steps: discoverSteps(),
        clock: ctx.host.clock,
        timers: ctx.host.timers,
      });
      runner.attach(ctx.get("projects"));
      ctx.provide("llmRunner", runner);
    },
  });
  const engine = await createEngine({
    paths: {
      userData: join(dir, "ud"),
      projectsRoot: join(dir, "projects"),
      resources: dir,
      temp: dir,
      migrations,
    },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, probe, runnerModule],
  });
  engines.push(engine);
  const call = async (
    type: string,
    payload: unknown,
    stream: string,
  ): Promise<Result> => {
    const id = ulid();
    listeners.forEach((cb) =>
      cb({
        kind: "command",
        id,
        clientId: LOCAL_DESKTOP_CLIENT_ID,
        stream,
        type,
        payload,
        sentAt: 1,
      }),
    );
    for (let i = 0; i < 500; i++) {
      const r = sent.find(
        (m): m is Result => m.kind === "result" && m.id === id,
      );
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = (
    (await call("project.create", { name: "R" }, "app")) as Extract<
      Result,
      { ok: true }
    >
  ).data as { id: string };
  await call("project.open", { id: created.id }, "app");
  const open: OpenProject = projects.current(created.id)!;
  const stream = `project:${created.id}`;
  const subj = (
    (await call(
      "subject.create",
      { kind: "character", name: "Ali" },
      stream,
    )) as Extract<Result, { ok: true }>
  ).data as { lookId: string; cardId: string };
  const sql = open.db.sqlite;
  writeGuide(
    open,
    "# Film guide\n\n## Visual style\n\nBlack-and-white noir.",
    "user",
    1,
  );
  sql
    .prepare(
      "INSERT INTO asset (id, kind, role, rel_path, state, origin, mime, created_at) VALUES ('a1','image','sheet','sheets/characters/ali/variant-1/sheet_v01.png','ready','generated','image/png',1)",
    )
    .run();
  sql
    .prepare(
      "INSERT INTO take (id, card_id, number, variant_index, kind, model_id, provider, request_json, status, output_asset_id, created_at) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZZ1',?,1,0,'standard','seedream-5.5','byteplus',?, 'ready','a1',1)",
    )
    .run(
      subj.cardId,
      JSON.stringify({
        relPath: "sheets/characters/ali/variant-1/sheet_v01.png",
      }),
    );
  sql
    .prepare(
      "UPDATE card SET current_take_id = '01JZZZZZZZZZZZZZZZZZZZZZZ1', take_count = 1 WHERE id = ?",
    )
    .run(subj.cardId);
  sql
    .prepare(
      "INSERT INTO take (id, card_id, number, variant_index, kind, model_id, provider, request_json, status, created_at) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZZ2',?,2,0,'standard','seedream-5.5','byteplus','{}','waiting',2)",
    )
    .run(subj.cardId);
  return {
    call: (t: string, p: unknown) => call(t, p, stream),
    sent,
    subjectId: (subj as unknown as { subjectId: string }).subjectId,
    sql,
    backend,
    catalog,
    lookId: subj.lookId,
    cardId: subj.cardId,
  };
}

describe("sheet.inspect", () => {
  it("returns the recorded output, attaches the sheet and carries the guide Visual style; stores nothing", async () => {
    const r = await boot();
    const takesBefore = r.sql.prepare("SELECT COUNT(*) AS n FROM take").get();
    const res = await r.call("sheet.inspect", { lookId: r.lookId, takeId: T1 });
    expect(res.ok && res.data).toEqual(recorded);
    const req = r.backend.calls[0]!.req!;
    expect(req.attachments[0]).toMatchObject({
      relPath: "sheets/characters/ali/variant-1/sheet_v01.png",
    });
    expect(req.user).toContain("## Visual style");
    expect(req.user).toContain("Black-and-white noir.");
    expect(r.sql.prepare("SELECT COUNT(*) AS n FROM take").get()).toEqual(
      takesBefore,
    );
  });

  it("refuses a take that is not ready", async () => {
    const r = await boot();
    const res = await r.call("sheet.inspect", {
      lookId: r.lookId,
      takeId: "01JZZZZZZZZZZZZZZZZZZZZZZ2",
    });
    expect(!res.ok && res.error.code).toBe("invalid_request");
    expect(r.backend.calls).toHaveLength(0);
  });
});
