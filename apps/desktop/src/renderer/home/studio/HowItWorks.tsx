// Empty history (home-a-empty.html, EmptyState.md): how it works in three steps and New project. H16.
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
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 6, margin: '8px 0 20px' }}>
        <div className="k-empty__icon">
          <Icon name="sparkle" size={26} />
        </div>
        <div className="k-empty__title">Nothing generated yet</div>
        <div className="k-empty__text">Generate a single image or video without a project. Results are saved here.</div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 16 }}>
        {STEPS.map((s) => (
          <div
            key={s.n}
            style={{ background: 'var(--surface-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)' }}>
              <span className="k-mini">{s.n}</span>
              <Icon name={s.icon} size={16} />
            </div>
            {/* kine-allow: ref home-a-empty.html (600 14px/20px has no exact type class) */}
            <div style={{ font: '600 14px/20px var(--font-sans)' }}>{s.title}</div>
            {/* home-a-empty.html: k-node__sub at 13px/18px, white-space normal = body-sm in text-muted (D3). */}
            <div className="body-sm" style={{ color: 'var(--text-muted)' }}>
              {s.text}
            </div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', marginTop: 20, gap: 8, alignItems: 'center' }} className="k-node__sub">
        Making a full film?
        <button className="k-btn k-btn--secondary k-btn--sm" onClick={onNewProject}>
          <Icon name="plus" size={15} />
          New project
        </button>
      </div>
    </div>
  );
}
