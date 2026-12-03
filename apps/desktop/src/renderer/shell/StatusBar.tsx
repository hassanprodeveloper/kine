import { RunningItem } from './RunningMenu';
import { UsageItem } from './UsageMenu';

// Status bar (StatusBar.md; markup from reference/home-a-history.html).
export interface StatusItem {
  label: string;
  tone: 'success' | 'warning' | 'danger';
  /** The Claude Code item: a button that opens the usage menu (DL-81). */
  usage?: boolean;
}

export interface StatusBarProps {
  /** Left: Claude Code and each saved provider key, a dot then the name. */
  items: readonly StatusItem[];
  /** Right: free disk space, generations running. */
  right: readonly string[];
}

export function StatusBar({ items, right }: StatusBarProps) {
  return (
    <div className="k-statusbar" data-shell="statusbar">
      {items.map((i) =>
        i.usage === true ? (
          <UsageItem key="usage" label={i.label} tone={i.tone} />
        ) : (
          <span key={i.label} className="k-statusbar__item">
            <span className="k-dot" style={{ color: `var(--${i.tone})` }} />
            {i.label}
          </span>
        ),
      )}
      <span className="k-statusbar__spacer" />
      {right.map((r) => (/^\d+ generations? running$/.test(r) ? <RunningItem key={r} label={r} /> : <span key={r}>{r}</span>))}
    </div>
  );
}
