# Visual checks

Fixture screens are diffed against the handoff PNGs with the handoff scripts (threshold 2, never raised):

```
pnpm fixtures &   # http://localhost:5180
node ../../docs/kine-system-design-handoff/scripts/shot.mjs "http://localhost:5180/?fixture=<name>" out/<name>.png <w> <h>
node ../../docs/kine-system-design-handoff/scripts/diff.mjs ../../docs/kine-system-design-handoff/design/reference/png/<name>.png out/<name>.png out/<name>.diff.png 2
```

`crop.mjs` cuts the same region out of the reference and the shot, so that a partial screen (the shell before its
content exists) can be checked with the same `diff.mjs`.
