import { Progress } from '../ui';

// DL-94 specimen: bars at -10, 0, 50, 100, 140 and indeterminate, for the behavior spec.
const VALUES = [-10, 0, 50, 100, 140];

export default function ProgressSpecimen() {
  return (
    <div style={{ width: 240, padding: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {VALUES.map((v) => (
        <div key={v} data-specimen={String(v)}>
          <Progress value={v} label={`Value ${v}`} />
        </div>
      ))}
      <div data-specimen="indeterminate">
        <Progress indeterminate label="Working" />
      </div>
      <div data-specimen="success">
        <Progress value={60} tone="success" label="Done soon" />
      </div>
    </div>
  );
}
