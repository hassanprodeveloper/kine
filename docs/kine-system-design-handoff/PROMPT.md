# Paste this into the Claude agent

Set the one value in the first block, then paste everything below the line.

```
HOME_VARIANT = A          # or B
```

---

You are migrating the existing Kine Electron app to the approved Kine design system. Match the look and the feel: visuals, behavior and motion. The design is finished. Reproduce it exactly, do not interpret it.

## 0. Contract

The design handoff lives at `docs/kine-system-design-handoff/`. In this prompt:
- `DESIGN/` means `docs/kine-system-design-handoff/design/`
- `SCRIPTS/` means `docs/kine-system-design-handoff/scripts/`

Treat that whole folder as read-only. Do not edit, move or lint it. Exclude it from the app's TypeScript, ESLint, bundler and test globs.

Read in this order before touching code: `DESIGN/SCREEN-MAP.md`, `DESIGN/docs/README.md`, `DESIGN/docs/behavior-and-motion.md`, `DESIGN/docs/states-and-feedback.md`, `DESIGN/docs/home-generation.md`, `DESIGN/docs/canvas-nodes.md`, `DESIGN/docs/onboarding-setup.md`, `DESIGN/docs/providers-and-skills.md`.

Order of authority when sources disagree (report the conflict, follow the higher one):
1. `DESIGN/reference/*.html`: approved screens. Copy their structure, class names and inline styles.
2. `DESIGN/components/bundle.css` and `DESIGN/tokens/tokens.css`: the only CSS vocabulary.
3. `DESIGN/docs/behavior-and-motion.md`: the only behavior and motion spec.
4. `DESIGN/docs/*.md` and `DESIGN/components/*.md`: rules and states.
5. `DESIGN/reference/png/*.png`: verification only. Never read colors, sizes or spacing from them.

Hard rules. Breaking one is a failed task:
- Import `tokens.css` and `bundle.css` once in the renderer entry. Use `k-*` classes and modifiers exactly as the reference HTML does. Do not rename, restyle or re-implement them. No Tailwind, CSS-in-JS or other component library for styling.
- No hard-coded colors, font sizes, radii, shadows or font families in app code. Use `var(--token)`.
- Never invent a class, token, icon, spacing value, copy string, state, interaction or animation. If it is not in the reference, `bundle.css` or `behavior-and-motion.md`, it is unspecified. Add it to the "Unspecified" list in `docs/kine-system-design-handoff/MIGRATION.md` and stop on that item.
- Icons: `lucide-react`, `strokeWidth={1.75}`, mapped only through the table in `SCREEN-MAP.md`. Unknown key means stop.
- Fonts: the bundled Inter and JetBrains Mono. No CDN, no runtime network for UI assets.
- Dark is the default theme, set through `data-theme` on `<html>`. Light must also work.
- Do not change data flow, IPC, stores, persisted formats or business logic. Keep existing handlers and state; change markup and styling to match the design. Where the design requires a new behavior (see section 2b), add it with the smallest change.
- Copy text comes from the reference HTML and the content rules in `docs/README.md`.
- Home is variant `HOME_VARIANT` only. If B, the 56px icon rail applies to the Home tab as stated in `app-shell.md`.

## 1. Audit first (read-only, no edits)

1. Map every current screen, dialog, menu and component to a reference screen or `components/*.md` entry. No match goes under "No design exists".
2. Find hard-coded visual values, other styling systems, icon sets, animation libraries and any transition or animation in the app.
3. For each behavior ID in `behavior-and-motion.md` (H, C, R, G, M), mark: already correct, wrong, or missing.
4. Write `docs/kine-system-design-handoff/MIGRATION.md`: screen mapping, violation counts, behavior status per ID, Unspecified list, slice plan with files expected to change.
5. Continue to the slices without waiting, unless the Unspecified list blocks slice 0 or 1.

## 2. Slices

Work in vertical slices, finished end to end before the next. Break each slice into small atomic tasks. Commit after every task with the build passing.

