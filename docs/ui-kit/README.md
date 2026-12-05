# UI kit plan: React Aria component system (DL-124)

Owner request 2026-12-05. Every renderer control moves to React Aria Components styled by the React Aria Vanilla CSS starter kit, themed with Kine tokens. Branch `feature/ui-redesign-using-react-aria`. Runner `scripts/plan-run.sh` (reads `docs/process/active-plan`). Same plan layout and workflow as `docs/film-workflow/` (DL-65, DL-66).

Abbreviations: `R/` = `apps/desktop/src/renderer/`, `K/` = `R/ui/kit/`, `H/` = `docs/kine-system-design-handoff/`, `UK/` = this directory.

## Resources (owner, 2026-12-05)

| Resource | Used by | How |
|---|---|---|
| React Aria, https://react-aria.adobe.com/ (starter source `adobe/react-spectrum` `starters/docs`, Apache-2.0) | builders | Component API and the Vanilla CSS starter files copied into `K/`; facts pinned in `UK/OPEN.md` §2 |
| apple-design-skill, https://github.com/dickwu/apple-design-skill (vendored `.claude/skills/apple-design/`, f3379ac) | kine-reviewer only | Desktop-UX pass on changed screens (Lenses 1, 2, 4) |
| native-feel-skill, https://github.com/yetone/native-feel-skill (vendored `.claude/skills/native-feel/`, 9bd88c6) | kine-reviewer only | `references/06-native-conventions.md` on changed screens |

Builders never load the two review skills (context budget). A builder needing a React Aria fact the card and `OPEN.md` do not give asks; the parent sends `kine-researcher`.

## Slices (vertical; each ends with owner-approved screenshots)

| Slice | Covers | Cards (est.) | Status |
|---|---|---|---|
| P0 Spike | Kit copied and themed, shown on a fixture screen only; owner go/no-go | 1 | cut |
| R0 Foundation | `K/` complete, import rules, guard and lint updates, G11/DUX1 amendment, test helpers | 5–6 | rows after P0 go |
| R1 App shell | Title bar, sidebar, status bar, menus, tooltips, settings dialogs | 6–8 | — |
| R2 Home and film setup | Project list, New film, onboarding, preferences | 6–8 | — |
| R3 Panels | Scene, Shots and Element panels, inspectors, forms, tabs | 10–12 | — |
| R4 Canvas and nodes | Node contents from kit parts, toolbar, context menu, edges on tokens | 6–8 | — |
| R5 Media | Player controls, timeline controls, crop editor toolbar, take strip and gallery (GridList) | 6–8 | — |
| R6 Overlays and export | Take overlay, review, export and import dialogs | 6–8 | — |
| R7 Cleanup | Remove `k-*` component use, `legacy-aliases.css`, duplicate module CSS; guard bans raw controls outside `K/`; new baselines | 3–4 | — |

R1 onward are cut with `bash scripts/plan-run.sh --cut <slice>` only after the owner's P0 go. Lanes: at most two, disjoint files (R3 and R5 can run beside each other; R4 after R0).
