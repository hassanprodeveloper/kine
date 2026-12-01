// Static view of reference/providers-add-dialog.html (1440x900): the empty Providers page with the Add provider dialog open on Kling.
import { PageHead } from '../../providers/DestinationShell';
import { AddProviderDialog } from '../../providers/AddProviderDialog';
import { ProvidersEmpty, type ProviderRowData } from '../../providers/ProviderList';
import { PROVIDERS_HELP } from '../../providers/ProvidersScreen';
import { ProvidersFrame } from './providers-frame';

const KLING: ProviderRowData = { id: 'kling', name: 'Kling', modelSummary: 'Kling video', state: 'not_connected', reason: null, last4: null, waitingJobs: 0, running: 0, spend: null };
const noop = (): void => undefined;

export default function ProvidersAddDialogFixture() {
  return (
    <ProvidersFrame>
      <div style={{ padding: '40px 48px', boxSizing: 'border-box' }}>
        <PageHead title="Providers" text={PROVIDERS_HELP} />
        <ProvidersEmpty available={['BytePlus', 'Kling', 'MiniMax', 'Higgsfield']} />
      </div>
      <AddProviderDialog providers={[KLING]} initialKey="••••••••••••5e12" onClose={noop} onSaved={noop} />
    </ProvidersFrame>
  );
}
