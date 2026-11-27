import tseslint from 'typescript-eslint';

const restrict = (patterns) => ({
  rules: { 'no-restricted-imports': ['error', { patterns }] },
});

const msg = (group, message) => ({ group, message });

/** Base config: typescript-eslint recommended. */
export const base = [
  { ignores: ['dist/**', 'out/**', 'coverage/**', 'test/fixtures/**'] },
  ...tseslint.configs.recommended,
];

/** @kine/schema: forbids node:*, electron, react, react-dom (01 §2). */
export const schemaBoundary = [
  restrict([
    msg(['node:*'], '@kine/schema must not import Node built-ins'),
    msg(['electron', 'react', 'react-dom'], '@kine/schema must not import electron or react'),
  ]),
];

/** @kine/core: forbids electron, react, react-dom, apps/* (01 §2). */
export const coreBoundary = [
  restrict([
    msg(['electron', 'react', 'react-dom'], '@kine/core must not import electron or react'),
    msg(['**/apps/*', '**/apps/**', 'apps/*'], '@kine/core must not import from apps/'),
  ]),
];

/** Renderer: forbids @kine/core and node:* (01 §2, guard G2). */
export const rendererBoundary = [
  restrict([
    msg(['@kine/core', '@kine/core/*'], 'renderer may import only @kine/schema'),
    msg(['node:*'], 'renderer must not import Node built-ins'),
  ]),
];

export default base;
