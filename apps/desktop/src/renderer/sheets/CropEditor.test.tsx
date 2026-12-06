import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LookSetCropsPayloadSchema } from '@kine/schema';
import { CropEditorView, DEFAULT_CROPS, cropsPayload } from './CropEditor';

const L = '01JZZZZZZZZZZZZZZZZZZZZZZ1';
const noop = () => undefined;

describe('CropEditor (V14-T03)', () => {
  it('shows three boxes with Save', () => {
    const html = renderToStaticMarkup(<CropEditorView src="x.png" crops={DEFAULT_CROPS} busy={false} error={null} onChange={noop} onReset={noop} onSave={noop} onCancel={noop} />);
    expect(html.match(/data-testid="crop-box"/g)).toHaveLength(3);
    expect(html).toContain('Save');
    expect(html.match(/aria-label="(Headshot|Front body|Back) [xywh] %"/g)).toHaveLength(12);
  });
  it('Save sends look.setCrops with the three boxes', () => {
    expect(LookSetCropsPayloadSchema.safeParse(cropsPayload(L, DEFAULT_CROPS)).success).toBe(true);
  });
});
