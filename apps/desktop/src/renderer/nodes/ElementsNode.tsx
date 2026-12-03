// Elements node (13 §4 `elements`, DL-70): the one root-canvas node with Characters, Locations and Props sections of cards.
// `data = { id }` is the node id; the subjects are read from the store as one id list per kind. C7: header only below 40% zoom.
import { memo, useState } from 'react';
import { type NodeProps } from '@xyflow/react';
import { ElementsNodeView, type ElementsSection } from '../canvas/design/ElementsNodeView';
import { useLowDetail } from '../canvas/live/lod';
import { useKine, type KineState } from '../store';
import { Button } from '../ui';
import { AddElementDialog } from './AddElementDialog';
import { ElementCard } from './ElementCard';

const SECTIONS = [
  { key: 'character', title: 'Characters' },
  { key: 'location', title: 'Locations' },
  { key: 'prop', title: 'Props' },
] as const;

/** Subject ids of one kind in creation (ULID) order, joined with `,` so the selector result is a primitive. */
export function subjectIdsKey(s: KineState, kind: string): string {
  return Object.entries(s.entities['subjects'] ?? {})
    .filter(([, sub]) => (sub as { kind?: string }).kind === kind)
    .map(([id]) => id)
    .sort()
    .join(',');
}

const ElementsNode = memo(function ElementsNode({ selected }: NodeProps) {
  const lod = useLowDetail();
  const keys = useKine((s) => SECTIONS.map((x) => subjectIdsKey(s, x.key)).join('|'));
  const [adding, setAdding] = useState(false);
  const lists = keys.split('|').map((k) => (k === '' ? [] : k.split(',')));
  const sections: ElementsSection[] = SECTIONS.map((x, i) => ({
    key: x.key,
    title: x.title,
    count: lists[i]!.length,
    cards: lists[i]!.map((id) => <ElementCard key={id} subjectId={id} />),
  }));
  // The Add button rides in a title-less last section (the node view has no header slot).
  sections.push({
    key: 'add',
    title: '',
    count: 1,
    cards: (
      <Button variant="secondary" className="nodrag" data-testid="add-element" onClick={() => setAdding(true)}>
        Add element
      </Button>
    ),
  });
  const count = lists.reduce((n, l) => n + l.length, 0);
  return (
    <div data-testid="elements-node">
      <ElementsNodeView count={count} sections={sections} selected={selected === true} lod={lod} />
      {adding && <AddElementDialog onClose={() => setAdding(false)} />}
    </div>
  );
});

export default ElementsNode;
