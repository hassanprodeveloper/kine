// PL-51, DL-100 (5): app-wide model lessons in app.db. Promoted by hand from an approved model-scoped film lesson; a repeat answers the same id.
import { and, eq } from 'drizzle-orm';
import { ulid } from 'ulid';
import type { AppDb } from '../app/db';
import { modelLesson } from '../app/schema';

export interface AppLesson {
  id: string;
  text: string;
}

/** Creates the `model_lesson` for (project, lesson), or returns the existing one's id. */
export function promoteModelLesson(
  db: Pick<AppDb, 'orm'>,
  src: { projectId: string; lessonId: string; modelId: string; text: string },
  now: number,
): string {
  const found = db.orm
    .select({ id: modelLesson.id })
    .from(modelLesson)
    .where(and(eq(modelLesson.sourceProjectId, src.projectId), eq(modelLesson.sourceLessonId, src.lessonId)))
    .get();
  if (found !== undefined) return found.id;
  const id = ulid();
  db.orm.insert(modelLesson).values({ id, modelId: src.modelId, text: src.text, sourceProjectId: src.projectId, sourceLessonId: src.lessonId, enabled: true, createdAt: now, updatedAt: now }).run();
  return id;
}

/** Enabled app lessons for one model, newest first. */
export function enabledModelLessons(db: Pick<AppDb, 'orm'>, modelId: string): AppLesson[] {
  return db.orm
    .select({ id: modelLesson.id, text: modelLesson.text })
    .from(modelLesson)
    .where(and(eq(modelLesson.modelId, modelId), eq(modelLesson.enabled, true)))
    .orderBy(modelLesson.createdAt, modelLesson.id)
    .all()
    .reverse();
}
