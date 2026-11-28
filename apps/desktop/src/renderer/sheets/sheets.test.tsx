import { renderToStaticMarkup } from 'react-dom/server';
import { shallow } from 'zustand/shallow';
import { describe, expect, it } from 'vitest';
import { applyFrame, createKineStore } from '../store';
import { IdentityBadge } from './IdentityBadge';
import { LockDialogView, REAL_PERSON_NOTICE, showRegisterToggle } from './LockDialog';
import { LookListView } from './LookList';
import { SheetGenerateDialogView } from './SheetGenerateDialog';
import { diffSubject, missingKeys, SubjectFieldsForm, toFieldsDraft, type StoredFields } from './SubjectFieldsForm';
import { lookIdsKey, readyTakes, registrationAvailable, selectLookView, sheetCardId, subjectIdForNode } from './select';

const f = (value: string | null, missing = value === null) => ({ value, source: 'script', missing });
const fields: StoredFields = { role: f('lead'), ageRange: f(null), look: f('red jacket'), personality: f(null), voiceDescription: f('') };
const noop = () => undefined;

describe('SubjectFieldsForm', () => {
  it('marks exactly the missing fields', () => {
    expect(missingKeys(fields)).toEqual(['ageRange', 'personality', 'voiceDescription']);
    expect(missingKeys(undefined)).toHaveLength(5);
    const html = renderToStaticMarkup(<SubjectFieldsForm kind="character" name="Esme" fields={fields} busy={false} error={null} onSave={() => Promise.resolve(true)} />);
    expect(html.match(/data-missing="true"/g)).toHaveLength(3);
    expect(html.match(/data-missing="false"/g)).toHaveLength(2);
    expect(html).toContain('value="red jacket"');
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Save fields<\/button>/);
  });

  it('diffSubject sends only changed fields, a cleared field as null, nothing when unchanged or the name is blank', () => {
    const stored = { name: 'Esme', fields };
    const draft = toFieldsDraft(fields);
    expect(diffSubject(stored, { name: 'Esme', fields: draft })).toBeNull();
    expect(diffSubject(stored, { name: ' ', fields: draft })).toBeNull();
    expect(diffSubject(stored, { name: 'Esme Q', fields: { ...draft, ageRange: '30s', role: '' } })).toEqual({ name: 'Esme Q', fields: { ageRange: '30s', role: null } });
  });

  it('shows an error as an alert', () => {
    expect(renderToStaticMarkup(<SubjectFieldsForm kind="prop" name="Crane" fields={undefined} busy={false} error="boom" onSave={() => Promise.resolve(false)} />)).toMatch(/role="alert"[^>]*>.*boom/);
  });
});

describe('lock dialog visibility rules', () => {
  const base = { takes: [{ id: 't1', number: 1, assetId: 'a1' }, { id: 't2', number: 2, assetId: 'a2' }], takeId: 't2', canRegister: true, register: true, busy: false, error: null, onTake: noop, onRegister: noop, onLock: noop, onCancel: noop };

  it('the toggle is for characters with valid BytePlus access only', () => {
    expect(showRegisterToggle('character', true)).toBe(true);
    expect(showRegisterToggle('character', false)).toBe(false);
    expect(showRegisterToggle('prop', true)).toBe(false);
    expect(showRegisterToggle('location', true)).toBe(false);
  });

  it('shows the checkbox and the real-person notice only when registration is offered', () => {
    const on = renderToStaticMarkup(<LockDialogView {...base} />);
    expect(on).toContain('Register for Seedance');
    expect(on).toContain(REAL_PERSON_NOTICE);
    expect(REAL_PERSON_NOTICE).toBe('The portrait must not resemble a real person.');
    const off = renderToStaticMarkup(<LockDialogView {...base} canRegister={false} />);
    expect(off).not.toContain('Register for Seedance');
    expect(off).not.toContain(REAL_PERSON_NOTICE);
  });

  it('preselects the given take and disables Lock without one', () => {
    expect(renderToStaticMarkup(<LockDialogView {...base} />)).toMatch(/<option value="t2" selected="">Take 2<\/option>/);
    const none = renderToStaticMarkup(<LockDialogView {...base} takes={[]} takeId="" />);
    expect(none).toContain('No ready sheet to lock yet');
    expect(none).toMatch(/<button[^>]*disabled[^>]*>Lock<\/button>/);
  });
});

