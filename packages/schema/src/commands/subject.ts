import * as z from "zod";
import { ALL_DESIGN_KEYS, type DesignKey } from "../design-card";
import { IDENTITY_STATUSES, SUBJECT_FIELD_KEYS, VariantKindSchema } from "../entities";
import { UlidSchema } from "../ids";
import { SUBJECT_KINDS } from "../llm/script-extract";
import { PanelCropsSchema } from "../panel-crops";
import { defineCommandSchemas } from "./map";

// Subject and look commands (03 §3 `subject`; Q-2-26, Q-2-64). User edits write `source: 'user'` (Q-2-10: `missing` is
// computed by the engine from the value, never sent).
const NameSchema = z.string().trim().min(1);

/** Field edits by key: a string sets the value, `null` (or blank text) clears it. Only the keys present change. */
export const SubjectFieldInputSchema = z.strictObject(
  Object.fromEntries([...SUBJECT_FIELD_KEYS, ...ALL_DESIGN_KEYS].map((k) => [k, z.string().nullable().optional()])) as Record<
    (typeof SUBJECT_FIELD_KEYS)[number] | DesignKey,
    z.ZodOptional<z.ZodNullable<z.ZodString>>
  >,
);

export const SubjectCreatePayloadSchema = z.strictObject({
  kind: z.enum(SUBJECT_KINDS),
  name: NameSchema,
  fields: SubjectFieldInputSchema.optional(),
});
export const SubjectCreateResultSchema = z.strictObject({ subjectId: UlidSchema, nodeId: UlidSchema, lookId: UlidSchema, cardId: UlidSchema });

export const SubjectUpdatePayloadSchema = z.strictObject({
  subjectId: UlidSchema,
  name: NameSchema.optional(),
  fields: SubjectFieldInputSchema.optional(),
});
export const SubjectUpdateResultSchema = z.strictObject({ subjectId: UlidSchema });

/** Soft delete; `locked` while any `shot_look` row references the subject (Q-2-13). */
export const SubjectDeletePayloadSchema = z.strictObject({ subjectId: UlidSchema });
export const SubjectDeleteResultSchema = z.strictObject({ subjectId: UlidSchema });

export const LookCreatePayloadSchema = z.strictObject({
  subjectId: UlidSchema,
  name: NameSchema,
  description: z.string().optional(),
  variantKind: VariantKindSchema.nullable().optional(),
});
export const LookCreateResultSchema = z.strictObject({ lookId: UlidSchema, cardId: UlidSchema });

/** Only the fields present change. `derived: true` = the edit created a new look (`lookId` is the new one, Q-2-26). */
export const LookUpdatePayloadSchema = z.strictObject({
  lookId: UlidSchema,
  name: NameSchema.optional(),
  description: z.string().optional(),
  panelCrops: PanelCropsSchema.optional(),
  /** `null` clears the label. */
  variantKind: VariantKindSchema.nullable().optional(),
});
export const LookUpdateResultSchema = z.strictObject({ lookId: UlidSchema, derived: z.boolean() });

/** DL-80: remove a non-default look nothing uses; its sheet card is soft-deleted and its files stay on disk. */
export const LookDeletePayloadSchema = z.strictObject({ lookId: UlidSchema });
export const LookDeleteResultSchema = z.strictObject({ lookId: UlidSchema });

/** Q-2-26: lock a ready sheet take (also selects it), or unlock a look no shot uses. */
export const LookLockPayloadSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("lock"), lookId: UlidSchema, takeId: UlidSchema, registerIdentity: z.boolean().optional(), confirm: z.boolean().optional() }),
  z.strictObject({ action: z.literal("unlock"), lookId: UlidSchema }),
]);
export const LookLockResultSchema = z.strictObject({ lookId: UlidSchema, locked: z.boolean(), affectedShotIds: z.array(UlidSchema).optional() });

/** V14-T03: set the panel crops of a locked look's sheet; boxes are fractions of the sheet, so they stay inside the image. */
export const LookSetCropsPayloadSchema = z.strictObject({ lookId: UlidSchema, crops: PanelCropsSchema });
export const LookSetCropsResultSchema = z.strictObject({ lookId: UlidSchema });

