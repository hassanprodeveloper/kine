// Right panel of the canvas page, k-inspector (Inspector.md; markup from reference/canvas-app-view.html).
// Header (icon, title, state badge), then k-section blocks of k-prop rows, then the actions pinned to the bottom.
import { useState, type ReactNode } from 'react';
import { Maximize2 } from 'lucide-react';
import { Button, Dialog, DialogBody, DialogFooter, Heading, IconButton, Modal } from '../../ui/kit';
import { Icon, type IconKey } from '../../shell/icons';
import { Badge, type BadgeSpec } from './Badge';
import styles from './Inspector.module.css';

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
      {actions !== undefined && (
        // Pinned to the bottom of the panel: it stays in view while a long panel scrolls.
        <div style={{ position: 'sticky', bottom: 0, zIndex: 1, marginTop: 'auto', padding: 'var(--spacing-3) var(--spacing-4)', display: 'flex', flexWrap: 'wrap', gap: 'var(--spacing-2)', background: 'var(--surface-sidebar)', borderTop: '1px solid var(--border)' /* kine-allow: hairline */ }}>{actions}</div>
      )}
    </aside>
  );
}

/** One k-section: an overline title and its content. */
export function InspectorSection({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="k-section" data-part="section">
      <div className="k-overline" data-part="overline">{title}</div>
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

/** A prompt in k-code, as the reference draws it inside a section: a small box with its own vertical scroll and an icon button that previews the whole prompt in a dialog. */
export function InspectorPrompt({ children, title = 'Prompt', empty }: { children: ReactNode; title?: string; empty?: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (children === '' || children === null || children === undefined) {
    return <div className={`caption ${styles['empty']}`}>{empty ?? 'No prompt yet'}</div>;
  }
  return (
    <div className={styles['prompt']}>
      <div className={`k-code ${styles['promptBox']}`} data-testid="prompt-box" tabIndex={0} aria-label={title}>
        {children}
      </div>
      <IconButton icon={Maximize2} size="sm" aria-label={`Preview ${title.toLowerCase()}`} className={styles['promptPreview'] ?? ''} onPress={() => setOpen(true)} />
      <Modal isOpen={open} isDismissable onOpenChange={setOpen}>
        <Dialog aria-label={title} data-testid="prompt-preview">
          <Heading slot="title">{title}</Heading>
          <DialogBody>
            <div className={`k-code ${styles['promptFull']}`}>{children}</div>
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" onPress={() => setOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </Dialog>
      </Modal>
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
    <div style={{ display: 'flex', gap: 'var(--spacing-2)' }}>
      {takes.map((t) => (
        <div
          key={t.id}
          data-take={t.id}
          className={t.selected === true ? `${styles.take} ${styles.takeSelected}` : styles.take}
          style={{ background: t.poster }}
        >
          <span className={styles.takeLabel}>
            {t.label}
          </span>
        </div>
      ))}
    </div>
  );
}
