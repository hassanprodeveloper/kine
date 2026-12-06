# Design checks: what the slice closer fails, as rules a builder can measure first

The Opus closer (RUNBOOK "Verifier design check", DL-125) judges shots in dark and light against the kit, apple-design Lenses 1, 2 and 4, and native-feel 06. Every finding from the U0–U5 closes was one of the rules below. Build to them, measure them, and write the numbers in the report. `scripts/design-probe.mjs` (run by `task-gate.sh`, output in `out/gate/<ID>/probe.txt`) measures rules 1–4 and 9 on every screen (rule 11 is measured by hand) the card names; read it before the commit and fix every non-advisory line.

DL-128: of these rules only an overlay without a surface (rule 4), an accessibility failure (rule 1 for essential text, rule 8 for ARIA) and an unmet card acceptance fail a row or a close. A builder still builds to all eleven. The closer lists the other findings as advisory and the row or slice passes. Solve every finding with kit components, props, slots and tokens; never with a custom component.

## Rules (each was a close finding)

1. **Text contrast.** Body text ≥ 4.5:1 against its real fill, large text ≥ 3:1, in both themes. Controls: the off, disabled and hover states too. The one background a child sits on is the nearest opaque ancestor, so check text on thumbnails and chips. (F6 take label, F7 white-on-white buttons, D1 danger.)
2. **Non-text contrast.** A control's edge, track or knob is ≥ 3:1 against the surface it sits on. An off switch must read as off and enabled. (F3.)
3. **No truncation of names that fit in the reference.** Scene, sheet and row labels show in full at the reference width. Measure `scrollWidth` against `clientWidth`. (F5.)
4. **Every overlay has a surface.** A dialog, menu, popover or listbox has a background, a border or shadow, padding and a radius from the kit tokens. Pass `react-aria-Modal` plus the module class, and set widths with a doubled-class rule. (F1.)
5. **One left edge.** A heading, its subtitle and the content under it start at the same x. Rows in a list start their text at one x; icon and disclosure share one column. Two edges 2–24 px apart is a finding. Measure and quote the x values. (F2, F4, F5.)
6. **Children take their card's width.** A controls card, footer or field group is exactly as wide as the card above it, with one border and one radius, or a clearly separate section with no notch. Quote both widths. (F8.)
7. **Connectors meet ports.** A React Flow handle sits on the drawn port centre (≤ 2 px). Add a W8-style spec for a new node kind. (F8.)
8. **No false affordance.** A chevron, caret or drag handle appears only on rows that expand, open or drag, with `aria-expanded`, `aria-haspopup` or the matching role set. (F5.)
9. **Theme scopes.** Anything coloured by a kit property works inside a nested `[data-theme]` scope (a dark artboard inside a light page). Check the light shot of every dark-pinned artboard. (F7.)
10. **One accent, one selected treatment, clear button kinds.** Primary, secondary, quiet and disabled read differently at a glance. A separator is a 1 px hairline on the border token. (D4.)

11. **Consistent spacing.** Gaps between components follow `CONVENTIONS.md` "Spacing": every gap, padding and margin is a `--spacing-N` token (multiple of 4 px), set by the parent's `gap`, and the same relationship has the same value on every screen. Measure the px between each pair of neighbours; a value off the 4 px scale, or two equal relationships with different gaps, is a finding.

## Per-page contract (copy it into the report for every UI row)

Before the first line of code, from the reference HTML the card cites, write down for each screen the row touches:
- the left edge x of heading, subtitle and content (the reference's, in px);
- the widths of the card, its controls and its popover;
- the surface of each overlay (background token, border, radius);
- the text and fill token of each state (rest, hover, selected, off, disabled) and its ratio;
- the longest label and the width it must fit in.

After the gate is green, measure the same values in the built DOM in both themes, put both columns in the report, and fix any difference over 1 px or 0.5 contrast points. The reviewer re-measures from the shots; the closer measures from the same shots. Equal numbers mean no finding.

## After a fix

A fix row can break the page next to it (U5-T10 fixed the outline and cost the labels their width). A fix row re-runs the probe and re-measures every value of its own screens, in both themes, and quotes them.
