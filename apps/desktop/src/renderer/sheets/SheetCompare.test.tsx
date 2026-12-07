import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LookLockPayloadSchema } from '@kine/schema';
import { ReplaceSheetView, SheetCompareView, versionLabel, versionTitle, type SheetVersion } from './SheetCompare';
import { companionCardId, shotsUsingLook, useVersionPayload, versionsOf, VersionStrip } from './VariantSection';

const v1: SheetVersion = { id: 't1', number: 1, assetId: 'a1', model: 'seedream-4.0' };
const v2: SheetVersion = { id: 't2', number: 2, assetId: 'a2', model: '' };
const noop = () => undefined;

describe('sheet versions (DL-98, S19-T06)', () => {
  it('labels v01 and titles with the model', () => {
    expect(versionLabel(2)).toBe('v02');
    expect(versionTitle(v1)).toBe('v01 · seedream-4.0');
    expect(versionTitle(v2)).toBe('v02');
  });

  it('the strip marks the locked version', () => {
    const html = renderToStaticMarkup(<VersionStrip label="Versions" versions={[v1, v2]} lockedAssetId="a1" src={(a) => a} onPick={noop} />);
    expect(html.match(/k-take--selected/g)).toHaveLength(1);
    expect(html).toContain('data-version="v01"');
    expect(html).toContain('aria-label="v01 · seedream-4.0"');
    expect(html).toContain('aria-checked="true"');
    expect(renderToStaticMarkup(<VersionStrip label="Versions" versions={[]} lockedAssetId="" src={(a) => a} onPick={noop} />)).toBe('');
  });

  it('compare shows both versions and the two buttons', () => {
    const html = renderToStaticMarkup(<SheetCompareView chosen={v2} locked={v1} src={(a) => a} busy={false} error={null} onUse={noop} onKeep={noop} />);
    expect(html.match(/data-testid="compare-side"/g)).toHaveLength(2);
    expect(html).toContain('Use this version');
    const view = renderToStaticMarkup(<SheetCompareView chosen={v2} locked={v1} src={(a) => a} busy={false} error={null} canUse={false} onUse={noop} onKeep={noop} />);
    expect(view).not.toContain('Use this version');
    expect(view).toContain('Keep current');
    expect(html).toContain('Keep current');
  });

  it('the confirm lists the shots', () => {
    const html = renderToStaticMarkup(<ReplaceSheetView shots={['SH01', 'SH03']} busy={false} onCancel={noop} onReplace={noop} />);
    expect(html).toContain('Replace sheet? These shots keep their finished takes; new generations use the new sheet.');
    expect(html).toContain('<li>SH01</li><li>SH03</li>');
  });

  it('look.lock payloads satisfy the schema, with and without confirm', () => {
    const id = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
    expect(LookLockPayloadSchema.safeParse(useVersionPayload(id, id)).success).toBe(true);
    expect(useVersionPayload(id, id, true)).toMatchObject({ confirm: true });
    expect(useVersionPayload(id, id)).not.toHaveProperty('confirm');
  });

  it('selectors: ready versions, companion card, shots using a look', () => {
    const takes = { a: { card_id: 'c', status: 'ready', output_asset_id: 'x', number: 2, model_id: 'm' }, b: { card_id: 'c', status: 'ready', output_asset_id: 'y', number: 1, model_id: null }, d: { card_id: 'c', status: 'failed', output_asset_id: null, number: 3 } };
    expect(versionsOf(takes, 'c').map((v) => [v.number, v.model])).toEqual([[1, ''], [2, 'm']]);
    expect(companionCardId({ c1: { kind: 'sheet', look_id: 'l' }, c2: { kind: 'sheet_companion', look_id: 'l' } }, 'l')).toBe('c2');
    expect(shotsUsingLook({ shotLooks: { 's:x': { shot_id: 's', look_id: 'l' }, 'q:x': { shot_id: 'q', look_id: 'm' } }, shots: { s: { folder_name: 'SH02' } } }, 'l')).toEqual(['SH02']);
  });
});
