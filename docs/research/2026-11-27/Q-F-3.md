# Q-F-3 Electron docs findings (checked 2026-11-27)

Caveat: pages fetched from electronjs.org/docs/latest (and raw GitHub docs on main) through a summarizing fetch tool. Quotes are as relayed. The docs/latest version was not shown on the pages, so it is not confirmed to be 45.x.

## 1. app.setPath / userData / sessionData
Source: https://www.electronjs.org/docs/latest/api/app (also https://raw.githubusercontent.com/electron/electron/main/docs/api/app.md)
- "If you want to change this location, you have to override the `sessionData` path before the `ready` event of the `app` module is emitted." (setPath, about cookies/caches)
- setPath: "If the path specifies a directory that does not exist, an `Error` is thrown." / "You can only override paths of a `name` defined in `app.getPath`."
- The docs state no general "setPath must be before ready" rule. The only before-ready statement is for `sessionData`. For `userData`: NOT STATED as a requirement. Note that sessionData "By default this points to `userData`", so overriding userData after the Chromium session is set up is unsafe. That is an inference, not a doc statement.
- userData: default is appData + app name. Docs recommend a subdirectory for app files to avoid colliding with Chromium folders (Cache, GPUCache, Local Storage). Summarized, not verbatim.

## 2. webContents.getLastWebPreferences()
UNVERIFIED. It is not in https://www.electronjs.org/docs/latest/api/web-contents (the fetch covered about 100k of 132k chars and a second fetch of the rest did not find it), and it is not in the raw docs/api/web-contents.md on main. Web search found no official doc page for it. Source references show an internal C++ binding named getLastWebPreferences (a snapshot of preferences at renderer launch). That is a source mirror, not official docs. It is undocumented, so its existence and return shape in 45.5.0 are unconfirmed. A spike or runtime check is needed. Documented alternative: the `webPreferences` structure at https://www.electronjs.org/docs/latest/api/structures/web-preferences lists the options (contextIsolation, sandbox, nodeIntegration), but it gives no getter.

## 3. Navigation events and setWindowOpenHandler
Source: https://www.electronjs.org/docs/latest/api/web-contents
- will-navigate: args `details` (Event<>) with `url`, `isSameDocument`, `isMainFrame`, `frame` (WebFrameMain|null), `initiator` (WebFrameMain|null, optional); plus DEPRECATED positional `url`, `isInPlace`, `isMainFrame`, `frameProcessId`, `frameRoutingId`. "Emitted when a user or the page wants to start navigation on the main frame."
- will-frame-navigate: same `details`, no deprecated args listed. "Emitted when a user or the page wants to start navigation in any frame." Also: "`will-frame-navigate` is fired when the main frame or any of its subframes attempts to navigate."
- will-redirect: same `details` plus the same five deprecated args. "Emitted when a server side redirect occurs during navigation. For example a 302 redirect." "Calling `event.preventDefault()` will prevent the navigation (not just the redirect)."
- setWindowOpenHandler(handler): "Returns `WindowOpenHandlerResponse` - When set to `{ action: 'deny' }` cancels the creation of the new window. `{ action: 'allow' }` will allow the new window to be created." "Returning an unrecognized value such as a null, undefined, or an object without a recognized 'action' value will result in a console error and have the same effect as returning `{action: 'deny'}`."

