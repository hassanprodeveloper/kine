// Composer option specs from a manifest's `params` (16 §3.2, DL-07): one chip per basic, editable param.
import type { ModelManifest, OptionSpec } from '@kine/schema';

/** Basic params the user can change: not `fixed`, not `hidden`, not `advanced` (those belong to "More options"). */
export function resolveOptionSpecs(m: ModelManifest): OptionSpec[] {
  return m.params
    .filter((p) => p.fixed !== true && p.hidden !== true && p.group === 'basic')
    .map((p) => ({
      key: p.key,
      type: p.type,
      label: p.label,
      default: p.default,
      ...(p.options !== undefined ? { options: p.options } : {}),
      ...(p.min !== undefined ? { min: p.min } : {}),
      ...(p.max !== undefined ? { max: p.max } : {}),
      ...(p.step !== undefined ? { step: p.step } : {}),
    }));
}
