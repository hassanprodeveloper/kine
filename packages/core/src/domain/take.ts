// Take naming, decided at take creation and never changed (10 §3, 07 §9).
export type TakeKind = 'draft' | 'final' | 'standard';

export interface TakeFileInput {
  number: number;
  kind: TakeKind;
  resolution: string;
  modelId: string;
  ext?: string;
}

/** `seedance-2.5` -> `seedance-2-5` (B ruling: manifests have no `shortName`; derived from `id`). */
export const modelShortName = (modelId: string): string => modelId.replace(/\./g, '-');

/** `T01`, `T12` */
export const takeLabel = (n: number): string => `T${String(n).padStart(2, '0')}`;

const KIND_TAG: Record<TakeKind, string> = { draft: 'draft', final: 'final', standard: 'std' };

/** `T{NN}_{draft|final|std}_{res}_{model-short}.{ext}` */
export const takeFileName = (i: TakeFileInput): string =>
  `${takeLabel(i.number)}_${KIND_TAG[i.kind]}_${i.resolution}_${modelShortName(i.modelId)}.${i.ext ?? 'mp4'}`;

/** `scenes/S{NNN}_{slug}/SH{NN}/takes/<file>`; both folder names come from the scene/shot rows (fixed at their creation). */
export const takeRelPath = (i: TakeFileInput & { sceneFolder: string; shotFolder: string }): string =>
  `scenes/${i.sceneFolder}/${i.shotFolder}/takes/${takeFileName(i)}`;
