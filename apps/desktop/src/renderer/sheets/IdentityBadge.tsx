// Identity status of a look (02 §3 identity, 13 §4): the Seedance asset registration state and, when it failed, why.
// Drawn as the sheet node's `k-node__line` (reference/canvas-full-pipeline.html "Verified for Seedance", success text).
// The reference glyph (shield-check) has no SCREEN-MAP key and is not drawn. Pending, Registering and Failed have no
// design: their text is the app's, with no tone (MIGRATION.md §7).

const TEXT: Record<string, string> = { pending: 'Pending', processing: 'Registering', failed: 'Failed' };

export interface IdentityBadgeProps {
  /** '' = no identity yet. */
  status: string;
  error: string;
}

export function IdentityBadge({ status, error }: IdentityBadgeProps) {
  if (status === '') return null;
  const active = status === 'active';
  return (
    <div className="k-node__line" data-testid="identity-badge" data-status={status} style={active ? { color: 'var(--success-text)' } : undefined}>
      {active ? 'Verified for Seedance' : `Seedance identity: ${TEXT[status] ?? status}`}
      {status === 'failed' && error !== '' ? <span role="alert">{error}</span> : null}
    </div>
  );
}
