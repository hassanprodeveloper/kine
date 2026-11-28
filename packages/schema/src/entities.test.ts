import { describe, expect, it } from "vitest";
import {
  AssetRowSchema,
  AttemptRowSchema,
  CardRowSchema,
  jsonColumn,
  NodeRowSchema,
  PROJECT_ROW_SCHEMAS,
  ProjectRowSchema,
  SceneRowSchema,
  ShotRowSchema,
  TakeRowSchema,
} from "./entities";
import * as z from "zod";

const node = {
  id: "n1",
  type: "script",
  canvas: "root",
  ref_id: null,
  idem_key: "script",
  state: "ready",
  state_reason_json: null,
  approval: "none",
  x: 0,
  y: 0,
  created_at: 1,
  updated_at: 1,
};

describe("jsonColumn", () => {
  const col = jsonColumn(z.strictObject({ a: z.number() }));
  it("returns the parsed value", () => expect(col.parse('{"a":1}')).toEqual({ a: 1 }));
  it("rejects invalid JSON", () => expect(col.safeParse("{nope").success).toBe(false));
  it("rejects a value that fails the schema", () => expect(col.safeParse('{"a":"x"}').success).toBe(false));
});

describe("row schemas", () => {
  it("covers exactly the Q-1-17 tables", () => {
    expect(Object.keys(PROJECT_ROW_SCHEMAS)).toEqual([
      "project", "node", "script_version", "scene", "shot", "card", "take", "attempt", "job", "asset",
      "llm_run", "event", "command_log", "film_context_rev", "lesson", "kv",
    ]);
  });

  it("project: validates settings/style JSON on read", () => {
    const row = {
      id: "p", name: "n", slug: "n", schema_version: 1, settings_json: '{"timelineFps":24}', style_json: "{}",
      script_locked_version_id: null, paused_reason: null, created_at: 1, updated_at: 1,
    };
    expect(ProjectRowSchema.parse(row).settings_json).toEqual({ timelineFps: 24 });
    expect(ProjectRowSchema.safeParse({ ...row, settings_json: '{"timelineFps":60}' }).success).toBe(false);
    expect(ProjectRowSchema.safeParse({ ...row, style_json: "not json" }).success).toBe(false);
  });

  it("node: enum values, nullable state reason parsed", () => {
    expect(NodeRowSchema.parse(node).state_reason_json).toBeNull();
    const reason = '{"code":"interrupted","message":"Interrupted: x","retryable":true}';
    expect(NodeRowSchema.parse({ ...node, state_reason_json: reason }).state_reason_json?.retryable).toBe(true);
    expect(NodeRowSchema.safeParse({ ...node, state: "done" }).success).toBe(false);
    expect(NodeRowSchema.safeParse({ ...node, state_reason_json: '{"code":1}' }).success).toBe(false);
  });

  it("scene: autopilot_json and style_override_json validated", () => {
    const scene = {
      id: "s", order_key: "a0", folder_name: "S001_x", slugline: null, summary: null, location_subject_id: null,
      est_duration_sec: null, style_override_json: null, approved_at: null, shots_node_id: null, autopilot_json: null,
    };
    expect(SceneRowSchema.parse(scene).autopilot_json).toBeNull();
    const ok = '{"stage":"split","status":"running","updatedAt":5}';
    expect(SceneRowSchema.parse({ ...scene, autopilot_json: ok }).autopilot_json?.stage).toBe("split");
    expect(SceneRowSchema.safeParse({ ...scene, autopilot_json: '{"stage":"x"}' }).success).toBe(false);
  });

  it("shot: chain_prev 0/1 becomes boolean; status enum", () => {
    const shot = {
      id: "h", scene_id: "s", order_key: "a0", folder_name: "SH01", duration_sec: 5, model_id: null,
      settings_json: "{}", spec_json: "{}", prompt_override: null, chain_prev: 1, stale_chain_at: null,
      status: "draft_spec", approved_at: null,
    };
    expect(ShotRowSchema.parse(shot).chain_prev).toBe(true);
    expect(ShotRowSchema.safeParse({ ...shot, status: "nope" }).success).toBe(false);
  });

  it("card kinds", () => {
    const card = { id: "c", node_id: "n", kind: "shot_video", look_id: null, shot_id: "h", selected_take_id: null, current_take_id: null, take_count: 0, deleted_at: null };
    expect(CardRowSchema.parse(card).kind).toBe("shot_video");
    expect(CardRowSchema.safeParse({ ...card, kind: "other" }).success).toBe(false);
  });

  it("take: model_id and provider nullable (imported take, Q-1-17); request_json validated", () => {
    const take = {
      id: "t", card_id: "c", number: 1, variant_index: 0, kind: "draft", parent_take_id: null, model_id: null,
      provider: null, request_json: "{}", status: "ready", output_asset_id: null, review_json: null,
      reject_reason: null, approved_at: null, usage_json: null, created_at: 1, finished_at: null, deleted_at: null,
    };
    expect(TakeRowSchema.parse(take).model_id).toBeNull();
    expect(TakeRowSchema.safeParse({ ...take, request_json: "[]" }).success).toBe(false);
  });

  it("attempt: pause_reason list includes disk_full and blocked_chain; auto_retry_count <= 3", () => {
    const attempt = {
      id: "a", take_id: "t", number: 1, trigger: "user", state: "paused", pause_reason: "disk_full",
      request_json: null, error_json: null, auto_retry_count: 0, next_retry_at: null, created_at: 1,
      submitted_at: null, finished_at: null,
    };
    expect(AttemptRowSchema.parse(attempt).pause_reason).toBe("disk_full");
    expect(AttemptRowSchema.parse({ ...attempt, pause_reason: "blocked_chain" }).pause_reason).toBe("blocked_chain");
    expect(AttemptRowSchema.safeParse({ ...attempt, auto_retry_count: 4 }).success).toBe(false);
    const err = '{"code":"timeout","message":"m","retryable":true,"at":1,"providerCode":"X"}';
    expect(AttemptRowSchema.parse({ ...attempt, error_json: err }).error_json?.providerCode).toBe("X");
  });

  it("asset: role list includes keyframe, voice_ref, import, export", () => {
    const asset = {
      id: "x", kind: "image", role: "keyframe", rel_path: "a.png", state: "ready", origin: "generated",
      parent_asset_id: null, mime: null, codec: null, container: null, width: null, height: null,
      duration_ms: null, fps: null, size_bytes: null, sha256: null, bytes_done: null, created_at: 1,
    };
    for (const role of ["keyframe", "voice_ref", "import", "export"]) {
      expect(AssetRowSchema.parse({ ...asset, role }).role).toBe(role);
    }
    expect(AssetRowSchema.safeParse({ ...asset, role: "gif" }).success).toBe(false);
  });
});

