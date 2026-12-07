// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ScenePlanSchema, type ScenePlan } from '@kine/schema';
import { CONFIRM_TEXT, CoverageNotes, PlanConfirmDialog, PlanForm, PlanTab, PlanView, REOPEN_PLAN_TEXT, draftFromPlan, emptyPlanDraft, moveRow, planCommand, removeRow, savePlanFlow } from './PlanTab';

vi.mock('../kine', () => ({ getKine: () => ({ command: vi.fn(), query: vi.fn(() => Promise.resolve({ warnings: [] })) }) }));

const plan: ScenePlan = {
  intent: 'Show the fear closing in.',
  coverage: [
    { purpose: 'Establish the boat', framing: 'wide', camera: { kind: 'static' }, reason: 'Sets the space' },
    { purpose: 'Ali sees the fog', framing: 'close', camera: { kind: 'move', move: 'dolly_in' }, reason: 'Pushes toward fear' },
  ],
  signatureShot: { index: 1, reason: 'The hero push' },
  moveVariety: 'One static, one dolly.',
};

describe('Plan tab (SB-08)', () => {
  it('empty state offers Write with Claude and Write by hand; no bible disables the first with the tooltip text', () => {
    const on = renderToStaticMarkup(<PlanTab sceneId="s1" projectId="p1" plan={null} planStage={null} hasBible onChanged={vi.fn()} />);
    expect(on).toContain('No plan yet.');
    expect(on).toContain('Write with Claude');
    expect(on).toContain('Write by hand');
    expect(on).not.toMatch(/<button[^>]*disabled=""[^>]*>Write with Claude/);
    const off = renderToStaticMarkup(<PlanTab sceneId="s1" projectId="p1" plan={null} planStage={null} hasBible={false} onChanged={vi.fn()} />);
    expect(off).toMatch(/<button[^>]*disabled=""[^>]*>Write with Claude/);
    expect(off).not.toContain('Write the scene bible first.'); // the Tooltip text renders on hover/focus only (kit TooltipTrigger)
  });

  it('Write with Claude sends scene.writePlan {sceneId} then refetches', async () => {
    const send = vi.fn().mockResolvedValue({});
    const done = vi.fn();
    expect(await planCommand('scene.writePlan', { sceneId: 's1' }, send, done)).toEqual({ ok: true });
    expect(send).toHaveBeenCalledWith('scene.writePlan', { sceneId: 's1' });
    expect(done).toHaveBeenCalledTimes(1);
    const bad = vi.fn().mockRejectedValue(new Error('no_bible: x'));
    expect(await planCommand('scene.writePlan', { sceneId: 's1' }, bad, done)).toEqual({ error: 'no_bible: x' });
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('a plan renders every coverage row with its lock label, the signature badge, status and variety', () => {
    const out = renderToStaticMarkup(<PlanView plan={plan} status="Waiting for you" />);
    expect(out).toContain('Waiting for you');
    expect(out).toContain('Show the fear closing in.');
    expect(out.match(/data-testid="plan-row"/g)).toHaveLength(2);
    expect(out).toContain('Static camera');
    expect(out).toContain('Dolly in');
    expect(out.match(/Signature/g)).toHaveLength(1);
    expect(out).toContain('One static, one dolly.');
  });

  it('Edit → Save sends a valid plan with exactly one lock per row; an invalid draft sends nothing', async () => {
    const send = vi.fn().mockResolvedValue({});
    const done = vi.fn();
    expect(await savePlanFlow('s1', draftFromPlan(plan), send, done)).toEqual({ ok: true });
    const sent = send.mock.calls[0]![1] as { sceneId: string; plan: ScenePlan };
    expect(ScenePlanSchema.safeParse(sent.plan).success).toBe(true);
    expect(sent.plan.coverage.every((c) => c.camera.kind === 'static' || ('move' in c.camera && typeof c.camera.move === 'string'))).toBe(true);
    expect(sent.plan.coverage.map((c) => Object.keys(c.camera).length)).toEqual([1, 2]);
    const send2 = vi.fn();
    expect('error' in (await savePlanFlow('s1', emptyPlanDraft(), send2, done))).toBe(true);
    expect(send2).not.toHaveBeenCalled();
    const form = renderToStaticMarkup(<PlanForm draft={draftFromPlan(plan)} error={null} busy={false} onChange={vi.fn()} onSave={vi.fn()} onCancel={vi.fn()} />);
    expect(form.match(/aria-label="Camera \d"/g)).toHaveLength(2);
    expect(form).toContain('Static camera');
    expect(form.match(/type="radio"/g)).toHaveLength(2);
    expect(form).toContain('Move up');
  });

  it('move and remove keep the signature on its row', () => {
    const d = draftFromPlan(plan);
    expect(moveRow(d, 1, -1).signature).toBe(0);
    expect(removeRow(d, 0).signature).toBe(0);
    expect(removeRow(d, 1).signature).toBeNull();
  });

  it('the dialogs say the drawn words; Confirm/Reopen buttons follow the status', async () => {
    for (const [confirmed, text, title] of [[false, CONFIRM_TEXT, 'Confirm plan?'], [true, REOPEN_PLAN_TEXT, 'Reopen plan?']] as const) {
      const host = document.createElement('div');
      document.body.append(host);
      const root = createRoot(host);
      await act(async () => root.render(<PlanConfirmDialog confirmed={confirmed} onCancel={vi.fn()} onConfirm={vi.fn()} />));
      const dlg = document.querySelector('[role="alertdialog"]');
      expect(dlg?.textContent).toContain(text);
      expect(dlg?.textContent).toContain(title);
      await act(async () => root.unmount());
    }
    const waiting = renderToStaticMarkup(<PlanTab sceneId="s1" projectId="p1" plan={plan} planStage="awaiting_confirmation" hasBible onChanged={vi.fn()} />);
    expect(waiting).toContain('Confirm plan');
    expect(waiting).not.toContain('Reopen plan');
    const done = renderToStaticMarkup(<PlanTab sceneId="s1" projectId="p1" plan={plan} planStage="confirmed" hasBible onChanged={vi.fn()} />);
    expect(done).toContain('Reopen plan');
    expect(done).toContain('Confirmed');
  });

  it('confirm and reopen send their commands and refetch', async () => {
    const send = vi.fn().mockResolvedValue({});
    const done = vi.fn();
    await planCommand('scene.confirmPlan', { sceneId: 's1' }, send, done);
    await planCommand('scene.reopenPlan', { sceneId: 's1' }, send, done);
    expect(send.mock.calls.map((c) => c[0])).toEqual(['scene.confirmPlan', 'scene.reopenPlan']);
    expect(done).toHaveBeenCalledTimes(2);
  });

  it('coverage warnings show their messages and hide when none', () => {
    expect(renderToStaticMarkup(<CoverageNotes warnings={[]} />)).toBe('');
    const out = renderToStaticMarkup(<CoverageNotes warnings={[{ code: 'few_moves', message: 'Only 1 distinct move.' }]} />);
    expect(out).toContain('Coverage notes');
    expect(out).toContain('Only 1 distinct move.');
  });
});
