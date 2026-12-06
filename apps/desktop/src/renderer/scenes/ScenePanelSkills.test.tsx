// S6-T27 (SK1, W18, W20, Q21): the scene panel hands its design panel a Shots skill picker (step `scene.splitShots`) and a Skills
// picker (step `scene.edit`), each scoped to the scene id; `skill.select` itself is covered by useSkillSelection.test.ts.
import { isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { SceneDetailResult } from '@kine/schema';

const h = vi.hoisted(() => ({ panel: { current: null as null | { shotsSkill: ReactNode; editSkill: ReactNode } } }));
vi.mock('../kine', () => ({ getKine: () => ({ command: vi.fn(), query: vi.fn() }) }));
vi.mock('./design/ScenePanel', () => ({
  ScenePanel: (p: { shotsSkill: ReactNode; editSkill: ReactNode }) => {
    h.panel.current = p;
    return <aside />;
  },
}));

import { ScenePanelBody, sceneSkillScope } from './ScenePanelLive';

const detail = { id: 's5', number: 5, name: 'X', approved: true, characters: [], props: [], location: null, text: null, filmLook: { overridden: false } } as unknown as SceneDetailResult;

describe('scene panel skill pickers (Q21)', () => {
  it('scope is the scene id with its step', () => {
    expect(sceneSkillScope('p1', 's5', 'scene.splitShots')).toEqual({ projectId: 'p1', targetId: 's5', stepId: 'scene.splitShots' });
  });
  it('the body passes a Shots skill and a Skills picker scoped to the scene', () => {
    renderToStaticMarkup(<ScenePanelBody detail={detail} projectId="p1" />);
    const shots = h.panel.current!.shotsSkill;
    const edit = h.panel.current!.editSkill;
    expect(isValidElement(shots) && (shots.props as { label: string; scope: unknown })).toMatchObject({ label: 'Shots skill', scope: { targetId: 's5', stepId: 'scene.splitShots' } });
    expect(isValidElement(edit) && (edit.props as { label: string; scope: unknown })).toMatchObject({ label: 'Skills', scope: { targetId: 's5', stepId: 'scene.edit' } });
  });
  it('the design panel draws the slots beside Generate videos and before Send', async () => {
    const { ScenePanel } = await vi.importActual<typeof import('./design/ScenePanel')>('./design/ScenePanel');
    const base = { heading: 'h', slugline: '', facts: [], summary: '', sceneText: [], characters: [], locationAndProps: [], filmLook: '', exchanges: [], draft: '', onDraftChange() {}, onSend() {}, onUndo() {}, onApprove() {}, onGenerateVideos() {}, onClose() {} };
    const on = renderToStaticMarkup(<ScenePanel {...base} approved shotsSkill={<i data-t="shots" />} />);
    expect(on.indexOf('data-t="shots"')).toBeLessThan(on.indexOf('Generate videos'));
    const off = renderToStaticMarkup(<ScenePanel {...base} approved={false} editSkill={<i data-t="edit" />} />);
    expect(off).toContain('data-t="edit"');
    expect(off.indexOf('data-t="edit"')).toBeLessThan(off.indexOf('<span>Send</span>'));
  });
});
