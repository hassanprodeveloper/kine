import { blob, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

// app.db tables (02 §4, Q-1-17). skill_version = B.00; no app kv (Q-1-18).
export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  absPath: text('abs_path').notNull(),
  lastOpenedAt: integer('last_opened_at'),
  thumbnailRel: text('thumbnail_rel'),
  progressJson: text('progress_json'),
  pausedReason: text('paused_reason'),
  missing: integer('missing', { mode: 'boolean' }).notNull().default(false),
  /** 'project' | 'studio' (16 §4): exactly one studio row; project lists filter kind = 'project'. */
  kind: text('kind', { enum: ['project', 'studio'] }).notNull().default('project'),
});

export const credentials = sqliteTable(
  'credentials',
  {
    provider: text('provider').notNull(),
    kind: text('kind', { enum: ['api_key', 'access_key', 'secret_key'] }).notNull(),
    ciphertext: blob('ciphertext', { mode: 'buffer' }).notNull(),
    last4: text('last4').notNull(),
    status: text('status', { enum: ['untested', 'valid', 'invalid', 'quota'] })
      .notNull()
      .default('untested'),
    testedAt: integer('tested_at'),
  },
  (t) => [primaryKey({ columns: [t.provider, t.kind] })],
);

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  valueJson: text('value_json').notNull(),
});

export const event = sqliteTable('event', {
  seq: integer('seq').primaryKey({ autoIncrement: true }),
  ts: integer('ts').notNull(),
  type: text('type').notNull(),
  entityId: text('entity_id'),
  payloadJson: text('payload_json').notNull(),
  commandId: text('command_id'),
});

export const commandLog = sqliteTable('command_log', {
  commandId: text('command_id').primaryKey(),
  clientId: text('client_id').notNull(),
  type: text('type').notNull(),
  receivedAt: integer('received_at').notNull(),
  resultJson: text('result_json'),
});

/** DL-08: one row per (provider, family); `concurrency` null = use the manifest default. */
export const providerSettings = sqliteTable(
  'provider_settings',
  {
    provider: text('provider').notNull(),
    family: text('family').notNull(),
    concurrency: integer('concurrency'),
    accountTier: text('account_tier'),
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  },
  (t) => [primaryKey({ columns: [t.provider, t.family] })],
);
