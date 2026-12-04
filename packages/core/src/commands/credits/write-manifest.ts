// credits.writeManifest (V11-T03, 03 §3 `credits`, 10 §7): writes deliverable/manifest.json and CREDITS.md from the ledger. No event.
import { CreditsWriteManifestPayloadSchema, CreditsWriteManifestResultSchema } from '@kine/schema';
import { buildDeliverableManifest, writeDeliverableManifest } from '../../export/credits';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'credits.writeManifest',
  payload: CreditsWriteManifestPayloadSchema,
  result: CreditsWriteManifestResultSchema,
  stream: 'project',
  handle(ctx) {
    const open = openUnlockedProject(ctx);
    const manifest = open.tx((tx) => buildDeliverableManifest(tx.sqlite, (tx.sqlite.prepare('SELECT name FROM project').get() as { name: string }).name, ctx.now));
    writeDeliverableManifest(open.root, manifest);
    return { relPath: 'deliverable/manifest.json' as const, entries: manifest.entries.length, flags: manifest.flags };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
