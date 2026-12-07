// Data flow of the "From Claude Code" group (DL-137 (4), 18 §6): one `skill.scan {}` on mount, then `skill.sources`; the rows reload on every
// `skill.index.updated` event; `scanning` is the last event's flag. A refused command goes to `onError`.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SkillSourcesResultSchema } from '@kine/schema';
import { getKine } from '../kine';
import { messageOf } from '../home/ProjectList';

export type ClaudeSkills = (typeof SkillSourcesResultSchema)['_output'];
export type ClaudeSkillRow = ClaudeSkills['skills'][number];

export function useClaudeSkills(onError: (message: string | null) => void) {
  const [data, setData] = useState<ClaudeSkills | null>(null);
  const [scanning, setScanning] = useState(false);
  const scanned = useRef(false);
  const fail = useRef(onError);
  fail.current = onError;

  const reload = useCallback(async (): Promise<void> => {
    try {
      setData(await getKine().query('skill.sources', {}));
    } catch (e) {
      fail.current(messageOf(e));
    }
  }, []);

  useEffect(() => {
    if (!scanned.current) {
      scanned.current = true;
      void getKine()
        .command('skill.scan', {})
        .catch((e: unknown) => fail.current(messageOf(e)))
        .then(() => reload());
    } else void reload();
    const off = getKine().subscribe('app', null, (f) => {
      const last = [...f.events].reverse().find((e) => e.type === 'skill.index.updated');
      if (last === undefined) return;
      setScanning((last.data as { scanning?: boolean } | undefined)?.scanning === true);
      void reload();
    });
    return () => off();
  }, [reload]);

  const refresh = useCallback((): void => {
    fail.current(null);
    getKine()
      .command('skill.scan', { refresh: true })
      .catch((e: unknown) => fail.current(messageOf(e)))
      .then(() => reload());
  }, [reload]);

  const setRelevance = useCallback(
    (id: string, override: 'show' | 'hide' | null): void => {
      fail.current(null);
      getKine()
        .command('skill.setRelevance', { id, override })
        .catch((e: unknown) => fail.current(messageOf(e)))
        .then(() => reload());
    },
    [reload],
  );

  return { data, scanning, refresh, setRelevance };
}
