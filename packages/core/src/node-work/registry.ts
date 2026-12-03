// Starter discovery (DL-22): every `core/node-work/<type>.ts` exporting `starter` is registered; nobody edits a list.
import type { NodeWork } from './define';

export type NodeWorkFile = { starter?: NodeWork };

export interface NodeWorkRegistry {
  get(type: string): NodeWork | undefined;
}

export function buildNodeWorkRegistry(files: Record<string, NodeWorkFile>): NodeWorkRegistry {
  const byType = new Map<string, NodeWork>();
  for (const file of Object.keys(files).sort()) {
    const w = files[file]?.starter;
    if (w === undefined) continue;
    if (byType.has(w.type)) throw new Error(`duplicate node work starter for "${w.type}" (${file})`);
    byType.set(w.type, w);
  }
  return { get: (t) => byType.get(t) };
}

export function discoverNodeWork(): NodeWorkRegistry {
  return buildNodeWorkRegistry(import.meta.glob<NodeWorkFile>(['./*.ts', '!./registry.ts', '!./define.ts', '!./*.test.ts'], { eager: true }));
}
