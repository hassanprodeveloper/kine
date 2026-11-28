// Placeholder sheet images of reference/canvas-full-pipeline.html (token fills only), one per sheet type:
// character front / back / face, location wide establishing, prop front / side / back / detail.
import type { SheetKind } from './SheetNodeView';

/** `size` scales the character image (the Upload panel's selected-file preview draws it at 96 × 48). */
export function SheetPlaceholder({ kind, size }: { kind: SheetKind; size?: { width: number; height: number } }) {
  const frame = { background: 'var(--surface-inset)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', overflow: 'hidden', width: 250 } as const;
  const fill = { fill: 'var(--surface-hover)' } as const;
  if (kind === 'character') {
    return (
      <div style={frame}>
        <svg viewBox="0 0 250 124" width={size?.width ?? 250} height={size?.height ?? 124} aria-hidden="true" style={{ display: 'block' }}>
          <g style={fill}>
            <rect x="27" y="22" width="36" height="58" rx="10" />
            <rect x="29" y="82" width="14" height="36" rx="5" />
            <rect x="47" y="82" width="14" height="36" rx="5" />
            <circle cx="125" cy="22" r="11" />
            <rect x="107" y="36" width="36" height="44" rx="10" />
            <rect x="109" y="82" width="14" height="36" rx="5" />
            <rect x="127" y="82" width="14" height="36" rx="5" />
            <circle cx="205" cy="48" r="22" />
            <rect x="180" y="74" width="50" height="50" rx="16" />
          </g>
        </svg>
      </div>
    );
  }
  if (kind === 'location') {
    return (
      <div style={frame}>
        <svg viewBox="0 0 250 140" width="250" height="140" aria-hidden="true" style={{ display: 'block' }}>
          <g style={fill}>
            <rect x="0" y="70" width="250" height="70" rx="0" />
            <rect x="18" y="34" width="8" height="40" rx="3" />
            <rect x="62" y="34" width="8" height="40" rx="3" />
            <rect x="106" y="34" width="8" height="40" rx="3" />
            <rect x="150" y="34" width="8" height="40" rx="3" />
            <rect x="194" y="34" width="8" height="40" rx="3" />
            <rect x="14" y="44" width="222" height="6" rx="3" />
          </g>
        </svg>
      </div>
    );
  }
  return (
    <div style={frame}>
      <svg viewBox="0 0 250 100" width="250" height="100" aria-hidden="true" style={{ display: 'block' }}>
        <g style={fill}>
          <rect x="14" y="26" width="46" height="48" rx="5" />
          <rect x="72" y="26" width="14" height="48" rx="4" />
          <rect x="98" y="26" width="46" height="48" rx="5" />
          <rect x="164" y="14" width="72" height="72" rx="8" />
        </g>
      </svg>
    </div>
  );
}
