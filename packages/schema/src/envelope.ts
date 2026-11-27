import * as z from "zod";
import { KineErrorSchema } from "./errors";
import { UlidSchema } from "./ids";

/** `'app'` or `project:<ULID>` (03-api-contract §1). */
export const StreamSchema = z.union([
  z.literal("app"),
  z
    .string()
    .refine(
      (s) => s.startsWith("project:") && UlidSchema.safeParse(s.slice(8)).success,
      { message: "expected project:<ULID>" },
    )
    .transform((s) => s as `project:${string}`),
]);
export type Stream = z.infer<typeof StreamSchema>;

/** 03-api-contract §2; event catalogue lives in events.ts (later task). */
export const EventSchema = z.object({
  seq: z.number(),
  ts: z.number(),
  type: z.string(),
  entityId: z.string(),
  data: z.unknown(),
  causedBy: UlidSchema.optional(),
});
export type Event = z.infer<typeof EventSchema>;

export const CommandEnvelopeSchema = z.object({
  kind: z.literal("command"),
  id: UlidSchema,
  clientId: z.string(),
  stream: StreamSchema,
  type: z.string().min(1),
  payload: z.unknown(),
  sentAt: z.number(),
});

export const QueryEnvelopeSchema = z.object({
  kind: z.literal("query"),
  id: UlidSchema,
  clientId: z.string(),
  stream: StreamSchema,
  type: z.string().min(1),
  payload: z.unknown(),
});

export const SubscribeEnvelopeSchema = z.object({
  kind: z.literal("subscribe"),
  id: UlidSchema,
  stream: StreamSchema,
  afterSeq: z.number().nullable(),
});

export const UnsubscribeEnvelopeSchema = z.object({
  kind: z.literal("unsubscribe"),
  id: UlidSchema,
  stream: StreamSchema,
});

export const ResultEnvelopeSchema = z.discriminatedUnion("ok", [
  z.object({ kind: z.literal("result"), id: UlidSchema, ok: z.literal(true), data: z.unknown() }),
  z.object({ kind: z.literal("result"), id: UlidSchema, ok: z.literal(false), error: KineErrorSchema }),
]);

export const FrameEnvelopeSchema = z.object({
  kind: z.literal("frame"),
  stream: StreamSchema,
  fromSeq: z.number(),
  toSeq: z.number(),
  events: z.array(EventSchema),
});

export const StreamResetEnvelopeSchema = z.object({
  kind: z.literal("stream.reset"),
  stream: StreamSchema,
  reason: z.enum(["compacted", "schema"]),
});

export const EnvelopeSchema = z.discriminatedUnion("kind", [
  CommandEnvelopeSchema,
  QueryEnvelopeSchema,
  SubscribeEnvelopeSchema,
  UnsubscribeEnvelopeSchema,
  ResultEnvelopeSchema,
  FrameEnvelopeSchema,
  StreamResetEnvelopeSchema,
]);
export type Envelope = z.infer<typeof EnvelopeSchema>;
