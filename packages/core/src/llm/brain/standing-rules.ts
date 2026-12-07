// Standing rules of the context pack (spec 18 §3 item 1). Static text; no vendor name (FB-R5).
import { FILM_GUIDE_INSTRUCTION } from '../context/film-context';

export const STANDING_ROLE =
  "You execute one step at a time for Kine, an AI film studio; Kine chooses the step; return only the JSON for the step's schema; never invent names, locations or attributes; never change the film's style.";

export const STANDING_WORKFLOW =
  'The workflow runs in this order: idea, treatment, script, scenes, shots, takes, edit. Kine chooses the next step; you never do.';

export const STANDING_RULES = [STANDING_ROLE, STANDING_WORKFLOW, FILM_GUIDE_INSTRUCTION].join('\n\n');
