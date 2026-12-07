import { describe, expect, it } from 'vitest';
import { modelHealth } from './health';

const m = (id: string, provider: 'byteplus' | 'kling', status: 'ga' | 'preview' | 'deprecated', modality: 'image' | 'video' = 'video') => ({ id, provider, modality, status });
const cat = [m('seedance-1', 'byteplus', 'deprecated'), m('seedance-2', 'byteplus', 'ga'), m('seedance-3', 'byteplus', 'ga'), m('seedream-1', 'byteplus', 'ga', 'image'), m('kling-1', 'kling', 'ga'), m('kling-2', 'kling', 'deprecated'), m('kling-p', 'kling', 'preview')];

describe('modelHealth', () => {
  it('flags a deprecated manifest with the same provider and kind newest ga', () => {
    expect(modelHealth(cat, 'seedance-1')).toEqual({ health: 'deprecated', replacementModelId: 'seedance-3' });
  });
  it('flags an unknown id as removed with a replacement from its provider', () => {
    expect(modelHealth(cat, 'seedance-0')).toEqual({ health: 'removed', replacementModelId: 'seedance-3' });
  });
  it('flags without replacement when none exists', () => {
    expect(modelHealth([m('x-1', 'byteplus', 'deprecated')], 'x-1')).toEqual({ health: 'deprecated' });
    expect(modelHealth(cat, 'nothing-9')).toEqual({ health: 'removed' });
  });
  it('ga, preview and no model are ok', () => {
    expect(modelHealth(cat, 'seedance-2').health).toBe('ok');
    expect(modelHealth(cat, 'kling-p').health).toBe('ok');
    expect(modelHealth(cat, null).health).toBe('ok');
  });
});
