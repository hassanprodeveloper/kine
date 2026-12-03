// ProjectService (Task 1.17): create/open/close projects, the `.kine/lock`, hooks and the project stream.
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { eq } from 'drizzle-orm';
import { ulid } from 'ulid';
import type { FilmBrief, VideoType } from '@kine/schema';
import type { AppDb } from '../app/db';
import { projects as projectsTable } from '../app/schema';
import { SqliteCommandJournal, type CommandJournal } from '../events/command-journal';
import { EventLog } from '../events/log';
import { SqliteEventStore } from '../events/sqlite-store';
import type { StreamHub } from '../events/stream-hub';
import { kineError } from '../errors';
import { writeGuideIn } from '../film/guide';
import { templateGuide } from '../film/guide-template';
import { styleSeedFor } from '../film/presets';
import type { Clock, Timers } from '../host/ports';
import { cleanTmp } from '../storage/atomic';
import { fitSlugToRoot, MAX_SLUG, slugify, slugRoom, uniqueSlug } from '../storage/slug';
import { openProjectDb, PROJECT_DB_FILE, type ProjectDb } from './db';
import { createProjectFolders } from './folders';
import { profileFor } from '../director/profiles';
import { inputsFor, validateGiven, withDefaults } from './preferences';
import { acquireLock, isPidAlive, type LockEnv, type LockHandle } from './lock';
import {
  buildHooks,
  runHooks,
  type HookFile,
  type ProjectHook,
  type ProjectHookContext,
  type ProjectTx,
} from './hooks';
import * as schema from './schema';

/** Every `project/hooks/<name>.ts` that exports `hook`, in file-name order (Q-1-48). */
export function discoverHooks(): ProjectHook[] {
  return buildHooks(import.meta.glob<HookFile>(['./hooks/*.ts', '!./hooks/*.test.ts'], { eager: true }));
}

import type { RegistryPathResolver } from './registry-path';

export interface ProjectServiceDeps {
  appDb: AppDb;
  clock: Clock;
  timers: Timers;
  /** Hub the per-project event logs are attached to as `project:<id>` streams. */
  hub: StreamHub;
  /** `<paths.migrations>/project`. */
  migrationsFolder: string;
  nativeBinding?: string;
  /** This engine session's identity for the lock (10 §9). */
  lockEnv: Omit<LockEnv, 'now' | 'isPidAlive'> & { isPidAlive?: LockEnv['isPidAlive'] };
  /** Test override: replaces hook discovery. */
  hooks?: ProjectHook[];
  newId?: () => string;
  /** DL-95 (2): maps a registry `abs_path` to where it lives now (legacy userData folder). Default: identity. */
  resolvePath?: RegistryPathResolver;
  onListenerError?: (err: unknown) => void;
}

export interface OpenProject {
  readonly id: string;
  /** Absolute project folder. */
  readonly root: string;
  readonly db: ProjectDb;
  readonly events: EventLog;
  readonly journal: CommandJournal;
  readonly readOnly: boolean;
  /** One transaction: db writes and event staging commit together; events publish after commit (Q-1-40). */
  tx<T>(fn: (tx: ProjectTx) => T): T;
}

export interface CreatedProject {
  id: string;
  name: string;
  slug: string;
  absPath: string;
  warnings: string[];
}

export interface ProjectService {
  /** Creates the folder tree, project.db (migrated), the project row and the registry row. Leaves it closed. */
  create(input: { name: string; root: string; brief?: FilmBrief; defaultVideoModel?: string; preferences?: Record<string, unknown>; videoType?: VideoType }): CreatedProject;
  /** Takes the lock, migrates, cleans `tmp/`, runs open hooks and starts the project stream. Re-entrant. */
  open(id: string, opts?: { takeOver?: boolean }): OpenProject;
  close(id: string): void;
  current(id: string): OpenProject | undefined;
  /** Fires after a project finished opening (every hook committed). Replaces a `project.opened` event. */
  onOpened(cb: (p: OpenProject) => void): () => void;
  onClosed(cb: (id: string) => void): () => void;
  closeAll(): void;
}

