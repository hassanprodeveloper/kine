# Question protocol

Shared reference for the parent (`kine-slice-plan`, `kine-build-slice`) and builders (`kine-task`). A **question** is anything a builder would otherwise have to guess.

## Classify every question

| Class | What it is | Who answers | How |
|---|---|---|---|
| **A — sourced** | The answer exists in the sources: decision log, spec, `PLAN.md`, PRD, manifests, repo | Parent | Quote it with `path` + section or `path:line`. |
| **B — ruling** | Internal implementation detail the sources leave open, cheap to change later (naming, file split, helper shape, test layout) | Parent | Decide, record as a ruling with "cost if wrong". |
| **C — external fact** | A provider/API/CLI/platform fact missing from the spec | Parent via `kine-external-facts` | Researcher fetches official docs → spec updated with URL → answer. Docs unclear → class D. |
| **D — human** | Product behaviour, UX, scope, architecture, anything touching the decision log, a conflict between sources, or a C that the docs cannot settle | Human | Parent asks (below), then `kine-spec-change` when the answer changes the spec. |

The tie-breaker between B and D: if a reviewer reading only the spec could not predict the choice **and** the choice is visible to users or other modules, it is D.

## Asking the human

- **Batch.** Collect every open D question, then ask once with `AskUserQuestion` (≤4 per call; several calls in a row if needed).
- Each question stands alone: one line of context, the options, **(Recommended)** first with the reason.
- Planning time is the default moment: `kine-slice-plan` runs every task's likely questions before any code, so a slice usually needs one round of human questions.
- While waiting, the parent does not dispatch tasks that depend on the answer.

## Recording and relaying

Every answer and ruling is written **before** anyone acts on it:

1. Append to the slice plan's `## Answers & rulings` section:
   ```
   - Q-<slice>-<n> [A|B|C|D] (asked by Task <id>) <question>
     → <answer>. Source: <path/section | URL | human 2026-11-27>. Applies to: Task <ids> | all. Cost if wrong: <…> (B only)
   ```
2. If it changes the spec or decision log → `kine-spec-change` (spec edit + DL entry) in the same commit as the plan update.
3. Resume the waiting builder (`SendMessage` to its agent ID) with the answer text and the Q-id.
4. Every later dispatch (builder, reviewer, verifier) points at the plan's `Answers & rulings` section as binding context. That is how an answer reaches every agent that needs it.

## Builder side

- Ask in **pre-flight**, before writing code: return `NEEDS_CONTEXT` with numbered questions, each tagged with the class you expect and what you would need to proceed.
- Mid-task surprises: stop, leave the tree clean (stash or no commit), return `NEEDS_CONTEXT` with what you found.
- A value you cannot point to in the brief, the plan's answers, the spec or a manifest is a question, never a default.
