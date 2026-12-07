import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CreditEntryInputSchema } from '@kine/schema';
import { FilmSettingsNodeView, type FilmSettingsViewProps } from '../canvas/design/FilmSettingsNodeView';
import { creditsDirty, deleteEntry, emptyForm, entryOf, formOf, initialState, loadLedger, reduce, saveEntry, writeManifest, CreditsView, type Action, type CreditsClient, type CreditsState, type Ledger } from './CreditsDialog';

const ledger = (): Ledger => ({
  entries: [
    { key: 'model:m1', stored: false, id: null, kind: 'model', name: 'Model One', source: null, licence: null, ownership: 'generated', assetId: null, modelId: 'm1', cleared: false, note: null },
    { key: 'stored:c1', stored: true, id: 'c1', kind: 'music', name: 'Theme', source: 'site', licence: 'CC BY', ownership: 'user_owned', assetId: null, modelId: null, cleared: true, note: null },
  ],
  flags: [
    { code: 'licence_missing', key: 'model:m1', message: 'x' },
    { code: 'user_owned', key: 'stored:c1', message: 'y' },
  ],
});
const stub = () => {
  const command = vi.fn(() => Promise.resolve({ id: 'c1' }));
  const query = vi.fn(() => Promise.resolve(ledger()));
  return { kine: { command, query } as unknown as CreditsClient, command, query };
};
const drive = () => {
  let s: CreditsState = initialState;
  const dispatch = (a: Action): void => {
    s = reduce(s, a);
  };
  return { get: () => s, dispatch };
};
const html = (el: ReactElement): string => renderToStaticMarkup(el);
const view = (s: CreditsState): string => html(<CreditsView s={s} dispatch={() => undefined} onSave={() => undefined} onDelete={() => undefined} onClose={() => undefined} />);

describe('Credits dialog', () => {
  it('lists derived and stored rows with flags and the red lines', async () => {
    const { kine } = stub();
    const d = drive();
    await loadLedger(kine, 'project:p', d.dispatch);
    const h = view(d.get());
    expect(h).toContain('Model One');
    expect(h).toContain('Licence not set');
    expect(h).toContain('Your own material');
    expect(h).toContain('No melody copied from a song');
    expect(h).toContain('k-badge--warning');
  });
  it('shows the empty state', () => {
    expect(view({ ...initialState, ledger: { entries: [], flags: [] } })).toContain('Nothing to credit yet.');
  });
  it('Delete shows only on stored rows', () => {
    const h = view({ ...initialState, ledger: ledger() });
    expect(h.match(/>Delete</g)?.length).toBe(1);
  });
  it('Delete asks first, then sends credits.delete and refetches', async () => {
    const { kine, command, query } = stub();
    const d = drive();
    await loadLedger(kine, 's', d.dispatch);
    d.dispatch({ t: 'ask', id: 'c1' });
    expect(view(d.get())).toContain('Delete this entry?');
    expect(command).not.toHaveBeenCalled();
    await deleteEntry(kine, 'c1', 's', d.dispatch);
    expect(command).toHaveBeenCalledWith('credits.delete', { id: 'c1' });
    expect(query).toHaveBeenCalledTimes(2);
  });
  it('Save on a derived row sends modelId and refetches', async () => {
    const { kine, command, query } = stub();
    const d = drive();
    await loadLedger(kine, 's', d.dispatch);
    d.dispatch({ t: 'edit', form: formOf(ledger().entries[0]!) });
    d.dispatch({ t: 'field', patch: { licence: 'Commercial', cleared: true } });
    await saveEntry(kine, d.get(), 's', d.dispatch);
    const arg = (command.mock.calls[0] as unknown[])[1] as { entry: Record<string, unknown> };
    expect(arg.entry).toMatchObject({ modelId: 'm1', licence: 'Commercial', cleared: true });
    expect('id' in arg.entry).toBe(false);
    expect(query).toHaveBeenCalledTimes(2);
    expect(d.get().form).toBeNull();
  });
  it('Add sends a schema-valid entry', async () => {
    const { kine, command } = stub();
    const d = drive();
    d.dispatch({ t: 'edit', form: emptyForm() });
    d.dispatch({ t: 'field', patch: { name: ' Song ', kind: 'music' } });
    await saveEntry(kine, d.get(), 's', d.dispatch);
    const arg = (command.mock.calls[0] as unknown[])[1] as { entry: unknown };
    expect(CreditEntryInputSchema.safeParse(arg.entry).success).toBe(true);
    expect(entryOf(d.get().form ?? emptyForm()).name).toBe('');
  });
  it('Cancel sends nothing', () => {
    const { command } = stub();
    const d = drive();
    d.dispatch({ t: 'edit', form: emptyForm() });
    d.dispatch({ t: 'cancel' });
    expect(d.get().form).toBeNull();
    expect(command).not.toHaveBeenCalled();
  });
  it('an invalid_request shows its message', async () => {
    const { kine, command } = stub();
    command.mockRejectedValueOnce(new Error('name is required'));
    const d = drive();
    d.dispatch({ t: 'edit', form: emptyForm() });
    d.dispatch({ t: 'field', patch: { name: 'x' } });
    await saveEntry(kine, d.get(), 's', d.dispatch);
    expect(d.get().error).toBe('name is required');
    expect(view({ ...d.get(), ledger: ledger() })).toContain('react-aria-FormMessage');
  });
});

describe('Credits dialog DUX2', () => {
  it('is dirty only while an entry form is open (A-U6-4)', () => {
    const d = drive();
    expect(creditsDirty(d.get())).toBe(false);
    d.dispatch({ t: 'edit', form: emptyForm() });
    expect(creditsDirty(d.get())).toBe(true);
    d.dispatch({ t: 'cancel' });
    expect(creditsDirty(d.get())).toBe(false);
  });
});

describe('FilmSettingsNodeView Credits button', () => {
  const props: FilmSettingsViewProps = { id: 'f', brief: 'Brief: Set', preferences: null, style: 'Style: Not locked', credits: 'Credits: None', review: 'Review: Not run', guide: { label: 'Guide: Basic', writing: false }, context: 'Context: None', lessons: { total: 0, proposed: 0 }, selected: false, lod: false };
  it('draws a Credits button that fires onCredits', () => {
    expect(html(<FilmSettingsNodeView {...props} onCredits={() => undefined} />)).toContain('>Credits<');
  });
});

describe('Write manifest (A-V17-T19-2)', () => {
  it('sends credits.writeManifest once and shows the written path', async () => {
    const { kine, command } = stub();
    const d = drive();
    await loadLedger(kine, 'project:p', d.dispatch);
    expect(view(d.get())).toContain('Write manifest');
    expect(view(d.get())).not.toContain('Written to deliverable/manifest.json');
    await writeManifest(kine, d.dispatch);
    expect(command).toHaveBeenCalledTimes(1);
    expect(command).toHaveBeenCalledWith('credits.writeManifest', {});
    expect(view(d.get())).toContain('Written to deliverable/manifest.json');
  });
});
