// Advisory findings beside the treatment (spec 13): `director.story` and `treatment.differ`. Nothing blocks. Nearest pattern: PlanTab CoverageNotes.
import { Delayed } from '../app/useDelayedFlag';
import type { KineClient } from '@kine/schema/client';
import { useEffect, useState } from 'react';

export interface StoryFinding { code: string; message: string }
export interface DifferFinding { code: string; message: string; score: number }

export const NO_SOURCE_TEXT = 'Write a premise or a script first.';

/** `no_source:` from the differ shows the drawn hint; other errors show as they are. */
export function findingsError(err: unknown): string {
  const m = err instanceof Error ? err.message : String(err);
  return m.startsWith('no_source:') ? NO_SOURCE_TEXT : m;
}

function List({ title, empty, items, error, testId }: { title: string; empty: string; items: readonly { code: string; message: string }[] | null; error: string | null; testId: string }) {
  return (
    <div className="k-section" data-testid={testId}>
      <div className="k-overline">{title}</div>
      {error !== null ? (
        <div className="k-node__sub" role="status" style={{ whiteSpace: 'normal' }}>{error}</div>
      ) : items === null ? (
        <div className="k-node__sub"><Delayed>Loading…</Delayed></div>
      ) : items.length === 0 ? (
        <div className="k-node__sub" style={{ whiteSpace: 'normal' }}>{empty}</div>
      ) : (
        items.map((f, i) => (
          <div key={`${f.code}-${i}`} className="k-node__sub" data-testid="finding" style={{ whiteSpace: 'normal' }}>{f.message}</div>
        ))
      )}
    </div>
  );
}

export function Findings({ story, differ, storyError = null, differError = null }: { story: readonly StoryFinding[] | null; differ: readonly DifferFinding[] | null; storyError?: string | null; differError?: string | null }) {
  return (
    <>
      <List title="Story checks" empty="No story findings." items={story} error={storyError} testId="story-findings" />
      <List title="Compared with other films" empty="No similar films found." items={differ} error={differError} testId="differ-findings" />
    </>
  );
}

/** Loads both lists; `version` refetches (after a save or a write). */
export function useFindings(client: Pick<KineClient, 'query'>, stream: `project:${string}`, version: number) {
  const [state, setState] = useState<{ story: StoryFinding[] | null; differ: DifferFinding[] | null; storyError: string | null; differError: string | null }>({ story: null, differ: null, storyError: null, differError: null });
  useEffect(() => {
    let live = true;
    void client.query('director.story', {}, stream).then(
      (r) => live && setState((s) => ({ ...s, story: r.findings, storyError: null })),
      (e: unknown) => live && setState((s) => ({ ...s, storyError: findingsError(e) })),
    );
    void client.query('treatment.differ', {}, stream).then(
      (r) => live && setState((s) => ({ ...s, differ: r.findings, differError: null })),
      (e: unknown) => live && setState((s) => ({ ...s, differError: findingsError(e) })),
    );
    return () => {
      live = false;
    };
  }, [client, stream, version]);
  return state;
}
