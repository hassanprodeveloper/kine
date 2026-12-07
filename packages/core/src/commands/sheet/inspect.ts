// sheet.inspect (S19-T05, DL-98 (2)): Claude inspects a ready take of a look's sheet and returns issues and suggestions.
// Nothing is stored; the S20 issue table takes inspect issues only when the user revises from them.
import {
  SheetInspectPayloadSchema,
  SheetInspectResultSchema,
  type SubjectKind,
} from "@kine/schema";
import { KineErrorException, kineError } from "../../errors";
import {
  SHEET_INSPECT_STEP_ID,
  type SheetInspectInput,
} from "../../llm/steps/sheet-inspect";
import { defineCommand } from "../define";
import { openUnlockedProject } from "../script/paste";
import { sourceTakeImage } from "./write-prompt";

export const command = defineCommand({
  type: "sheet.inspect",
  payload: SheetInspectPayloadSchema,
  result: SheetInspectResultSchema,
  stream: "project",
  async handle(ctx, payload) {
    const open = openUnlockedProject(ctx);
    if (!ctx.engine.has("llmRunner"))
      throw kineError("internal", "the LLM runner is not available", {
        at: ctx.now,
      });
    const sheet = sourceTakeImage(
      open.db.sqlite,
      payload.lookId,
      payload.takeId,
      ctx.now,
    );
    const row = open.db.sqlite
      .prepare(
        "SELECT s.node_id, s.name, s.kind, l.name AS look_name, l.description FROM look l JOIN subject s ON s.id = l.subject_id WHERE l.id = ? AND s.deleted_at IS NULL",
      )
      .get(payload.lookId) as
      | {
          node_id: string;
          name: string;
          kind: SubjectKind;
          look_name: string;
          description: string;
        }
      | undefined;
    if (row === undefined)
      throw kineError("invalid_request", `unknown look ${payload.lookId}`, {
        at: ctx.now,
      });
    const input: SheetInspectInput = {
      nodeId: row.node_id,
      kind: row.kind,
      subjectName: row.name,
      lookName: row.look_name,
      description: row.description,
      sheet,
    };
    const result = await ctx.engine
      .get("llmRunner")
      .runStep(
        {
          project: open,
          ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
          clientId: ctx.client.id,
        },
        { stepId: SHEET_INSPECT_STEP_ID, nodeId: input.nodeId, input },
      );
    if (!result.ok) throw new KineErrorException(result.error);
    return result.output as ReturnType<typeof SheetInspectResultSchema.parse>;
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
