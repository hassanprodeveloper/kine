import * as z from "zod";
import { UlidSchema } from "../ids";
import { PromptSwitchesSchema, VideoTypeSchema } from "../preferences";
import { BrainSettingsSchema } from "../brain";
import { FilmBriefSchema } from "../film-brief";
import { defineCommandSchemas } from "./map";

// Project lifecycle commands (03 §3 `project`). create/open/close are implemented by task 1.17;
// rename/trash have their schemas here and their handlers in 1.18 (Q-1-50). All run on the app stream:
// they act on the registry, before a project stream exists.
export const ProjectCreatePayloadSchema = z.strictObject({
  name: z.string().trim().min(1),
  /** DL-97 (2): without a brief the film is created as before (no brief, no guide). */
  brief: FilmBriefSchema.optional(),
  /** DL-93 level 2: saved to `settings_json.defaultVideoModel`. */
  defaultVideoModel: z.string().min(1).optional(),
  /** DL-111 (3): common-field answers; unanswered fields are written with their default and source `default`. */
  preferences: z.record(z.string(), z.unknown()).optional(),
  /** DL-111 (1): the video type; default `custom`. */
  videoType: VideoTypeSchema.optional(),
  /** DL-134: the film's brain; without it the film keeps the default (`brain_json` '{}'). */
  brain: BrainSettingsSchema.optional(),
});
export const ProjectCreateResultSchema = z.strictObject({
  id: UlidSchema,
  name: z.string(),
  slug: z.string(),
  absPath: z.string(),
  /** e.g. the slug was shortened because the projects root is deep (10 §2). */
  warnings: z.array(z.string()),
});

export const ProjectOpenPayloadSchema = z.strictObject({
  id: UlidSchema,
  /** Confirms "Open anyway?" for a lock left by another host (10 §9). */
  takeOver: z.boolean().optional(),
});
export const ProjectOpenResultSchema = z.strictObject({
  id: UlidSchema,
  /** True when the project was written by a newer Kine (02 §7): show the "Update Kine" banner. */
  readOnly: z.boolean(),
});

export const ProjectClosePayloadSchema = z.strictObject({ id: UlidSchema });
export const ProjectCloseResultSchema = z.strictObject({ id: UlidSchema });

/** `project.rename` changes `name` only; the folder and slug never change (10 §1, Task 1.18). */
export const ProjectRenamePayloadSchema = z.strictObject({ id: UlidSchema, name: z.string().trim().min(1) });
export const ProjectRenameResultSchema = z.strictObject({ id: UlidSchema, name: z.string() });

export const ProjectTrashPayloadSchema = z.strictObject({ id: UlidSchema });
export const ProjectTrashResultSchema = z.strictObject({ id: UlidSchema });

/** `project.setPreferences` (DL-111 (3)): given fields are stored with source `user`; `custom` replaces the list. */
export const ProjectSetPreferencesPayloadSchema = z.strictObject({
  fields: z.record(z.string(), z.unknown()).optional(),
  custom: z.array(z.strictObject({ key: z.string().min(1), label: z.string(), value: z.unknown() })).optional(),
  profileOverrides: z.record(z.string(), z.unknown()).optional(),
});
export const ProjectSetPreferencesResultSchema = z.strictObject({});

/** `project.resume {projectId}` (V13-T13): restarts the open film's waiting and paused attempts in script order; a still-paused provider keeps its attempts. */
export const ProjectResumePayloadSchema = z.strictObject({ projectId: UlidSchema });
export const ProjectResumeResultSchema = z.strictObject({ resumed: z.number().int().nonnegative() });
/** `project.setVideoType` (DL-111): re-defaults default-sourced fields, marks director-plan stages `needs_review`. */
export const ProjectSetVideoTypePayloadSchema = z.strictObject({ videoType: VideoTypeSchema });
export const ProjectSetVideoTypeResultSchema = z.strictObject({ invalidatedCount: z.number().int().nonnegative() });

/** `project.setBenchmark` (DL-111 (6)): what to learn from references and what not to take; both empty clears it. */
export const ProjectSetBenchmarkPayloadSchema = z.strictObject({ learn: z.string().trim().max(2000), avoid: z.string().trim().max(2000) });
export const ProjectSetBenchmarkResultSchema = z.strictObject({});

/** `project.setDraftDefault` (DL-115): the project default for "Draft first" (`settings_json.draftDefault`). */
export const ProjectSetDraftDefaultPayloadSchema = z.strictObject({ draftFirst: z.boolean() });
export const ProjectSetDraftDefaultResultSchema = z.strictObject({});

/** `project.setPromptSwitches` (V10-T06): ownership sentences and constants block on/off (`settings_json.promptSwitches`); an omitted key keeps its value. */
export const ProjectSetPromptSwitchesPayloadSchema = z.strictObject({ ownershipSentences: z.boolean().optional(), constantsBlock: z.boolean().optional() });
export const ProjectSetPromptSwitchesResultSchema = z.strictObject({ promptSwitches: PromptSwitchesSchema });

/** `project.setCarryContinuity` (DL-119): the continuity-block switch (`settings_json.carryContinuity`, absent = on). */
export const ProjectSetCarryContinuityPayloadSchema = z.strictObject({ on: z.boolean() });
export const ProjectSetCarryContinuityResultSchema = z.strictObject({});

/**
 * `project.exportFolder` (DL-101 (4)): copies the whole film folder (no `tmp/`, no lock file) into `destination`
 * (from `export.chooseDestination`); without one the engine asks the folder picker itself. `path` is null when the pick is cancelled.
 */
