import { renderToStaticMarkup } from 'react-dom/server';
import { shallow } from 'zustand/shallow';
import { describe, expect, it } from 'vitest';
import { applyFrame, createKineStore } from '../store';
import { IdentityBadge } from './IdentityBadge';
import { LookLockPayloadSchema, type CatalogModelsResult } from '@kine/schema';
import { LockDialogView, lockPayload, REAL_PERSON_NOTICE, showRegisterToggle } from './LockDialog';
import { nextVariantName, previewKind, SheetPreview, unlockPayload } from './VariantSection';
import { defaultSheetModel, GenerateSheetPanelView, panelCopy, pickSheetModel, sheetDraftPart } from './GenerateSheetPanel';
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

  it('every field is an input, null ones too; an inferred field shows its hint until edited (DL-86)', () => {
    const inferred: StoredFields = { ...fields, look: { value: 'red jacket', source: 'inferred', missing: false } };
    const html = renderToStaticMarkup(<SubjectFieldsForm kind="character" name="Esme" fields={inferred} busy={false} error={null} onSave={() => Promise.resolve(true)} />);
    // 6 extraction inputs + 6 design-card inputs (V4-T07)
    expect(html.match(/<input|<textarea/g)).toHaveLength(12);
    expect(html.match(/Inferred from the script/g)).toHaveLength(1);
    expect(html).toContain('data-testid="inferred-look"');
    expect(renderToStaticMarkup(<SubjectFieldsForm kind="character" name="Esme" fields={fields} busy={false} error={null} onSave={() => Promise.resolve(true)} />)).not.toContain('Inferred from the script');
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
    expect(renderToStaticMarkup(<LockDialogView {...base} />)).toMatch(/<button[^>]*aria-label="Take"/);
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

  it('generate panel: model choice, required description, two steps (DL-85)', () => {
    const draft = { description: 'Torn jacket', modelId: null, prompt: null, status: 'idle' as const, error: null };
    const models = [{ id: 'nano-banana', name: 'Nano Banana' }];
    const p = { kind: 'character', draft, models, modelId: 'nano-banana', lockedNames: ['Jacket'], onDescription: noop, onModel: noop, onPrompt: noop, onCancel: noop, onWritePrompt: noop, onGenerate: noop };
    const html = renderToStaticMarkup(<GenerateSheetPanelView {...p} />);
    expect(html).not.toContain('Look name');
    expect(html).toContain('react-aria-Select');
    expect(html).toContain('Nano Banana');
    expect(html).toContain('Describe the look');
    expect(html).toContain('The locked Jacket sheet is attached automatically.');
    expect(html).toContain('One image: front (no head), back, face');
    expect(html).not.toContain('Sheet prompt');
    expect(html).toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Generate sheet(?:<\/span>)?<\/button>/);
    expect(html).not.toMatch(/<button[^>]*disabled[^>]*>Generate prompt<\/button>/);
    expect(renderToStaticMarkup(<GenerateSheetPanelView {...p} draft={{ ...draft, description: ' ' }} />)).toMatch(/<button[^>]*disabled[^>]*>Generate prompt<\/button>/);
    const writing = renderToStaticMarkup(<GenerateSheetPanelView {...p} draft={{ ...draft, status: 'writing' }} />);
    expect(writing).toContain('Claude is writing the prompt…');
    expect(writing).toContain('role="progressbar"');
    expect(writing).toContain('data-indeterminate="true"');
    const ready = renderToStaticMarkup(<GenerateSheetPanelView {...p} draft={{ ...draft, status: 'ready', prompt: 'A sheet of Ali' }} />);
    expect(ready).toContain('A sheet of Ali');
    expect(ready).not.toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Generate sheet(?:<\/span>)?<\/button>/);
    const none = renderToStaticMarkup(<GenerateSheetPanelView {...p} models={[]} modelId={null} />);
    expect(none).toContain('Providers');
    expect(none).toMatch(/<button[^>]*disabled[^>]*>Generate prompt<\/button>/);
    expect(none).toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>).)*Generate sheet(?:<\/span>)?<\/button>/);
    expect(none).toContain('No image model chosen');
    expect(renderToStaticMarkup(<GenerateSheetPanelView {...p} kind="prop" />)).toContain('Describe the variant');
    expect(panelCopy('character', 'Ali', 'Variant 2').title).toBe('Generate sheet · Ali · Variant 2');
  });

  it('add variant: "Variant <n>", n one more than the highest number used', () => {
    expect(nextVariantName([])).toBe('Variant 1');
    expect(nextVariantName(['Variant 1', 'Variant 2'])).toBe('Variant 3');
    expect(nextVariantName(['Variant 1', 'Variant 4', 'default', 'Look 9'])).toBe('Variant 5');
  });

  it('preview: empty says No sheet yet; generating shows the indeterminate bar; failed shows Retry; an image has no badge or take count', () => {
    expect(previewKind('', '')).toBe('empty');
    expect(previewKind('generating', '')).toBe('generating');
    expect(previewKind('failed', 'a1')).toBe('failed');
    expect(previewKind('ready', 'a1')).toBe('image');
    const p = { src: 'x.png', name: 'Variant 2', onOpen: noop, onRetry: noop };
    expect(renderToStaticMarkup(<SheetPreview {...p} kind="empty" />)).toContain('No sheet yet');
    const gen = renderToStaticMarkup(<SheetPreview {...p} kind="generating" />);
    expect(gen).toContain('role="progressbar"');
    expect(gen).toContain('data-indeterminate="true"');
    expect(gen).toContain('Generating');
    expect(renderToStaticMarkup(<SheetPreview {...p} kind="failed" errorMessage="Provider error" />)).toMatch(/Provider error[\s\S]*Retry/);
    const img = renderToStaticMarkup(<SheetPreview {...p} kind="image" />);
    expect(img).toContain('<img');
    expect(img).toContain('src="x.png"');
    expect(img).not.toContain('k-badge');
    expect(img).not.toMatch(/take/i);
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
  it('defaults to the last used model, else the first', () => {
    const ms = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
    expect(defaultSheetModel(ms, 'b')).toBe('b');
    expect(defaultSheetModel(ms, 'gone')).toBe('a');
    expect(defaultSheetModel([], null)).toBeNull();
  });
  it('falls back to the Settings default image model when usable, before the first (DL-102)', () => {
    const ms = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
    expect(defaultSheetModel(ms, null, 'b')).toBe('b');
    expect(defaultSheetModel(ms, 'a', 'b')).toBe('a');
    expect(defaultSheetModel(ms, null, 'gone')).toBe('a');
  });
});

