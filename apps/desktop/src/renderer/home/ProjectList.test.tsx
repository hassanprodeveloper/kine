import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ProjectRegistryEntry } from '@kine/schema';
import { ProjectRow } from './ProjectList';

const project: ProjectRegistryEntry = { id: '01JZ0000000000000000000000', name: 'Night Train', absPath: '/p', lastOpenedAt: null, thumbnailRel: null, progress: null, pausedReason: null, missing: false };
const noop = (): void => undefined;
const row = (p: Partial<ProjectRegistryEntry>, onResume?: () => void): string =>
  renderToStaticMarkup(
    <ProjectRow project={{ ...project, ...p }} mode="view" draft="" onDraft={noop} onOpen={noop} onStartRename={noop} onStartTrash={noop} onCancel={noop} onSubmitRename={noop} onConfirmTrash={noop} {...(onResume ? { onResume } : {})} />,
  );

describe('Resume on a project row', () => {
  it('shows only for a paused project, beside the badge', () => {
    expect(row({ pausedReason: 'quota' }, noop)).toContain('aria-label="Resume Night Train"');
    expect(row({}, noop)).not.toContain('Resume');
  });

  it('calls onResume from the button (the Home handler sends project.resume)', () => {
    const onResume = vi.fn();
    const el = ProjectRow({ project: { ...project, pausedReason: 'quota' }, mode: 'view', draft: '', onDraft: noop, onOpen: noop, onStartRename: noop, onStartTrash: noop, onCancel: noop, onSubmitRename: noop, onConfirmTrash: noop, onResume });
    const found: Array<{ props: { 'aria-label'?: string; onClick?: () => void } }> = [];
    const walk = (n: unknown): void => {
      if (n === null || typeof n !== 'object') return;
      const e = n as { props?: { children?: unknown; 'aria-label'?: string; onClick?: () => void } };
      if (e.props?.['aria-label'] === 'Resume Night Train') found.push(e as never);
      const c = e.props?.children;
      (Array.isArray(c) ? c : [c]).forEach(walk);
    };
    walk(el);
    found[0]!.props.onClick!();
    expect(onResume).toHaveBeenCalledTimes(1);
  });
});
