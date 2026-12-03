import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FILM_TYPES, VISUAL_STYLES, VIDEO_TYPES } from '@kine/schema';
import { effectiveRatio, STYLE_OPTIONS, TYPE_OPTIONS, VideoTypeGrid, type DialogProfile } from './NewFilmDialog';
import { fieldsFor, fieldValue, touchedFields } from './PreferenceFields';

const mk = (id: string, label: string, len: number | null, ratio: DialogProfile['defaultAspectRatio'], inputs: DialogProfile['inputs'] = []): DialogProfile => ({ id, label, inputs, defaultLengthSec: len, defaultAspectRatio: ratio });
const PROFILES: DialogProfile[] = [
  mk('short_video', 'Short video', 60, '9:16'),
  mk('short_film', 'Short film', 600, '16:9'),
  mk('drama_episode', 'Drama episode', 1200, '16:9'),
  mk('long_form_film', 'Long-form film', 5400, '16:9'),
  mk('music_video', 'Music video', 210, '16:9', [{ key: 'trackLengthSec', label: 'Track length (seconds)', type: 'number', default: null, why: 'w' }]),
  mk('explainer_documentary', 'Explainer / documentary', 300, '16:9'),
  mk('custom', 'Custom', null, '16:9'),
];

describe('NewFilmDialog', () => {
  it('lists every DL-97 type and style id', () => {
    expect(TYPE_OPTIONS.map((t) => t.id)).toEqual([...FILM_TYPES]);
    expect(STYLE_OPTIONS.map((s) => s.id)).toEqual([...VISUAL_STYLES]);
  });
  it('renders the seven video type tiles from the profiles, Custom pressed', () => {
    const h = renderToStaticMarkup(<VideoTypeGrid profiles={PROFILES} value="custom" onChange={() => undefined} />);
    for (const id of VIDEO_TYPES) expect(h).toContain(`data-video-type="${id}"`);
    expect(h.match(/data-video-type=/g)).toHaveLength(7);
    expect(h).toMatch(/aria-pressed="true"[^>]*data-video-type="custom"/);
  });
  it('Music video shows trackLengthSec and 210 in Length', () => {
    const f = fieldsFor(PROFILES[4]!);
    expect(f.map((i) => i.key)).toContain('trackLengthSec');
    expect(fieldValue(f.find((i) => i.key === 'lengthSec')!, {})).toBe(210);
  });
  it('an edited Length survives a type switch, untouched ratio follows the profile, and only touched fields are sent', () => {
    const touched = { lengthSec: 45 };
    const short = PROFILES[0]!;
    const f = fieldsFor(short);
    expect(fieldValue(f.find((i) => i.key === 'lengthSec')!, touched)).toBe(45);
    expect(effectiveRatio(short, null)).toBe('9:16');
    expect(effectiveRatio(short, '1:1')).toBe('1:1');
    expect(touchedFields(f, touched)).toEqual({ lengthSec: 45 });
  });
});
