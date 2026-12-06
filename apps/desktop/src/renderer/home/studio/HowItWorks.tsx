// Empty history (home-a-empty.html, EmptyState.md): how it works in three steps and New film. H16.
import { Button } from '../../ui/kit';
import styles from './HowItWorks.module.css';
import { Icon, type IconKey } from '../../shell/icons';

const STEPS: ReadonlyArray<{ n: number; icon: IconKey; title: string; text: string }> = [
  { n: 1, icon: 'sliders', title: 'Pick a type and model', text: 'Choose image or video. The list shows only models from providers you have connected.' },
  { n: 2, icon: 'image', title: 'Add references and a prompt', text: 'Attach images, video or audio. Tag a first or last frame when the model supports it.' },
  { n: 3, icon: 'clock', title: 'Watch it in History', text: 'Every submit adds a card at once with its live status, from refining to ready.' },
];

export interface HowItWorksProps {
  onNewProject?(): void;
}

export function HowItWorks({ onNewProject }: HowItWorksProps) {
  return (
    <div data-testid="how-it-works">
      <div className={styles['intro']}>
        <div className="k-empty__icon">
          <Icon name="sparkle" size={26} />
        </div>
        <div className="k-empty__title" data-testid="how-title">Nothing generated yet</div>
        <div className="k-empty__text">Generate a single image or video without a film. Results are saved here.</div>
      </div>
      <div className={styles['steps']}>
        {STEPS.map((s) => (
          <div key={s.n} className={styles['step']}>
            <div className={styles['stepHead']}>
              <span className="k-mini" data-testid="how-step">{s.n}</span>
              <Icon name={s.icon} size={16} />
            </div>
            {/* kine-allow: ref home-a-empty.html (600 14px/20px has no exact type class) */}
            <div style={{ font: '600 14px/20px var(--font-sans)' }}>{s.title}</div>
            {/* home-a-empty.html: k-node__sub at 13px/18px, white-space normal = body-sm in text-muted (D3). */}
            <div className={`body-sm ${styles['muted']}`}>
              {s.text}
            </div>
          </div>
        ))}
      </div>
      <div className={`k-node__sub ${styles['more']}`}>
        Making a full film?
        <Button variant="secondary" size="sm" onPress={onNewProject}>
          <Icon name="plus" size={15} />
          <span>New film</span>
        </Button>
      </div>
    </div>
  );
}
