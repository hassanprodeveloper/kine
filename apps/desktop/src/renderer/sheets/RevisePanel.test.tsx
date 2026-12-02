import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SheetRevisePayloadSchema } from '@kine/schema';
import { INSPECTING, issueId, RevisePanelView, revisePayload, type RevisePanelViewProps } from './RevisePanel';

const L = '01JZZZZZZZZZZZZZZZZZZZZZZ1';
const noop = () => undefined;
const base: RevisePanelViewProps = {
  inspecting: false,
  result: null,
  inspectError: null,
  ticked: new Set(),
  instruction: '',
  preset: null,
  models: [{ id: 'm1', name: 'Seedream' }],
  modelId: 'm1',
  busy: false,
  error: null,
  onInspect: noop,
  onTick: noop,
  onInstruction: noop,
  onPreset: noop,
  onModel: noop,
  onCancel: noop,
  onRevise: noop,
};

describe('RevisePanel (DL-98, S19-T07)', () => {
  it('shows the inspecting loader', () => {
    const html = renderToStaticMarkup(<RevisePanelView {...base} inspecting />);
    expect(html).toContain(INSPECTING);
    expect(html).toContain('k-progress');
  });

  it('lists issues as a checklist with suggestions, and the extend presets as toggles', () => {
    const result = { issues: [{ category: 'composition' as const, severity: 'high' as const, note: 'Cropped hand' }], suggestions: ['Show both hands'] };
    const html = renderToStaticMarkup(<RevisePanelView {...base} result={result} ticked={new Set([0])} preset="poses" instruction="x" />);
    expect(html).toContain('Cropped hand');
    expect(html).toContain('Show both hands');
    expect(html).toContain('checked');
    expect(html).toContain('data-preset="poses"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('Revise sheet');
  });

  it('Revise sheet is disabled without an instruction or preset', () => {
    expect(renderToStaticMarkup(<RevisePanelView {...base} />)).toMatch(/<button[^>]*disabled=""[^>]*>Revise sheet/);
    expect(renderToStaticMarkup(<RevisePanelView {...base} instruction="red jacket" />)).not.toMatch(/disabled=""[^>]*>Revise sheet/);
  });

  it('builds a valid sheet.revise payload: revise with issue ids, or extend with a preset', () => {
    const rev = revisePayload({ lookId: L, fromTakeId: L, instruction: ' red jacket ', preset: null, issueIds: [issueId(0), issueId(2)], modelId: 'm1' });
    expect(rev).toMatchObject({ mode: 'revise', instruction: 'red jacket', issueIds: [issueId(0), issueId(2)], modelId: 'm1' });
    expect(SheetRevisePayloadSchema.safeParse(rev).success).toBe(true);
    const ext = revisePayload({ lookId: L, fromTakeId: L, instruction: '', preset: 'turnaround', issueIds: [issueId(0)], modelId: null });
    expect(ext).toEqual({ lookId: L, fromTakeId: L, instruction: 'turnaround', mode: 'extend' });
    expect(SheetRevisePayloadSchema.safeParse(ext).success).toBe(true);
  });
});
