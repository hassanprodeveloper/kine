// Skill picker state (11 §5, SK1, SK3): the enabled skills newest first, the saved selection for one step, and one `skill.select` per toggle.
import { useCallback, useEffect, useState } from 'react';
import { getKine } from '../kine';
import { visibleSkills, type SkillRowData } from './SkillList';

/** Where a picker's selection lives: project `kv` with `projectId` + `targetId`, or the Home setting with neither (11 §5). */
export interface SkillScope {
  projectId?: string;
  targetId?: string;
  stepId: string;
}

/** The skills a picker lists: enabled only, newest first (Q28). */
export function enabledSkills(rows: readonly SkillRowData[]): SkillRowData[] {
  return visibleSkills(rows, 'all').filter((r) => r.enabled);
}

/** The saved names that still name an enabled skill, in list order (a disabled or deleted name is dropped, SK3). */
export function selectedNames(rows: readonly SkillRowData[], names: readonly string[]): string[] {
  return enabledSkills(rows).map((r) => r.name).filter((n) => names.includes(n));
}

/** The selection after choosing `name`: toggled, in list order. */
export function toggleName(rows: readonly SkillRowData[], names: readonly string[], name: string): string[] {
  const cur = selectedNames(rows, names);
  return enabledSkills(rows).map((r) => r.name).filter((n) => (n === name ? !cur.includes(n) : cur.includes(n)));
}

/** "Scenes skill · 2" (the trigger of a labelled picker). */
export const pickerLabel = (label: string, count: number): string => `${label} · ${count}`;
/** "2 skills" for the script node's compact picker; empty for none. */
export const compactLabel = (count: number): string => (count === 0 ? '' : count === 1 ? '1 skill' : `${count} skills`);

/** Index of the next focusable item for an arrow key (wraps); -1 when there is none. */
export function nextIndex(key: 'ArrowDown' | 'ArrowUp', current: number, count: number): number {
  if (count === 0) return -1;
  if (current < 0) return key === 'ArrowDown' ? 0 : count - 1;
  return key === 'ArrowDown' ? (current + 1) % count : (current - 1 + count) % count;
}

export const payloadOf = (scope: SkillScope) => ({ ...(scope.projectId !== undefined ? { projectId: scope.projectId } : {}), ...(scope.targetId !== undefined ? { targetId: scope.targetId } : {}), stepId: scope.stepId });

/** The one `skill.select` payload for a toggle: no `projectId` for Home's app setting (11 §5). */
export const selectPayload = (scope: SkillScope, names: string[]) => ({ ...payloadOf(scope), names });

export interface SkillSelection {
  rows: SkillRowData[];
  names: string[];
  toggle(name: string): void;
}

export function useSkillSelection(scope: SkillScope): SkillSelection {
  const [rows, setRows] = useState<SkillRowData[]>([]);
  const [names, setNames] = useState<string[]>([]);
  const { projectId, targetId, stepId } = scope;
  useEffect(() => {
    let live = true;
    const s = { ...(projectId !== undefined ? { projectId } : {}), ...(targetId !== undefined ? { targetId } : {}), stepId };
    void (async () => {
      try {
        const [list, sel] = await Promise.all([getKine().query('skill.list', {}), getKine().query('skill.selection', s)]);
        if (live) {
          setRows(list);
          setNames(sel.names);
        }
      } catch {
        // No list yet: the picker shows "No skills yet".
      }
    })();
    return () => {
      live = false;
    };
  }, [projectId, targetId, stepId]);
  const toggle = useCallback(
    (name: string): void => {
      const before = names;
      const next = toggleName(rows, before, name);
      setNames(next);
      void getKine()
        .command('skill.select', selectPayload({ ...(projectId !== undefined ? { projectId } : {}), ...(targetId !== undefined ? { targetId } : {}), stepId }, next))
        .catch(() => setNames(before));
    },
    [rows, names, projectId, targetId, stepId],
  );
  return { rows, names, toggle };
}
