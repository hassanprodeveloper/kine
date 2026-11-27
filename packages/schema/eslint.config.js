import { base, schemaBoundary } from '@kine/eslint-config';

// Boundary rules apply to shipped source only; tests spawn the CLI and need node:*.
export default [...base, ...schemaBoundary.map((c) => ({ ...c, files: ['src/**'] }))];
