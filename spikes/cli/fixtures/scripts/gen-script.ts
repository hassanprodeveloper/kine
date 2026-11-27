// Throwaway spike code (S2.4, Q-S-7). Deterministic generator of ORIGINAL synthetic screenplays + ground truth.
// Usage: node spikes/cli/fixtures/scripts/gen-script.ts   (writes script-005min|030min|120min.md + .truth.json beside this file)
// About one scene per minute of screen time (about one page per minute).
import { writeFileSync } from 'node:fs';

export interface TruthSubject { kind: 'character' | 'prop' | 'location'; name: string; role: string | null; ageRange: string | null; look: string | null; personality: string | null; voiceDescription: string | null; firstSceneNumber: number }
export interface TruthScene { number: number; slugline: string; location: string; characters: string[]; speakers: string[] }
export interface Truth { minutes: number; seed: number; scenes: TruthScene[]; subjects: TruthSubject[] }

function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const FIRST = ['Mara', 'Joss', 'Ilya', 'Tamsin', 'Oren', 'Bex', 'Calla', 'Dov', 'Esme', 'Fenn', 'Gideon', 'Halle', 'Inigo', 'Juno', 'Kestrel', 'Lior', 'Mina', 'Nico', 'Odette', 'Pavel', 'Quinn', 'Rhea', 'Soren', 'Tilda', 'Ulric', 'Vera', 'Wren', 'Xavi', 'Yara', 'Zane', 'Anouk', 'Bram', 'Cleo', 'Dario', 'Elin'];
const LAST = ['Voss', 'Harlow', 'Pike', 'Marlow', 'Tane', 'Brisk', 'Corwin', 'Dunmore', 'Easley', 'Falk', 'Greaves', 'Holt', 'Isley', 'Jarrow', 'Kemp', 'Lund', 'Mercer', 'Nash', 'Orme', 'Penhale', 'Quaid', 'Rook', 'Sable', 'Thorn', 'Umber', 'Vance', 'Wick', 'Yarrow', 'Zell', 'Ashby', 'Birch', 'Crane', 'Drake', 'Ellis', 'Flint'];
const ROLES = ['ferry mechanic', 'night nurse', 'salvage diver', 'archive clerk', 'bell ringer', 'tram driver', 'kite maker', 'lighthouse keeper', 'map seller', 'orchard guard', 'clock repairer', 'ice cutter', 'radio host', 'glass blower', 'bridge inspector'];
const LOOKS = ['a faded green coat', 'a patched yellow raincoat', 'a long grey scarf and round glasses', 'a workman\'s apron stained with oil', 'a dark blue uniform with brass buttons', 'a wide straw hat and rolled sleeves', 'a red knitted cap', 'a heavy canvas jacket', 'a pale linen suit', 'mismatched gloves'];
const TRAITS = ['relentlessly curious', 'quietly stubborn', 'cheerful to the point of recklessness', 'guarded and dry-witted', 'patient and a little superstitious', 'restless and quick to laugh', 'solemn and exact', 'warm but easily embarrassed'];
const VOICES = ['low and gravelly', 'soft with a slight stammer', 'bright and fast', 'slow and deliberate', 'hoarse, almost a whisper', 'clear and carrying'];
const PLACES = ['Harbor Office', 'Signal Tower', 'Salt Market', 'Tram Depot', 'Glass Workshop', 'Orchard Gate', 'Clock Cellar', 'Ice House', 'Radio Booth', 'Bell Loft', 'Ferry Dock', 'Map Shop', 'Night Ward', 'Archive Room', 'Kite Field', 'Bridge Deck', 'Boiler Room', 'Rooftop Garden', 'Fish Hall', 'Reading Room', 'Chalk Quarry', 'Lamp Street', 'Station Platform', 'Rope Walk', 'Tide Pool Cabin'];
const LOC_LOOKS = ['low-ceilinged and smells of tar', 'bright with hanging lanterns', 'cluttered with crates', 'cold, with frost on the windows', 'narrow and lined with shelves', 'open to the wind'];
const PROPS = ['Brass Compass', 'Cracked Lantern', 'Blue Ledger', 'Tin Whistle', 'Paper Crane', 'Rusted Key', 'Glass Float', 'Wax Seal', 'Folded Chart', 'Silver Thimble', 'Wooden Spool', 'Old Barometer'];
const TIMES = ['DAY', 'NIGHT', 'DAWN', 'DUSK', 'MORNING', 'EVENING'];
const ACTIONS = [
  '{A} checks the window, then the door.', '{A} sets a mug down and does not drink from it.', 'Rain taps the glass in a slow rhythm.', '{A} pulls a drawer open and finds it empty.', 'A bell sounds far away. {A} turns toward it.',
  '{A} spreads a sheet of paper flat with both hands.', 'The lamp flickers. {A} waits until it steadies.', '{A} counts something under their breath.', 'Wind pushes the door half open. {A} closes it.', '{A} wipes dust from a shelf and studies the mark left behind.',
];
const LINES = [
  'We should not have come back here.', 'You said the tide would turn by now.', 'Somebody moved the boxes.', 'I counted twice. It does not add up.', 'Keep your voice down, the walls are thin.',
  'There is a draft from somewhere it should not be.', 'Give me one reason to trust the schedule.', 'It was here an hour ago.', 'Tell me what you heard, exactly.', 'I will not sign it until I have read every page.',
  'The last boat leaves before the fog comes in.', 'Nobody asked you to wait.', 'Check the lock again.', 'That is not what the notice said.', 'We are running out of daylight.',
];
const PARENS = ['quietly', 'without looking up', 'half laughing', 'tense', 'into the radio', 'under their breath'];