## 4. Sandboxed preload
Source: https://www.electronjs.org/docs/latest/tutorial/sandbox and https://www.electronjs.org/docs/latest/tutorial/esm
- `require` in a sandboxed preload loads only `electron` (also `electron/renderer`, `electron/common`), providing `contextBridge`, `crashReporter`, `ipcRenderer`, `nativeImage`, `webFrame`, `webUtils`.
- "No Node.js built-in modules or Node.js globals such as `Buffer` or `setImmediate` are available." So events/timers/url modules are NOT requirable. Web globals (URL, TextEncoder, ...) are available, or bundle a polyfill.
- You "will not be able to use CommonJS modules to separate your preload script into multiple files"; use a bundler (webpack/Parcel). A single bundled file is required.
- ESM: summary table lists the sandboxed renderer's ESM loader in preload as "Unsupported". "Sandboxed preload scripts are run as plain JavaScript without an ESM context." "Loading the `electron` API is still done via `require('electron')`." "If you need to use external modules, we recommend using a bundler for your preload code." Also: "Preload scripts will ignore `"type": "module"` fields, so you _must_ use the `.mjs` file extension" (for the unsandboxed ESM case).

## 5. contextBridge
Source: https://www.electronjs.org/docs/latest/api/context-bridge
- `contextBridge.exposeInMainWorld(apiKey, api)`; `apiKey` string: "The API will be accessible on `window[apiKey]`."; `api` any.

## 6. CSP
Source: https://www.electronjs.org/docs/latest/tutorial/security (item 7)
- "Electron respects the Content-Security-Policy HTTP header". The example sets it via `session.defaultSession.webRequest.onHeadersReceived` (only after `app.whenReady`).
- "CSP's preferred delivery mechanism is an HTTP header." The header cannot be used with `file://`, so a `<meta>` tag "can be useful in some cases to set a policy on a page directly in the markup."
- protocol.handle responses carrying a CSP header: NOT STATED. https://www.electronjs.org/docs/latest/api/protocol says only "Either a `Response` or a `Promise<Response>` can be returned." Its example passes `headers: { 'content-type': 'text/html' }` to `new Response(...)`. Nothing is said about CSP, and nothing is said about whether `onHeadersReceived` fires for custom schemes.

## 7. protocol.registerSchemesAsPrivileged
Source: https://www.electronjs.org/docs/latest/api/protocol
- "This method can only be used before the `ready` event of the `app` module gets emitted and can be called only once."
- Intro: "Registers the `scheme` as standard, secure, bypasses content security policy for resources, allows registering ServiceWorker, supports fetch API, streaming video/audio, and V8 code cache."
- Privilege keys (CustomScheme structure, https://raw.githubusercontent.com/electron/electron/main/docs/api/structures/custom-scheme.md, main branch, boolean, default false): `standard`, `secure`, `bypassCSP`, `allowServiceWorkers`, `supportFetchAPI`, `corsEnabled`, `stream`, `codeCache` (only works when `standard` is true), `allowExtensions`. The main branch may include keys newer than 45.5.0; this was not checked against the v45 docs.

## 8. app.enableSandbox()
Source: https://www.electronjs.org/docs/latest/api/app
- Exists. "Enables full sandbox mode on the app. This means that all renderers will be launched sandboxed, regardless of the value of the `sandbox` flag in `WebPreferences`." "This method can only be called before app is ready."

## 9. Security checklist titles (https://www.electronjs.org/docs/latest/tutorial/security)
1 Only load secure content; 2 Do not enable Node.js integration for remote content; 3 Enable context isolation in all renderers; 4 Enable process sandboxing; 5 Use `ses.setPermissionRequestHandler()` in all sessions that load remote content; 6 Do not disable `webSecurity`; 7 Define a `Content-Security-Policy` and use restrictive rules (i.e. `script-src 'self'`); 8 Do not enable `allowRunningInsecureContent`; 9 Do not enable experimental features; 10 Do not use `enableBlinkFeatures`; 11 `<webview>`: Do not use `allowpopups`; 12 `<webview>`: Verify options and params; 13 Disable or limit navigation; 14 Disable or limit creation of new windows; 15 Do not use `shell.openExternal` with untrusted content; 16 Use a current version of Electron; 17 Validate the `sender` of all IPC messages; 18 Avoid usage of the `file://` protocol and prefer usage of custom protocols; 19 Check which fuses you can change; 20 Do not expose Electron APIs to untrusted web content.
