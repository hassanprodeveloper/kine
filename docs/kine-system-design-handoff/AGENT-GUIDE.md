# How to make agents implement the design exactly

## The uncomfortable truth

A screenshot or PNG is the worst thing you can hand an agent. [Certain] A vision model estimates sizes and colors, it does not measure them. It will land near the design and drift on padding, radius, font weight, border color and states it cannot see (hover, focus, disabled, overflow). Asking it to "match this image" produces plausible UI, not your UI.

What works is removing the need to estimate: give it the real markup and CSS, forbid invention mechanically, and make it prove the match with a pixel diff. [Likely] This is the only approach I'd trust on a whole-app migration.

## The five rules

1. **Give code, not pictures.** The `reference/*.html` files are the approved screens as real HTML using the real `k-*` classes. The agent copies structure and class names. The PNGs exist only so it can check its result.
2. **Closed vocabulary.** The agent may use only classes in `bundle.css` and tokens in `tokens.css`. Anything else is a bug. `scripts/lint-tokens.mjs` enforces this for colors, font sizes, radii, shadows, fonts and Tailwind arbitrary values.
3. **Prove it.** Every screen needs a fixture route with the reference data, a screenshot at the reference size, and `scripts/diff.mjs` under 2% mismatch. "Looks right" is not accepted. Same Chromium and the same bundled fonts are why a near-zero diff is realistic.
4. **Missing means stop.** If the design does not show something (an error state, a menu, a copy string), the agent lists it as Unspecified and stops on it. You design it in the canvas, re-export, and continue. Agents hallucinate exactly where the design is silent, so make silence loud.
5. **Small, committed slices.** Foundations, shell, home, canvas, scene review, everything else, polish. Commit after every task so a bad slice is a revert, not a rewrite.

## Order of authority

HTML reference, then `bundle.css` and `tokens.css`, then the docs, then the PNG. If two disagree, the higher one wins and the agent reports the conflict.

## Per-screen kickoff (short, reusable)

```
Implement <screen> from docs/kine-system-design-handoff/design/reference/<name>.html.
Use only classes in design/components/bundle.css, tokens in design/tokens/tokens.css, and behavior IDs in design/docs/behavior-and-motion.md.
Keep existing handlers and state. Add fixture ?fixture=<name>.
Verify: scripts/shot.mjs + diff.mjs vs design/reference/png/<name>.png (<=2%), lint-tokens.mjs, lint-motion.mjs, and one behavior test per ID.
List anything the design does not show as Unspecified. Do not guess. Commit when green.
```

## Failure modes to expect

| What the agent does | Why | Counter |
| --- | --- | --- |
| Rebuilds components in Tailwind or its own CSS | Habit | Ban other styling systems in the prompt; lint catches arbitrary values |
| Picks "close" Lucide icons | No mapping | Use the table in `SCREEN-MAP.md`; unknown key means stop |
| Overrides `k-*` with inline styles to fix a diff | Easiest path to green | Rule against it; reviewer greps for `!important` and style overrides on `k-*` |
| Raises the diff threshold | Wants to finish | Threshold is fixed at 2 in the prompt; check the commit history for changes to the script |
| Claims a screen matches without running anything | Overconfidence | Require the diff percentages in the final report |
| Invents empty, error and loading states | Design is silent | Unspecified list |
| Changes logic while "fixing" markup | Scope creep | Presentation only; review the diff for non-JSX changes |

## Behavior and motion

A pixel diff only checks still frames, so feel needs its own contract. `design/docs/behavior-and-motion.md` lists every interaction and motion rule with an ID and a source tag (S stated, D read from the artboard, A my assumption). The agent must write one automated interaction test per ID, and `lint-motion.mjs` statically blocks transitions over 200 ms, unknown keyframes, spring or bounce easing, animated nodes and animation libraries. Section 6 of that file lists what the design never defined (composer send key, history card click, toast timing and others). The agent leaves those alone and asks you.

## What this will not catch

- Subjective feel: whether the 120 ms transitions and instant panel changes feel right to you. Tests prove the rules were followed, not that the rules are the right ones. Click through the result yourself.
- Keyboard flow and drag interactions beyond what the behavior tests assert.
- Light theme drift, unless you also diff a light fixture. Add `light` to `shot.mjs` runs for key screens.
- Content that differs from fixtures in production (long prompts, many items, overflow). Test two or three stress fixtures yourself.
- Poster and thumbnail art: the references use placeholder colors. Fixtures must use the same ones or the diff will be noisy.
- `scripts/shot.mjs` needs Playwright and a Chromium install. I tested the lint and diff scripts, not `shot.mjs`. [Certain] Run it once before trusting the loop.

## Keeping the design and the app in sync

- Treat `docs/kine-system-design-handoff/` as read-only inside the app repo, and exclude it from the app's lint, type and test globs. Changes happen in the Kine design canvas, get re-exported, and land as one commit.
- Run `lint-tokens` and `lint-motion` in CI and block merges on violations.
- Keep the diff fixtures in CI so a CSS change that moves a screen fails visibly.
- When you change the design system, update the reference HTML and PNG together. A stale PNG is worse than none.

## Your decisions still open

- Home variant A or B. The prompt needs one.
- Prop sheet angle count (you said three, I drew four), scene approval being irreversible, and the "Refining prompt" state are my assumptions. The agent will build them as drawn unless you change the design first.
