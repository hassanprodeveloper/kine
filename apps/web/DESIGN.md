# Design: Kine site V2 ("the slate")

- **Thesis:** the page is a film you scrub. Slate metadata, reels, a call sheet, and a timecode that follows scroll through a 2-hour runtime. It refuses the card-grid SaaS arrangement.
- **Colour (committed):** the logo's three: violet `#5c2dfb`, warm white `#fff8f0`, ink `#0e0f13`, used as full-bleed fields (violet hero and privacy, ink pipeline and download, cream call sheet and FAQ). Secondary text is tinted to its field, never neutral grey.
- **Type:** Big Shoulders Display (title cards, uppercase), Hanken Grotesk (text), JetBrains Mono (slate data, status). Inter, the app's face, is deliberately not used on the site.
- **Layout:** left-aligned title-card hero with a monitor frame bleeding off the right edge; ruled rows instead of cards.
- **Motion:** one-shot title-line reveal and scroll reveals (transform/opacity, ≤ 900 ms, one easing); pipeline line draws once; the scene demo plays twice then rests, with Stop/Replay; scroll-driven timecode. All removed under `prefers-reduced-motion`; content is visible without JS.
- **Checks:** `pnpm --filter @kine/web detect` (Impeccable detector against the built site) must exit 0.
