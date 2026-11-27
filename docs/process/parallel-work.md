# Parallel work

Shared reference for `kine-slice-plan` (designing waves), `kine-build-slice` (running them) and `kine-task` (builders). Goal: as many builders as possible at once, zero merge conflicts by construction.

## Model

```mermaid
flowchart LR
  subgraph W1[Wave 1]
    A[Task a] & B[Task b] & C[Task c]
  end
  subgraph W2[Wave 2]
    D[Task d] & E[Task e]
  end
  P0[Parent: wave prep commit<br/>deps, shared contracts] --> W1
  W1 --> I1[Parent: integrate in plan order<br/>rebase → ff → gates] --> W2
  W2 --> I2[Integrate] --> V[kine-verify-slice]
```

- A **wave** is a set of tasks whose dependencies are all merged and whose **owned files** are disjoint.
- Each task runs in its own **git worktree** on branch `task/<NN>/<task-id>`, cut from the slice branch at wave start.
- The parent **integrates** finished tasks one at a time, in plan order: rebase onto the slice branch → fast-forward → `pnpm verify`. One commit per task survives; history stays linear.
- **Max parallel builders**: 3 by default (plan header can lower it; raising it is the human's call — cost and machine load).

## Ownership rules (designed in the plan)

| Rule | Detail |
|---|---|
| Disjoint **Owns** | Every task lists the files it creates or edits (**Owns**). Two tasks in one wave never own the same file. |
| Reads are free | A task may read anything merged; it may import from files another wave-mate owns only if those exports already exist on the slice branch. |
| Contracts first | Types, zod schemas, interfaces and DB tables that several tasks consume are created in an **earlier** wave (or the wave-prep commit), so wave-mates code against merged contracts. |
| One DB-schema owner per wave | Drizzle schema files + `migrations/` belong to at most one task per wave (generated migration numbering conflicts otherwise). Prefer one task per slice that adds all of the slice's tables. |
| Hot files belong to the parent | `package.json` dependency lists, `pnpm-lock.yaml`, root configs, CI workflows, `turbo.json`: tasks declare **Needs deps**; the parent adds them in the **wave-prep commit** (`chore(deps): add <pkgs> for slice <N> wave <W>`) before dispatch. Builders never run `pnpm add`. |
| Append-only registries | Code layout avoids shared edit points: one file per command/query/LLM step/model manifest/node component, discovered by convention (DL-22). Any remaining barrel (`index.ts` of `export … from` lines only) is marked `merge=union` in `.gitattributes`. |

## Running a wave (parent)

1. **Prep:** wave-prep commit on the slice branch if any task needs deps or a shared contract stub. `pnpm install`.
2. **Worktrees:** per task `git worktree add .worktrees/<NN>-<task> -b task/<NN>/<task> <slice-branch>`; `pnpm install --frozen-lockfile --prefer-offline` inside it (shared pnpm store → seconds).
3. **Dispatch** all wave builders in one message (background), each told its worktree path, owned files and report path.
4. **Questions:** collect `NEEDS_CONTEXT` from the whole wave, answer them together ([question-protocol](question-protocol.md)); class D goes to the human in one batch. Record answers in the plan on the slice branch, then resume each builder with its answers.
5. **Reviews** run in parallel as builders finish (read-only).
6. **Integrate** in plan order: in the task worktree `git rebase <slice-branch>` → on the slice branch `git merge --ff-only task/<NN>/<task>` → `pnpm verify`.
   - Rebase conflict outside a union barrel = the plan's ownership was wrong. Abort the rebase, resume that builder to rebase and resolve in its worktree, scoped re-review, retry.
   - `pnpm verify` red after a merge → resume the builder of the merged task with the failure; nothing else merges until green.
7. **Clean up:** `git worktree remove` + delete merged task branches. Next wave.

## Builder rules in a worktree

- Work only inside the assigned worktree path; touch only **Owns** files (tests next to them included).
- New dependency, config change or edit to a file you do not own → `NEEDS_CONTEXT`, never a workaround.
- e2e and app runs use an isolated profile: `KINE_USER_DATA=<worktree>/.kine-test-data`, no fixed ports, so parallel runs never share app data.

## What stays sequential

- Slices (global rule: finish one slice before the next). The spikes S1–S3 are independent and run as one parallel wave.
- Integration (always one merge at a time) and the slice verification.
