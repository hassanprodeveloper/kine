// Static view of reference/providers-list.html (1440x900): the list with BytePlus selected, and its detail panel as drawn.
// The panel here is specimen markup only; the live panel (Test key, Replace, Remove key, model switches) is S6-T14's.
import { PageHead } from '../../providers/DestinationShell';
import { ProviderList } from '../../providers/ProviderList';
import { PROVIDERS_HELP, pausedBanner } from '../../providers/ProvidersScreen';
import { Icon } from '../../shell/icons';
import { S6_SEEDS } from './seed';
import { ProvidersFrame } from './providers-frame';

const rows = S6_SEEDS['providers-list']!.providers;
const noop = (): void => undefined;

function Prop({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="k-prop">
      <span className="k-prop__label">{label}</span>
      <span className="k-prop__value">{children}</span>
    </div>
  );
}
const note = { whiteSpace: 'normal', fontSize: 12, lineHeight: '16px' } as const; // kine-allow: ref providers-list.html (12px help line has no type class)

function Detail() {
  return (
    <aside className="k-inspector" style={{ flex: 'none' }}>
      <div className="k-inspector__head">
        <span style={{ color: 'var(--text-secondary)' }}>
          <Icon name="key" size={17} />
        </span>
        <span className="k-inspector__title">BytePlus</span>
        <span className="k-badge k-badge--success">
          <Icon name="check" size={12} strokeWidth={2} />
          Key works
        </span>
      </div>
      <div className="k-section">
        <div className="k-overline">Key</div>
        <Prop label="Key">
          <span className="k-code">••••••••a91f</span>
        </Prop>
        <Prop label="Last tested">Just now</Prop>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="k-btn k-btn--outline k-btn--sm">
            <Icon name="refresh" size={16} />
            Test key
          </button>
          <button className="k-btn k-btn--outline k-btn--sm">Replace</button>
          <button className="k-btn k-btn--danger k-btn--sm">Remove key</button>
        </div>
      </div>
      <div className="k-section">
        <div className="k-overline">Models</div>
        {[
          ['Seedance 2.5', 'Video'],
          ['Seedream 4.0', 'Image'],
        ].map(([name, kind]) => (
          <div className="k-model" key={name}>
            <span className="k-model__name">{name}</span>
            <span className="k-badge">{kind}</span>
            <button className="k-switch" role="switch" aria-checked="true" aria-label={`Use ${name}`} />
          </div>
        ))}
        <div className="k-node__sub" style={note}>Turned-off models are hidden from the model menus.</div>
      </div>
      <div className="k-section">
        <div className="k-overline">Usage</div>
        <Prop label="Running now">1 generation</Prop>
        <Prop label="This month">$42.10</Prop>
        <div className="k-node__sub" style={note}>Spend is shown only when the provider reports it.</div>
      </div>
    </aside>
  );
}

export default function ProvidersListFixture() {
  const banner = pausedBanner(rows, noop) ?? undefined;
  return (
      <ProvidersFrame banner={banner} aside={<Detail />}>
        <div style={{ padding: '40px 48px', boxSizing: 'border-box' }}>
          <PageHead
            title="Providers"
            text={PROVIDERS_HELP}
            action={
              <button className="k-btn k-btn--primary k-btn--sm">
                <Icon name="plus" size={16} />
                Add provider
              </button>
            }
          />
          <ProviderList rows={rows} selectedId="byteplus" />
        </div>
      </ProvidersFrame>
  );
}
