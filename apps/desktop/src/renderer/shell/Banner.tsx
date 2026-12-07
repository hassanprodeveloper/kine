// App-wide banner slot (app-shell.md, Banner.md, G4): directly under the title bar, one at a time, the most severe wins.
import { Button } from '../ui/kit';
import { Icon, type IconKey } from './icons';

export interface BannerSpec {
  id: string;
  /** Lower number = more severe (13 §3 banner priority: disk full 1, offline 2, provider 3, LLM 4, back online 5). */
  priority: number;
  tone: 'warning' | 'danger' | 'success' | null;
  icon: IconKey;
  text: string;
  action?: { label: string; onClick(): void };
}

/** G4: the one banner to show. */
export function pickBanner(candidates: readonly (BannerSpec | null | undefined)[]): BannerSpec | null {
  let best: BannerSpec | null = null;
  for (const c of candidates) if (c && (best === null || c.priority < best.priority)) best = c;
  return best;
}

export function BannerSlot({ banners }: { banners: readonly (BannerSpec | null | undefined)[] }) {
  const b = pickBanner(banners);
  if (b === null) return null;
  return (
    <div className={b.tone === null ? 'k-banner' : `k-banner k-banner--${b.tone}`} role="status" data-shell="banner" data-banner={b.id}>
      <Icon name={b.icon} size={16} />
      <span className="k-banner__text">{b.text}</span>
      {b.action !== undefined ? (
        <Button variant="secondary" size="sm" onPress={b.action.onClick}>
          {b.action.label}
        </Button>
      ) : null}
    </div>
  );
}
