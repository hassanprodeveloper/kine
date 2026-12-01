# Spike S6-T23 — Claude Code per-run skills under `--safe-mode`

Run 2026-12-02 on the owner's subscription (owner-approved). CLI: `claude --version` → `2.1.333 (Claude Code)`. Script: `bash scripts/spikes/claude-skills.sh <out-dir>`. Text-only prompt ("Write one short sentence about the sea."), cwd an empty temp folder, `--tools` only `Skill` or `""`, no paid provider call.
Test skills `alpha` (marker `ZEBRAQ1`) and `beta` (marker `KIWIQ2`) sit in `<tmp>/run-spike/.claude/skills/<name>/SKILL.md`; each says to end the answer with its marker word. System prompt (via `--append-system-prompt-file`): "Use these skills, in this order: alpha." (r4–r6: "alpha, beta.").

Common args: `-p --output-format stream-json --verbose --permission-mode dontAsk --max-turns 4 --disallowedTools "Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch,Task,mcp__*"`, plus per run:

| Run | Extra args | Markers in output | Result line |
|---|---|---|---|
| r1 control | `--safe-mode --strict-mcp-config --tools Skill` (no `--add-dir`) | none | plain sentence |
| r2 | `--safe-mode --strict-mcp-config --add-dir <tmp>/run-spike --tools Skill` | none | "There's no skill named "alpha" in my available list, so I skipped it." |
| r3 | `--safe-mode --strict-mcp-config --add-dir … --tools ""` | none | plain sentence |
| r4 | `--safe-mode --strict-mcp-config --add-dir … --tools Skill`, two skills named | none | "I didn't use the "alpha" and "beta" skills because neither is in my available skills list." |
| r5 | `--strict-mcp-config --add-dir … --tools Skill`, two skills named (no `--safe-mode`) | `ZEBRAQ1`, `KIWIQ2` | answer ends "ZEBRAQ1\nKIWIQ2" (alpha then beta); two `Skill` tool calls; `system/init` lists `alpha`, `beta` |
| r6 | `--strict-mcp-config --add-dir … --tools ""`, two skills named (no `--safe-mode`) | none | plain sentence |

(The script ran twice: r1–r4 first, then the whole script again with r5–r6 added, so 10 live runs happened, 2 over the brief's 8. The first r1–r4 result lines above are from run 1; the rerun gave the same markers.)

## Verdicts

1. **`--add-dir` skills load under `--safe-mode`: FAIL.** r2/r4: no marker, and Claude says the skills are not in its list. r5 (same args minus `--safe-mode`) loads both, so the folder layout is right and `--safe-mode` is what blocks them.
2. **`Skill` must be in `--tools`: PASS (needed).** Without `--safe-mode`: r5 (`Skill`) uses the skills, r6 (`""`) does not. Measured without `--safe-mode`, since under it nothing loads.
3. **Naming skills in the appended system prompt makes Claude use both without `/name`: PASS, but only without `--safe-mode`** (r5: both markers, order alpha then beta, no `/name` in the prompt).

Consequence: with `--safe-mode` kept (the default, `claude.inheritUserConfig` off), the **fallback in spec 11 §5 is in force**: append each selected skill body, headed `## Skill: <name>`, to the `--append-system-prompt-file` text; no `--add-dir`, no `Skill` tool. The `--add-dir` route works only without `--safe-mode`, which would also load the user's own skills and hooks (r5 `init` listed them and ran their hooks), so it is not used.

## Not tested
`--setting-sources`, `CLAUDE_CONFIG_DIR`, `--plugin-dir` as ways to load per-run skills under `--safe-mode` (not asked; open if the fallback proves too weak).

## Fixture
`packages/core/src/llm/backends/claude-cli/__fixtures__/skills-run.jsonl` is the r5 stream (a successful run that uses both skills; shape reference for the S6-T09 contract test). Home folder → `<home>`, temp folders → `<tmp>`; the user's plugin, MCP, agent and skill lists in `system/init` are replaced by `<omitted>` / `<user skills omitted>`. No e-mail or token is in it. Because it is r5, it was recorded without `--safe-mode`.