export const ProjectExportFolderPayloadSchema = z.strictObject({ projectId: UlidSchema, destination: z.string().min(1).optional() });
export const ProjectExportFolderResultSchema = z.strictObject({ path: z.string().nullable() });

/** `project.import` (DL-96): asks for a film folder, validates it, registers it; `projectId` is null when the pick is cancelled. */
export const ProjectImportPayloadSchema = z.strictObject({});
export const ProjectImportResultSchema = z.strictObject({ projectId: UlidSchema.nullable() });
/** `project.locate` (DL-96): asks for the folder a moved film now lives in; `ok` is false when the pick is cancelled. */
export const ProjectLocatePayloadSchema = z.strictObject({ projectId: UlidSchema });
export const ProjectLocateResultSchema = z.strictObject({ ok: z.boolean() });

declare module "./map" {
  interface CommandMap {
    "project.create": {
      payload: z.input<typeof ProjectCreatePayloadSchema>;
      result: z.output<typeof ProjectCreateResultSchema>;
    };
    "project.setPreferences": {
      payload: z.input<typeof ProjectSetPreferencesPayloadSchema>;
      result: z.output<typeof ProjectSetPreferencesResultSchema>;
    };
    "project.setBenchmark": {
      payload: z.input<typeof ProjectSetBenchmarkPayloadSchema>;
      result: z.output<typeof ProjectSetBenchmarkResultSchema>;
    };
    "project.setDraftDefault": {
      payload: z.input<typeof ProjectSetDraftDefaultPayloadSchema>;
      result: z.output<typeof ProjectSetDraftDefaultResultSchema>;
    };
    "project.setPromptSwitches": {
      payload: z.input<typeof ProjectSetPromptSwitchesPayloadSchema>;
      result: z.output<typeof ProjectSetPromptSwitchesResultSchema>;
    };
    "project.setCarryContinuity": {
      payload: z.input<typeof ProjectSetCarryContinuityPayloadSchema>;
      result: z.output<typeof ProjectSetCarryContinuityResultSchema>;
    };
    "project.resume": {
      payload: z.input<typeof ProjectResumePayloadSchema>;
      result: z.output<typeof ProjectResumeResultSchema>;
    };
    "project.exportFolder": {
      payload: z.input<typeof ProjectExportFolderPayloadSchema>;
      result: z.output<typeof ProjectExportFolderResultSchema>;
    };
    "project.import": {
      payload: z.input<typeof ProjectImportPayloadSchema>;
      result: z.output<typeof ProjectImportResultSchema>;
    };
    "project.locate": {
      payload: z.input<typeof ProjectLocatePayloadSchema>;
      result: z.output<typeof ProjectLocateResultSchema>;
    };
    "project.setVideoType": {
      payload: z.input<typeof ProjectSetVideoTypePayloadSchema>;
      result: z.output<typeof ProjectSetVideoTypeResultSchema>;
    };
    "project.open": {
      payload: z.input<typeof ProjectOpenPayloadSchema>;
      result: z.output<typeof ProjectOpenResultSchema>;
    };
    "project.close": {
      payload: z.input<typeof ProjectClosePayloadSchema>;
      result: z.output<typeof ProjectCloseResultSchema>;
    };
    "project.rename": {
      payload: z.input<typeof ProjectRenamePayloadSchema>;
      result: z.output<typeof ProjectRenameResultSchema>;
    };
    "project.trash": {
      payload: z.input<typeof ProjectTrashPayloadSchema>;
      result: z.output<typeof ProjectTrashResultSchema>;
    };
  }
}

defineCommandSchemas({
  "project.create": { payload: ProjectCreatePayloadSchema, result: ProjectCreateResultSchema },
  "project.setPreferences": { payload: ProjectSetPreferencesPayloadSchema, result: ProjectSetPreferencesResultSchema },
  "project.setBenchmark": { payload: ProjectSetBenchmarkPayloadSchema, result: ProjectSetBenchmarkResultSchema },
  "project.setPromptSwitches": { payload: ProjectSetPromptSwitchesPayloadSchema, result: ProjectSetPromptSwitchesResultSchema },
  "project.setDraftDefault": { payload: ProjectSetDraftDefaultPayloadSchema, result: ProjectSetDraftDefaultResultSchema },
  "project.setCarryContinuity": { payload: ProjectSetCarryContinuityPayloadSchema, result: ProjectSetCarryContinuityResultSchema },
  "project.resume": { payload: ProjectResumePayloadSchema, result: ProjectResumeResultSchema },
  "project.exportFolder": { payload: ProjectExportFolderPayloadSchema, result: ProjectExportFolderResultSchema },
  "project.import": { payload: ProjectImportPayloadSchema, result: ProjectImportResultSchema },
  "project.locate": { payload: ProjectLocatePayloadSchema, result: ProjectLocateResultSchema },
  "project.setVideoType": { payload: ProjectSetVideoTypePayloadSchema, result: ProjectSetVideoTypeResultSchema },
  "project.open": { payload: ProjectOpenPayloadSchema, result: ProjectOpenResultSchema },
  "project.close": { payload: ProjectClosePayloadSchema, result: ProjectCloseResultSchema },
  "project.rename": { payload: ProjectRenamePayloadSchema, result: ProjectRenameResultSchema },
  "project.trash": { payload: ProjectTrashPayloadSchema, result: ProjectTrashResultSchema },
});
