# macOS app-menu title in Electron (dev and packaged)

Date checked: 2026-12-02. Official sources only. Quotes come from WebFetch summaries, so they may be trimmed.

## 1. What sets the app-menu title

- **UNVERIFIED (the exact statement).** The Menu doc fetched (https://www.electronjs.org/docs/latest/api/menu and https://raw.githubusercontent.com/electron/electron/main/docs/api/menu.md) returned no text about the first item's label, `Info.plist` or `appMenu`. Found instead: "Sets `menu` as the application menu on macOS." and "The default menu will be created automatically if the app does not set one." The fetch tool may have missed a section, so re-read the page by hand before relying on this.
- **VERIFIED (indirect).** `app.setName` does not change the OS-level name. https://www.electronjs.org/docs/latest/api/app says: "This function overrides the name used internally by Electron; it does not affect the name that the OS uses."
  - Implication: `app.setName()` alone is not documented to change the menu-bar title in dev.
  - The menu bar reads the running bundle's `Info.plist`. That follows from the rename instructions in item 3, but no official page says it outright for the menu bar.
- Third-party PRs (not official, context only) report that `app.setName()` does not fix the dev menu-bar label and that the title comes from the `Electron.app` bundle's plist.

## 2. electron-builder uses productName for CFBundleName and CFBundleDisplayName

- **VERIFIED from source, not from a docs page.** electron-builder `macPackager.ts`, `applyCommonInfo`, raw file at https://raw.githubusercontent.com/electron-userland/electron-builder/master/packages/app-builder-lib/src/macPackager.ts:
  - `appPlist.CFBundleName = appInfo.productName`
  - `appPlist.CFBundleDisplayName = appInfo.productName`
- Not confirmed: how `AppInfo` computes `productName`. Check `productName` in `apps/desktop/electron-builder.yml`.
- https://www.electron.build/configuration and https://www.electron.build/mac returned empty content. The docs-page statement is UNVERIFIED.

## 3. Editing node_modules/electron/dist/Electron.app/Contents/Info.plist in dev

- **UNVERIFIED as a documented or maintainer-endorsed dev workflow.** No official page was found that recommends it.
- What the docs do say (https://www.electronjs.org/docs/latest/tutorial/application-distribution, macOS section): "You can rename `Electron.app` to any name you want, and you also have to rename the `CFBundleDisplayName`, `CFBundleIdentifier` and `CFBundleName` fields in the following files:" These are the main `Contents/Info.plist` and the helper app's `Info.plist` under `Contents/Frameworks`. This is written for distribution, not dev.
- Caveats not stated in the official docs:
  - Third-party PRs report that changing `CFBundleName` alone can break helper lookup ("Unable to find helper app"). The helper bundle names and plists must stay consistent with it.
  - The same PRs report that the Dock name is cached by Launch Services, so a full quit and relaunch is needed, and it may still not refresh.
  - Edits under `node_modules` are lost on reinstall, so a postinstall step is needed.
  - One PR re-signs the bundle ad hoc after the edit.
  - These are not verified against any Electron source.

## 4. Docs quotes

- `app.setName(name)` (https://www.electronjs.org/docs/latest/api/app): "Overrides the current application's name." and "This function overrides the name used internally by Electron; it does not affect the name that the OS uses." (VERIFIED)
- `app.name`, same page: "A `string` property that indicates the current application's name". (VERIFIED, partial.) The property reflects the `package.json` name, and the docs recommend `productName` for the full capitalized name. `app.getName()` says: "The current application's name, which is the name in the application's `package.json` file."
- Menu note on the first menu's label (`role: 'appMenu'`): UNVERIFIED (see item 1). Not found in the fetched text.
