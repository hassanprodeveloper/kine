// Render tree node (E1-T04). Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/nodes/base-node.ts, unchanged in shape.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
export type BaseNodeParams = object | undefined;
export type AnyBaseNode = BaseNode<BaseNodeParams, unknown>;

export class BaseNode<Params extends BaseNodeParams = BaseNodeParams, Resolved = unknown> {
  params: Params;
  resolved: Resolved | null = null;
  children: AnyBaseNode[] = [];

  constructor(params?: Params) {
    this.params = params ?? ({} as Params);
  }

  add(child: AnyBaseNode): this {
    this.children.push(child);
    return this;
  }

  remove(child: AnyBaseNode): this {
    this.children = this.children.filter((c) => c !== child);
    return this;
  }
}
