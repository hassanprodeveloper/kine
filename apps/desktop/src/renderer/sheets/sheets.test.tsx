import { renderToStaticMarkup } from 'react-dom/server';
import { shallow } from 'zustand/shallow';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { applyFrame, createKineStore } from '../store';
import { IdentityBadge } from './IdentityBadge';
import { LookLockPayloadSchema, type CatalogModelsResult } from '@kine/schema';
import { LockDialogView, lockPayload, REAL_PERSON_NOTICE, showRegisterToggle } from './LockDialog';
import { AddVariantMenu } from './AddVariantMenu';
import { defaultLookName, LookListView, unlockPayload } from './LookList';
import { GenerateSheetPanelView, pickSheetModel } from './GenerateSheetPanel';
import { diffSubject, missingKeys, SubjectFieldsForm, toFieldsDraft, type StoredFields } from './SubjectFieldsForm';
import { lookIdsKey, readyTakes, scenesUsingSubject, registrationAvailable, selectLookView, sheetCardId, sheetCardState, sheetStatus, subjectIdForNode } from './select';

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

describe('look.lock payloads (S2-T06)', () => {
  const L = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
  const T = '01ARZ3NDEKTSV4RRFFQ69G5FAW';
  it('lock and unlock payloads satisfy the declared look.lock schema', () => {
    expect(LookLockPayloadSchema.parse(lockPayload(L, T, true, false))).toEqual({ action: 'lock', lookId: L, takeId: T, registerIdentity: false });
    expect(lockPayload(L, T, false, true)).toEqual({ action: 'lock', lookId: L, takeId: T });
    expect(LookLockPayloadSchema.parse(unlockPayload(L))).toEqual({ action: 'unlock', lookId: L });
  });
});

