// Treatment file artifact (V5-T02, DL-121): `context/treatment.json`, written atomically (temp file + rename) and read tolerantly.
import { existsSync, readFileSync } from 'node:fs';
import { TreatmentFileSchema, type Treatment, type TreatmentFile } from '@kine/schema';
import type { OpenProject } from '../project/service';
import { resolveInside } from '../storage/paths';
import { writeTextAtomic } from '../storage/atomic';

export const TREATMENT_REL_PATH = 'context/treatment.json';

/** The stored treatment file, or null when it is missing or invalid (never throws). */
export function readTreatment(root: string): TreatmentFile | null {
  try {
    const abs = resolveInside(root, TREATMENT_REL_PATH);
    if (!existsSync(abs)) return null;
    const parsed = TreatmentFileSchema.safeParse(JSON.parse(readFileSync(abs, 'utf8')));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Writes the treatment file; `now` is the engine clock (ms epoch). */
export function writeTreatment(project: OpenProject, treatment: Treatment, source: TreatmentFile['source'], now: number = Date.now()): TreatmentFile {
  const file: TreatmentFile = TreatmentFileSchema.parse({ version: 1, source, updatedAt: now, treatment });
  writeTextAtomic(project.root, TREATMENT_REL_PATH, `${JSON.stringify(file, null, 2)}\n`);
  return file;
}
