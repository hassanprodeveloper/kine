# FB0 drift sweep
Checked cards FB0-T01/T02/T03 against spec 18 (§4.6, §4.7, §6, §8), 08 and code (`warm-gate.ts`: `WARM_MODE_ON`, `BRAIN_TOKEN_CAP`).
Changes: none.
Verified: §4.7 status line matches DECISIONS (FB0-T02 not recorded) and `WARM_MODE_ON=false`, `BRAIN_TOKEN_CAP=null`; §6 Access and §8 UV-FB-1/5 rows match the cards; §8 points to `RF/` §D. No path:line citations in FB0 sentences. No (not built) marks needed.
guard.sh: PASS.
