// Identity status of a look (02 §3 identity, 13 §4): the Seedance asset registration state and, when it failed, why.
import { Badge, type BadgeTone } from '../ui';

const TONE: Record<string, BadgeTone> = { pending: 'neutral', processing: 'accent', active: 'success', failed: 'danger' };
const TEXT: Record<string, string> = { pending: 'Pending', processing: 'Registering', active: 'Registered', failed: 'Failed' };

export interface IdentityBadgeProps {
  /** '' = no identity yet. */
  status: string;
  error: string;
}

export function IdentityBadge({ status, error }: IdentityBadgeProps) {
  if (status === '') return null;
  return (
    <span data-testid="identity-badge" data-status={status}>
      <Badge tone={TONE[status] ?? 'neutral'}>{`Seedance identity: ${TEXT[status] ?? status}`}</Badge>
      {status === 'failed' && error !== '' ? <span role="alert">{error}</span> : null}
    </span>
  );
}
