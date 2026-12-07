// Quote contract (V2-T06, ST-06; 03 §"Operation metadata and readiness"): `<op>.quote` before any spend, never invented.
import * as z from "zod";
import { UlidSchema } from "./ids";
import { defineQuerySchemas } from "./queries/map";

export const QuoteConfidenceSchema = z.enum(["exact", "estimate", "unknown"]);
export const QuoteLineSchema = z.strictObject({
  amount: z.number().nullable(),
  unit: z.string(),
  confidence: QuoteConfidenceSchema,
});
/** `amount` is null exactly when `confidence` is `unknown`. */
export const QuoteSchema = QuoteLineSchema.extend({ items: z.array(QuoteLineSchema.extend({ label: z.string() })) });
export type Quote = z.infer<typeof QuoteSchema>;

export const DEMO_CREDITS_UNIT = "demo credits";
export const PRICE_UNKNOWN_LABEL = "price unknown";

/** The UI string for a quote: "price unknown" when unsourced, else amount and unit ("~" marks an estimate). */
export function quoteLabel(q: Pick<Quote, "amount" | "unit" | "confidence">): string {
  if (q.confidence === "unknown" || q.amount === null) return PRICE_UNKNOWN_LABEL;
  return `${q.confidence === "estimate" ? "~" : ""}${q.amount} ${q.unit}`;
}

export const CardQuotePayloadSchema = z.strictObject({ cardId: UlidSchema, variants: z.number().int().min(1).optional(), draft: z.boolean().optional() });
export const ShotsQuotePayloadSchema = z.strictObject({ shotsNodeId: UlidSchema });
export const SheetQuotePayloadSchema = z.strictObject({ lookId: UlidSchema, modelId: z.string().min(1).optional(), draft: z.boolean().optional() });

declare module "./queries/map" {
  interface QueryMap {
    "card.quote": { payload: z.input<typeof CardQuotePayloadSchema>; result: z.output<typeof QuoteSchema> };
    "shots.quote": { payload: z.input<typeof ShotsQuotePayloadSchema>; result: z.output<typeof QuoteSchema> };
    "sheet.quote": { payload: z.input<typeof SheetQuotePayloadSchema>; result: z.output<typeof QuoteSchema> };
  }
}

defineQuerySchemas({
  "card.quote": { payload: CardQuotePayloadSchema, result: QuoteSchema },
  "shots.quote": { payload: ShotsQuotePayloadSchema, result: QuoteSchema },
  "sheet.quote": { payload: SheetQuotePayloadSchema, result: QuoteSchema },
});
