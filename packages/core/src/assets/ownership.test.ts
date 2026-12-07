// V4-T05 (AS-04): which look/subject owns an image or voice asset, and in which slot.
import Database from 'better-sqlite3';
import { beforeEach, describe, expect, it } from 'vitest';
import { imageOwner, lookReferenceSlots } from './ownership';

let db: Database.Database;
beforeEach(() => {
  db = new Database(':memory:');
  db.exec(`
    CREATE TABLE subject (id TEXT PRIMARY KEY, kind TEXT, name TEXT, deleted_at INTEGER);
    CREATE TABLE look (id TEXT PRIMARY KEY, subject_id TEXT, locked_sheet_asset_id TEXT, voice_ref_asset_id TEXT);
    CREATE TABLE card (id TEXT PRIMARY KEY, kind TEXT, look_id TEXT, shot_id TEXT, deleted_at INTEGER);
    CREATE TABLE take (id TEXT PRIMARY KEY, card_id TEXT, number INTEGER, status TEXT, output_asset_id TEXT, created_at INTEGER, deleted_at INTEGER);
    INSERT INTO subject VALUES ('S1','character','Ali',NULL), ('S2','prop','Key',99);
    INSERT INTO look VALUES ('L1','S1','a-locked','a-voice'), ('L2','S2','b-locked',NULL);
    INSERT INTO card VALUES ('C1','sheet','L1',NULL,NULL), ('C2','sheet_companion','L1',NULL,NULL), ('C3','shot_video',NULL,'SH1',NULL), ('C4','sheet','L2',NULL,NULL);
    INSERT INTO take VALUES
      ('T1','C1',1,'ready','a-locked',1,NULL), ('T2','C1',2,'ready','a-old',2,NULL),
      ('T3','C2',1,'ready','a-comp1',3,NULL), ('T4','C2',2,'ready','a-comp2',4,NULL), ('T5','C2',3,'failed',NULL,5,NULL),
      ('T6','C3',1,'ready','shot-vid',6,NULL), ('T7','C4',1,'ready','b-sheet',7,NULL);
  `);
});

describe('imageOwner (V4-T05)', () => {
  it('names the locked sheet', () => {
    expect(imageOwner(db, 'a-locked')).toEqual({ subjectId: 'S1', lookId: 'L1', kind: 'character', name: 'Ali', slot: 'sheet' });
  });
  it('keeps an older unlocked sheet version with the look', () => {
    expect(imageOwner(db, 'a-old')).toMatchObject({ lookId: 'L1', slot: 'sheet' });
  });
  it('maps companion takes and the voice asset', () => {
    expect(imageOwner(db, 'a-comp1')).toMatchObject({ lookId: 'L1', slot: 'sheet_companion' });
    expect(imageOwner(db, 'a-voice')).toMatchObject({ lookId: 'L1', slot: 'voice' });
  });
  it('returns null for shot videos, unknown ids and soft-deleted subjects', () => {
    expect(imageOwner(db, 'shot-vid')).toBeNull();
    expect(imageOwner(db, 'nope')).toBeNull();
    expect(imageOwner(db, 'b-locked')).toBeNull();
    expect(imageOwner(db, 'b-sheet')).toBeNull();
  });
});

describe('lookReferenceSlots (V4-T05)', () => {
  it('returns locked sheet, newest ready companion and voice', () => {
    expect(lookReferenceSlots(db, 'L1')).toEqual({ sheet: 'a-locked', sheetCompanion: 'a-comp2', voice: 'a-voice' });
  });
  it('returns nulls for an empty look and for a soft-deleted subject', () => {
    expect(lookReferenceSlots(db, 'L2')).toEqual({ sheet: null, sheetCompanion: null, voice: null });
    expect(lookReferenceSlots(db, 'missing')).toEqual({ sheet: null, sheetCompanion: null, voice: null });
  });
});
