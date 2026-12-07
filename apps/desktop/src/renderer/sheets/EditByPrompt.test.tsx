import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SheetRevisePayloadSchema } from '@kine/schema';
import { editPayload, EditByPromptView, LOCK_FIRST, type EditByPromptViewProps } from './EditByPrompt';

const L = '01JZZZZZZZZZZZZZZZZZZZZZZ1';
const noop = () => undefined;
const base: EditByPromptViewProps = { locked: true, instruction: '', models: [{ id: 'm1', name: 'Seedream' }], modelId: 'm1', quote: '~3 credits', busy: false, error: null, onInstruction: noop, onModel: noop, onEdit: noop };

describe('EditByPrompt (V4-T04)', () => {
  it('the payload has no fromTakeId and parses', () => {
    const p = editPayload(L, ' shorter hair ', 'm1');
    expect(p).toEqual({ lookId: L, instruction: 'shorter hair', mode: 'revise', modelId: 'm1' });
    expect('fromTakeId' in p).toBe(false);
    expect(SheetRevisePayloadSchema.safeParse(p).success).toBe(true);
  });

  it('empty text disables Edit; text enables it; the quote shows', () => {
    expect(renderToStaticMarkup(<EditByPromptView {...base} />)).toMatch(/<button[^>]*disabled=""[^>]*>Edit/);
    const html = renderToStaticMarkup(<EditByPromptView {...base} instruction="add a scar" />);
    expect(html).not.toMatch(/disabled=""[^>]*>Edit/);
    expect(html).toContain('~3 credits');
    expect(html).toContain('Describe the change');
  });

  it('an unlocked look shows the disabled state with a visible reason line', () => {
    const html = renderToStaticMarkup(<EditByPromptView {...base} locked={false} instruction="x" />);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Edit/);
    expect(html).not.toContain('role="tooltip"');
    expect(html).toContain('aria-describedby="edit-by-prompt-reason"');
    expect(html).toMatch(/id="edit-by-prompt-reason"[^>]*>Lock a version first\./);
    expect(html).toContain(LOCK_FIRST);
  });
});
