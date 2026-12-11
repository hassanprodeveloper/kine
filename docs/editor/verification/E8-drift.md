# E8 drift sweep

Checked every E8 sentence in docs/spec (03-api-contract transcribe.* commands, queries, events; 10-storage-media models folder; 12-security download row; 13-ui editor Captions tab; PLAN.md) against packages/schema/src/{commands,queries,events}/transcribe.ts, packages/core/src/transcribe/*, commands/transcribe/*, queries/transcribe-*.ts and renderer/editor/{panels/Captions.tsx,captions/*}. Names, payloads, error prefixes, meta, hosts, UI strings all match. No path:line citations in E8 sentences.

Change:
- docs/spec/13-ui.md (editor row): added the generate status line "Added n captions, skipped m" and the alert "No captions were generated" (Captions.tsx).

Not built: none found; no PLAN.md line added.
