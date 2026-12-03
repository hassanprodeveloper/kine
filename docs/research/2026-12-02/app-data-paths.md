# App data paths in Electron and Windows (Roaming vs Local)

Date checked: 2026-12-02. Official sources only. Quotes come from WebFetch summaries, so they may be trimmed. Re-read the page by hand before relying on exact wording.

Sources:
- A = https://www.electronjs.org/docs/latest/api/app (raw: https://raw.githubusercontent.com/electron/electron/main/docs/api/app.md)
- D = https://www.electronjs.org/docs/latest/api/dialog
- S = https://www.electronjs.org/docs/latest/api/shell
- K = https://learn.microsoft.com/en-us/windows/win32/shell/knownfolderid
- U = https://learn.microsoft.com/en-us/windows/apps/design/app-settings/store-and-retrieve-app-data (canonical: .../windows/apps/develop/data/store-and-retrieve-app-data)

## 1. appData and userData defaults

| Statement | URL | Date | Status |
|---|---|---|---|
| "`appData` Per-user application data directory, which by default points to:" `%APPDATA%` on Windows; `$XDG_CONFIG_HOME` or `~/.config` on Linux; `~/Library/Application Support` on macOS. | A | 2026-12-02 | VERIFIED |
| `userData`: "The directory for storing your app's configuration files, which by default is the `appData` directory appended with your app's name." (the fetch summary paraphrased this as "defaults to the `appData` directory with your app's name appended") | A | 2026-12-02 | VERIFIED (wording paraphrased by the fetch tool) |
| "Electron uses the application's name to construct the default `userData` directory." The `package.json` `productName` is "your application's full capitalized name" and is "preferred over `name` by Electron." So the folder name is `productName` when set, else `name`. | A (app.getName / app.name) | 2026-12-02 | VERIFIED |
| On Windows the app name must not contain reserved filename characters because it is used to build the default `userData` directory. | A (app.name) | 2026-12-02 | VERIFIED |
| `sessionData` defaults to `userData`. | A | 2026-12-02 | VERIFIED |

## 2. Local AppData in app.getPath

| Statement | URL | Date | Status |
|---|---|---|---|
| The documented `getPath` names are: `home`, `appData`, `assets` (Windows and Linux), `userData`, `sessionData`, `temp`, `exe`, `module`, `desktop`, `documents`, `downloads`, `music`, `pictures`, `videos`, `recent` (Windows only), `logs`, `crashDumps`. There is NO `localAppData` name. | A | 2026-12-02 | VERIFIED (absence from the list) |
| Any Electron statement about reading `process.env.LOCALAPPDATA`. | A | 2026-12-02 | UNVERIFIED. None found. Reading the env var is Kine's own choice. Microsoft documents `%LOCALAPPDATA%` as the default path of FOLDERID_LocalAppData (see 3). |
| `app.setPath` can only override names defined in `app.getPath`: "You can only override paths of a `name` defined in `app.getPath`." | A | 2026-12-02 | VERIFIED |

## 3. Microsoft: Roaming vs Local

| Statement | URL | Date | Status |
|---|---|---|---|
| FOLDERID_RoamingAppData: Display Name "Roaming", Folder Type PERUSER, Default Path "%APPDATA% (%USERPROFILE%\AppData\Roaming)". | K | 2026-12-02 | VERIFIED |
| FOLDERID_LocalAppData: Display Name "Local", Folder Type PERUSER, Default Path "%LOCALAPPDATA% (%USERPROFILE%\AppData\Local)". | K | 2026-12-02 | VERIFIED |
| "Local app data should be used for any information that needs to be preserved between app sessions and is not suitable for roaming app data. Data that is not applicable on other devices should be stored here as well. There is no general size restriction on local data stored. Use the local app data store for data that it does not make sense to roam and for large data sets." | U | 2026-12-02 | VERIFIED, with a scope caveat. The page is about the packaged-app `ApplicationData` API, not Win32 `%APPDATA%` folders. It states: "Unpackaged apps do not have access to the system-managed app data stores". |
| "Roaming data and settings is no longer supported as of Windows 11." (about the packaged-app roaming store) | U | 2026-12-02 | VERIFIED (same caveat) |
| Win32 guidance that large or machine-specific data should go in `%LOCALAPPDATA%` and not `%APPDATA%` (roaming-profile size or sync limits). | K, https://learn.microsoft.com/en-us/windows/win32/shell/known-folders | 2026-12-02 | UNVERIFIED. Neither Win32 page states it. Only the packaged-app page above does. |

## 4. dialog.showOpenDialog

| Statement | URL | Date | Status |
|---|---|---|---|
| "`openDirectory` - Allow directories to be selected." No platform tag. | D | 2026-12-02 | VERIFIED (applies on all platforms) |
| "`createDirectory` _macOS_ - Allow creating new directories from dialog." macOS only. | D | 2026-12-02 | VERIFIED |
| "On Windows and Linux an open dialog can not be both a file selector and a directory selector, so if you set `properties` to `['openFile', 'openDirectory']` on these platforms, a directory selector will be shown." | D | 2026-12-02 | VERIFIED |
| `defaultPath` (string, optional): "Absolute directory path, absolute file path, or file name to use by default." No platform tag. | D | 2026-12-02 | VERIFIED |

## 5. app.getPath('videos')

| Statement | URL | Date | Status |
|---|---|---|---|
| "`videos` Directory for a user's videos." The docs give no per-OS path for `videos`. | A | 2026-12-02 | VERIFIED (the description only) |
| "On failure, an `Error` is thrown." This is the only failure statement, and it covers `getPath` generally. | A | 2026-12-02 | VERIFIED (generic). Whether `videos` specifically can be missing: UNVERIFIED. Wrap the call in try/catch. |

## 6. shell.showItemInFolder and shell.openPath

| Statement | URL | Date | Status |
|---|---|---|---|
| `shell.showItemInFolder(fullPath)`: "Show the given file in a file manager. If possible, select the file." No return value documented. | S | 2026-12-02 | VERIFIED |
| `shell.openPath(path)`: "Open the given file in the desktop's default manner." Returns `Promise<string>`, which "Resolves with a string containing the error message corresponding to the failure if a failure occurred, otherwise "".". | S | 2026-12-02 | VERIFIED. It does not reject on failure, so check for a non-empty string. |
| Behaviour for a folder path: `openPath` has no folder-specific text in the fetched summary. | S | 2026-12-02 | UNVERIFIED |

## 7. app.setPath('userData', ...) timing

| Statement | URL | Date | Status |
|---|---|---|---|
| `app.setPath(name, path)`: "Overrides the `path` to a special directory or file associated with `name`." "If the path specifies a directory that does not exist, an `Error` is thrown." (create it first, for example with `fs.mkdirSync`). | A | 2026-12-02 | VERIFIED |
| The docs state the `ready` requirement only for `sessionData`: to change where cookies and caches go, override `sessionData` "before the `ready` event of the `app` module is emitted." | A | 2026-12-02 | VERIFIED for `sessionData` |
| A before-`ready` requirement for `userData` itself. | A | 2026-12-02 | UNVERIFIED. Not stated for `userData`. Since `sessionData` defaults to `userData`, calling `setPath('userData', ...)` before `ready` is the safe order, but that is an inference. |
