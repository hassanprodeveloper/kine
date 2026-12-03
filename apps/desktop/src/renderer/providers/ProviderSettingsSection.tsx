// Provider settings (V14-T09, PL-22, DL-08): per model family, concurrency up to the documented maximum and the account tier.
// Not drawn in the handoff: built from the detail panel's k-section / k-prop / k-input pattern (A-V14-T09-1).
import { useState } from 'react';

export interface FamilySettingsRow {
  family: string;
  concurrency: number | null;
  accountTier: string | null;
  enabled: boolean;
  concurrencyDefault: number;
  /** null = account-dependent: the user sets it. */
  concurrencyMax: number | null;
}

export interface ProviderSettingsPatch {
  concurrency?: number;
  accountTier?: string | null;
}

const note = { whiteSpace: 'normal', fontSize: 12, lineHeight: '16px' } as const; // kine-allow: ref providers-list.html (12px help line has no type class)

/** The help under the concurrency field: "Up to 10 at once." or "Depends on your account." */
export const concurrencyHelp = (r: Pick<FamilySettingsRow, 'concurrencyMax' | 'concurrencyDefault'>): string =>
  r.concurrencyMax === null ? `Depends on your account. Starts at ${r.concurrencyDefault}.` : `Up to ${r.concurrencyMax} at once. Starts at ${r.concurrencyDefault}.`;

/** The `provider.updateSettings` fields a concurrency edit sends: none when invalid (not an integer ≥ 1, above the maximum) or unchanged. */
export function concurrencyPatch(row: FamilySettingsRow, text: string): ProviderSettingsPatch | null {
  const n = Number(text);
  const bad = text.trim() === '' || !Number.isInteger(n) || n < 1 || (row.concurrencyMax !== null && n > row.concurrencyMax);
  return bad || n === (row.concurrency ?? row.concurrencyDefault) ? null : { concurrency: n };
}

/** The account-tier edit: empty text clears it. */
export function tierPatch(row: FamilySettingsRow, text: string): ProviderSettingsPatch | null {
  const t = text.trim();
  return t === (row.accountTier ?? '') ? null : { accountTier: t === '' ? null : t };
}

function FamilyRow({ row, onUpdate }: { row: FamilySettingsRow; onUpdate?(family: string, patch: ProviderSettingsPatch): void }) {
  const [conc, setConc] = useState(String(row.concurrency ?? row.concurrencyDefault));
  const [tier, setTier] = useState(row.accountTier ?? '');
  const n = Number(conc);
  const bad = !Number.isInteger(n) || n < 1 || (row.concurrencyMax !== null && n > row.concurrencyMax);
  const commitConc = (): void => {
    const p = concurrencyPatch(row, conc);
    if (p !== null) onUpdate?.(row.family, p);
  };
  const commitTier = (): void => {
    const p = tierPatch(row, tier);
    if (p !== null) onUpdate?.(row.family, p);
  };
  return (
    <div data-family-settings={row.family}>
      <div className={bad ? 'k-field k-field--error' : 'k-field'}>
        <label className="k-field__label" htmlFor={`conc-${row.family}`}>{`${row.family} at once`}</label>
        <div className="k-input">
          <input id={`conc-${row.family}`} type="number" min={1} max={row.concurrencyMax ?? undefined} value={conc} onChange={(e) => setConc(e.target.value)} onBlur={commitConc} onKeyDown={(e) => e.key === 'Enter' && commitConc()} />
        </div>
        <div className="k-field__help">{concurrencyHelp(row)}</div>
      </div>
      <div className="k-field">
        <label className="k-field__label" htmlFor={`tier-${row.family}`}>{`${row.family} account tier`}</label>
        <div className="k-input">
          <input id={`tier-${row.family}`} type="text" autoComplete="off" value={tier} onChange={(e) => setTier(e.target.value)} onBlur={commitTier} onKeyDown={(e) => e.key === 'Enter' && commitTier()} />
        </div>
      </div>
    </div>
  );
}

export function ProviderSettingsSection({ rows, onUpdate }: { rows: readonly FamilySettingsRow[]; onUpdate?(family: string, patch: ProviderSettingsPatch): void }) {
  if (rows.length === 0) return null;
  return (
    <div className="k-section" data-provider-settings>
      <div className="k-overline">Limits</div>
      {rows.map((r) => (
        <FamilyRow key={r.family} row={r} onUpdate={onUpdate} />
      ))}
      <div className="k-node__sub" style={note}>Lower the number if your account is rate limited.</div>
    </div>
  );
}