- Slice 0 Foundations: tokens, fonts, CSS imports, theme switch, scripts wiring, fixture route, behavior test harness, remove competing styling and animation libraries.
- Slice 1 Shell: title bar (44px, drag region), sidebar (280px), tabs, status bar (28px), banner slot, window minimum 1100x700, G-rules.
- Slice 2 Home: composer, references strip, model menu, options, history grid, filters, favorites, all card states, empty state, H-rules.
- Slice 3 Canvas: surface, toolbar, minimap, zoom, every node type, handles, edges, video cards, states, level of detail, C-rules.
- Slice 4 Scene review and sheets: right panel, Edit with Claude, approve dialog, locked and unlocked Generate videos, add-variant flows, R-rules.
- Slice 5 Everything else: first-run setup (ask which variant, wizard or checklist, if the owner has not said), Providers page, Skills page, project cards, dialogs, toasts, banners, empty and error states.
- Slice 6 Polish: light theme, accessibility per `accessibility.md`, motion audit, performance budget.

### 2b. Behavior and motion (same standard as the visuals)

- Implement every behavior row (H, C, R, G) that applies to the slice, exactly as written. Rows tagged **A** are assumptions: build them as written and list each in the final report for owner confirmation.
- Motion is CSS only: 120 ms ease-out color and background transitions, the existing `k-spin` and `k-slide` keyframes, a short fade for menus and tooltips. Nothing over 200 ms except indeterminate progress. No animation on nodes, panels, dialogs or page changes. No springs, bounce, scale-on-hover or animation libraries. Respect `prefers-reduced-motion`.
- Performance is part of the feel: status updates coalesced to about 250 ms, only the affected card re-renders, level of detail below 40% zoom, muted proxy video on hover only with a cap on players, no per-node shadows while panning.
- For anything in section 6 of `behavior-and-motion.md` (composer send key, wheel scroll on the references strip, history card click, toast and tooltip timing, and the rest), do not choose. List it as Unspecified and leave the existing app behavior unchanged.

## 3. Verification loop (mandatory, per screen)

1. Add a fixture route that renders the screen with static data matching the reference content (same strings, counts and placeholder poster colors). Example: `?fixture=home-a-history`.
2. Render at the reference size:
   `node docs/kine-system-design-handoff/scripts/shot.mjs "<dev-url>?fixture=<name>" out/<name>.png <w> <h>`
3. Compare:
   `node docs/kine-system-design-handoff/scripts/diff.mjs docs/kine-system-design-handoff/design/reference/png/<name>.png out/<name>.png out/<name>.diff.png 2`
4. If it fails, read the diff image, fix the cause in markup or class usage, repeat. Never override CSS or raise the threshold.
5. Lint, both must be clean:
   `node docs/kine-system-design-handoff/scripts/lint-tokens.mjs <app-src>`
   `node docs/kine-system-design-handoff/scripts/lint-motion.mjs <app-src>`
6. Behavior tests: for every behavior ID in the slice, add an automated interaction test (Playwright or the app's existing runner) in a `tests/behavior/` folder, named by ID (for example `H7-send-creates-card.spec.ts`). Each drives the real UI and asserts the Result column. Run them all and keep them passing.
7. Only then mark the screen done and commit.

If you cannot run a script or test (no browser, missing dependency), say so explicitly. Never claim a screen or behavior matches without running it.

## 4. Never do this

- Do not use the PNGs to read values. Read the HTML and CSS.
- Do not "improve" the design: no gradients, shadows, illustrations, hover effects, transitions or animations that are not in the reference or `behavior-and-motion.md`.
- Do not use `!important`, inline style overrides of `k-*` classes, or copies of `bundle.css` rules.
- Do not create components that duplicate an existing `k-*` one.
- Do not touch persisted data paths or formats.

## 5. Report when finished

Reply with: slices completed; per-screen diff percentages; lint results for tokens and motion; behavior IDs passing, failing or skipped; the assumption (A) rows you built; the Unspecified list; anything skipped and why. Do not summarize steps.
