import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ScenePanel } from './design/ScenePanel';
import { blockedReason } from './blocked';

vi.mock('../kine', () => ({ getKine: () => ({ command: vi.fn(), query: vi.fn() }) }));

const base = {
  heading: 'S01 · Test', slugline: '', facts: [], summary: '', sceneText: [], characters: [], locationAndProps: [], filmLook: '', exchanges: [], draft: '',
  onDraftChange: () => undefined, onSend: () => undefined, onUndo: () => undefined, onApprove: () => undefined, onGenerateVideos: () => undefined, onClose: () => undefined,
  shotsSkill: null, editSkill: null,
};

describe('blocked-reason tooltips (ST-10)', () => {
  it('picks the blockedBy reason of the command for the scene', () => {
    const next = [{ command: 'shots.generateDrafts', scope: { type: 'scene' as const, id: 's1' }, blockedBy: { stage: 'scene', reason: 'Approve this scene first.' } }];
    expect(blockedReason(next, 'shots.generateDrafts', 's1')).toBe('Approve this scene first.');
    expect(blockedReason([{ ...next[0]!, blockedBy: { stage: 'scenes', reason: 'Check the scenes first.' } }], 'shots.generateDrafts', 's1')).toBe('Check the scenes first.');
  });

  it('a disabled Generate videos button shows its reason', () => {
    const out = renderToStaticMarkup(<ScenePanel {...base} approved={false} generateBlockedReason="Check the scenes first." />);
    expect(out).toContain('disabled');
    expect(out).toContain('role="tooltip"');
    expect(out).toContain('Check the scenes first.');
    expect(out).toMatch(/aria-describedby="scene-generate-locked [^"]+"/);
    expect(out).toContain('id="scene-generate-locked"');
    expect(out).toMatch(/<span[^>]*style="flex:1"/);
    expect(out).toContain('display:inline-flex;flex:1');
  });

  it('an enabled Generate videos button shows the quote', () => {
    const out = renderToStaticMarkup(<ScenePanel {...base} approved generateQuote="price unknown" />);
    expect(out).toContain('price unknown');
    expect(out).toContain('role="tooltip"');
    expect(out).toMatch(/<span[^>]*style="flex:1"/);
  });
});

describe('plan block reason (V6-T10)', () => {
  it('reads a plan blockedBy and ignores others', async () => {
    const { planBlockReason } = await import('./blocked');
    const mk = (stage: string) => [{ command: 'shots.generateDrafts', scope: { type: 'scene' as const, id: 's1' }, blockedBy: { stage, reason: "Confirm this scene's plan first." } }];
    expect(planBlockReason(mk('plan'), 's1')).toBe("Confirm this scene's plan first.");
    expect(planBlockReason(mk('scene'), 's1')).toBeNull();
    expect(planBlockReason(mk('plan'), 's2')).toBeNull();
  });
});

describe('provider block reason (V17-T10)', () => {
  it('a provider blockedBy reason is the Generate tooltip text', () => {
    const reason = 'Add a Kling key in Providers first.';
    const next = [{ command: 'shots.generateDrafts', scope: { type: 'scene' as const, id: 's1' }, blockedBy: { stage: 'provider', reason } }];
    const shown = blockedReason(next, 'shots.generateDrafts', 's1');
    expect(shown).toBe(reason);
    const out = renderToStaticMarkup(<ScenePanel {...base} approved={false} generateBlockedReason={shown} />);
    expect(out).toContain('role="tooltip"');
    expect(out).toContain(reason);
  });
});
