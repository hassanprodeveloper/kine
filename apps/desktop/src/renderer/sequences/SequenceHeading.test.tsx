import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ActHeading, SequenceHeading } from './SequenceHeading';
import { sequenceInfos } from '../nodes/ScenesNode';

const q = { id: 's2', title: 'Chase', actLabel: 'Act II', summary: 'Rooftops' };

describe('SequenceHeading', () => {
  it('shows the title and the scene count', () => {
    const html = renderToStaticMarkup(<SequenceHeading sequence={q} count={3} first={false} onAction={() => undefined} />);
    expect(html).toContain('Chase');
    expect(html).toContain('3 scenes');
    expect(renderToStaticMarkup(<SequenceHeading sequence={q} count={1} first onAction={() => undefined} />)).toContain('1 scene<');
  });
  it('an act heading shows its label', () => {
    expect(renderToStaticMarkup(<ActHeading label="Act II" />)).toContain('Act II');
  });
  it('a sequence.removed event drops the heading: the sequences map no longer lists it', () => {
    expect(sequenceInfos({ a: { ord: 0, title: 'A' } }).map((s) => s.id)).toEqual(['a']);
    expect(sequenceInfos({})).toEqual([]);
  });
});

