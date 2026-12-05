# U3 drift sweep

Cards U3-T01..T06 name docs/spec/17-desktop-ux.md (DUX1–5, 13, audit 45, DUX-O4) and DL-73/96/97/99/101/106/111/125/126/127.

Changes:
- `docs/spec/17-desktop-ux.md` DUX2: now states the kit `Modal` `isDirty` prop (sets `isDismissable` to `!isDirty`) and that `NewFilmDialog` passes it.

Checked, no change: DUX3/DUX4/DUX5 wording matches kit Dialog/Menu; `useDismiss.test.tsx` and DUX2/DUX5 specs exist; 13-ui.md List view (`ViewSwitch`, `list/ProjectList.tsx`) matches; no path:line citations in these sentences.
Left as is: audit 45 / DUX-O4 stay Open (`home/scroll-memory.ts` `saveHomeScroll`/`homeScroll` exists; the card reserves the spec move for the owner's ruling).
No "(not built)" marks needed.
