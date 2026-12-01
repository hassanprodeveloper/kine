import { CatalogModelsResultSchema } from "@kine/schema";
import * as z from "zod";
import { resolveOptionSpecs } from "../catalog/option-specs";
import { defineQuery } from "./define";

export const query = defineQuery({
  type: "catalog.models",
  payload: z.object({}),
  result: CatalogModelsResultSchema,
  stream: "app",
  handle: (ctx) => {
    const catalog = ctx.engine.get("catalog");
    const models = catalog.models();
    return {
      models,
      optionSpecs: Object.fromEntries(
        models.map((m) => [m.id, resolveOptionSpecs(m)]),
      ),
      availability: catalog.availability(
        ctx.engine.get("credentials").list(),
        ctx.engine.get("settings").get("models.disabled"),
      ),
    };
  },
});
