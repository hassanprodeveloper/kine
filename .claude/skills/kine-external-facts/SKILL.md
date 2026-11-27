---
name: kine-external-facts
description: Grounding procedure for any external fact in Kine — provider endpoints, model IDs, params, limits, error codes, CLI flags, Electron/Node/library APIs. Use when touching provider adapters, model manifests, LLM backends, platform APIs, or when a value has no source.
---

# Kine external facts

An external fact is usable only when it has a **source**: a manifest entry, or a spec line with an official URL. Done = the fact is in the spec (and manifest, if a model fact) with URL and date, or it is marked UNVERIFIED with a spike/contract-test task that will prove it.

## Lookup ladder (stop at the first hit)

1. Manifest: `packages/core/src/providers/<provider>/models/` (model IDs, limits, params).
2. Spec: `docs/spec/05-…`, `06-…` (providers), `08-…` (LLM backends), `01-…`/`12-…`/`15-…` (Electron, build), with their URLs.
3. Recorded fixtures and spike reports: `docs/spikes/`, contract-test fixtures.
4. None of the above → research (below).

## Research (parent dispatches; Sonnet researches)

All web research runs in `kine-researcher` (Sonnet 5.5, fixed by its agent definition). The parent, planners, builders, reviewers and verifier never call WebFetch/WebSearch themselves; several independent facts → several researchers in parallel, one message.

1. Dispatch `kine-researcher` with one precise question per fact, the official domains to use (e.g. docs.byteplus.com, kling.ai/document-api, platform.minimax.io, developers.openai.com, aistudio.google.com, code.claude.com, electronjs.org) and an output file under the scratchpad.
2. Local CLI/tool facts: run `<tool> --help` yourself and quote it with the version.
3. Write the result into the owning spec file with URL + date (and the manifest when it exists) via `kine-spec-change` if it alters a decision, else as a direct spec fix commit `docs(spec): record <fact>`.
4. No official statement → mark **UNVERIFIED** in the spec and either add a spike/contract-test task to PLAN.md or ask the human whether to proceed on it (class D).

## Rules of use

- Builders receive facts only through the brief/plan; they never research.
- Conflicting official pages → record both URLs, pick per the per-endpoint page over overview pages, note it as an open item.
- A contract test fixture recorded from a real call outranks docs; update the spec to match and cite the fixture.
