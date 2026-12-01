# 11 — Skills

A skill is a folder with a `SKILL.md` in the standard Agent Skills format, holding the user's rules or style. Code: `core/src/skills/`.

## 1. Format

Spec: https://agentskills.io/specification · Anthropic additions: https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview

```
<scope>/skills/cinematographer/
  SKILL.md
  references/lens-notes.md     (optional)
  assets/sample-prompts.md     (optional)
  .history/v0003-1a2b3c4d.md   (Kine versions; not part of the standard)
```

```markdown
---
name: cinematographer
description: Camera and lens language for shot prompts. Use when writing or rewriting shot prompts.
metadata:
  applies-to: "shots,image,video"
  kine-format: "1"
---
# Rules
- Prefer motivated camera moves…
```

| Field | Rule | Source |
|---|---|---|
| `name` | required, 1–64 chars, `a-z0-9-`, no leading/trailing `-`, no `--`, **must equal folder name** | agentskills.io |
| `description` | required, 1–1024 chars | agentskills.io |
| `license` | optional | agentskills.io |
| `compatibility` | optional, 1–500 chars | agentskills.io |
| `metadata` | optional string→string map | agentskills.io |
| `allowed-tools` | optional, experimental; **ignored by Kine** | agentskills.io |
| name/description | no XML tags; name must not contain `anthropic` or `claude` | platform.claude.com |
| `metadata.applies-to` | Kine: comma list of `script`, `scenes`, `shots`, `image`, `video` (string, since metadata values are strings) | Kine |
| Body | recommended < 5,000 tokens / < 500 lines (warn, not block) | agentskills.io |

## 2. Scopes

| Scope | Path | Visible in |
|---|---|---|
| App | `<userData>/skills/<name>/SKILL.md` | every project |
| Project | `<project>/skills/<name>/SKILL.md` | that project; **overrides app skill with the same name** |

Kine reads skills itself and injects their text: into `--append-system-prompt-file` for LLM steps, or into the prompt (rewrite/append). They are **not** loaded as Claude Code skills (the CLI runs with `--safe-mode`, [08](08-llm-backends.md#4-invocation)).

## 3. Versioning

| Rule | Decision |
|---|---|
| Save | every save (content or frontmatter change) = new version `n+1`; previous content copied to `.history/v{nnnn}-{sha8}.md` |
| Index | `app.db.skill_version` (app scope), `project.db.project_skill_version` (project scope): name, version, sha256, rel_path, created_at |
| Provenance | each take and `llm_run` records `skill_use(name, scope, version, sha256, mode)` |
| Rename | new name = same history (history folder moves with the folder); old name recorded in a `renamed_from` row |
| Delete | moves folder to OS trash (`shell.trashItem` via host); history rows kept so old takes still resolve name@version |
| External edits | file watcher; content sha differs from latest version → auto-create a version on next read |

## 4. Skill manager (Skills page, DL-61)

| Feature | Notes |
|---|---|
| List / search / filter | by `applies-to`, scope, name |
| Create / edit / duplicate / rename / delete | Markdown editor (CodeMirror) + live preview; frontmatter as form |
| History | version list, diff, restore (restore = new version) |
| Import | folder or `.zip`: zip-slip check (reject entries resolving outside target), ≤ 5 MB uncompressed, ≤ 50 files, no symlinks, text files only in `SKILL.md`/`references/`; validate before copy |
| Export | one skill (zip) or all (zip) |
| Defaults | set default skills per step / per model / per project |

Validation errors (shown inline, block save):

| Code | Message |
|---|---|
| `name_format` | Name must be lowercase letters, digits and single hyphens, 1–64 chars |
| `name_dir_mismatch` | Name must match the folder name |
| `name_reserved` | Name can't contain "anthropic" or "claude" |
| `name_taken` | A skill with this name exists in this scope |
| `description_length` | Description must be 1–1024 characters |
| `xml_tags` | Name and description can't contain XML tags |
| `applies_to_invalid` | applies-to must list script, scenes, shots, image or video |
| `frontmatter_yaml` | Frontmatter is not valid YAML |
| Warning `body_long` | Body is over ~5,000 tokens; prompts may get slow |

## 5. Using skills

### Resolution order (defaults)

Selected skills for a call = explicit picker selection if the user changed it, else union in this order (deduped by name, first wins):
1. project default for this step/model
2. app default for this model (image/video forms)
3. app default for this step (LLM steps)

Order matters: skills are applied in list order (user can reorder).

### LLM steps

Selected skills (bodies, in order, each headed `## Skill: <name> (v<n>)`) are appended to the step's system prompt file. Mode recorded as `system`.

### Image / video forms

| Mode | Behaviour | Allowed when |
|---|---|---|
| Rewrite with Claude (default) | `prompt.rewriteWithSkills` rewrites the formatted prompt within `promptMaxChars`; user sees and can edit the result before submit; `request_json` keeps both prompts (DL-14) | CLI `signed_in` |
| Append raw | skill bodies appended after the formatted prompt, separated by a blank line | `formatted + skills ≤ promptMaxChars` of the model's manifest; else option disabled with the char count shown |

Without the CLI, only Append raw is available; Rewrite is disabled with "Set up Claude Code".

## 6. Starter skills

Shipped in `resources/skills/`, copied to app scope on first run as version 1. Never overwritten; when an app update ships a newer starter, Skill manager shows "Update available" with a diff and an Apply button (creates a new version).

| Name | applies-to |
|---|---|
| `screenwriter` | script |
| `storyboard-artist` | scenes,shots |
| `cinematographer` | shots,image,video |
| `ad-copywriter` | script |
| `character-sheet-rules` | image |

## Open items

| # | Item |
|---|---|
| SK-1 | Whether `references/` files of a skill should also be appended for LLM steps (size risk). V1: SKILL.md body only. |
| SK-2 | Token counting for the 5,000-token warning: approximate (chars/4) in V1. |

## Open: handoff 2026-11-30

The design handoff (`providers-and-skills.md`, `skills-list-editor.html`) draws the Skills page and marks the items below Unspecified, so this spec's answer is the proposed default and is **not built** until the owner confirms it (DL-60; redesign Q20-Q23, Q28, Q29). Answers are written under each item when they come.

| Q | Item | Default (this spec) | Answer |
|---|---|---|---|
| Q20 | Skill format and storage: Claude Code skills or a Kine-only format | §1-§3: `SKILL.md` folders read by Kine, app scope only, `.history` copies on save; no `skill_version` table and no `skill_use` yet | open |
| Q21 | "Used for" field (Prompt rewrite, Sheet prompts) and the enable switch | New metadata key `kine-used-for` (`prompt-rewrite`, `sheet-prompts`); `applies-to` kept when present and not shown; enable state in the app setting `skills.disabled` | open |
| Q22 | Built-in skills (the reference shows three; §6 names five others) | None ship until the owner supplies names and text; read-only and Duplicate rules apply | open |
| Q23 | Import file format ("not defined yet" in the handoff) | §4: a `.zip` file with the §4 checks; no folder import | open |
| Q28 | Order when several skills apply | §5: the order `skill.list` returns; no reorder UI | open |
| Q29 | Which step "Rewrite with Claude" (SK1) means | `studio.refinePrompt` (Home "Refine with Claude"); `prompt.rewriteWithSkills` (§5) waits for the generation forms the design does not draw | open |

The handoff-settled rules (DL-60): built-in skills are read-only with Duplicate; own skills are edited with an explicit Save skill and deleted after confirmation; the enable switch applies at once; no version-history UI.
