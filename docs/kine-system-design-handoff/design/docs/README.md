Kine is a desktop studio for making long films with AI: script to final cut, on one canvas. The interface is a neutral, dark-first workspace; the footage and stills the user generates are the only color. These rules are for anyone, human or agent, building a Kine screen.

## Content fundamentals

- Write plain, operational English in sentence case. Say what happened, what it affects and what to do. No exclamation marks, no emoji, no jokes.
- Address the user as "you" only when asking them to act ("Paste your script"); otherwise name the thing ("Script approved").
- Buttons are verb-first and specific: "New project", "Approve script", "Generate drafts", "Retry as is", "Submit with changes".
- Numbers are exact or absent. Show "38 of 112 shots approved", never "about a third done". Spend is shown only when the provider reports it; never estimate.
- A failure names the provider and the reason, then the next step: "Key rejected by BytePlus. Paste it again." "Content filter rejected the prompt." Network loss is a pause, never an error: "You're offline. Generations will resume when you're back online."
- Be honest about data: say what runs on this machine and what is sent to providers and Anthropic.
- Real strings to copy the tone from: "What are we making?", "Paste a script or start from an idea. Claude drafts, you approve.", "Back online, syncing 3 jobs", "Interrupted: connection lost", "No shots yet".

## Visual foundations

- **Neutral chrome, colored content.** Surfaces are pure neutral grays with no hue. Never tint a surface near a media well, because generated frames must read true. `surface-inset` is the stage for media.
- **One accent.** `brand` (#5C2DFB) is for the primary action, the logo tile and focus of attention. Use `brand-mark` for non-text marks on dark surfaces (progress, selected underline, selected-node outline), `brand-text` for brand-colored text, `brand-subtle` for selected fills. Never use brand as a surface behind a block of body text.
- **Dark first, light supported.** Build in the `dark` theme; every token has a `light` value that meets the same contrast. Switch with `data-theme` on the root; default to the OS setting.
- **Layers.** `bg` below, `surface-sidebar` for docked chrome, `surface-card` for raised content, `surface-field` for controls. Hover is `surface-hover`.
- **Borders, not shadows.** Separate with a 1px `border`; hover raises to `border-strong`. Shadows (`shadow-popover`, `shadow-modal`) are only for layers that float. Interactive control outlines use `border-control` (3:1).
- **Type.** Inter for UI, JetBrains Mono for prompts, IDs, seeds and file names. UI text is 13 to 14px. Set the home hero in `display`, card titles in `heading`, metadata in `caption`, sidebar section labels in `overline`.
- **Spacing and radius.** 4px base (`space-1` to `space-16`). Controls `radius-md`, cards and nodes `radius-lg`, composer and dialogs `radius-xl`, badges `radius-xs`.
- **Status.** `success`, `warning`, `danger` with their `-text` and `-subtle` partners. Every status shows a word and a dot or icon beside its color.
- **Focus.** A 2px solid `focus-ring` outline with 2px offset on every focusable element.
- **No gradients, no illustrations, no decorative imagery.** The dot-grid canvas is the only pattern.

## Iconography

- Use Lucide (`lucide-react`, ISC license): 24px viewBox, 1.75px stroke, rounded caps and joins, `currentColor`. Sizes: 14 (badges), 16 (buttons), 17 to 18 (nav and toolbar), 26 to 34 (empty states).
- No filled icons except the play triangle, no emoji, no icon fonts.
- The previews in this system draw equivalent stroke glyphs inline so they render without a package. Production code should import from Lucide.

## Logo and app icon

- The mark is a K on a `brand` tile: use it for the app icon, the sidebar header (24px) and favicons. The wordmark is lowercase "kine" with a play-triangle dot on the i. Use the on-light or on-dark file to match the surface; never recolor them. See the Logos and App icon asset groups.

## Fonts

- Bundle Inter and JetBrains Mono with the app (`fonts/`). Kine works offline, so never load fonts from a CDN at runtime.

## Where to go next

- Shell and layout: `app-shell.md`. Canvas, nodes and generation cards: `canvas-and-nodes.md`. States and errors: `states-and-feedback.md`. Motion and performance: `motion-and-performance.md`. Accessibility: `accessibility.md`. Implementation in Electron: `electron-implementation.md`.