import { commandSchemas } from "./commands/map";
import { querySchemas } from "./queries/map";
import { projectSnapshotSchema, snapshotSectionSchemas } from "./snapshot";
import "./commands";
import "./queries";

describe("project contracts", () => {
  it("registers the project commands and queries", () => {
    for (const t of ["project.create", "project.open", "project.close", "project.rename", "project.trash"]) {
      expect(commandSchemas[t], t).toBeDefined();
    }
    expect(querySchemas["projects.list"]).toBeDefined();
    expect(querySchemas["project.snapshot"]).toBeDefined();
  });
  it("registers the nodes and scenes snapshot sections", () => {
    expect(Object.keys(snapshotSectionSchemas).sort()).toEqual(["nodes", "scenes"]);
  });
  it("project.snapshot result = base + sections, strict", () => {
    const project = {
      id: "p", name: "n", slug: "n", schema_version: 1, settings: {}, style: {},
      script_locked_version_id: null, paused_reason: null, created_at: 1, updated_at: 1,
    };
    const ok = { project, lastSeq: 0, nodes: [], scenes: [] };
    expect(projectSnapshotSchema().safeParse(ok).success).toBe(true);
    expect(projectSnapshotSchema().safeParse({ ...ok, nodes: undefined }).success).toBe(false);
    expect(projectSnapshotSchema().safeParse({ ...ok, extra: 1 }).success).toBe(false);
    expect(querySchemas["project.snapshot"]!.result.safeParse(ok).success).toBe(true);
  });
  it("project.create trims the name and rejects an empty one", () => {
    const p = commandSchemas["project.create"]!.payload;
    expect(p.safeParse({ name: "  Film  " }).data).toEqual({ name: "Film" });
    expect(p.safeParse({ name: "   " }).success).toBe(false);
  });
});
