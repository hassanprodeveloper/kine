import { base, rendererBoundary } from '@kine/eslint-config';

export default [
  ...base,
  { ignores: ['out/**', '*.config.*.mjs'] }, // electron-vite's transient config bundles vanish mid-lint (ENOENT)
  ...rendererBoundary.map((c) => ({ ...c, files: ['src/renderer/**'] })),
];
