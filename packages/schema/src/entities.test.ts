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
  SequenceRowSchema,
  SubjectRowSchema,
  LookRowSchema,
  IdentityRowSchema,
  SceneSubjectRowSchema,
  ShotLookRowSchema,
  DialogueLineRowSchema,
  SubjectFieldsSchema,
  IDENTITY_STATUSES,
  ShotRowSchema,
  TakeRowSchema,
  StudioSubmissionRowSchema,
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
  it("covers exactly the Q-1-17 tables plus the six slice-2 tables (R-P1, Q-2-39)", () => {
    expect(Object.keys(PROJECT_ROW_SCHEMAS)).toEqual([
      "project", "node", "script_version", "sequence", "scene", "shot", "card", "take", "studio_submission", "attempt", "job", "asset",
      "llm_run", "event", "command_log", "film_context_rev", "lesson", "kv",
      "subject", "look", "identity", "scene_subject", "shot_look", "dialogue_line", "guide_rev", "issue", "stage_record", "export_job", "idea", "credit_entry",
    ]);
  });

  it("project: validates settings/style JSON on read", () => {
    const row = {
      id: "p", name: "n", slug: "n", schema_version: 1, settings_json: '{"timelineFps":24}', style_json: "{}",
      script_locked_version_id: null, script_current_version_id: null, brief_json: null, paused_reason: null, created_at: 1, updated_at: 1,
      video_type: "custom", preferences_json: "{}", benchmark_json: null, style_policy_json: "{}", style_lock_json: null, brain_json: "{}",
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

  it("sequence: row parses, status limited to draft|approved; scene row requires sequence_id", () => {
    const row = { id: "implicit_sequence", project_id: "p", ord: 0, title: "T", act_label: null, summary: "", status: "draft" };
    expect(SequenceRowSchema.parse(row).status).toBe("draft");
    expect(SequenceRowSchema.safeParse({ ...row, status: "x" }).success).toBe(false);
    expect(SequenceRowSchema.safeParse({ ...row, extra: 1 }).success).toBe(false);
  });
  it("scene: autopilot_json and style_override_json validated", () => {
    const scene = {
      id: "s", order_key: "a0", sequence_id: "implicit_sequence", folder_name: "S001_x", slugline: null, summary: null, location_subject_id: null,
      est_duration_sec: null, style_override_json: null, approved_at: null, shots_node_id: null, autopilot_json: null, script_version_id: null, text: null, bible_json: null, plan_json: null, sound_json: null,
    };
    expect(SceneRowSchema.safeParse({ ...scene, sequence_id: undefined }).success).toBe(false);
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
      reject_reason: null, approved_at: null, usage_json: null, created_at: 1, finished_at: null, deleted_at: null, favorite: 0, end_state_json: null,
    };
    expect(TakeRowSchema.parse(take).model_id).toBeNull();
    expect(TakeRowSchema.safeParse({ ...take, request_json: "[]" }).success).toBe(false);
  });

  it("studio_submission: JSON columns parse, refine_state and modality are enums (16 §4)", () => {
    const row = {
      id: "s", card_id: "c", modality: "image", model_id: "m", user_prompt: "p", refine: 1, refine_state: "done",
      refine_note: null, refined_prompt: "r", llm_run_id: null, options_json: "{}",
      attachments_json: '[{"assetId":"a","kind":"image","role":"ref"}]', created_at: 1, deleted_at: null,
    };
    expect(StudioSubmissionRowSchema.parse(row).attachments_json[0]?.assetId).toBe("a");
    expect(StudioSubmissionRowSchema.safeParse({ ...row, refine_state: "enhanced" }).success).toBe(false);
    expect(StudioSubmissionRowSchema.safeParse({ ...row, modality: "audio" }).success).toBe(false);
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
    expect(Object.keys(snapshotSectionSchemas).sort()).toEqual(["attempts", "cards", "ideas", "identities", "lessons", "looks", "nodes", "sceneSubjects", "scenes", "sequences", "shotLooks", "shots", "shotsCards", "subjects", "takes"]);
  });
  it("project.snapshot result = base + sections, strict", () => {
    const project = {
      id: "p", name: "n", slug: "n", schema_version: 1, settings: {}, style: {},
      script_locked_version_id: null, brief: null, paused_reason: null, created_at: 1, updated_at: 1,
      video_type: "custom", preferences: { fields: {}, custom: [], profileOverrides: {} }, benchmark: null, style_policy: { inAssetImages: true, inVideoPrompts: true }, style_lock: null,
    };
    const ok = { project, lastSeq: 0, nodes: [], scenes: [], sequences: [], subjects: [], looks: [], identities: [], ideas: [], lessons: [], cards: [], takes: [], attempts: [], shots: [], shotsCards: {}, shotLooks: [], sceneSubjects: [] };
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

describe("slice-2 row schemas (02 §3)", () => {
  const field = { value: "Ali", source: "script", missing: false };
  const subject = {
    id: "s1", kind: "character", name: "Ali", slug: "ali", fields_json: JSON.stringify({ role: field }), node_id: "n1", deleted_at: null,
  };
  const look = {
    id: "l1", subject_id: "s1", name: "default", slug: "default", description: "", locked_sheet_asset_id: null, locked_at: null,
    voice_ref_asset_id: null, derived_from_look_id: null, panel_crops_json: null, references_json: null, variant_kind: null,
  };
  const identity = {
    id: "i1", look_id: "l1", provider: "byteplus", kind: "byteplus_asset", external_id: null, external_group_id: null,
    status: "pending", source_asset_id: "a1", error_json: null, created_at: 1, updated_at: 1,
  };

  it("subject: fields_json is {value, source, missing} per field", () => {
    expect(SubjectRowSchema.parse(subject).fields_json["role"]).toEqual(field);
    expect(SubjectRowSchema.parse({ ...subject, deleted_at: 5 }).deleted_at).toBe(5);
    expect(SubjectRowSchema.safeParse({ ...subject, kind: "vehicle" }).success).toBe(false);
    expect(SubjectRowSchema.safeParse({ ...subject, fields_json: '{"role":{"value":1,"source":"script","missing":false}}' }).success).toBe(false);
    expect(SubjectRowSchema.safeParse({ ...subject, fields_json: '{"role":{"value":null,"source":"model","missing":true}}' }).success).toBe(false);
    expect(SubjectFieldsSchema.safeParse({ role: { value: null, source: "script", missing: true } }).success).toBe(true);
  });

  it("look: panel_crops_json nullable and validated", () => {
    expect(LookRowSchema.parse(look).panel_crops_json).toBeNull();
    const crops = { front: { x: 0, y: 0, w: 0.33, h: 1 }, back: { x: 0.33, y: 0, w: 0.33, h: 1 }, headshot: { x: 0.66, y: 0, w: 0.34, h: 1 } };
    expect(LookRowSchema.parse({ ...look, panel_crops_json: JSON.stringify(crops) }).panel_crops_json).toEqual(crops);
    expect(LookRowSchema.safeParse({ ...look, panel_crops_json: '{"front":1}' }).success).toBe(false);
    expect(Object.keys(LookRowSchema.shape)).toContain("voice_ref_asset_id");
  });

  it("identity: enums and error_json", () => {
    expect(IDENTITY_STATUSES).toEqual(["pending", "processing", "active", "failed"]);
    expect(IdentityRowSchema.parse(identity).status).toBe("pending");
    expect(IdentityRowSchema.safeParse({ ...identity, provider: "runway" }).success).toBe(false);
    expect(IdentityRowSchema.safeParse({ ...identity, kind: "kling_asset" }).success).toBe(false);
    expect(IdentityRowSchema.safeParse({ ...identity, status: "done" }).success).toBe(false);
    const err = '{"code":"timeout","message":"m","retryable":true,"at":1}';
    expect(IdentityRowSchema.parse({ ...identity, error_json: err }).error_json?.code).toBe("timeout");
  });

  it("scene_subject, shot_look, dialogue_line", () => {
    expect(SceneSubjectRowSchema.parse({ scene_id: "a", subject_id: "b", look_id: null })).toEqual({ scene_id: "a", subject_id: "b", look_id: null });
    expect(ShotLookRowSchema.parse({ shot_id: "a", subject_id: "b", look_id: "c" })).toEqual({ shot_id: "a", subject_id: "b", look_id: "c" });
    const line = { id: "d", scene_id: "a", shot_id: null, speaker_subject_id: "b", order_key: "a0", text: "Hi", parenthetical: null };
    expect(DialogueLineRowSchema.parse(line)).toEqual(line);
    expect(DialogueLineRowSchema.safeParse({ ...line, speaker_subject_id: null }).success).toBe(false);
  });
});
