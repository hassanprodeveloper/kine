# U5 drift sweep

Cards U5-T01..T07 name docs/spec/17-desktop-ux.md and DL-70/71/72/74/87/90/91/92/93/97/125/126. No data, IPC or payload change in U5 (cards: Data/IPC none).

Changes:
- docs/spec/13-ui.md, `script` node row: "k-* controls" -> "kit controls (DL-126)". `ScriptNode.tsx` imports `Button`, `TextArea`, `ToggleButton`, `ToggleButtonGroup` from `ui/kit`.

Checked, no change: 17-desktop-ux.md DUX1-4 and rules 19/21/28 already state the kit behaviour; no path:line citations in the U5 sentences; no unbuilt promises found.

Not changed (code, out of scope): stale comment in `ScriptNode.tsx` header says "k-* only".
