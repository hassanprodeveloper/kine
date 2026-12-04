// Credits sidecar (V16-T06, 10 §7): one line per ledger entry (V12-T06) with its source and licence. Fills no licence text.
import type { CreditsLedger } from '@kine/schema';

export function writeCreditsText(title: string, ledger: CreditsLedger): string {
  const lines = [`${title}: credits`, ''];
  for (const e of ledger.entries) {
    const parts = [`${e.kind}: ${e.name}`, `source: ${e.source ?? 'not recorded'}`, `licence: ${e.licence ?? 'not recorded'}`];
    if (e.note !== null) parts.push(`note: ${e.note}`);
    lines.push(`- ${parts.join(' | ')}`);
  }
  if (ledger.entries.length === 0) lines.push('No entries.');
  return `${lines.join('\n')}\n`;
}