describe('generate panel Draft first (V4-T11)', () => {
  const draft = { description: 'x', modelId: null, prompt: 'p', status: 'ready' as const, error: null };
  const base = { kind: 'character', draft, models: [{ id: 'm', name: 'M' }], modelId: 'm', lockedNames: [], onDescription: noop, onModel: noop, onPrompt: noop, onCancel: noop, onWritePrompt: noop, onGenerate: noop };
  it('shows the box with the quote lines', () => {
    const html = renderToStaticMarkup(<GenerateSheetPanelView {...base} draftFirst={{ checked: true, hasSize: true, lines: ['Draft: ~1 credits', 'Final: ~2 credits'], onChange: noop }} />);
    expect(html).toContain('Draft first');
    expect(html).toContain('Final: ~2 credits');
    expect(html).not.toContain('This model has no draft size');
  });
  it('a model without a size param shows the hint and an unchecked box', () => {
    const html = renderToStaticMarkup(<GenerateSheetPanelView {...base} draftFirst={{ checked: true, hasSize: false, lines: [], onChange: noop }} />);
    expect(html).toContain('This model has no draft size');
    expect(html).not.toMatch(/<input[^>]*checked/);
  });
  it('sheet payload carries draft only when it differs from the default', () => {
    expect(sheetDraftPart(false, true)).toEqual({ draft: false });
    expect(sheetDraftPart(true, true)).toEqual({});
  });
});
