// Providers page list (providers-list.html, providers-skills-spec.html "Provider row states"): one `k-setup` row per provider.
// Every state is a word plus an icon, never color alone (PV1). Copy exactly as drawn.
import { Icon } from '../shell/icons';
import { Mono } from '../onboarding/SetupRow';
import { Button, GridList, GridListItem } from '../ui/kit';
import styles from './Providers.module.css';

/** One `provider.list` row (S6-T04 `ProviderListRowSchema`), the fields the page reads. */
export interface ProviderRowData {
  id: string;
  name: string;
  modelSummary: string;
  state: 'connected' | 'paused' | 'rejected' | 'not_connected';
  reason: 'quota_exhausted' | 'auth_invalid' | null;
  last4: string | null;
  testedAt?: number | null;
  waitingJobs: number;
  running: number;
  spend: number | null;
  /** V14-T09: per model family limits; absent in older fixtures. */
  settings?: readonly import('./ProviderSettingsSection').FamilySettingsRow[];
}

/** The word of a state (PV1: Connected, Paused, Rejected, Not connected). */
export const STATE_WORD: Record<ProviderRowData['state'], string> = {
  connected: 'Connected',
  paused: 'Paused',
  rejected: 'Rejected',
  not_connected: 'Not connected',
};

const jobs = (n: number): string => `${n} ${n === 1 ? 'job is' : 'jobs are'} waiting.`;

/** The sub line: the models and key end (Connected), the reason and waiting jobs (Paused), the next step (Rejected), "No key". */
export function providerSub(r: ProviderRowData, offline = false) {
  if (offline && r.state !== 'not_connected') return "You're offline. Test the key when you're back online.";
  if (r.state === 'connected')
    return (
      <>
        {r.modelSummary} · key ends in <Mono>{r.last4 ?? ''}</Mono>
      </>
    );
  if (r.state === 'paused') return r.reason === 'quota_exhausted' ? `Out of credits. ${jobs(r.waitingJobs)}` : `Paused. ${jobs(r.waitingJobs)}`;
  if (r.state === 'rejected') return `Key rejected by ${r.name}. Paste it again.`;
  return 'No key';
}

export interface ProviderRowProps {
  row: ProviderRowData;
  /** Offline is a pause, never an error (PV7): a keyed row shows Paused and the offline line. */
  offline?: boolean;
  onResume?(id: string): void;
  onAddKey?(id: string): void;
}

/** One kit GridList item (A-U4-T02-1); it needs a GridList parent. Selection comes from the list. */
export function ProviderRow({ row, offline = false, onResume, onAddKey }: ProviderRowProps) {
  const keyed = row.state !== 'not_connected';
  const state = offline && keyed ? 'paused' : row.state;
  const cls = ['k-setup', styles.item, state === 'rejected' ? 'k-setup--bad' : ''].filter(Boolean).join(' ');
  const status = { connected: 'k-setup__status k-setup__status--ok', paused: 'k-setup__status k-setup__status--warn', rejected: 'k-setup__status k-setup__status--bad', not_connected: 'k-setup__status' }[state];
  const glyph = { connected: 'check', paused: 'pause', rejected: 'alert', not_connected: 'key' }[state] as 'check' | 'pause' | 'alert' | 'key';
  return (
    <GridListItem id={row.id} textValue={row.name} aria-label={`${row.name}: ${STATE_WORD[state]}`} className={cls} data-provider-row={row.id} data-row-state={state}>
      <div className="k-setup__row">
        <span className={status} data-testid="provider-status">
          <Icon name={glyph} size={15} strokeWidth={2} />
        </span>
        <div className="k-setup__main">
          <div className="k-setup__title">{row.name}</div>
          <div className={state === 'rejected' ? 'k-setup__sub k-setup__sub--bad' : 'k-setup__sub'} data-testid="provider-sub">{providerSub(row, offline)}</div>
        </div>
        {state === 'connected' ? (
          <span className="k-badge k-badge--success">
            <Icon name="check" size={12} strokeWidth={2} />
            Key works
          </span>
        ) : state === 'rejected' ? (
          <span className="k-badge k-badge--danger">
            <Icon name="alert" size={12} strokeWidth={2} />
            Rejected
          </span>
        ) : state === 'paused' && offline ? (
          <span className="k-badge k-badge--warning">
            <Icon name="pause" size={12} strokeWidth={2} />
            Paused
          </span>
        ) : state === 'paused' ? (
          <Button variant="secondary" size="sm" onPress={() => onResume?.(row.id)}>
            <Icon name="refresh" size={16} />
            <span>Resume</span>
          </Button>
        ) : (
          <Button variant="secondary" size="sm" onPress={() => onAddKey?.(row.id)}>
            <Icon name="plus" size={16} />
            <span>Add key</span>
          </Button>
        )}
        {keyed ? <Icon name="chevr" size={16} /> : null}
      </div>
    </GridListItem>
  );
}

export interface ProviderListProps extends Omit<ProviderRowProps, 'row'> {
  rows: readonly ProviderRowData[];
  selectedId: string | null;
  onSelect?(id: string): void;
  /** Rows whose last key test did not run because the device is offline (PV6): they read Paused, never failed. */
  offlineIds?: ReadonlySet<string>;
}

export function ProviderList({ rows, selectedId, offlineIds, offline, onSelect, ...handlers }: ProviderListProps) {
  // Not-connected rows do not select (as before); they stay in the tab order for their Add key button.
  const disabled = rows.filter((r) => r.state === 'not_connected').map((r) => r.id);
  return (
    <GridList
      aria-label="Providers"
      layout="stack"
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={selectedId === null ? [] : [selectedId]}
      disabledKeys={disabled}
      disabledBehavior="selection"
      onSelectionChange={(keys) => {
        const k = [...keys][0];
        if (k !== undefined) onSelect?.(String(k));
      }}
      className={styles.list}
      data-provider-list=""
    >
      {rows.map((r) => (
        <ProviderRow key={r.id} row={r} offline={offline === true || offlineIds?.has(r.id) === true} {...handlers} />
      ))}
    </GridList>
  );
}

/** The empty state (providers-empty.html): no key saved yet. */
export function ProvidersEmpty({ available, onAdd }: { available: readonly string[]; onAdd?(): void }) {
  return (
    <div className="k-empty" style={{ marginTop: 'calc(24 * var(--spacing))' }}>
      <div className="k-empty__icon">
        <Icon name="key" size={28} />
      </div>
      <div className="k-empty__title">No providers yet</div>
      <div className="k-empty__text">Add a provider key to generate images and video. Keys stay on this computer and are sent only to the provider they belong to.</div>
      <div style={{ marginTop: 'var(--spacing-3)' }}>
        <Button variant="primary" onPress={onAdd}>
          <Icon name="plus" size={16} />
          <span>Add provider</span>
        </Button>
      </div>
      <div className="k-node__sub" style={{ marginTop: 'var(--spacing-3)', fontSize: 13 }} /* kine-allow: ref providers-empty.html (13px help line) */>
        {`Available: ${available.join(', ')}`}
      </div>
    </div>
  );
}
