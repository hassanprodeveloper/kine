import * as z from "zod";
import { AutopilotSchema } from "../entities";
import { defineSnapshotSections } from "./map";

/** A scene as `scene.upserted` patches build it (02 §3 scene; `*_json` carried parsed). */
export const SceneSnapshotSchema = z.strictObject({
  id: z.string(),
  order_key: z.string(),
  folder_name: z.string(),
  slugline: z.string().nullable(),
  summary: z.string().nullable(),
  location_subject_id: z.string().nullable(),
  est_duration_sec: z.number().nullable(),
  style_override: z.record(z.string(), z.unknown()).nullable(),
  approved_at: z.number().nullable(),
  shots_node_id: z.string().nullable(),
  autopilot: AutopilotSchema.nullable(),
});
export type SceneSnapshot = z.output<typeof SceneSnapshotSchema>;

declare module "./map" {
  interface ProjectSnapshotSections {
    /** Every scene, ordered by `order_key`. */
    scenes: SceneSnapshot[];
  }
}
defineSnapshotSections({ scenes: z.array(SceneSnapshotSchema) });
