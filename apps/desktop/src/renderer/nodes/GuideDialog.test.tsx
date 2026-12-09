import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GuideDialogBody, guideDirty, type GuideDialogBodyProps } from './GuideDialog';

const noop = () => undefined;
const props: GuideDialogBodyProps = { markdown: '## Film\nText', writing: false, editing: false, draft: '', error: null, saving: false, onDraft: noop, onEdit: noop, onCancel: noop, onSave: noop, onClose: noop };

describe('GuideDialogBody', () => {
  it('FB2-T05: the warm note shows for a warm session and not otherwise', () => {
    expect(renderToStaticMarkup(<GuideDialogBody {...props} warm />)).toContain('Saving this starts a new brain session at the next step.');
    expect(renderToStaticMarkup(<GuideDialogBody {...props} warm={false} />)).not.toContain('Saving this starts');
  });
  it('reads the markdown as preformatted text with Edit enabled', () => {
    const h = renderToStaticMarkup(<GuideDialogBody {...props} />);
    expect(h).toContain('<pre');
    expect(h).toContain('## Film');
    expect(h).toMatch(/<button[^>]*>Edit<\/button>/);
    expect(h).not.toMatch(/<button[^>]*disabled[^>]*>Edit</);
  });
  it('disables Edit while writing', () => {
    expect(renderToStaticMarkup(<GuideDialogBody {...props} writing />)).toMatch(/<button[^>]*disabled[^>]*>Edit<\/button>/);
  });
  it('edits in a textarea and shows a refusal under the field', () => {
    const h = renderToStaticMarkup(<GuideDialogBody {...props} editing draft="x" error="The guide cannot be saved: empty" />);
    expect(h).toContain('<textarea');
    expect(h).toContain('aria-invalid="true"');
    expect(h).toContain('The guide cannot be saved: empty');
    expect(h).toMatch(/>Save<\/button>/);
  });
  it('DUX2: dismissable while clean, not while the draft differs', () => {
    expect(guideDirty(false, 'x', 'y')).toBe(false);
    expect(guideDirty(true, 'same', 'same')).toBe(false);
    expect(guideDirty(true, 'edited', 'same')).toBe(true);
  });
});
