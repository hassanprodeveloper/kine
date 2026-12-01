// Specimen of the skill picker (11 §5; not a SCREEN-MAP screen, not drawn): a labelled picker, the script node's compact picker and an
// empty one, on a stub port seeded from the Skills fixture. Commands are recorded in `window.__kineFixtureCommands` (SK1).
import { useState } from 'react';
import { SkillPicker, SkillPickerView } from '../../skills/SkillPicker';
import { createS6StubPort } from './stub';
import { S6_SEEDS } from './seed';
import type { StubPort } from '../live/stub-client';

const seed = S6_SEEDS['skills-list-editor']!;
const w = window as unknown as { kine: StubPort; __kineFixtureCommands?: StubPort['commands']; __kineS6Answers?: Record<string, unknown> };
const names = seed.skills.filter((r) => r.enabled).slice(0, 1).map((r) => r.name);
w.__kineS6Answers = { 'skill.selection': { names }, 'skill.select': { names } };
const port = createS6StubPort(seed);
w.kine = port;
w.__kineFixtureCommands = port.commands;

export default function SkillPickerSpecimen() {
  const [managed, setManaged] = useState(0);
  return (
    <div style={{ padding: 48, display: 'flex', gap: 24, alignItems: 'flex-start' }}>
      <div data-specimen="labelled">
        <SkillPicker label="Scenes skill" scope={{ projectId: 'p1', targetId: 'script-1', stepId: 'script.extract' }} onManage={() => setManaged((n) => n + 1)} />
      </div>
      <div data-specimen="compact">
        <SkillPicker label="Skills" compact scope={{ projectId: 'p1', targetId: 'script-2', stepId: 'script.extract' }} />
      </div>
      <div data-specimen="chips">
        <SkillPicker label="Skills" variant="chips" scope={{ projectId: 'p1', targetId: 'sheet-1', stepId: 'sheet.writePrompt' }} />
      </div>
      <div data-specimen="empty">
        <SkillPickerView label="Skills" rows={[]} names={[]} onToggle={() => undefined} onManage={() => setManaged((n) => n + 1)} />
      </div>
      <output data-managed={managed}>{managed}</output>
    </div>
  );
}
