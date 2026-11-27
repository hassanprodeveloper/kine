// Import boundaries (docs/spec/01-architecture.md §2). Run from the repo root: paths are cwd-relative.
// Forbidden-module rules cover both the resolved path (node_modules/<pkg>/) and the unresolved
// case (package not installed in the workspace), where the module name stays as written.
// Node built-ins (with or without the node: prefix) are dependencyTypes 'core'.
const pkg = (names) => `(^|node_modules/)(${names})(/|$)`;

// Fixtures live outside src so the tests can cruise them directly (Q-1-44).
const SCHEMA_FROM = '^packages/schema/(src|test/fixtures/boundaries/)';
const RENDERER_FROM = '^apps/desktop/(src/renderer|test/fixtures/boundaries/)';

const forbidPkg = (name, comment, from, names) => [
  { name, comment, severity: 'error', from: { path: from }, to: { path: pkg(names) } },
  { name, comment, severity: 'error', from: { path: from }, to: { couldNotResolve: true, path: pkg(names) } },
];

module.exports = {
  forbidden: [
    ...forbidPkg('core-no-electron', '@kine/core must not import electron (01 §2, V2-1)', '^packages/core/', 'electron'),
    ...forbidPkg('core-no-react', '@kine/core must not import react or react-dom (01 §2)', '^packages/core/', 'react|react-dom'),
    {
      name: 'core-no-apps',
      comment: '@kine/core must not import from apps/ (01 §2)',
      severity: 'error',
      from: { path: '^packages/core/' },
      to: { path: '^apps/' },
    },
    {
      name: 'schema-only-zod-no-node',
      comment: '@kine/schema may not import Node built-ins (01 §2)',
      severity: 'error',
      from: { path: SCHEMA_FROM },
      to: { dependencyTypes: ['core'] },
    },
    ...forbidPkg('schema-only-zod-no-node', '@kine/schema may not import electron or react (01 §2)', SCHEMA_FROM, 'electron|react|react-dom'),
    {
      name: 'renderer-no-core',
      comment: 'renderer may import only @kine/schema, never @kine/core (01 §2)',
      severity: 'error',
      from: { path: RENDERER_FROM },
      to: { path: '^packages/core/' },
    },
    {
      name: 'renderer-no-core',
      comment: 'renderer may import only @kine/schema, never @kine/core (01 §2)',
      severity: 'error',
      from: { path: RENDERER_FROM },
      to: { couldNotResolve: true, path: '^@kine/core($|/)' },
    },
    {
      name: 'renderer-no-node',
      comment: 'renderer must not import Node built-ins (01 §2)',
      severity: 'error',
      from: { path: RENDERER_FROM },
      to: { dependencyTypes: ['core'] },
    },
  ],
  options: { tsPreCompilationDeps: true },
};
