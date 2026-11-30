import { describe, expect, it } from 'vitest';
import { cutSceneTexts } from './scene-text';

const SCRIPT = ['INT. KITCHEN - DAY', 'Mara waits.', '', 'MARA', 'Hello.', '', 'EXT. STREET - NIGHT', 'Rain falls.', '', 'INT. CAR - NIGHT', 'Engine hums.', ''].join('\n');

describe('cutSceneTexts', () => {
  it('cuts first, middle and last scene between sluglines', () => {
    const t = cutSceneTexts(SCRIPT, ['INT. KITCHEN - DAY', 'EXT. STREET - NIGHT', 'INT. CAR - NIGHT']);
    expect(t).toEqual(['INT. KITCHEN - DAY\nMara waits.\n\nMARA\nHello.', 'EXT. STREET - NIGHT\nRain falls.', 'INT. CAR - NIGHT\nEngine hums.']);
  });

  it('gives null for a null slugline or one not found, without shifting the others', () => {
    const t = cutSceneTexts(SCRIPT, ['INT. KITCHEN - DAY', null, 'INT. CAR - NIGHT', 'INT. MISSING - DAY']);
    expect(t[0]).toBe('INT. KITCHEN - DAY\nMara waits.\n\nMARA\nHello.');
    expect(t[1]).toBeNull();
    expect(t[2]).toBe('INT. CAR - NIGHT\nEngine hums.');
    expect(t[3]).toBeNull();
  });

  it('matches sluglines ignoring surrounding whitespace and case', () => {
    expect(cutSceneTexts('  int. room - day  \r\nHi.\r\n', ['INT. ROOM - DAY'])).toEqual(['int. room - day  \r\nHi.']);
  });

  it('is all null for an empty script', () => {
    expect(cutSceneTexts('', ['INT. A - DAY'])).toEqual([null]);
  });

  it('maps a repeated slugline to successive occurrences', () => {
    const script = ['INT. ROOM - DAY', 'First visit.', '', 'INT. ROOM - DAY', 'Second visit.', ''].join('\n');
    expect(cutSceneTexts(script, ['INT. ROOM - DAY', 'INT. ROOM - DAY'])).toEqual(['INT. ROOM - DAY\nFirst visit.', 'INT. ROOM - DAY\nSecond visit.']);
  });

  it('ends a scene at the next extracted slugline even when it is not heading-shaped', () => {
    const script = ['INT. ROOM - DAY', 'Talk.', '', 'LATER', 'More talk.', '', 'INT KITCHEN - DAY', 'Cooking.', ''].join('\n');
    expect(cutSceneTexts(script, ['INT. ROOM - DAY', 'LATER', 'INT KITCHEN - DAY'])).toEqual([
      'INT. ROOM - DAY\nTalk.',
      'LATER\nMore talk.',
      'INT KITCHEN - DAY\nCooking.',
    ]);
  });
});
