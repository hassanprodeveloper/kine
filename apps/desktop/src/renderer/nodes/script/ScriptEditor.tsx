// Inline script editor (13 §8: heavy panels load lazily). Lives under nodes/script/ so the `*Node.tsx` glob skips it.
import { FieldTextArea } from '../../ui/kit';

export interface ScriptEditorProps {
  value: string;
  disabled: boolean;
  onChange(text: string): void;
}

export default function ScriptEditor({ value, disabled, onChange }: ScriptEditorProps) {
  return <FieldTextArea autoFocus aria-label="Edit script" placeholder="Edit the script" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
}
