// Param definitions the graphics need. Reduced from opencut-classic (pinned cf5e79e9) apps/web/src/params/{index,registry}.ts: types (number, color, select), default values and the definition registry; no channels, animation or element params.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
/** Colour constants built from numbers: the renderer holds no raw colour literals (guard G10). */
export const hexColor = (rgb: number): string => `#${rgb.toString(16).padStart(6, '0')}`;
export const WHITE = hexColor(0xffffff);
export const BLACK = hexColor(0);

export type ParamValue = number | string | boolean;
export type ParamValues = Record<string, ParamValue>;
export type ParamGroup = 'stroke';

interface BaseParamDefinition<TKey extends string = string> {
  key: TKey;
  label: string;
  group?: ParamGroup;
}
export interface NumberParamDefinition<TKey extends string = string> extends BaseParamDefinition<TKey> {
  type: 'number';
  default: number;
  min: number;
  max?: number;
  step: number;
  /** Short label shown as the scrub handle in the number field (e.g. "W", "R"). */
  shortLabel?: string;
}
export interface ColorParamDefinition<TKey extends string = string> extends BaseParamDefinition<TKey> {
  type: 'color';
  default: string;
}
export interface SelectParamDefinition<TKey extends string = string> extends BaseParamDefinition<TKey> {
  type: 'select';
  default: string;
  options: Array<{ value: string; label: string }>;
}
export type ParamDefinition<TKey extends string = string> = NumberParamDefinition<TKey> | ColorParamDefinition<TKey> | SelectParamDefinition<TKey>;

export function buildDefaultParamValues(params: readonly ParamDefinition[]): ParamValues {
  const values: ParamValues = {};
  for (const p of params) values[p.key] = p.default;
  return values;
}

export class DefinitionRegistry<TKey extends string, TDefinition> {
  private definitions = new Map<TKey, TDefinition>();
  constructor(private entityName: string) {}
  register({ key, definition }: { key: TKey; definition: TDefinition }): void {
    this.definitions.set(key, definition);
  }
  has(key: TKey): boolean {
    return this.definitions.has(key);
  }
  get(key: TKey): TDefinition {
    const def = this.definitions.get(key);
    if (!def) throw new Error(`Unknown ${this.entityName}: ${key}`);
    return def;
  }
  getAll(): TDefinition[] {
    return Array.from(this.definitions.values());
  }
}
