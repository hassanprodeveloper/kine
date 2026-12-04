import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { customFields, showIn, fieldsFor, fieldValue, PreferenceFields, touchedFields, type FieldInput } from './PreferenceFields';

const music = { defaultLengthSec: 210, inputs: [{ key: 'trackLengthSec', label: 'Track length (seconds)', type: 'number' as const, default: null, why: "cut to the song's length" }] };

describe('PreferenceFields', () => {
  it('lists common inputs without aspectRatio, Length defaulting to the profile, then the profile inputs', () => {
    const f = fieldsFor({ ...music, inputs: [...music.inputs, { key: 'aspectRatio', label: 'Format', type: 'choice', default: '16:9', why: '' }] });
    expect(f.map((i) => i.key)).toEqual(['lengthSec', 'language', 'voice', 'subtitles', 'mustHaveShots', 'brandRules', 'trackLengthSec']);
    expect(fieldValue(f[0]!, {})).toBe(210);
  });
  it('renders each input by type with its label and why, and Add field', () => {
    const inputs: FieldInput[] = [
      ...fieldsFor(music),
      { key: 'pick', label: 'Pick one', type: 'choice', default: 'b', why: 'because', options: ['a', 'b'] },
    ];
    const h = renderToStaticMarkup(<PreferenceFields inputs={inputs} touched={{}} onTouch={() => undefined} custom={[{ id: 1, label: '', value: '' }]} onCustom={() => undefined} />);
    for (const w of ['What the director needs', 'type="number"', 'value="210"', 'Track length (seconds)', "cut to the song&#x27;s length", 'type="checkbox"', 'k-sel', '<textarea', 'Add field', 'Field name', 'Value']) expect(h).toContain(w);
  });
  it('shows a touched value over the default', () => {
    const f = fieldsFor(music);
    expect(fieldValue(f[0]!, { lengthSec: 90 })).toBe(90);
  });
  it('sends only touched keys, dropping blank list lines', () => {
    const f = fieldsFor(music);
    expect(touchedFields(f, {})).toEqual({});
    expect(touchedFields(f, { lengthSec: 90, mustHaveShots: ['a', '', ' '] })).toEqual({ lengthSec: 90, mustHaveShots: ['a'] });
  });
  it('turns named custom rows into unique keys apart from the inputs', () => {
    expect(customFields([{ id: 1, label: 'Voice', value: 'x' }, { id: 2, label: 'Mood!', value: 'calm' }, { id: 3, label: 'mood', value: 'b' }, { id: 4, label: ' ', value: 'z' }], ['voice'])).toEqual([
      { key: 'voice_2', label: 'Voice', value: 'x' },
      { key: 'mood', label: 'Mood!', value: 'calm' },
      { key: 'mood_2', label: 'mood', value: 'b' },
    ]);
  });
  it('shows a source badge for non-user values and Remove on custom rows when sources are given', () => {
    const f = fieldsFor(music);
    const h = renderToStaticMarkup(
      <PreferenceFields inputs={f} touched={{ language: 'French' }} onTouch={() => undefined} custom={[{ id: 1, label: 'Mood', value: 'x' }]} onCustom={() => undefined} sources={{ lengthSec: 'default', language: 'default', voice: 'inferred', subtitles: 'user' }} />,
    );
    expect(h.match(/k-badge/g)).toHaveLength(2);
    expect(h).toContain('>Default<');
    expect(h).toContain('>Inferred<');
    expect(h).toContain('>Remove<');
    expect(renderToStaticMarkup(<PreferenceFields inputs={f} touched={{}} onTouch={() => undefined} custom={[]} onCustom={() => undefined} />)).not.toContain('k-badge');
  });
});

describe('Length unit', () => {
  it('shows stored seconds in each unit, rounded to 2 decimals', () => {
    expect(showIn(5400, 'hours')).toBe('1.5');
    expect(showIn(5400, 'minutes')).toBe('90');
    expect(showIn(100, 'minutes')).toBe('1.67');
    expect(showIn(30, 'seconds')).toBe('30');
  });
  it('renders the unit dropdown inside the Length field, defaulting to seconds', () => {
    const h = renderToStaticMarkup(<PreferenceFields inputs={fieldsFor(music)} touched={{}} onTouch={() => undefined} custom={[]} onCustom={() => undefined} />);
    expect(h).toContain('aria-label="Length unit"');
    expect(h).toContain('value="210"');
  });
});
