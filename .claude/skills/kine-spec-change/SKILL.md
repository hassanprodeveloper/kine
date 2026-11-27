---
name: kine-spec-change
description: Change the Kine spec or decision log when it is wrong, incomplete, conflicts with itself, or blocks a task — propose, get the human's decision, update spec + DL, then code. Use when an answer, finding or request would make code diverge from the spec.
---

# Kine spec change (parent)

The spec leads; code follows. Done = the human's decision is recorded as a DL entry (when it decides behaviour, scope or architecture), every affected spec file and PLAN row says the new thing, and the change is committed before any code depends on it.

## Steps

1. **State the gap**: what the spec says (`path` §, quote), what is wrong or missing, which tasks it affects.
2. **Options**: 2–3, the recommended one first with its reason and cost. Pure fact corrections with an official source skip to step 4.
3. **Decide**: class D → ask the human (`AskUserQuestion`, batched with other open D questions). Never self-approve a behaviour, scope or architecture change.
4. **Apply**:
   - Decision log row in `docs/spec/README.md` (`DL-<next>`, topic, decision, what it replaces).
   - Edit every spec file that states the old behaviour (grep the old term; update anchors and Open items).
   - Update `PLAN.md` rows and the current slice plan's `Answers & rulings`.
5. **Commit**: `docs(spec): <change>` — one commit, before code.
6. **Relay**: tell any waiting builder the new rule via the slice plan answer (Q-id).

## Parking lot

Ideas that are not needed for the current task go to `docs/spec/PLAN.md` → Open items with a one-line rationale; the current task continues as written.