const pick = <T,>(r: () => number, a: T[]): T => a[Math.floor(r() * a.length)];
const shuffle = <T,>(r: () => number, a: T[]): T[] => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

export function generate(minutes: number, seed: number): { markdown: string; truth: Truth } {
  const r = rng(seed);
  const nScenes = minutes;
  const nChars = Math.max(4, Math.round(minutes / 4) + 3);
  const nLocs = Math.min(PLACES.length, Math.max(4, Math.round(minutes / 5) + 3));
  const nProps = Math.min(PROPS.length, Math.max(1, Math.round(minutes / 10)));
  const firsts = shuffle(r, FIRST).slice(0, nChars);
  const lasts = shuffle(r, LAST);
  const chars = firsts.map((f, i) => ({
    name: `${f} ${lasts[i % lasts.length]}`, first: f,
    role: r() < 0.6 ? pick(r, ROLES) : null, age: r() < 0.6 ? String(18 + Math.floor(r() * 60)) : null,
    look: r() < 0.6 ? pick(r, LOOKS) : null, trait: r() < 0.5 ? pick(r, TRAITS) : null, voice: r() < 0.4 ? pick(r, VOICES) : null, intro: -1,
  }));
  const locs = shuffle(r, PLACES).slice(0, nLocs).map((n) => ({ name: n, look: r() < 0.5 ? pick(r, LOC_LOOKS) : null, intro: -1 }));
  const props = shuffle(r, PROPS).slice(0, nProps).map((n) => ({ name: n, look: r() < 0.5 ? pick(r, ['tarnished and heavy', 'small and bright', 'scratched along one edge']) : null, intro: -1 }));
  const propScene = new Map<number, number>();
  props.forEach((_, i) => propScene.set(1 + Math.floor((i * nScenes) / props.length), i));

  const out: string[] = [`# THE LONG TIDE (${minutes}-minute synthetic screenplay, seed ${seed})`, '', 'FADE IN:', ''];
  const scenes: TruthScene[] = [];
  for (let n = 1; n <= nScenes; n++) {
    const loc = locs[(n - 1 + Math.floor(r() * 2)) % locs.length];
    if (loc.intro < 0) loc.intro = n;
    const time = pick(r, TIMES);
    const slug = `${r() < 0.7 ? 'INT.' : 'EXT.'} ${loc.name.toUpperCase()} - ${time}`;
    const k = 2 + Math.floor(r() * 2);
    const cast = shuffle(r, chars).slice(0, k);
    out.push(slug, '');
    if (loc.look && loc.intro === n) out.push(`The place is ${loc.look}.`, '');
    for (const c of cast) {
      if (c.intro < 0) {
        c.intro = n;
        const head = `${c.name.toUpperCase()}${c.age ? ` (${c.age})` : ''}${c.role ? `, the ${c.role},` : ''} steps in.`;
        const bits = [head];
        if (c.look) bits.push(`${c.first} wears ${c.look}.`);
        if (c.trait) bits.push(`${c.first} is ${c.trait}.`);
        if (c.voice) bits.push(`${c.first}'s voice is ${c.voice}.`);
        out.push(bits.join(' '), '');
      }
    }
    const pi = propScene.get(n);
    if (pi !== undefined) { const p = props[pi]; p.intro = n; out.push(`A ${p.name.toUpperCase()}${p.look ? `, ${p.look},` : ''} lies on the nearest table.`, ''); }
    for (let i = 0; i < 3 + Math.floor(r() * 3); i++) out.push(pick(r, ACTIONS).replaceAll('{A}', cast[0].first), '');
    const speakers = new Set<string>();
    const nLines = 10 + Math.floor(r() * 7);
    for (let i = 0; i < nLines; i++) {
      const c = cast[i % cast.length];
      speakers.add(c.name);
      out.push(c.name.toUpperCase());
      if (r() < 0.3) out.push(`(${pick(r, PARENS)})`);
      out.push(pick(r, LINES), '');
    }
    scenes.push({ number: n, slugline: slug, location: loc.name, characters: cast.map((c) => c.name), speakers: [...speakers] });
  }
  out.push('FADE OUT.', '');
  const sub = (kind: TruthSubject['kind'], name: string, extra: Partial<TruthSubject>, first: number): TruthSubject => ({ kind, name, role: null, ageRange: null, look: null, personality: null, voiceDescription: null, ...extra, firstSceneNumber: first });
  const subjects: TruthSubject[] = [
    ...chars.filter((c) => c.intro > 0).map((c) => sub('character', c.name, { role: c.role, ageRange: c.age, look: c.look, personality: c.trait, voiceDescription: c.voice }, c.intro)),
    ...locs.filter((l) => l.intro > 0).map((l) => sub('location', l.name, { look: l.look }, l.intro)),
    ...props.filter((p) => p.intro > 0).map((p) => sub('prop', p.name, { look: p.look }, p.intro)),
  ];
  return { markdown: out.join('\n'), truth: { minutes, seed, scenes, subjects } };
}

if (import.meta.main) {
  const dir = new URL('./', import.meta.url).pathname;
  for (const [m, tag] of [[5, '005'], [30, '030'], [120, '120']] as const) {
    const g = generate(m, 1000 + m);
    writeFileSync(`${dir}script-${tag}min.md`, g.markdown);
    writeFileSync(`${dir}script-${tag}min.truth.json`, JSON.stringify(g.truth, null, 1) + '\n');
    console.log(`script-${tag}min.md: ${g.markdown.length} chars, ${g.truth.scenes.length} scenes, ${g.truth.subjects.length} subjects`);
  }
}
