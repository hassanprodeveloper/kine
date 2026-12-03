import type { SecretStore } from '../../host/ports';
import { defineModule } from '../../modules';
import { createControlPlaneClient, type ControlPlaneClient } from './control-plane';

declare module '../../modules' {
  interface EngineServices {
    /** BytePlus asset-library control plane (AK/SK signed, Q-2-46). */
    byteplusControlPlane: ControlPlaneClient;
    /** Provided by the host wiring (Q-1-21); redeclared here with the identical type so this module type-checks alone. */
    secretStore: SecretStore;
  }
}

export const bytePlusControlPlaneModule = defineModule({
  id: 'byteplus-control-plane',
  init(ctx) {
    // Base URL override is honored only in test builds (Q-2-35, 14 §7).
    const override = ctx.boot.testMode ? process.env['KINE_TEST_BYTEPLUS_CONTROL_URL'] : undefined;
    // Keys are read from the vault on every call (they may be replaced between calls); never cached here.
    const secrets: SecretStore = { get: (provider, kind) => ctx.get('secretStore').get(provider, kind) };
    ctx.provide('byteplusControlPlane', createControlPlaneClient({ secrets, ...(override ? { baseUrl: override } : {}) }));
  },
});

export default bytePlusControlPlaneModule;
