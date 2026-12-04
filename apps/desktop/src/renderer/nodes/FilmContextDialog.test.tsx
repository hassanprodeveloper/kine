import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { FilmContextBody, acceptProposal, proposeContext, saveContextEdit, type ContextClient, type FilmContextBodyProps } from './FilmContextDialog';

const noop = () => undefined;
const props: FilmContextBodyProps = { context: { markdown: '## Look\nWarm', rev: 3, source: 'llm' }, editing: false, draft: '', proposal: null, busy: false, error: null, onDraft: noop, onEdit: noop, onCancel: noop, onSave: noop, onUpdate: noop, onAccept: noop, onDiscard: noop, onClose: noop };
const stub = () => {
  const command = vi.fn((_t: string, p: Record<string, unknown>) => Promise.resolve(p['mode'] === 'propose' ? { runId: 'r1' } : { rev: 4, words: 2 }));
  const query = vi.fn(() => Promise.resolve({ markdown: 'New text', changeSummary: 'Added the look' }));
  return { command, query } as unknown as ContextClient & { command: typeof command; query: typeof query };
};

describe('film context dialog', () => {
  it('shows revision and source', () => {
    const h = renderToStaticMarkup(<FilmContextBody {...props} />);
    expect(h).toContain('Revision 3');
    expect(h).toContain('Written by Claude');
    expect(renderToStaticMarkup(<FilmContextBody {...props} context={{ markdown: 'x', rev: 4, source: 'user' }} />)).toContain('Edited by you');
  });
  it('shows the waiting line for a null context', () => {
    expect(renderToStaticMarkup(<FilmContextBody {...props} context={null} />)).toContain('The film context is written when you approve the script.');
  });
  it('warns over 2,500 words only', () => {
    const long = Array(2600).fill('w').join(' ');
    expect(renderToStaticMarkup(<FilmContextBody {...props} context={{ markdown: long, rev: 1, source: 'user' }} />)).toContain('Over 2,500 words. Claude reads less of a long context.');
    expect(renderToStaticMarkup(<FilmContextBody {...props} />)).not.toContain('Over 2,500');
  });
  it('shows the proposal with Accept and Discard, and errors on the alert line', () => {
    const h = renderToStaticMarkup(<FilmContextBody {...props} proposal={{ markdown: 'New text', changeSummary: 'Added the look' }} error="boom" />);
    expect(h).toContain('Added the look');
    expect(h).toContain('New text');
    expect(h).toMatch(/>Accept<\/button>/);
    expect(h).toMatch(/>Discard<\/button>/);
    expect(h).toContain('role="alert"');
    expect(h).toContain('boom');
  });
  it('edit mode shows Save and Cancel', () => {
    const h = renderToStaticMarkup(<FilmContextBody {...props} editing draft="x" />);
    expect(h).toContain('k-input--area');
    expect(h).toMatch(/>Save<\/button>/);
    expect(h).toMatch(/>Cancel<\/button>/);
  });
  it('Accept sends one llm write; propose alone writes nothing', async () => {
    const c = stub();
    const p = await proposeContext(c);
    expect(c.command).toHaveBeenCalledTimes(1);
    expect(c.command).toHaveBeenCalledWith('filmContext.update', { mode: 'propose' });
    expect(c.query).toHaveBeenCalledWith('llm.runResult', { runId: 'r1' });
    await acceptProposal(c, p);
    expect(c.command).toHaveBeenCalledTimes(2);
    expect(c.command).toHaveBeenLastCalledWith('filmContext.update', { mode: 'write', markdown: 'New text', source: 'llm' });
  });
  it('Save of a hand edit sends one user write', async () => {
    const c = stub();
    await saveContextEdit(c, 'mine');
    expect(c.command).toHaveBeenCalledTimes(1);
    expect(c.command).toHaveBeenCalledWith('filmContext.update', { mode: 'write', markdown: 'mine', source: 'user' });
  });
  it('rejects an unreadable proposal', async () => {
    const c = stub();
    c.query.mockResolvedValueOnce(null as never);
    await expect(proposeContext(c)).rejects.toThrow('nothing readable');
  });
});
