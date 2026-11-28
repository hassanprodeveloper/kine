// Status bar (StatusBar.md; markup from reference/home-a-history.html).
export interface StatusItem {
  label: string;
  tone: 'success' | 'warning' | 'danger';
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
      {items.map((i) => (
        <span key={i.label} className="k-statusbar__item">
          <span className="k-dot" style={{ color: `var(--${i.tone})` }} />
          {i.label}
        </span>
      ))}
      <span className="k-statusbar__spacer" />
      {right.map((r) => (
        <span key={r}>{r}</span>
      ))}
    </div>
  );
}