describe('other views', () => {
  it('identity badge: nothing without an identity; failure shows its message', () => {
    expect(renderToStaticMarkup(<IdentityBadge status="" error="" />)).toBe('');
    expect(renderToStaticMarkup(<IdentityBadge status="active" error="" />)).toContain('Registered');
    expect(renderToStaticMarkup(<IdentityBadge status="failed" error="Sheet link expired" />)).toContain('Sheet link expired');
  });

  it('generate dialog: prompt is editable and Generate needs one', () => {
    const p = { prompt: 'A sheet', modelId: 'm1', loading: false, busy: false, error: null, onPrompt: noop, onGenerate: noop, onCancel: noop };
    const html = renderToStaticMarkup(<SheetGenerateDialogView {...p} />);
    expect(html).toContain('A sheet');
    expect(html).toContain('Model: m1');
    expect(renderToStaticMarkup(<SheetGenerateDialogView {...p} prompt=" " />)).toMatch(/<button[^>]*disabled[^>]*>Generate<\/button>/);
  });

  it('look list: Add look needs a name', () => {
    const p = { lookIds: ['l1'], adding: '', busy: false, error: null, onAdding: noop, onAdd: noop, renderRow: (id: string) => <i>{id}</i> };
    expect(renderToStaticMarkup(<LookListView {...p} />)).toMatch(/<button[^>]*disabled[^>]*>.*Add look<\/button>/);
    expect(renderToStaticMarkup(<LookListView {...p} adding="jacket" />)).not.toMatch(/<button[^>]*disabled[^>]*>.*Add look<\/button>/);
  });
});

describe('store selectors', () => {
  const ev = (type: string, entityId: string, data: object) => ({ type, entityId, data }) as never;
  const frame = (seq: number, events: unknown[]) => ({ stream: 'project:p1' as never, fromSeq: seq, toSeq: seq, events: events as never[] });
  function seeded() {
    const store = createKineStore();
    applyFrame(store, frame(1, [
      ev('subject.upserted', 's1', { kind: 'character', name: 'Esme', node_id: 'n1' }),
      ev('look.upserted', 'l1', { subject_id: 's1', name: 'default', locked_at: null }),
      ev('look.upserted', 'l2', { subject_id: 's1', name: 'jacket', locked_at: null }),
      ev('card.upserted', 'c1', { kind: 'sheet', look_id: 'l1', current_take_id: 't1' }),
      ev('card.upserted', 'c2', { kind: 'sheet', look_id: 'l2', current_take_id: null }),
      ev('card.upserted', 'c3', { kind: 'shot_video', look_id: null }),
      ev('take.upserted', 't1', { card_id: 'c1', number: 1, status: 'ready', output_asset_id: 'a1' }),
      ev('take.upserted', 't0', { card_id: 'c1', number: 0, status: 'failed', output_asset_id: null }),
    ]));
    return store;
  }

  it('finds the subject of a node, its looks, and each look sheet card', () => {
    const s = seeded().getState();
    expect(subjectIdForNode(s, 'n1')).toBe('s1');
    expect(subjectIdForNode(s, 'nx')).toBe('');
    expect(lookIdsKey(s, 's1')).toBe('l1,l2');
    expect([sheetCardId(s, 'l1'), sheetCardId(s, 'l2'), sheetCardId(s, 'l9')]).toEqual(['c1', 'c2', '']);
    expect(readyTakes(s.entities['takes'], 'c1')).toEqual([{ id: 't1', number: 1, assetId: 'a1' }]);
  });

  it('one look update changes exactly one look view; the other row keeps its shallow-equal view', () => {
    const store = seeded();
    const before = { l1: selectLookView(store.getState(), 'l1'), l2: selectLookView(store.getState(), 'l2') };
    applyFrame(store, frame(2, [ev('look.upserted', 'l1', { locked_at: 9 })]));
    const after = { l1: selectLookView(store.getState(), 'l1'), l2: selectLookView(store.getState(), 'l2') };
    expect(shallow(before.l1, after.l1)).toBe(false);
    expect(shallow(before.l2, after.l2)).toBe(true);
    expect(lookIdsKey(store.getState(), 's1')).toBe('l1,l2');
  });

  it('an identity update changes only its look view', () => {
    const store = seeded();
    const l2 = selectLookView(store.getState(), 'l2');
    applyFrame(store, frame(2, [ev('identity.updated', 'i1', { look_id: 'l1', provider: 'byteplus', status: 'failed', error: { code: 'x', message: 'nope' } })]));
    expect(selectLookView(store.getState(), 'l1')).toMatchObject({ identityStatus: 'failed', identityError: 'nope' });
    expect(shallow(l2, selectLookView(store.getState(), 'l2'))).toBe(true);
  });

  it('registration is available only with a valid BytePlus access key', () => {
    const store = createKineStore();
    const withProviders = (providers: unknown) => ({ ...store.getState(), app: { ...store.getState().app, providers } }) as never;
    expect(registrationAvailable(withProviders([]))).toBe(false);
    expect(registrationAvailable(withProviders([{ provider: 'byteplus', kind: 'access_key', status: 'untested' }]))).toBe(false);
    expect(registrationAvailable(withProviders([{ provider: 'byteplus', kind: 'api_key', status: 'valid' }]))).toBe(false);
    expect(registrationAvailable(withProviders([{ provider: 'byteplus', kind: 'access_key', status: 'valid' }]))).toBe(true);
  });
});
