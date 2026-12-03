// Design card fields per asset kind (V4-T01, DL-V4-T09): fixed description fields stored in `subject.fields_json`
// beside the extraction keys. One prompt writer (`designCardText` in core) builds every prompt about the asset from them.
import type { SubjectKind } from "./entities";

export const DESIGN_FIELDS = {
  character: ["face", "hair", "build", "costume", "palette", "marks"],
  prop: ["shape", "material", "palette", "marks"],
  location: ["layout", "era", "palette", "marks"],
} as const satisfies Record<SubjectKind, readonly string[]>;

export type DesignKey = (typeof DESIGN_FIELDS)[SubjectKind][number];

/** Every design key of any kind, once, in first-seen order. */
export const ALL_DESIGN_KEYS = [...new Set(Object.values(DESIGN_FIELDS).flat())] as DesignKey[];

export const DESIGN_FIELD_LABELS: Record<DesignKey, string> = {
  face: "Face",
  hair: "Hair",
  build: "Build",
  costume: "Costume",
  palette: "Palette",
  marks: "Marks",
  shape: "Shape",
  material: "Material",
  layout: "Layout",
  era: "Era",
};

export const designKeysOf = (kind: SubjectKind): readonly DesignKey[] => DESIGN_FIELDS[kind];
