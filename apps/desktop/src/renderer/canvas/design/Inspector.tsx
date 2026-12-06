// Right panel of the canvas page, k-inspector (Inspector.md; markup from reference/canvas-app-view.html).
// Header (icon, title, state badge), then k-section blocks of k-prop rows, then the actions pinned to the bottom.
import type { ReactNode } from 'react';
import { Icon, type IconKey } from '../../shell/icons';
import { Badge, type BadgeSpec } from './Badge';

export interface InspectorProps {
  /** SCREEN-MAP key; null draws no glyph. */
  icon: IconKey | null;
  title: string;
  badge: BadgeSpec;
  children?: ReactNode;
  /** Bottom actions (reference: Approve take, Finalize). */
  actions?: ReactNode;
}

export function Inspector({ icon, title, badge, children, actions }: InspectorProps) {
  return (
    <aside className="k-inspector" style={{ flex: 'none' }} aria-label="Inspector">
      <div className="k-inspector__head">
        {icon !== null && (
          <span style={{ color: 'var(--text-secondary)' }}>
            <Icon name={icon} size={17} />
          </span>
        )}
        <span className="k-inspector__title">{title}</span>
        <Badge {...badge} />
      </div>
      {children}
      {actions !== undefined && <div style={{ padding: 'var(--spacing-3) var(--spacing-4)', display: 'flex', gap: 'var(--spacing-2)', marginTop: 'auto' }}>{actions}</div>}
    </aside>
  );
}

/** One k-section: an overline title and its content. */
export function InspectorSection({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="k-section">
      <div className="k-overline">{title}</div>
      {children}
    </div>
  );
}

/** A k-prop row: 96px muted label and a value. */
export function InspectorProp({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <div className="k-prop">
      <span className="k-prop__label">{label}</span>
      <span className="k-prop__value">{children}</span>
    </div>
  );
}

/** A prompt in k-code, as the reference draws it inside a section. */
export function InspectorPrompt({ children }: { children: ReactNode }) {
  if (children === '' || children === null || children === undefined) {
    return <div style={{ font: '400 12px/18px var(--font-sans)', color: 'var(--text-muted)', padding: '8px 10px' }}>No prompt yet</div>;
  }
  return (
    <div className="k-code" style={{ lineHeight: '18px', padding: '8px 10px', whiteSpace: 'normal' }}>
      {children}
    </div>
  );
}

export interface TakeThumb {
  id: string;
  label: string;
  /** Poster colour or image; placeholder colours come from fixtures. */
  poster: string;
  selected?: boolean;
}

/** The take thumbnails row of the Takes section (64×36). */
export function InspectorTakes({ takes }: { takes: readonly TakeThumb[] }) {
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      {takes.map((t) => (
        <div
          key={t.id}
          data-take={t.id}
          style={{
            width: 64,
            height: 36,
            borderRadius: 'var(--radius-xs)',
            background: t.poster,
            ...(t.selected === true ? { outline: '2px solid var(--brand-mark)', outlineOffset: 1 } : {}),
            position: 'relative',
            flex: 'none',
          }}
        >
          <span
            // kine-allow: ref canvas-app-view.html (500 10px/14px mono has no exact type class)
            style={{ position: 'absolute', left: 4, top: 2, font: '500 10px/14px var(--font-mono)', color: 'var(--on-brand)' }}
          >
            {t.label}
          </span>
        </div>
      ))}
    </div>
  );
}
