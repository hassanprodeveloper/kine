# UI kit plan: React Aria component system (DL-126)

Owner request 2026-12-05. Every renderer control moves to React Aria Components styled by the React Aria Vanilla CSS starter kit, themed with Kine tokens. Branch `feature/ui-redesign-using-react-aria`. Runner `scripts/plan-run.sh` (reads `docs/process/active-plan`). Same plan layout and workflow as `docs/film-workflow/` (DL-65, DL-66).

Abbreviations: `R/` = `apps/desktop/src/renderer/`, `K/` = `R/ui/kit/`, `H/` = `docs/kine-system-design-handoff/`, `UK/` = this directory.

## Resources (owner, 2026-12-05)

| Resource | Used by | How |
|---|---|---|
| React Aria, https://react-aria.adobe.com/ (starter source `adobe/react-spectrum` `starters/docs`, Apache-2.0) | builders | Component API and the Vanilla CSS starter files copied into `K/`; facts pinned in `UK/OPEN.md` §2 |
| apple-design-skill, https://github.com/dickwu/apple-design-skill (vendored `.claude/skills/apple-design/`, f3379ac) | kine-reviewer only | Desktop-UX pass on changed screens (Lenses 1, 2, 4) |
| native-feel-skill, https://github.com/yetone/native-feel-skill (vendored `.claude/skills/native-feel/`, 9bd88c6) | kine-reviewer only | `references/06-native-conventions.md` on changed screens |

Builders never load the two review skills (context budget). A builder needing a React Aria fact the card and `OPEN.md` do not give asks; the parent sends `kine-researcher`.

## Goal

The whole renderer looks and behaves like one native desktop app built from one component system: React Aria Components with the Vanilla CSS starter, in Kine's brand colours and type, with Kine's layout, workflow and copy unchanged. "Feel" is part of the goal: keyboard, focus, overlays, motion, selection, loading and window behavior follow `docs/spec/17-desktop-ux.md` and the decisions in `OPEN.md` §1 F-rows.

Out of scope: workflow, engine, schema and IPC changes; new features; a new layout for any screen (the handoff keeps layout, DL-126 (2)).

## Slices (vertical: each takes a set of screens from code to owner-approved screenshots)

| Slice | Covers (renderer dirs) | Rows | Notes |
|---|---|---|---|
| [P0](tasks/P0.md) Spike | kit vendored and themed on one fixture | 1 | owner go/no-go |
| [U0](tasks/U0.md) Foundation | `K/` complete, kit API, motion and feel base, overlay layer, test helpers, guard G15 (warn), spec sync | 7 | no production screen |
| [U1](tasks/U1.md) App shell | `shell/`, `app/`, `ui/` shims | 6 | shims make untouched screens take the kit look early |
| [U2](tasks/U2.md) Setup | `onboarding/` | 4 | |
| [U3](tasks/U3.md) Home | `home/`, `home/studio/`, `list/`, `sequences/` | 5 | |
| [U4](tasks/U4.md) Destinations | `settings/`, `providers/`, `skills/`, `lessons/` | 5 | |
| [U5](tasks/U5.md) Canvas and nodes | `canvas/`, `canvas/design/`, `nodes/` views, `nodes/script/` | 6 | React Flow stays; node chrome on kit spacing |
| [U6](tasks/U6.md) Node dialogs and forms | `nodes/*Dialog`, forms, `treatment/` | 4 | |
| [U7](tasks/U7.md) Scene and Element panels | `scenes/`, `scenes/design/`, `sheets/` panels | 6 | |
| [U8](tasks/U8.md) Media | kit PlayerBar, `cards/`, `overlay/`, crop, cuts, `export/` | 6 | `<video>`, crop handles, cut lane custom |
| [U9](tasks/U9.md) Native feel | keyboard map, initial focus, loading threshold, selection, tray | 6 | app-wide, after the screens |
| [U11](tasks/U11.md) Studio composer v2 | compact composer, searchable model picker, per-model settings panel, seed field (DL-130) | 4 | runs after U9, before U10 |
| [U10](tasks/U10.md) Cleanup and lock | remove old `ui/` and `k-*` control use, G15 to error, all specs on roles, final baselines | 4 | |
| [U12](tasks/U12.md) Film settings node | new `film-settings` canvas node (no ports, no edges) holding the Film node's eight setting controls; Film node trimmed to clips and export (DL-132) | 3 | after U10 and U11 |
| [U13](tasks/U13.md) Script panel | Script node compact; Open opens a docked Script panel with version tabs, full script, review, skill picker, Approve / Edit / Paste new and Treatment; Duplicate opens it on the new draft (DL-133) | 3 | after U12 |

61 rows. A cut may split a row, so expect 65–80 cards.

## Order and lanes

```
P0 ─ go ─ U0 ─ U1 ─┬─ lane A: U2 ─ U3 ─ U4 ─────────────┐
                   └─ lane B: U5 ─ U6 ─ U7 ─ U8(T02–T06) ┴─ U9 ─ U10
                      lane K: U8-T01 (PlayerBar) right after U0
```

- U0 and U1 run alone: everything else builds on the kit API and the shims.
- Lanes A and B touch disjoint directories. Only lane K edits `K/` after U0; a lane that needs a kit change stops with a question and the parent adds a K card (CONVENTIONS).
- U9 and U10 run alone after both lanes close.

## Gates per slice

1. Each row: `bash scripts/task-gate.sh <ID>` green (lints, guard, the row's behavior specs on role selectors).
2. Each row: the reviewer's desktop-UX pass (apple-design, native-feel) on changed screens.
3. Slice close: `kine-verifier` (Opus) checks every row and judges the dark and light full-page shots against the kit design system and the apple-design and native-feel guidelines; PASS closes the slice with no owner stop, and the passing shots replace the screens' rows in `baseline.tsv` (DL-125). The owner reviews the whole UI once after U10.

## Estimate (from Film Workflow V2: 167 cards in about 24–25 h, about $1.10 per card)

| | Cards | Runner time | Cost |
|---|---|---|---|
| P0 | 1 | under 30 min | about $2 |
| U0–U10 | 65–80 | 10–13 h at about 7 cards/h with two lanes | $75–120 (UI cards with spec moves run heavier than average) |

Plus owner time: one review of the finished UI after U10. 103 of 165 behavior specs select by `k-*` classes today; each slice moves its own, U10 moves the rest.
