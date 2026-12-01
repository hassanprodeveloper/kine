// Static view of reference/providers-empty.html (1440x900): the Providers page with no key saved.
import { PageHead } from '../../providers/DestinationShell';
import { ProvidersEmpty } from '../../providers/ProviderList';
import { PROVIDERS_HELP } from '../../providers/ProvidersScreen';
import { ProvidersFrame } from './providers-frame';

export default function ProvidersEmptyFixture() {
  return (
    <ProvidersFrame>
      <div style={{ padding: '40px 48px', boxSizing: 'border-box' }}>
        <PageHead title="Providers" text={PROVIDERS_HELP} />
        <ProvidersEmpty available={['BytePlus', 'Kling', 'MiniMax', 'Higgsfield']} />
      </div>
    </ProvidersFrame>
  );
}
