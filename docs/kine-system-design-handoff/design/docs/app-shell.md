# App shell and layout

The window is four regions: title bar, sidebar, content, status bar. Minimum window size 1100 by 700.

- **Title bar** (`layout-titlebar`, 44px, `surface-sidebar`): the sidebar's header cell on the left (traffic lights on macOS, app name, sidebar toggle), then TitleTabs. Home is first and cannot be closed. Each open project is a tab. Command (⌘K) sits at the far right. The bar is a drag region; tabs, buttons and inputs inside it are not.
- **Sidebar** (`layout-sidebar`, 280px): search, Home, Skills, Providers, then Projects with import and new-project actions, and settings and help pinned to the bottom. It collapses completely. Exception: home variant B draws a 56px icon rail (Home, Projects, Skills, Providers, Settings) in place of the sidebar on the Home tab only; project tabs use the full sidebar behavior above.
- **Content**: `bg`. Pages are centered at up to `layout-composer` (820px) for forms and prompts, or up to 1040px for grids. Side padding `space-10`; top padding `space-12`.
- **Status bar** (`layout-statusbar`, 28px): health of Claude Code and each provider key, disk space, running generations. Warnings say why.
- **Banner slot**: an app-wide Banner sits directly under the title bar and pushes content down. Only one at a time; the most severe wins.
- **Home page (superseded)**: the Home page is now the independent generation screen in `home-generation.md` and the `home-*` reference screens. The older hero, quick actions and Recent projects grid below are not built. Original text: hero (logo tile, `display` heading, `body-lg` line), Composer, quick actions as ghost buttons, then Recent projects as a three-column grid of ProjectCards with `space-4` gaps.
- **Settings** opens as a tab with the same shell: Providers, Models, Storage, Skills, Setup checklist (each row pass or fail with a fix button).
- **Windows**: caption buttons sit on the right of the title bar; keep the tab strip clear of them.
