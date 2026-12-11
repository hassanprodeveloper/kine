import { describe, expect, it } from "vitest";
import { eventSchemas, isVolatileEventType, VOLATILE_EVENT_TYPES } from "./index";

const samples: Record<string, unknown> = {
  "project.updated": { name: "A", paused_reason: null, settings: { timelineFps: 24 } },
  "node.upserted": { type: "script", state: "ready", approval: "none", x: 1, y: 2.5, state_reason: null },
  "node.removed": {},
  "app.updateAvailable": { version: "1.2.0", url: "https://github.com/o/r/releases/tag/v1.2.0", prerelease: false, publishedAt: null },
  "script.version.added": { id: "s1", version: 1, approved_at: null },
  "script.approved": { id: "s1", version: 1, approved_at: 10 },
  "subject.upserted": { kind: "character", name: "Ali", slug: "ali", node_id: "n1" },
  "subject.removed": {},
  "idea.upserted": { node_id: "n1", logline: "L" },
  "lesson.upserted": { status: "retired", regress_count: 2 },
  "look.upserted": { subject_id: "s1", name: "default", locked_sheet_asset_id: null },
  "look.removed": { id: "l1", subjectId: "s1" },
  "stage.updated": { projectId: "p1", stage: "shot", subjectId: "h1", status: "needs_review", previousStatus: null, reason: "invalidated" },
  "notification.raised": { kind: "drafts_ready", title: "Drafts ready", body: "Scene 12: 8 drafts ready for review", target: { projectId: "p1", sceneId: "s1" } },
  "stage.invalidated": { subject: { type: "shot", id: "h1" }, stage: "shot", because: "asset:a1" },
  "identity.updated": { look_id: "l1", status: "pending", external_id: null },
  "scene.upserted": { order_key: "a0", slugline: "INT. ROOM", summary: null },
  "scene.removed": {},
  "sequence.upserted": { ord: 1, status: "approved", act_label: null },
  "sequence.removed": {},
  "editor.updated": { rev: 3, origin: "auto" },
  "transcribe.progress": { runId: "r1", state: "running", doneAssets: 0, totalAssets: 2, pct: 10 },
  "transcribe.model": { modelId: "whisper-small", state: "downloading", receivedBytes: 10, totalBytes: 100 },
  "scene.reordered": { order_key: "a1" },
  "scene.reopened": { projectId: "p1", sceneId: "s1", invalidatedCount: 2 },
  "shot.upserted": { scene_id: "x", duration_sec: 5, chain_prev: false, status: "draft_spec" },
  "shot.removed": {},
  "shot.reordered": { order_key: "a0" },
  "card.upserted": { kind: "shot_video", take_count: 2, selected_take_id: null },
  "take.upserted": { kind: "draft", status: "downloading", usage: { tokens: 3 }, approved_at: null },
  "attempt.updated": {
    state: "failed",
    error: { code: "timeout", message: "m", retryable: true, at: 1 },
    pause_reason: null,
  },
  "asset.updated": { state: "ready", mime: "video/mp4", width: 1920, height: 1080, duration_ms: 5000 },
  "llm.run.updated": { step: "script-extract", status: "done", error: null },
  "llm.status": { backend: "claude-cli", installed: true, version: "2.1.0", compatibility: "outdated", missingFlags: ["--x"], auth: "signed_in", authMethod: "claude.ai", isDefault: true },
  "llm.usageLimits": { backend: "claude-cli", observedAt: 1, windows: [{ id: "session", usedPercent: 1, resetsAt: 2, status: "allowed" }] },
  "connectivity.changed": { device: "offline", targets: { "api.minimax.io": "unreachable" }, paused: 2 },
  "settings.updated": { changes: { defaults: { draft: true } } },
  "provider.status": { provider: "byteplus", state: "paused", reason: "offline" },
  "download.progress": { assetId: "a", bytesDone: 1, bytesTotal: 10 },
  "llm.progress": { runId: "r", phase: "thinking" },
  "export.progress": { exportId: "e", pct: 50 },
  "export.updated": { exportId: "e", state: "done", progress: 100, out_rel_path: "film_all_20261204", error: null },
  "studio.updated": { refineState: "done", refineNote: null, refinedPrompt: "p", deletedAt: null },
};

describe("event catalogue", () => {
  it("has a schema for every slice-1 type", () => {
    expect(Object.keys(eventSchemas).sort()).toEqual(Object.keys(samples).sort());
  });

  it.each(Object.entries(samples))("%s round-trips", (type, sample) => {
    const parsed = eventSchemas[type]!.parse(sample);
    expect(parsed).toEqual(sample);
  });

  it.each(Object.keys(samples))("%s rejects unknown fields (no passthrough, no raw provider data)", (type) => {
    expect(eventSchemas[type]!.safeParse({ ...(samples[type] as object), providerUrl: "https://x" }).success).toBe(false);
  });

  it("rejects values outside the status enums", () => {
    expect(eventSchemas["take.upserted"]!.safeParse({ status: "draft" }).success).toBe(false);
    expect(eventSchemas["shot.upserted"]!.safeParse({ status: "ready" }).success).toBe(false);
    expect(eventSchemas["llm.status"]!.safeParse({ backend: "b", installed: true, authMethod: "x" }).success).toBe(false);
  });

  it("flags exactly the volatile types", () => {
    expect([...VOLATILE_EVENT_TYPES]).toEqual(["download.progress", "llm.progress", "export.progress"]);
    expect(isVolatileEventType("llm.progress")).toBe(true);
    expect(isVolatileEventType("node.upserted")).toBe(false);
  });
});
