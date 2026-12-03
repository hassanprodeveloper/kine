# States and feedback

State is always a word plus a dot or icon. Map once and reuse everywhere.

| State | Badge | Color token | Notes |
| --- | --- | --- | --- |
| Waiting | neutral, clock | `text-secondary` on `surface-field` | Queued locally |
| Submitting, generating, downloading | brand, loader | `brand-text` on `brand-subtle` | Show elapsed time |
| Ready, approved, verified | success, check | `success-text` on `success-subtle` | |
| Paused | warning, pause | `warning-text` on `warning-subtle` | Name the cause: credits, key, offline |
| Interrupted, unknown | warning, alert | `warning-text` on `warning-subtle` | Offer Retry; never resubmit blindly |
| Failed | danger, alert | `danger-text` on `danger-subtle` | Red border on card or node, one-line reason, Retry |

- **Failed generations**: a red border, a one-line reason and Retry on the card. The detail overlay shows the full provider error and lets the user edit everything, then Retry as is or Submit with changes. No retry cap; every attempt stays in the card's history.
- **Offline**: a pause, not an error. Show the offline Banner with the count of paused jobs; cards keep their state and say "Waiting for connection". Claude calls interrupted mid-run show "Interrupted: connection lost" with Retry.
- **Provider pause**: out of credits or invalid key pauses that provider only. A Banner names it; unsent cards stay waiting; Resume re-tests the key.
- **Content filter**: never auto-retried. Show the provider's reason and a suggested rewrite.
- **Disk full**: pause downloads and submits; open the storage cleanup.
- **Toasts** only confirm results ("Drafts ready for review"); they never carry errors that need a decision.
