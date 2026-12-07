### FB3 Provider seam (rows)

DL-136. The app can take a second backend with no change to steps, schema or canvas. No second vendor ships; the `fake` backend proves it.

| ID | Goal | Files (indicative) | Depends | Acceptance headline |
|---|---|---|---|---|
| FB3-T01 | **Declared capabilities checked**: registration validates `sessions`, `contextMode`, `vision` against the implemented methods and fails with a clear error; conformance suite gets context-mode cases (replay and session) | `C/llm/registry.ts`, `C/llm/backends/__conformance__/` | FB2-T03 | a backend that declares `sessions` without `continue` fails registration in a test; both modes pass for `claude-cli` (fake CLI) and `fake` |
| FB3-T02 | **Per-film backend resolution**: runner and Brain dialog use the film's backend; an unavailable backend pauses the film's steps with `llm_not_installed` and the Brain row says why; Provider options show each registered backend's status | `C/llm/runner.ts`, `C/llm/registry.ts`, `R/nodes/BrainDialog.tsx` | FB3-T01, FB1-T03 | with `fake` registered as a second backend, a film can choose it; with it removed the steps pause and nothing is lost |
| FB3-T03 | **Replay for other backends**: pack plus bounded journal transcript on rebuild or switch (most recent first, within `maxInputTokens`), a `brain.switch` divider turn; `fake` runs in `replay` mode end to end | `C/llm/brain/transcript.ts`, `C/llm/backends/fake/` | FB3-T02, FB2-T04 | test: switch a film from `claude-cli` to `fake` mid-film, the next step's request carries pack and transcript within the cap; the Claude session state is kept for switching back |
| FB3-T04 | **Docs and ACP decision**: spec 18 §5 gets a "How to add a backend" checklist; from `RF/` §B decide adopt, defer or reject ACP as the generic adapter and record it in `DECISIONS.md` and DL text if it changes the roadmap (through `kine-spec-change`) | `docs/spec/18-film-brain.md`, `docs/spec/08-llm-backends.md`, `FB/DECISIONS.md` | FB0-T01 | the decision names the evidence for each UV-FB-6 point; no code |

Rows are cut into cards with `bash scripts/plan-run.sh --cut FB3`.
