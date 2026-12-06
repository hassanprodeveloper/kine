import { clampPercent } from '../app/clampPercent';
import { ProgressBar } from '../ui/kit';

// DL-94 specimen: bars at -10, 0, 50, 100, 140 and indeterminate, for the behavior spec.
const VALUES = [-10, 0, 50, 100, 140];

export default function ProgressSpecimen() {
  return (
    <div style={{ width: 240, padding: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {VALUES.map((v) => (
        <div key={v} data-specimen={String(v)}>
          <ProgressBar aria-label={`Value ${v}`} showValue={false} value={clampPercent(v)} />
        </div>
      ))}
      <div data-specimen="indeterminate">
        <ProgressBar aria-label="Working" showValue={false} isIndeterminate />
      </div>
      <div data-specimen="success">
        <ProgressBar aria-label="Done soon" showValue={false} value={60} tone="success" />
      </div>
    </div>
  );
}
