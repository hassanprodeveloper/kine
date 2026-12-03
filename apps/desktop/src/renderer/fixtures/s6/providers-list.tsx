// Static view of reference/providers-list.html (1440x900): the list with BytePlus selected, and its detail panel as drawn.
// The panel is the live ProviderDetail with the reference's values and no handlers.
import { PageHead } from '../../providers/DestinationShell';
import { ProviderDetail, type DetailModel } from '../../providers/ProviderDetail';
import { ProviderList } from '../../providers/ProviderList';
import { PROVIDERS_HELP, pausedBanner } from '../../providers/ProvidersScreen';
import { Icon } from '../../shell/icons';
import { S6_SEEDS } from './seed';
import { ProvidersFrame } from './providers-frame';

const rows = S6_SEEDS['providers-list']!.providers;
const noop = (): void => undefined;

const MODELS: DetailModel[] = [
  { id: 'seedance-2.5', name: 'Seedance 2.5', kind: 'Video', on: true },
  { id: 'seedream-4.0', name: 'Seedream 4.0', kind: 'Image', on: true },
];

export default function ProvidersListFixture() {
  const banner = pausedBanner(rows, noop) ?? undefined;
  return (
      <ProvidersFrame banner={banner} aside={<ProviderDetail row={rows.find((r) => r.id === 'byteplus')!} models={MODELS} />}>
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
