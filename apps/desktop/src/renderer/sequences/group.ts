// Sequence grouping of the Scenes list (DL-106 (4)(6)): pure. Headings show only once a second sequence exists.
export interface SequenceInfo {
  id: string;
  ord: number;
  title: string;
  actLabel: string | null;
  summary: string;
}

export interface SequenceGroup<T> {
  sequence: SequenceInfo;
  scenes: T[];
}
export interface ActGroup<T> {
  /** Null: no act heading (no label). */
  label: string | null;
  sequences: SequenceGroup<T>[];
}
export interface Grouping<T> {
  /** False while at most one sequence exists: the list has no heading rows. */
  grouped: boolean;
  acts: ActGroup<T>[];
}

/** Scenes arrive in list order; a scene whose sequence is unknown joins the first one. Adjacent sequences with one act label share an act. */
export function groupScenes<T extends { id: string; sequence_id?: string | null }>(scenes: readonly T[], sequences: readonly SequenceInfo[]): Grouping<T> {
  const ordered = [...sequences].sort((a, b) => a.ord - b.ord || (a.id < b.id ? -1 : 1));
  if (ordered.length < 2) {
    const sequence = ordered[0] ?? { id: '', ord: 0, title: '', actLabel: null, summary: '' };
    return { grouped: false, acts: [{ label: null, sequences: [{ sequence, scenes: [...scenes] }] }] };
  }
  const groups = ordered.map((sequence): SequenceGroup<T> => ({ sequence, scenes: [] }));
  const byId = new Map(groups.map((g) => [g.sequence.id, g]));
  for (const s of scenes) (byId.get(s.sequence_id ?? '') ?? groups[0]!).scenes.push(s);
  const acts: ActGroup<T>[] = [];
  for (const g of groups) {
    const last = acts[acts.length - 1];
    const label = g.sequence.actLabel;
    if (last !== undefined && label !== null && last.label === label) last.sequences.push(g);
    else acts.push({ label, sequences: [g] });
  }
  return { grouped: true, acts };
}

export type ListItem<T> =
  | { kind: 'act'; label: string }
  | { kind: 'sequence'; sequence: SequenceInfo; count: number; first: boolean }
  | { kind: 'scene'; scene: T; index: number };

/** The grouping as one flat list of heading and scene rows (what the windowed list draws). */
export function flatten<T>(g: Grouping<T>): ListItem<T>[] {
  const out: ListItem<T>[] = [];
  let index = 0;
  let first = true;
  for (const act of g.acts) {
    if (g.grouped && act.label !== null) out.push({ kind: 'act', label: act.label });
    for (const sg of act.sequences) {
      if (g.grouped) out.push({ kind: 'sequence', sequence: sg.sequence, count: sg.scenes.length, first });
      first = false;
      for (const scene of sg.scenes) out.push({ kind: 'scene', scene, index: index++ });
    }
  }
  return out;
}
