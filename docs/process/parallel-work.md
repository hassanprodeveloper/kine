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
7. **Clean up per task, right after its merge is green:** `git worktree remove .worktrees/<NN>-<id>` + `git branch -d task/<NN>/<id>`. Worktrees are temporary: created just before the builder's dispatch, deleted as soon as its commit is on the slice branch. A wave is done when all its tasks are merged and their worktrees gone. The slice verifier checks none remain (V11).

## Builder rules in a worktree

- Work only inside the assigned worktree path; touch only **Owns** files (tests next to them included).
- New dependency, config change or edit to a file you do not own → `NEEDS_CONTEXT`, never a workaround.
- e2e and app runs use an isolated profile: `KINE_USER_DATA=<worktree>/.kine-test-data`, no fixed ports, so parallel runs never share app data.

## Concurrent slices (Group B, DL-23)

Slices 4, 5, 6, 7, 8 run at once after slice 3 (details and combined waves: `docs/spec/PLAN.md` § Group B).

| Step | Rule |
|---|---|
| Plan | `kine-slice-plan` writes each slice plan plus `docs/plans/group-B.md`: combined waves, and an **ownership matrix** proving Owns are disjoint across every task of a combined wave. |
| Schema | Task B.00 adds every group table in one migration per DB and merges to `main` before the five slice branches are cut. No task inside the group owns schema files. |
| Run | Combined wave = one row of the Group B table in PLAN.md (it overrides the per-slice wave tables where they differ). One dispatch round, cap `Max parallel` (4) group-wide. Questions from all five slices are answered together; one human batch per combined wave at most. |
| Integrate | Into each task's own slice branch, one merge at a time group-wide. |
| Verify | Per slice, as soon as its last task integrates; the rest keep building. |
| Merge | Into `main` in order of PASS: rebase onto `main` → `pnpm verify` + that slice's e2e → ff. |
| Branch rule | `scripts/guard.sh` G8 reads the plan from the branch name (`slice/<NN>-…`, `task/<NN>/…`), so each slice's config allow-list stays its own. |

## What stays sequential

- Slices outside Group B (S → 1 → 2 → 3 → Group B → 9). The spikes S1–S3 are independent and run as one parallel wave.
- Integration (always one merge at a time) and each slice's verification.
