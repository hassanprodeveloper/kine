---
name: kine-plan-all
description: Parent procedure for Kine's phases — Foundation and spikes first, then parallel kine-planner subagents writing every slice plan, one batched round of human questions, plans committed. Use when asked to set up the project, plan the modules/slices, or start the build from scratch.
---

# Kine plan all (parent)

Phases ([`docs/process/README.md`](../../../docs/process/README.md) § Phases): **0 Foundation ∥ Spikes → 1 Plan everything in parallel → 2 Build**. Done = Foundation and spikes verified on `main`, every plan unit below committed on `main` with no OPEN question, and Group B's ownership matrix clean.

## Phase 0 — Foundation ∥ Spikes

1. Dispatch two `kine-planner`s in parallel: unit `F` (PLAN.md § Phase 0: tasks 1.01–1.05) and unit `S` (spikes S1–S3).
2. Answer their questions (step 2 of Phase 1 below), commit both plans on `main` (`docs(plan): plan foundation and spikes`).
3. Build both with `kine-build-slice` (Foundation on `slice/F-foundation`, spikes on `slice/S-spikes`, running at the same time), then `kine-verify-slice` each.

## Phase 1 — Plan every unit in parallel

Units: `1` (rest of slice 1), `2`, `3`, `B` (task B.00), `4`, `5`, `6`, `7`, `8`, `9`; then the Group B matrix.

1. **Dispatch** one `kine-planner` per unit in a single message (`run_in_background`), each told its unit, output path, and "invoke `kine-slice-plan` first". Planners only write their own plan file, so they never conflict; they do not commit.
2. **Questions**, as planners return:
   - Class C → `kine-external-facts` (researchers in parallel), then the spec fix.
   - Class D from **all** planners → deduplicate, then one batched ask to the human (`AskUserQuestion`, several calls if >4).
   - Spec-changing answers → `kine-spec-change`.
   - Resume each planner (`SendMessage`) with its answers (Q-ids); repeat until no OPEN questions remain.
3. **Group B matrix:** dispatch one more `kine-planner` for `docs/plans/group-B.md` once the five Group B plans are back. Clashes → move tasks (class B ruling) or ask (class D), resume the affected planners.
4. **Cross-plan check** (yourself): every "Consumed contract" in a later plan matches a name in the spec and an earlier plan's Owns/Interfaces; no file is owned by two concurrent units.
5. **Commit** all plans on `main` in one commit: `docs(plan): plan slices 1-9 and group b`.

## Phase 2 — Build

Run the units in PLAN.md order with `kine-build-slice` (each starts with its refresh step) and `kine-verify-slice`: 1 → 2 → 3 → B.00 → Group B (4 ∥ 5 ∥ 6 ∥ 7 ∥ 8) → 9.

## Phase 3 — Studio (unit H)

After every Phase 2 unit is verified: dispatch one `kine-planner` for unit `H` (`docs/plans/slice-H.md`, PLAN.md § Phase 3, spec `docs/spec/16-studio.md`), handle its questions as in Phase 1, commit the plan, then `kine-build-slice` → `kine-verify-slice` on `slice/H-studio`.
