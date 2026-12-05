// "Engine stopped" screen (V15-T07, A-V15-T07-1, spec 01 §1): not drawn in the handoff; built from the `k-empty` layout and the kit Button.
// Shown in every window when the engine crashed past its restart cap (4th exit in 60 s).
import { Button } from '../ui/kit';

export interface EngineStoppedProps {
  onRestart(): void;
}

export function EngineStopped({ onRestart }: EngineStoppedProps) {
  return (
    <div className="k-empty" role="alert" data-screen="engine-stopped">
      <h2 className="k-empty__title">Engine stopped</h2>
      <p className="k-empty__text">The Kine engine crashed several times in a row and was not restarted. Your films are saved. Restart Kine to continue.</p>
      <Button variant="primary" autoFocus data-action="restart-kine" onPress={onRestart}>
        Restart Kine
      </Button>
    </div>
  );
}
