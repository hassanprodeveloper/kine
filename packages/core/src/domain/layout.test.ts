import { describe, expect, it } from 'vitest';
import {
  EDITOR_NODE_POS,
  FILM_NODE_POS,
  IDEA_NODE_POS,
  SCENES_NODE_POS,
  SCRIPT_NODE_POS,
  SHEET_NODE_H,
  SHEET_NODE_X,
  SHOTS_NODE_H,
  SHOTS_NODE_X,
  TOP_ROW_Y,
  sheetNodePos,
  shotsNodePos,
} from './layout';

describe('W8 layout columns', () => {
  it('places the columns at Idea 0, Script 380, Sheets 800, Scenes 1160, Shots 1640, Film 2568, Video editor 3108', () => {
    expect(IDEA_NODE_POS.x).toBe(0);
    expect(SCRIPT_NODE_POS.x).toBe(380);
    expect(SHEET_NODE_X).toBe(800);
    expect(SCENES_NODE_POS.x).toBe(1160);
    expect(SHOTS_NODE_X).toBe(1640);
    expect(FILM_NODE_POS.x).toBe(2568);
    expect(EDITOR_NODE_POS.x).toBe(3108);
  });

  it('puts the top row at y = 0', () => {
    expect(TOP_ROW_Y).toBe(0);
    for (const p of [IDEA_NODE_POS, SCRIPT_NODE_POS, SCENES_NODE_POS, FILM_NODE_POS, EDITOR_NODE_POS]) expect(p.y).toBe(0);
  });

  it('stacks sheet i at y = 150 + i * (SHEET_NODE_H + 24)', () => {
    for (const i of [0, 1, 2, 5]) expect(sheetNodePos(i)).toEqual({ x: 800, y: 150 + i * (SHEET_NODE_H + 24) });
    expect(sheetNodePos(1).y).toBe(484);
  });

  it('stacks shots node i (scene order) at y = i * (SHOTS_NODE_H + 62)', () => {
    for (const i of [0, 1, 2, 5]) expect(shotsNodePos(i)).toEqual({ x: 1640, y: i * (SHOTS_NODE_H + 62) });
    expect(shotsNodePos(1).y).toBe(382);
  });
});
