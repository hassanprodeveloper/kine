# @kine/web

Static marketing site for Kine (Astro, pre-rendered HTML, no server). Not part of the product (DL-130).

- `pnpm --filter @kine/web dev` · `build` · `preview` · `typecheck`
- `SITE_URL=https://your.domain pnpm --filter @kine/web build` sets canonical URLs, sitemap and Open Graph.
- `pnpm --filter @kine/web og` regenerates `public/og.png`.
- `pnpm --filter @kine/web detect` builds the site and runs the Impeccable design detector on it (fails on findings).
- Download links read the latest public GitHub release at build time; set `GITHUB_TOKEN` if the repo is private.

V2 design ("the slate"): see `PRODUCT.md` and `DESIGN.md`. Direction and the `detect` check follow [pbakaus/impeccable](https://github.com/pbakaus/impeccable) (Apache-2.0). V1 is tagged `web-v1`. Motion follows the craft rules in
[nexu-io/open-design](https://github.com/nexu-io/open-design) (`craft/animation-discipline.md`, `craft/anti-ai-slop.md`, Apache-2.0):
transform/opacity only, short eased reveals, no endless loops (the demo plays twice, then rests; Stop/Replay control),
everything off under `prefers-reduced-motion`, content visible without JS. The implementation is original; no code was copied.
