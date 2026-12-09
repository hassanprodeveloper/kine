# 11 — Skills

A Kine skill is a **Claude Code skill**: a folder with a `SKILL.md`, holding the user's rules or style. In V1 Claude Code itself uses them: the `claude-cli` backend hands the skills the user picked for a step to the `claude -p` run (DL-68, Q20). Code: `core/src/skills/` (store, validation, selection); every Claude Code specific (folder layout the CLI reads, CLI flags, how a run receives skills) lives only in `core/src/llm/backends/claude-cli/` behind `LlmBackend`.

Facts: `docs/research/2026-12-02/claude-code-skills.md` (sources: https://code.claude.com/docs/en/skills, https://code.claude.com/docs/en/headless, https://code.claude.com/docs/en/cli-reference, https://agentskills.io/specification).

## 1. Format

```
<userData>/skills/seedance-prompt-style/
  SKILL.md
  references/lens-notes.md     (optional; any extra files are kept and passed along)
```

```markdown
---
name: seedance-prompt-style
description: One paragraph, one beat per shot. Use when writing Seedance video prompts.
---
Write Seedance prompts as one paragraph.
```

| Field | Rule | Source |
|---|---|---|
| `name` | required in Kine; 1–64 chars, `a-z0-9-`, no leading/trailing `-`, no `--`; equals the folder name (Kine names the folder from it) | agentskills.io (Claude Code states no charset rule: **UNVERIFIED** whether it needs the folder match; Kine always writes both equal) |
| `description` | required in Kine; 1–1024 chars | agentskills.io; Claude Code lists description + `when_to_use` capped at 1,536 chars (code.claude.com/docs/en/skills) |
| other frontmatter (`allowed-tools`, `metadata`, `license`, `compatibility`, …) | kept as written, not shown, not edited by the form; unknown fields are ignored by Claude Code | code.claude.com/docs/en/skills |
| Body | the instructions; recommended < 5,000 tokens / < 500 lines (warning, not a block; chars/4) | agentskills.io |

No Kine-only field is written into `SKILL.md`. Kine's own state lives in app settings (§3). The fixed "Used for" categories of the handoff (Prompt rewrite, Sheet prompts) are **not built**: per-step pickers replace them (§5, Q21).

## 2. Storage and scope

| Rule | Decision |
|---|---|
| Store | App scope only: `<userData>/skills/<name>/`. No project scope in V1 |
| User's Claude Code folders | Kine never writes to `~/.claude/skills` or a project's `.claude/skills`. It may read `<claudeConfigDir>/skills` and the skills of enabled plugins, read-only, to list and copy them (DL-137, [18](18-film-brain.md) §6); Import copies from them (§4) |
| Built-in skills | Read-only, from `apps/desktop/resources/skills/` (none ship until the owner supplies them, Q22); Duplicate copies one into the store |
| Versions | None in V1: Save overwrites `SKILL.md`; no `.history`, no `skill_version` table, no version UI (DL-60) |
| Delete | Moves the folder to the OS trash (`shell.trashItem` via host) after the renderer's confirmation |
| Provenance | Each `llm_run` records the skills it was given in `skills_json`: `[{name, sha256}]` in order (08 §10) |

## 3. Settings

| Key | Type | Default | Meaning |
|---|---|---|---|
| `skills.disabled` | `string[]` | `[]` | Disabled skill names. A disabled skill disappears from every picker and is dropped from saved selections at run time (SK3) |
| `skills.added` | `Record<name, ISO time>` | `{}` | When each skill was created, duplicated or imported. Orders the list; a name with no entry sorts by folder mtime |
| `skills.imported` | `Record<name, {from, sha256}>` | `{}` | Provenance of skills added from Claude Code: the source folder path and the hash of the copied `SKILL.md`. Drives the Added badge and **Update available** (the index row's hash differs); delete drops the entry, rename moves it |
| `skills.selection.studio.refinePrompt` | `string[]` | `[]` | Home's Refine picker (§5) |

## 4. Skill manager (Skills page, DL-61)

| Feature | Rule |
|---|---|
| List | Newest first (`skills.added`), no reordering (Q28); filter All / Built-in / Yours; enable switch per row (applies at once) |
| View / edit | Editor panel: Name, Description, Instructions (body). Explicit Save skill; Cancel discards. Built-ins open read-only with Duplicate |
| Create | New skill opens the same form empty; Save writes a valid `SKILL.md` (frontmatter `name`, `description`, then the body) |
| Rename | Changing Name on save moves the folder; selections that named the old name are updated |
| Delete | Confirmation dialog, then OS trash |
| Import | One skill folder at a time, picked with the host folder picker (`dialog.openDirectory`), for example a folder from `~/.claude/skills/`. No `.zip`; bulk add only from the From Claude Code list below (DL-137). Checks before copy: `SKILL.md` present at the top with valid frontmatter (§1); ≤ 5 MB and ≤ 50 files; no symlinks; no entry resolving outside the folder; name not taken. On any refusal nothing is written |
| From Claude Code (DL-137) | A **From Claude Code** group in the list: skills found in the user's Claude Code home and enabled plugins, sorted by a relevance triage (Haiku, name and description only); `relevant` listed, `hidden` behind "N hidden" with a Show override, `pending` under "Not sorted yet". **Add to Kine** per row and **Add all relevant** copy folders into the store through the Import checks above; provenance `skills.imported`; **Update available** is manual. Rules, index and triage step: [18](18-film-brain.md) §6 |
| Export | Not in V1 |

Validation errors (shown inline, block save or import):

| Code | Message |
|---|---|
| `name_format` | Name must be lowercase letters, digits and single hyphens, 1–64 chars |
| `name_taken` | A skill with this name already exists |
| `description_length` | Description must be 1–1024 characters |
| `xml_tags` | Name and description can't contain XML tags |
| `frontmatter_yaml` | Frontmatter is not valid YAML |
| `skill_md_missing` | The folder has no SKILL.md |
| `import_too_large` | The folder is over 5 MB or 50 files |
| `import_unsafe` | The folder contains a link or a path outside it |
| Warning `body_long` | Instructions are over ~5,000 tokens; runs may get slow |

## 5. Using skills

### Pickers (Q21)

Every step that calls Claude Code has a skill picker beside the button that starts it. The picker is a kit `MenuTrigger` + `Menu` (React Aria, DL-68, DL-126; `SkillPickerView` in `renderer/skills/SkillPicker.tsx`): a secondary `Button` trigger labelled for its step with the count ("Scenes skill · 2", "Skills · 0"), opening a menu with one `MenuItem` per **enabled** skill, newest first, multiple selection (checked items are `menuitemcheckbox` with `aria-checked`), then a separator and "Manage skills". Choosing an item toggles it; the selection saves at once.

| Surface | Step | Picker label | Selection stored at |
|---|---|---|---|
| Script node, by Approve (approval starts scene generation) | `script.extract` (+ its chunk step) | Scenes skill | project `kv` `skills.selection:<scriptNodeId>:script.extract` |
| Scene panel, by Generate videos (Claude writes the shot prompts) | `scene.splitShots` | Shots skill | project `kv` `skills.selection:<sceneId>:scene.splitShots` |
| Scene panel, Edit with Claude | `scene.edit` | Skills | project `kv` `skills.selection:<sceneId>:scene.edit` |
| Generate sheet panel (image form), Skills row | `sheet.writePrompt` | Skills | project `kv` `skills.selection:<subjectId>:sheet.writePrompt` (per subject; one Elements node holds every subject, DL-70) |
| Home composer, by Refine with Claude (image and video) | `studio.refinePrompt` | Skills | app setting `skills.selection.studio.refinePrompt` |

A step added later that calls Claude Code gets the same picker. The script node shows only the count of selected skills ("2 skills"), never their names. No selection → the step runs exactly as before skills existed.

Selection is a list of names. At run time the engine resolves it: names that no longer exist or are disabled are dropped; the rest are passed in list order (newest first, Q28) as `LlmRequest.skills` (08 §2).

### Rewrite (Q29)

Rewrite turns the user's raw input (an idea, a rough prompt, a rough script) into a specialized prompt or script that covers every side of the shot or frame, so the generating model has less room to err. In V1 it is `studio.refinePrompt` (Home "Refine with Claude"), which takes the picker's skills. A script-writing rewrite waits for a step that writes scripts (PLAN Open items).

### How Claude Code receives them (claude-cli backend)

**Spike S6-T23 result (2026-12-02, CLI 2.1.333, `docs/spikes/S6-skills.md`):** skills passed with `--add-dir <tmp>/run-<runId>` do **not** load under `--safe-mode` (VERIFIED FAIL, with the same layout they load without it). So the **fallback is in force**: for a run with skills the backend appends each selected skill body, headed `## Skill: <name>`, in the picker's order, to the `--append-system-prompt-file` text. It adds no `--add-dir`, no temp skills folder and no `Skill` tool; `--safe-mode` stays on, so the user's own `~/.claude` skills are not loaded. The store, pickers and `LlmRequest.skills` are unchanged.

Also recorded, for the opt-in `claude.inheritUserConfig = on` case (no `--safe-mode`): with `--add-dir` and `Skill` in `--tools`, two skills named in the appended system prompt were both used without `/name`; with `--tools ""` neither was used (VERIFIED, 1 run each). V1 does not use this route.

Skills never carry or move provider keys; a run's skills are text files only.

## Open items

| # | Item |
|---|---|
| SK-1 | Whether a script-writing step (rewrite of a rough script, Q29) is built; parked in PLAN Open items. |
| SK-2 | Token counting for the 5,000-token warning: approximate (chars/4) in V1. |
| Q22 | Built-in skills: none ship until the owner supplies names and text. |
