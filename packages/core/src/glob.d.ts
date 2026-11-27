// Ambient type for `import.meta.glob` (vite/vitest/electron-vite), used by the discovery
// registries (Q-1-21). Declared as a method so it merges with vite/client's own overloads.
interface ImportMeta {
  glob<T = unknown>(pattern: string | string[], options: { eager: true }): Record<string, T>;
}
