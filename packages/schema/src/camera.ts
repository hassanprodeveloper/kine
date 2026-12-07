import * as z from "zod";

// Camera lock (V6-T03, spec 02 §scene): a planned shot holds exactly one lock, static or one named move.
export const CAMERA_MOVES = [
  "pan_left", "pan_right", "tilt_up", "tilt_down", "dolly_in", "dolly_out", "truck_left", "truck_right",
  "pedestal_up", "pedestal_down", "crane_up", "crane_down", "zoom_in", "zoom_out", "orbit", "tracking", "handheld",
] as const;

export const CameraMoveSchema = z.enum(CAMERA_MOVES);
export type CameraMove = z.infer<typeof CameraMoveSchema>;

export const CameraLockSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("static") }),
  z.strictObject({ kind: z.literal("move"), move: CameraMoveSchema }),
]);
export type CameraLock = z.infer<typeof CameraLockSchema>;

/** English labels as data: another language replaces this record. */
export const CAMERA_MOVE_LABELS: Record<CameraMove, string> = {
  pan_left: "Pan left", pan_right: "Pan right", tilt_up: "Tilt up", tilt_down: "Tilt down",
  dolly_in: "Dolly in", dolly_out: "Dolly out", truck_left: "Truck left", truck_right: "Truck right",
  pedestal_up: "Pedestal up", pedestal_down: "Pedestal down", crane_up: "Crane up", crane_down: "Crane down",
  zoom_in: "Zoom in", zoom_out: "Zoom out", orbit: "Orbit", tracking: "Tracking", handheld: "Handheld",
};
export const CAMERA_STATIC_LABEL = "Static camera";

export function cameraLockLabel(lock: CameraLock): string {
  return lock.kind === "static" ? CAMERA_STATIC_LABEL : CAMERA_MOVE_LABELS[lock.move];
}
