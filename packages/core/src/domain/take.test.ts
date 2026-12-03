import { describe, expect, it } from 'vitest';
import { modelShortName, takeFileName, takeLabel, takeRelPath } from './take';

describe('take naming (10 §3)', () => {
  it('derives model-short from the manifest id', () => {
    expect(modelShortName('seedance-2.5')).toBe('seedance-2-5');
    expect(modelShortName('kling-3.0-omni')).toBe('kling-3-0-omni');
  });
  it('pads take numbers', () => {
    expect(takeLabel(1)).toBe('T01');
    expect(takeLabel(12)).toBe('T12');
  });
  it('builds the file name', () => {
    expect(takeFileName({ number: 2, kind: 'draft', resolution: '480p', modelId: 'seedance-2.5' })).toBe('T02_draft_480p_seedance-2-5.mp4');
    expect(takeFileName({ number: 1, kind: 'standard', resolution: '720p', modelId: 'seedance-2.5' })).toBe('T01_std_720p_seedance-2-5.mp4');
    expect(takeFileName({ number: 3, kind: 'final', resolution: '1080p', modelId: 'seedance-2.5' })).toBe('T03_final_1080p_seedance-2-5.mp4');
  });
  it('builds the project-relative path from the scene and shot folders', () => {
    expect(
      takeRelPath({ sceneFolder: 'S012_rooftop', shotFolder: 'SH03', number: 1, kind: 'standard', resolution: '720p', modelId: 'seedance-2.5' }),
    ).toBe('scenes/S012_rooftop/SH03/takes/T01_std_720p_seedance-2-5.mp4');
  });
});
