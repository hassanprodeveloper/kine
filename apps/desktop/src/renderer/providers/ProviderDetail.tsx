// Provider detail panel (providers-list.html `k-inspector`): key, Models with a switch each, Usage. Copy exactly as drawn.
// PV2 model switch, PV3 Remove key (the dialog is RemoveKeyDialog), PV5 spend only when reported, PV6 offline is a pause.
import { useState } from 'react';
import { relativeTime } from '../home/studio/useStudio';
import { Icon } from '../shell/icons';
import { Button, Switch, TextField } from '../ui/kit';
import { STATE_WORD, type ProviderRowData } from './ProviderList';
import { ProviderSettingsSection, type ProviderSettingsPatch } from './ProviderSettingsSection';

export interface DetailModel {
  id: string;
  name: string;
  kind: 'Video' | 'Image';
  on: boolean;
}

export interface ProviderDetailProps {
  row: ProviderRowData & { testedAt?: number | null };
  models: readonly DetailModel[];
  /** The last test did not run because the device is offline (PV6). */
  offline?: boolean;
  /** `test` while Test key runs, `replace` while a pasted key is tested. */
  busy?: 'test' | 'replace' | null;
  /** The provider-named failure of the last Replace. */
  error?: string | null;
  now?: number;
  onTest?(): void;
  /** The pasted key, sent once; the field is emptied before the call. */
  onReplace?(value: string): void;
  onRemove?(): void;
  onToggleModel?(id: string, on: boolean): void;
  /** V14-T09: a family's concurrency or account tier changed. */
  onUpdateSettings?(family: string, patch: ProviderSettingsPatch): void;
}

const note = { whiteSpace: 'normal', fontSize: 12, lineHeight: '16px' } as const; // kine-allow: ref providers-list.html (12px help line has no type class)

function Prop({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="k-prop">
      <span className="k-prop__label">{label}</span>
      <span className="k-prop__value">{children}</span>
    </div>
  );
}

/** "Just now" under a minute, else the History card format (U38). */
export function lastTested(testedAt: number | null | undefined, now: number): string {
  return testedAt == null ? 'Not tested yet' : relativeTime(testedAt, now);
}

/** "1 generation", "<n> generations". */
export const generations = (n: number): string => `${n} generation${n === 1 ? '' : 's'}`;

/** "$42.10". */
export const money = (n: number): string => `$${n.toFixed(2)}`;

export function ProviderDetail({ row, models, offline = false, busy = null, error = null, now, onTest, onReplace, onRemove, onToggleModel, onUpdateSettings }: ProviderDetailProps) {
  const [replacing, setReplacing] = useState(false);
  const [draft, setDraft] = useState('');
  const state = offline ? 'paused' : row.state;
  const badge = {
    connected: ['k-badge k-badge--success', 'check', 'Key works'],
    paused: ['k-badge k-badge--warning', 'pause', STATE_WORD.paused],
    rejected: ['k-badge k-badge--danger', 'alert', STATE_WORD.rejected],
    not_connected: ['k-badge', 'key', STATE_WORD.not_connected],
  }[state] as [string, 'check' | 'pause' | 'alert' | 'key', string];
  const send = (): void => {
    const v = draft.trim();
    if (v === '') return;
    setDraft('');
    setReplacing(false);
    onReplace?.(v);
  };
  return (
    <aside className="k-inspector" style={{ flex: 'none' }} data-provider-detail={row.id}>
      <div className="k-inspector__head">
        <span style={{ color: 'var(--text-secondary)' }}>
          <Icon name="key" size={17} />
        </span>
        <span className="k-inspector__title">{row.name}</span>
        <span className={badge[0]}>
          <Icon name={badge[1]} size={12} strokeWidth={2} />
          {badge[2]}
        </span>
      </div>
      <div className="k-section">
        <div className="k-overline">Key</div>
        <Prop label="Key">
          <span className="k-code">{`••••••••${row.last4 ?? ''}`}</span>
        </Prop>
        <Prop label="Last tested">{lastTested(row.testedAt, now ?? Date.now())}</Prop>
        <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
          <Button variant="secondary" size="sm" isDisabled={busy !== null} onPress={() => onTest?.()}>
            <Icon name="refresh" size={16} />
            <span>{busy === 'test' ? 'Testing' : 'Test key'}</span>
          </Button>
          <Button variant="secondary" size="sm" onPress={() => setReplacing((v) => !v)}>
            Replace
          </Button>
          <Button variant="danger" size="sm" onPress={() => onRemove?.()}>
            Remove key
          </Button>
        </div>
        {replacing || busy === 'replace' || error != null ? (
          <div style={{ display: 'flex', gap: 'var(--space-2)', alignItems: 'flex-start' }}>
            <TextField
              label={`${row.name} key`}
              type="password"
              autoComplete="off"
              spellCheck="false"
              placeholder={`Paste your ${row.name} key`}
              value={draft}
              isInvalid={error != null}
              {...(error != null ? { errorMessage: error } : {})}
              onChange={setDraft}
              onKeyDown={(e) => {
                // DUX13: Enter runs Test key, never during IME composition (A-U2-T04-1).
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                if (busy === null) send();
              }}
              style={{ flex: 1 }}
            />
            {/* Aligned with the input row: the label's line plus its margin (kit Label). */}
            <div style={{ flexShrink: 0, marginTop: 'calc(var(--space-5) + var(--space-2))' }}>
              <Button variant="secondary" size="sm" isDisabled={busy !== null || draft.trim() === ''} onPress={send}>
                {busy === 'replace' ? 'Testing' : 'Test key'}
              </Button>
            </div>
          </div>
        ) : null}
        {offline ? <div className="k-node__sub" style={note}>{"You're offline. Test the key when you're back online."}</div> : null}
      </div>
      <div className="k-section">
        <div className="k-overline">Models</div>
        {models.map((m) => (
          <div className="k-model" key={m.id} data-testid="model-row">
            <span className="k-model__name">{m.name}</span>
            <span className="k-badge">{m.kind}</span>
            <Switch aria-label={`Use ${m.name}`} isSelected={m.on} onChange={(on) => onToggleModel?.(m.id, on)}>
              {null}
            </Switch>
          </div>
        ))}
        <div className="k-node__sub" style={note}>Turned-off models are hidden from the model menus.</div>
      </div>
      <ProviderSettingsSection rows={row.settings ?? []} onUpdate={onUpdateSettings} />
      <div className="k-section">
        <div className="k-overline">Usage</div>
        <Prop label="Running now">{generations(row.running)}</Prop>
        {row.spend === null ? null : <Prop label="This month">{money(row.spend)}</Prop>}
        <div className="k-node__sub" style={note}>Spend is shown only when the provider reports it.</div>
      </div>
    </aside>
  );
}
