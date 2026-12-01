// Static view of reference/setup-a4-storage.html (1440x900): the setup frame around the Storage step, 412 GB free, 18 % used.
import { SetupFrame } from '../../onboarding/SetupFrame';
import { StorageStepView } from '../../onboarding/StorageStep';
import { S6_SEEDS, SEED_PROJECTS_ROOT } from './seed';

const drive = (S6_SEEDS['setup-a4-storage'] as { freeSpace: { freeBytes: number; totalBytes: number; writable: boolean } }).freeSpace;

export default function SetupA4Storage() {
  return (
    <SetupFrame step="storage">
      <StorageStepView projectsRoot={SEED_PROJECTS_ROOT} drive={drive} />
    </SetupFrame>
  );
}
