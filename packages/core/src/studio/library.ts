// Studio library bootstrap (16 §4, H17): `<films root>/_studio/` (DL-95) is a project-shaped workspace with one registry
// row `kind = 'studio'` and one fixed `studio` node on canvas `studio`. Idempotent; never listed as a project.
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { eq } from 'drizzle-orm';
import { ulid } from 'ulid';
import type { AppDb } from '../app/db';
import { projects as projectsTable } from '../app/schema';
import { ensureNode } from '../domain/node';
import type { Clock } from '../host/ports';
import { openProjectDb, PROJECT_DB_FILE } from '../project/db';
import { createProjectFolders } from '../project/folders';
import * as schema from '../project/schema';
import type { ProjectService } from '../project/service';

export const STUDIO_DIR = '_studio';
export const STUDIO_NAME = 'Studio';
export const STUDIO_CANVAS = 'studio';
export const STUDIO_NODE_KEY = 'studio';

export interface StudioLibraryDeps {
  appDb: AppDb;
  projects: ProjectService;
  clock: Clock;
  /** `<paths.migrations>/project`. */
  migrationsFolder: string;
  nativeBinding?: string;
  newId?: () => string;
}

/** Creates (first run) and opens the library; returns its project id. Safe to call on every engine start. */
export function ensureStudioLibrary(deps: StudioLibraryDeps, projectsRoot: string): string {
  const { appDb, projects, clock } = deps;
  const dir = join(resolve(projectsRoot), STUDIO_DIR);
  mkdirSync(projectsRoot, { recursive: true });

  let row = appDb.orm.select().from(projectsTable).where(eq(projectsTable.kind, 'studio')).get();
  if (row === undefined || row.absPath !== dir) {
    const id = row?.id ?? (existsSync(join(dir, PROJECT_DB_FILE)) ? undefined : (deps.newId ?? ulid)());
    const fresh = !existsSync(join(dir, PROJECT_DB_FILE));
    if (fresh && !existsSync(dir)) createProjectFolders(dir);
    const db = openProjectDb(dir, { migrationsFolder: deps.migrationsFolder, nativeBinding: deps.nativeBinding });
    let libraryId: string;
    try {
      const own = db.sqlite.prepare('SELECT id FROM project').get() as { id: string } | undefined;
      if (own === undefined) {
        libraryId = id ?? (deps.newId ?? ulid)();
        const now = clock.now();
        db.orm
          .insert(schema.project)
          .values({
            id: libraryId,
            name: STUDIO_NAME,
            slug: STUDIO_DIR,
            schemaVersion: db.schemaVersion,
            settingsJson: '{}',
            styleJson: '{}',
            createdAt: now,
            updatedAt: now,
          })
          .run();
      } else {
        libraryId = own.id;
      }
    } finally {
      db.close();
    }
    if (row !== undefined) appDb.orm.delete(projectsTable).where(eq(projectsTable.id, row.id)).run();
    appDb.orm
      .insert(projectsTable)
      .values({ id: libraryId, name: STUDIO_NAME, absPath: dir, missing: false, kind: 'studio' })
      .onConflictDoUpdate({ target: projectsTable.id, set: { kind: 'studio', absPath: dir, name: STUDIO_NAME, missing: false } })
      .run();
    row = appDb.orm.select().from(projectsTable).where(eq(projectsTable.id, libraryId)).get();
  }
  const libraryId = row!.id;
  const open = projects.open(libraryId);
  if (!open.readOnly) {
    open.tx((tx) => {
      ensureNode(
        tx,
        { now: clock.now(), emit: (inputs) => open.events.emit(inputs) },
        { type: 'studio', canvas: STUDIO_CANVAS, refId: null, idemKey: STUDIO_NODE_KEY, x: 0, y: 0, state: 'ready' },
      );
    });
  }
  return libraryId;
}
