import { base, rendererBoundary } from '@kine/eslint-config';

export default [
  ...base,
  { ignores: ['out/**'] },
  ...rendererBoundary.map((c) => ({ ...c, files: ['src/renderer/**'] })),
];
