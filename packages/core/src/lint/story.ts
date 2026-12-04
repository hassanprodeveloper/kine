// Story lint (V5-T03, DL-121): advisory checks on the treatment. Pure and profile-driven; a profile without the check runs none (`custom`).
import type { DirectorProfile, Treatment } from '@kine/schema';
import stopwords from './data/stopwords.json';

export interface StoryFinding {
  code: 'no_hook' | 'turn_count' | 'ending_unanswered' | 'focus_split';
  message: string;
}

const STOP = new Set<string>(stopwords.en);
const words = (text: string): Set<string> =>
  new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 0 && !STOP.has(w)));
const joinsTwo = (text: string): boolean => / and |&|,/i.test(text);

export function storyLint(treatment: Treatment, profile: DirectorProfile): StoryFinding[] {
  const out: StoryFinding[] = [];
  const has = (c: string) => profile.checks.includes(c);
  const hookBy = profile.pacing.hookWithinSec;
  if (has('story_hook') && typeof hookBy === 'number' && !treatment.beats.some((b) => b.kind === 'hook' && b.atSec <= hookBy)) {
    out.push({ code: 'no_hook', message: `No hook in the first ${hookBy} seconds.` });
  }
  if (has('story_turn') && treatment.beats.filter((b) => b.kind === 'turn').length !== 1) {
    out.push({ code: 'turn_count', message: 'A story needs exactly one turn.' });
  }
  if (has('story_ending')) {
    const opening = words(treatment.openingQuestion);
    const answered = [...words(treatment.endingAnswer)].some((w) => opening.has(w));
    if (!treatment.beats.some((b) => b.kind === 'ending') || !answered) {
      out.push({ code: 'ending_unanswered', message: 'The ending does not answer the opening question.' });
    }
  }
  if (has('story_focus') && (joinsTwo(treatment.subject) || joinsTwo(treatment.goal))) {
    out.push({ code: 'focus_split', message: 'Keep one subject and one goal.' });
  }
  return out;
}