describe('other views', () => {
  it('identity badge: nothing without an identity; failure shows its message', () => {
    expect(renderToStaticMarkup(<IdentityBadge status="" error="" />)).toBe('');
    expect(renderToStaticMarkup(<IdentityBadge status="active" error="" />)).toContain('Verified for Seedance');
    expect(renderToStaticMarkup(<IdentityBadge status="processing" error="" />)).toContain('Seedance identity: Registering');
    expect(renderToStaticMarkup(<IdentityBadge status="failed" error="Sheet link expired" />)).toContain('Sheet link expired');
  });

  it('generate panel: reference copy, the written prompt shows editable, Generate sheet needs a name', () => {
    const p = { kind: 'character', subjectName: 'Ali', name: 'Injured', description: 'Torn jacket', prompt: null, modelName: 'Nano Banana', lockedNames: ['Jacket'], busy: false, error: null, onName: noop, onDescription: noop, onPrompt: noop, onCancel: noop, onGenerate: noop };
    const html = renderToStaticMarkup(<GenerateSheetPanelView {...p} />);
    expect(html).toContain('Look name');
    expect(html).toContain('Describe the look');
    expect(html).toContain('Claude turns this into the sheet prompt. You can edit it before generating.');
    expect(html).toContain('The locked Jacket sheet is attached automatically.');
    expect(html).toContain('One image: front (no head), back, face');
    expect(html).not.toContain('Sheet prompt');
    const written = renderToStaticMarkup(<GenerateSheetPanelView {...p} prompt="A sheet of Ali" />);
    expect(written).toContain('A sheet of Ali');
    expect(written).toContain('k-input k-input--area');
    expect(renderToStaticMarkup(<GenerateSheetPanelView {...p} name=" " />)).toMatch(/<button[^>]*disabled[^>]*>.*Generate sheet<\/button>/);
    expect(renderToStaticMarkup(<GenerateSheetPanelView {...p} kind="prop" />)).toContain('Variant name');
  });

  const list = { lookIds: ['l1'], busy: false, error: null, onAddGenerate: noop, onAddUpload: noop, renderRow: (id: string, _shown: boolean, chips: ReactNode) => <i>{id}{chips}</i> };
  const addChip = (disabled: boolean, label: string, name: string) => new RegExp(`<span class="k-mini k-mini--add nodrag"[^>]*aria-expanded="false"[^>]*aria-disabled="${disabled}" aria-label="${name}"[^>]*>${label}</span>`);

  it('look list: the dashed + Look chip opens the menu (no name field on the node)', () => {
    const html = renderToStaticMarkup(<LookListView {...list} />);
    expect(html).toMatch(addChip(false, '\\+ Look', 'Add look'));
    expect(html).toMatch(/aria-haspopup="menu"/);
    expect(html).not.toContain('New look name');
    expect(renderToStaticMarkup(<LookListView {...list} busy />)).toMatch(addChip(true, '\\+ Look', 'Add look'));
  });

  it('look list: locations and props add a + Variant', () => {
    expect(renderToStaticMarkup(<LookListView {...list} kind="prop" />)).toMatch(addChip(false, '\\+ Variant', 'Add variant'));
  });

  it('add menu: the two choices of the reference, closed until the chip is pressed', () => {
    expect(renderToStaticMarkup(<AddVariantMenu label="+ Look" onGenerate={noop} onUpload={noop} />)).not.toContain('role="menu"');
    expect(defaultLookName('character', 1)).toBe('Look 2');
    expect(defaultLookName('prop', 0)).toBe('Variant 1');
  });

  it('look list: one chip per look; only the selected look gets the chips, the first by default', () => {
    const renderRow = (id: string, shown: boolean, chips: ReactNode) => (
      <b data-row={id} data-shown={String(shown)}>
        {chips}
      </b>
    );
    const renderChip = (id: string, on: boolean) => <u data-chip={id} data-on={String(on)} />;
    const first = renderToStaticMarkup(<LookListView {...list} lookIds={['l1', 'l2']} renderRow={renderRow} renderChip={renderChip} />);
    expect(first).toMatch(/<b data-row="l1" data-shown="true"><div[^>]*><u data-chip="l1" data-on="true"><\/u><u data-chip="l2" data-on="false"><\/u>/);
    expect(first).toContain('<b data-row="l2" data-shown="false"></b>');
    const second = renderToStaticMarkup(<LookListView {...list} lookIds={['l1', 'l2']} selected="l2" renderRow={renderRow} renderChip={renderChip} />);
    expect(second).toContain('<b data-row="l1" data-shown="false"></b>');
    expect(second).toMatch(/<u data-chip="l2" data-on="true">/);
    // An unknown selection (a deleted look) falls back to the first.
    expect(renderToStaticMarkup(<LookListView {...list} lookIds={['l1', 'l2']} selected="gone" renderRow={renderRow} renderChip={renderChip} />)).toContain('data-row="l1" data-shown="true"');
  });

  it('look list: no looks yet draws No sheet yet with Upload and Generate with AI (W13), and no chips', () => {
    const html = renderToStaticMarkup(<LookListView {...list} lookIds={[]} />);
    expect(html).toContain('No sheet yet');
    expect(html).toContain('Upload');
    expect(html).toContain('Generate with AI');
    expect(html).toContain('One image per variant.');
    expect(html).not.toContain('k-mini--add');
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

  it('a look carries its voice reference; a location counts the scenes set there (A-30)', () => {
    const store = seeded();
    applyFrame(store, frame(2, [
      ev('look.upserted', 'l1', { voice_ref_asset_id: 'v1' }),
      ev('scene.upserted', 'sc1', { location_subject_id: 's1' }),
      ev('scene.upserted', 'sc2', { location_subject_id: 's1' }),
      ev('scene.upserted', 'sc3', { location_subject_id: 'other' }),
    ]));
    expect([selectLookView(store.getState(), 'l1').voiceRefAssetId, selectLookView(store.getState(), 'l2').voiceRefAssetId]).toEqual(['v1', '']);
    expect([scenesUsingSubject(store.getState(), 's1'), scenesUsingSubject(store.getState(), 'nobody')]).toEqual([2, 0]);
  });

  it('an identity update changes only its look view', () => {
    const store = seeded();
    const l2 = selectLookView(store.getState(), 'l2');
    applyFrame(store, frame(2, [ev('identity.updated', 'i1', { look_id: 'l1', provider: 'byteplus', status: 'failed', error: { code: 'x', message: 'nope' } })]));
    expect(selectLookView(store.getState(), 'l1')).toMatchObject({ identityStatus: 'failed', identityError: 'nope' });
    expect(shallow(l2, selectLookView(store.getState(), 'l2'))).toBe(true);
  });

  it('sheet header status: Locked, Generating, Ready, else No sheet', () => {
    const store = seeded();
    // l1: current take t1 is ready; l2: no take yet.
    expect([sheetCardState(store.getState(), 'l1'), sheetCardState(store.getState(), 'l2')]).toEqual(['ready', '']);
    expect([sheetStatus(store.getState(), 'l1'), sheetStatus(store.getState(), 'l2'), sheetStatus(store.getState(), '')]).toEqual(['ready', 'none', 'none']);
    applyFrame(store, frame(2, [ev('take.upserted', 't2', { card_id: 'c2', number: 1, status: 'generating', output_asset_id: null }), ev('card.upserted', 'c2', { current_take_id: 't2' })]));
    expect(sheetStatus(store.getState(), 'l2')).toBe('generating');
    applyFrame(store, frame(3, [ev('attempt.updated', 'a1', { take_id: 't2', number: 1, state: 'failed' })]));
    expect(sheetStatus(store.getState(), 'l2')).toBe('none');
    applyFrame(store, frame(4, [ev('look.upserted', 'l1', { locked_at: 9 })]));
    expect(sheetStatus(store.getState(), 'l1')).toBe('locked');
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

describe('sheet panel model pick (PV2)', () => {
  const m = (id: string) => ({ id, modality: 'image', displayName: id }) as unknown as CatalogModelsResult['models'][number];
  const cat = (a: boolean, b: boolean) =>
    ({
      models: [m('a'), m('b')],
      availability: [
        { modelId: 'a', provider: 'p', available: a },
        { modelId: 'b', provider: 'p', available: b },
      ],
    }) as unknown as CatalogModelsResult;
  it('omits a model that is switched off or unavailable', () => {
    expect(pickSheetModel(cat(true, true))?.id).toBe('a');
    expect(pickSheetModel(cat(false, true))?.id).toBe('b');
    expect(pickSheetModel(cat(false, false))).toBeUndefined();
  });
});
