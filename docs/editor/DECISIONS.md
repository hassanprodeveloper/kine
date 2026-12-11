# Editor decisions (append-only)

- 2026-12-09 Owner: build the editor by porting OpenCut's editing core (approach 1); full OpenCut feature set, staged E1–E8 (DL-134).
- 2026-12-09 Owner: use mediabunny if it can be done without issue; used unmodified, MPL-2.0 notice kept. `tooling/licenses` blocks only GPL/AGPL.
- 2026-12-09 Owner: use the OpenCut sound library if it is permitted. Parent finding: it is a Freesound API proxy, so Kine calls Freesound itself (vault key, CC0 and CC-BY only, attribution stored); OpenCut's server route is not used.
- 2026-12-09 Owner: while generation is running the timeline fills and updates itself. Parent ruling in the design: a clip the user has hand-edited is never moved, replaced or deleted by sync.
- 2026-12-09 Owner (via parent): A-E0-2 approved. E0-T01 may clone the public MIT repo opencut-classic into gitignored out/upstream/ to pin its commit; no other web access for builders.
- 2026-12-11 Owner: run work in parallel. Parent ruling: E4 runs as lane B beside E3 (lane A, FIXTURE_PORT 5190 for lane B). E4 exports the editor document as the schema defines it; where an E3 row changes the document shape, the later-merging row rebases and re-gates, and the E4 close checks export against the merged E3 model.
- 2026-12-11 Owner: run work in parallel. Parent ruling: E6 starts in lane B once E4's rows merged, beside E3-T04/T05 (lane A); E4 closes after E3. E5 waits for E3-T04 (audio tracks). Overlapping rows rebase and re-gate; slice closes re-check.
- 2026-12-11 Parent: E5-T01 was run by kine-researcher dispatched from the session (builders have no web access); results in docs/editor/research/{freesound,time-stretch}.md and OPEN §3. Unscoped `soundtouchjs` is LGPL-2.1 and is never used; `@soundtouchjs/core` (MPL-2.0) may be used unmodified. Owner asked for every OpenCut feature, so A-E5-7's toggle is built in E5 (card E5-T04c) instead of becoming a PLAN.md open item.
