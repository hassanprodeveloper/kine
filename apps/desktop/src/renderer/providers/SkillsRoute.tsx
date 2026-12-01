// The Skills destination (S6-T13 route only): the page body is S6-T15's. Until then it shows the heading.
import { DestinationShell, PageHead } from './DestinationShell';

export default function SkillsRoute() {
  return (
    <DestinationShell destination="skills">
      <PageHead title="Skills" text="Reusable instructions Claude follows." />
    </DestinationShell>
  );
}
