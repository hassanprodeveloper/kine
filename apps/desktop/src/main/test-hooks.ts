// Test-only hooks (Q-1-25). Installed by main/index.ts solely when __KINE_TEST_MODE__ is compiled in;
// release builds never reference this module's installer (asserted by 1.35's packaged check).
import type { EngineSupervisor } from './engine-supervisor';

export interface KineTestHooks {
  enginePid(): number | undefined;
  killEngine(): void;
}

export function installTestHooks(supervisor: Pick<EngineSupervisor, 'pid' | 'kill'>): void {
  const hooks: KineTestHooks = {
    enginePid: () => supervisor.pid,
    killEngine: () => supervisor.kill(),
  };
  (globalThis as { __kineTest?: KineTestHooks }).__kineTest = hooks;
}
