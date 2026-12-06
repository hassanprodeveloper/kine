import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AddElementBody, DeleteElementBody, submitAddElement, submitDeleteElement } from './AddElementDialog';

const noop = () => undefined;

describe('AddElementDialog', () => {
  it('draws kind chips, the name field and Add disabled while the name is empty', () => {
    const h = renderToStaticMarkup(<AddElementBody kind="prop" name="" error={null} busy={false} onKind={noop} onName={noop} onCancel={noop} onAdd={noop} />);
    expect(h).toMatch(/aria-checked="true"[^>]*><span>Prop</);
    expect(h).toContain('Character');
    expect(h).toMatch(/<button[^>]*disabled[^>]*>Add<\/button>/);
  });
  it('sends subject.create with kind and the trimmed name', async () => {
    const send = vi.fn().mockResolvedValue({});
    expect(await submitAddElement('location', ' Ferry deck ', send)).toBeNull();
    expect(send).toHaveBeenCalledWith('subject.create', { kind: 'location', name: 'Ferry deck' });
  });
  it('shows a refusal and sends nothing for an empty name', async () => {
    const send = vi.fn();
    expect(await submitAddElement('prop', '  ', send)).toMatch(/name/i);
    expect(send).not.toHaveBeenCalled();
  });
  it('delete asks for confirmation text and sends subject.delete', async () => {
    expect(renderToStaticMarkup(<DeleteElementBody name="Ali" error={null} busy={false} onCancel={noop} onDelete={noop} />)).toContain('Delete Ali?');
    const send = vi.fn().mockResolvedValue({});
    expect(await submitDeleteElement('s1', send)).toBeNull();
    expect(send).toHaveBeenCalledWith('subject.delete', { subjectId: 's1' });
  });
  it('a locked refusal returns its message and the dialog shows it', async () => {
    const send = vi.fn().mockRejectedValue(new Error('Used by 2 shots'));
    const msg = await submitDeleteElement('s1', send);
    expect(msg).toBe('Used by 2 shots');
    expect(renderToStaticMarkup(<DeleteElementBody name="Ali" error={msg} busy={false} onCancel={noop} onDelete={noop} />)).toContain('Used by 2 shots');
  });
});
