import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { StageStrip, type StageItem } from './StageStrip';
import { reopenFlow } from './ScenePanelLive';
import { REOPEN_TEXT } from './design/ReopenSceneDialog';

vi.mock('../kine', () => ({ getKine: () => ({ command: vi.fn(), query: vi.fn() }) }));

const item = (stage: string, status: StageItem['status'], scope: StageItem['scope'] = 'scene'): StageItem => ({ stage, scope, status, total: 1, counts: {} });

describe('stage strip (ST-09)', () => {
  it('shows each stage with its status', () => {
    const out = renderToStaticMarkup(<StageStrip stages={[item('script', 'confirmed', 'project'), item('scene', 'draft'), item('shot', 'not_started', 'shot')]} />);
    expect(out).toContain('Script · Confirmed');
    expect(out).toContain('Scene · Draft');
    expect(out).toContain('Shot · Not started');
  });

  it('a needs_review stage gets the warning badge', () => {
    const out = renderToStaticMarkup(<StageStrip stages={[item('shot', 'needs_review', 'shot')]} />);
    expect(out).toContain('k-badge--warning');
    expect(out).toContain('Needs review');
  });

  it('reopen sends one scene.reopen, then re-reads stages; a refusal does neither twice', async () => {
    const send = vi.fn(() => Promise.resolve({ id: 's', invalidatedCount: 2 }));
    const done = vi.fn();
    await reopenFlow('s', send, done)();
    expect(send).toHaveBeenCalledWith('s');
    expect(done).toHaveBeenCalledTimes(1);
    const fail = vi.fn(() => Promise.reject(new Error('not_approved: x')));
    const done2 = vi.fn();
    await reopenFlow('s', fail, done2)();
    expect(done2).not.toHaveBeenCalled();
  });

  it('after reopenFlow runs, the re-read stage list renders the needs_review badge', async () => {
    let stages: StageItem[] = [item('shot', 'approved' as StageItem['status'], 'shot')];
    await reopenFlow('s', () => Promise.resolve({}), () => {
      stages = [item('shot', 'needs_review', 'shot')];
    })();
    const out = renderToStaticMarkup(<StageStrip stages={stages} />);
    expect(out).toContain('k-badge--warning');
    expect(out).toContain('Needs review');
  });

  it('the dialog says nothing will rerun by itself', () => {
    // The dialog renders this text in a portal, which static markup cannot draw.
    expect(REOPEN_TEXT).toContain('Nothing will rerun by itself');
  });
});
