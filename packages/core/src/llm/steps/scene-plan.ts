// `scene.plan` (V6-T02, Q-V6-3): Claude drafts the director's plan for one scene from this scene and its bible only. Instructions inline;
// film scope; no tools. Nothing is stored by the step; `scene.writePlan` stores the result.
import {
  CAMERA_MOVES,
  ScenePlanInputSchema,
  ScenePlanOutputSchema,
  type ScenePlanInput,
  type ScenePlanOutput,
} from "@kine/schema";
import { sceneConstantsBlock } from "../../scene/bible";
import { storedTreatmentSummary } from "../../treatment/summary";
import { defineStep } from "./define";

export const SCENE_PLAN_STEP_ID = "scene.plan";

const INSTRUCTIONS = `You plan the coverage of one scene for a film production tool. The plan lists the shots the scene needs and why.

Read the scene the user sends and return one JSON object that matches the schema:
- plan.intent: what the scene must do for the film, in one or two sentences.
- plan.coverage: one entry per shot, in story order. Each entry has a purpose (what the shot shows or does), a framing (a short label such as "wide", "medium", "close"), a camera and a reason (why the scene needs this shot).
- camera: exactly one lock per shot, either {"kind":"static"} or {"kind":"move","move":<one name from the list>}. Never two moves in one shot.
- plan.signatureShot: pick at most one shot as the signature shot, with its zero-based index in coverage and why it carries the scene; use null when no shot stands out.
- plan.moveVariety: one short note on how the camera moves differ across the scene. Vary moves only where the scene calls for it; static is a valid choice.

Follow the shot rules when the user lists some. Use the scene bible's facts as they are. Write only what the scene text supports and do not invent events, characters or objects.`;

export const step = defineStep<ScenePlanInput, ScenePlanOutput>({
  id: SCENE_PLAN_STEP_ID,
  scope: "film",
  input: ScenePlanInputSchema,
  output: ScenePlanOutputSchema,
  instructions: INSTRUCTIONS,
  buildContext: (input, env) => {
    const treatment = storedTreatmentSummary(env.projectRoot);
    return {
      user: [
        treatment === undefined ? null : `Treatment:\n${treatment}`,
        input.slugline === null ? null : `Slugline: ${input.slugline}`,
        input.summary === null ? null : `Summary: ${input.summary}`,
        input.text === null ? null : `Scene text:\n${input.text}`,
        input.bible === null ? null : sceneConstantsBlock(input.bible),
        input.shotRules.length === 0
          ? null
          : `Shot rules:\n${input.shotRules.map((r) => `- ${r}`).join("\n")}`,
        `Camera moves: ${CAMERA_MOVES.join(", ")}`,
      ]
        .filter((l): l is string => l !== null)
        .join("\n\n"),
    };
  },
  effort: "high",
  maxTurns: 3,
});