interface Entry {
  open: OpenProject;
  lock: LockHandle;
  detach: () => void;
}

export function createProjectService(deps: ProjectServiceDeps): ProjectService {
  const { appDb, clock, hub } = deps;
  const hooks = deps.hooks ?? discoverHooks();
  const newId = deps.newId ?? ulid;
  const entries = new Map<string, Entry>();
  const openedCbs = new Set<(p: OpenProject) => void>();
  const closedCbs = new Set<(id: string) => void>();
  const lockEnv: LockEnv = { isPidAlive, ...deps.lockEnv, now: () => clock.now() };

  /** A listener must never break open/close: its error goes to `onListenerError`. */
  const notify = <A>(cbs: Set<(a: A) => void>, arg: A): void => {
    for (const cb of cbs) {
      try {
        cb(arg);
      } catch (err) {
        deps.onListenerError?.(err);
      }
    }
  };

  const registry = (id: string) => appDb.orm.select().from(projectsTable).where(eq(projectsTable.id, id)).get();

  const makeLog = (db: ProjectDb): EventLog =>
    new EventLog(new SqliteEventStore(db.sqlite), {
      clock,
      onListenerError: deps.onListenerError ? (e) => deps.onListenerError?.(e) : undefined,
    });

  const runTx = <T>(db: ProjectDb, events: EventLog, fn: (tx: ProjectTx) => T): T => {
    const tx: ProjectTx = { sqlite: db.sqlite, orm: db.orm };
    return events.transaction((body) => db.sqlite.transaction(body)(), () => fn(tx));
  };

  const hookCtx = (projectId: string, root: string, events: EventLog): ProjectHookContext => ({
    projectId,
    root,
    now: clock.now(),
    emit: (inputs) => events.emit(inputs),
  });

  function create({ name, root, brief: givenBrief, defaultVideoModel, preferences, videoType = 'custom' }: { name: string; root: string; brief?: FilmBrief; defaultVideoModel?: string; preferences?: Record<string, unknown>; videoType?: VideoType }): CreatedProject {
    const cleanName = name.trim();
    if (cleanName === '') throw kineError('invalid_request', 'film name is empty', { at: clock.now() });
    const inputs = inputsFor(profileFor(videoType));
    validateGiven(preferences ?? {}, inputs, clock.now());
    // DL-111 (3): aspect and language answers write through so the brief and settings keep one value.
    const given = preferences ?? {};
    const aspect = given['aspectRatio'];
    const brief = givenBrief !== undefined && typeof aspect === 'string' ? ({ ...givenBrief, aspectRatio: aspect } as FilmBrief) : givenBrief;
    const language = given['language'];
    const settings: Record<string, unknown> = {
      ...(defaultVideoModel === undefined ? {} : { defaultVideoModel }),
      ...(typeof language === 'string' ? { dialogueLanguage: language } : {}),
    };
    const stored = { fields: withDefaults(given, inputs, brief?.aspectRatio), custom: [], profileOverrides: {} };
    mkdirSync(root, { recursive: true });
    const parent = resolve(root);

    const warnings: string[] = [];
    const fitted = fitSlugToRoot(parent, slugify(cleanName));
    if (fitted.slug === '') {
      throw kineError('invalid_request', 'The films folder path is too long to create a film in it', {
        at: clock.now(),
      });
    }
    if (fitted.shortened) warnings.push('The films folder path is long, so the film folder name was shortened');
    const slug = uniqueSlug(fitted.slug, readdirSync(parent), Math.min(MAX_SLUG, slugRoom(parent)));
    const dir = join(parent, slug);
    const id = newId();
    const now = clock.now();

    createProjectFolders(dir); // cleans up after itself; an existing folder is never removed
    try {
      const db = openProjectDb(dir, { migrationsFolder: deps.migrationsFolder, nativeBinding: deps.nativeBinding });
      try {
        const events = makeLog(db);
        runTx(db, events, (tx) => {
          tx.orm
            .insert(schema.project)
            .values({
              id,
              name: cleanName,
              slug,
              schemaVersion: db.schemaVersion,
              settingsJson: JSON.stringify(settings),
              videoType,
              preferencesJson: JSON.stringify(stored),
              styleJson: brief === undefined ? '{}' : JSON.stringify(styleSeedFor(brief)),
              briefJson: brief === undefined ? null : JSON.stringify(brief),
              createdAt: now,
              updatedAt: now,
            })
            .run();
          // DL-97 (2): guide rev 1 (template) once the film row exists; no brief, no guide.
          if (brief !== undefined) writeGuideIn(tx, dir, templateGuide(cleanName, brief), 'template', now);
          runHooks(hooks, 'onCreate', tx, hookCtx(id, dir, events));
        });
      } finally {
        db.close();
      }
      appDb.orm.insert(projectsTable).values({ id, name: cleanName, absPath: dir, missing: false }).run();
    } catch (e) {
      rmSync(dir, { recursive: true, force: true });
      throw e;
    }
    return { id, name: cleanName, slug, absPath: dir, warnings };
  }

  function open(id: string, opts: { takeOver?: boolean } = {}): OpenProject {
    const existing = entries.get(id);
    if (existing !== undefined) return existing.open;

    const row = registry(id);
    if (row === undefined) throw kineError('invalid_request', `unknown film ${id}`, { at: clock.now() });
    const root = (deps.resolvePath ?? ((p: string) => p))(row.absPath);
    if (!existsSync(join(root, PROJECT_DB_FILE))) {
      appDb.orm.update(projectsTable).set({ missing: true }).where(eq(projectsTable.id, id)).run();
      throw kineError('invalid_request', 'The film folder is missing', { at: clock.now() });
    }

    const lock = acquireLock(root, lockEnv, { takeOver: opts.takeOver });
    let db: ProjectDb | undefined;
    let detach: (() => void) | undefined;
    try {
      cleanTmp(root); // after the lock: tmp/ may hold another instance's work until we own the project
      db = openProjectDb(root, { migrationsFolder: deps.migrationsFolder, nativeBinding: deps.nativeBinding });
      const own = db.sqlite.prepare('SELECT id FROM project').get() as { id: string } | undefined;
      if (own?.id !== id) {
        throw kineError('invalid_request', 'project.db does not belong to this project', { at: clock.now() });
      }
      const openDb = db;
      const events = makeLog(openDb);
      if (!openDb.readOnly) runTx(openDb, events, (tx) => runHooks(hooks, 'onOpen', tx, hookCtx(id, root, events)));
      const stream = `project:${id}` as const;
      detach = hub.addStream(stream, events);
      const handle: OpenProject = {
        id,
        root,
        db: openDb,
        events,
        journal: new SqliteCommandJournal(openDb.sqlite),
        readOnly: openDb.readOnly,
        tx: (fn) => runTx(openDb, events, fn),
      };
      lock.startHeartbeat(deps.timers, () => close(id));
      entries.set(id, { open: handle, lock, detach });
      appDb.orm
        .update(projectsTable)
        .set({ lastOpenedAt: clock.now(), missing: false })
        .where(eq(projectsTable.id, id))
        .run();
      notify(openedCbs, handle);
      return handle;
    } catch (e) {
      entries.delete(id);
      detach?.();
      db?.close();
      lock.release();
      throw e;
    }
  }

  function close(id: string): void {
    const e = entries.get(id);
    if (e === undefined) return;
    entries.delete(id);
    e.detach();
    e.lock.release();
    e.open.db.close();
    notify(closedCbs, id);
  }

  return {
    create,
    open,
    close,
    current: (id) => entries.get(id)?.open,
    onOpened(cb) {
      openedCbs.add(cb);
      return () => openedCbs.delete(cb);
    },
    onClosed(cb) {
      closedCbs.add(cb);
      return () => closedCbs.delete(cb);
    },
    closeAll() {
      for (const id of [...entries.keys()]) close(id);
    },
  };
}
