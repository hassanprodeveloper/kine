// Effect definitions. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/effects/definitions/blur.ts and effects/registry.ts, cut to the blur definition (shader and passes dropped: the canvas path filters, A-E7-5).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
export interface EffectParamDefinition {
  key: string;
  label: string;
  type: 'number';
  min: number;
  max: number;
  step: number;
  default: number;
}

export interface EffectDefinition {
  type: 'blur';
  name: string;
  params: EffectParamDefinition[];
}

export const blurEffect: EffectDefinition = {
  type: 'blur',
  name: 'Blur',
  params: [{ key: 'intensity', label: 'Intensity', type: 'number', min: 0, max: 100, step: 1, default: 15 }],
};

export const effectDefinitions: Record<EffectDefinition['type'], EffectDefinition> = { blur: blurEffect };
