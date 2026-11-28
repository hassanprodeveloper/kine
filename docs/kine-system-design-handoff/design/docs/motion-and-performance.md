# Motion and performance

Speed is the top requirement. Motion is minimal and never blocks.

- **Durations**: 120 ms ease-out for hover, press and switch changes. Nothing longer than 200 ms except indeterminate progress.
- **Allowed motion**: color and background transitions, switch thumb, menu and tooltip fade-in, indeterminate progress bar, loader icon rotation (1s linear).
- **Not allowed**: animating node position or size, parallax, bouncing, anything that runs while the canvas pans.
- **Reduced motion**: honor `prefers-reduced-motion`; remove the animations above and keep state changes instant.
- **Re-render budget**: a status update re-renders only its own card. Updates arrive coalesced about every 250 ms. Cards subscribe to their own fields; no project-wide props.
- **Video**: posters on the canvas; a muted proxy plays on hover, with a cap on simultaneous players.
- **Shortcuts**: ⌘K Command, V select, H hand, N add node, ⇧1 fit, Space pan; editor: J K L, I O, S split. Show them in Tooltips and Menus.