/**
 * V14-T04 (PLAN 5.01, Q-V14-3): a character look's voice reference, from a file path or from recorded or picked bytes (base64, any
 * container ffmpeg reads). The engine converts it to WAV and refuses clips outside 2-15 s.
 */
export const LookSetVoiceRefPayloadSchema = z.union([
  z.strictObject({ lookId: UlidSchema, path: z.string().min(1) }),
  z.strictObject({ lookId: UlidSchema, recordingBase64: z.string().min(1).max(40_000_000) }),
]);
export const LookSetVoiceRefResultSchema = z.strictObject({ lookId: UlidSchema, assetId: UlidSchema, durationSec: z.number() });

export const LookRegisterIdentityPayloadSchema = z.strictObject({ lookId: UlidSchema });
export const LookRegisterIdentityResultSchema = z.strictObject({
  lookId: UlidSchema,
  identityId: UlidSchema,
  status: z.enum(IDENTITY_STATUSES),
});

/** Q-2-64 (03 §3): derived look with a fresh Seedream sheet. */
export const LookRerenderPayloadSchema = z.strictObject({ lookId: UlidSchema });
export const LookRerenderResultSchema = z.strictObject({ lookId: UlidSchema, cardId: UlidSchema, takeIds: z.array(UlidSchema) });

declare module "./map" {
  interface CommandMap {
    "subject.create": { payload: z.input<typeof SubjectCreatePayloadSchema>; result: z.output<typeof SubjectCreateResultSchema> };
    "subject.update": { payload: z.input<typeof SubjectUpdatePayloadSchema>; result: z.output<typeof SubjectUpdateResultSchema> };
    "subject.delete": { payload: z.input<typeof SubjectDeletePayloadSchema>; result: z.output<typeof SubjectDeleteResultSchema> };
    "look.create": { payload: z.input<typeof LookCreatePayloadSchema>; result: z.output<typeof LookCreateResultSchema> };
    "look.update": { payload: z.input<typeof LookUpdatePayloadSchema>; result: z.output<typeof LookUpdateResultSchema> };
    "look.delete": { payload: z.input<typeof LookDeletePayloadSchema>; result: z.output<typeof LookDeleteResultSchema> };
    "look.lock": { payload: z.input<typeof LookLockPayloadSchema>; result: z.output<typeof LookLockResultSchema> };
    "look.setCrops": { payload: z.input<typeof LookSetCropsPayloadSchema>; result: z.output<typeof LookSetCropsResultSchema> };
    "look.setVoiceRef": { payload: z.input<typeof LookSetVoiceRefPayloadSchema>; result: z.output<typeof LookSetVoiceRefResultSchema> };
    "look.registerIdentity": {
      payload: z.input<typeof LookRegisterIdentityPayloadSchema>;
      result: z.output<typeof LookRegisterIdentityResultSchema>;
    };
    "look.rerender": { payload: z.input<typeof LookRerenderPayloadSchema>; result: z.output<typeof LookRerenderResultSchema> };
  }
}

defineCommandSchemas({
  "subject.create": { payload: SubjectCreatePayloadSchema, result: SubjectCreateResultSchema },
  "subject.update": { payload: SubjectUpdatePayloadSchema, result: SubjectUpdateResultSchema },
  "subject.delete": { payload: SubjectDeletePayloadSchema, result: SubjectDeleteResultSchema },
  "look.create": { payload: LookCreatePayloadSchema, result: LookCreateResultSchema },
  "look.update": { payload: LookUpdatePayloadSchema, result: LookUpdateResultSchema },
  "look.delete": { payload: LookDeletePayloadSchema, result: LookDeleteResultSchema },
  "look.lock": { payload: LookLockPayloadSchema, result: LookLockResultSchema },
  "look.setCrops": { payload: LookSetCropsPayloadSchema, result: LookSetCropsResultSchema },
  "look.setVoiceRef": { payload: LookSetVoiceRefPayloadSchema, result: LookSetVoiceRefResultSchema },
  "look.registerIdentity": { payload: LookRegisterIdentityPayloadSchema, result: LookRegisterIdentityResultSchema },
  "look.rerender": { payload: LookRerenderPayloadSchema, result: LookRerenderResultSchema },
});
