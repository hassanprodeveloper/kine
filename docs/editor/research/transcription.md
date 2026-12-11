# Local transcription runtime, models and download hosts (checked 2026-12-11)

Card: E8-T01a (Q-E8-1, A-E8-1, A-E8-2). Docs only. Upstream = `opencut-app/opencut-classic` at `cf5e79e9`, read from `raw.githubusercontent.com` at that commit (the repo-relative paths below).

Method note. Registry JSON, Hugging Face (HF) API pages, GitHub raw files and docs were read through a summarising fetch tool, not curl. Long hashes and byte counts below were copied from those summaries. **Before E8-T01b copies any hash into the manifest, re-fetch `https://huggingface.co/api/models/<repo>/tree/<sha>/onnx` and the root tree at the pinned sha, and diff.** The same applies to any quoted number.

Sources:
- NPM = `https://registry.npmjs.org/<pkg>/<version>`
- TJS = `https://github.com/huggingface/transformers.js` at tag `3.8.1` (raw files `src/env.js`, `src/utils/hub.js`, `src/utils/dtypes.js`, `src/models.js`, `src/backends/onnx.js`)
- TJD = `https://huggingface.co/docs/transformers.js/api/{env,pipelines}`
- ORT = `https://github.com/microsoft/onnxruntime` at tag `rel-1.21.0` (`js/node/...`), ORTD = `https://onnxruntime.ai/docs/get-started/with-javascript/node.html`
- HFA = `https://huggingface.co/api/models/<repo>[/tree/main[/onnx]]`
- HFD = `https://huggingface.co/docs/hub/models-downloading` (section "Downloading behind a proxy or firewall"), `https://huggingface.co/.well-known/meta.json`
- WCPP = `https://github.com/ggml-org/whisper.cpp`
- FF = `https://ffmpeg.org/ffmpeg.html`, `ffmpeg-protocols.html`, `ffmpeg-formats.html`

## Verdict first (item 6)

**Recommendation: ENGINE-TRANSFORMERS (A-E8-1 default) is feasible, with two blockers that need a ruling and one repo that does not exist.**

1. **Licence blocker (sharp / libvips).** `@huggingface/transformers@3.8.1` has a hard dependency on `sharp ^0.34.1` (Apache-2.0). `sharp` pulls prebuilt `@img/sharp-libvips-*` packages as optional dependencies, and the one checked (`@img/sharp-libvips-darwin-arm64`) is **LGPL-3.0-or-later**. LGPL is not on Kine's allow list (MIT/Apache/BSD/ISC, MPL-2.0 unmodified). Everything else in the chain checked is MIT or Apache-2.0. Options for the ruling: (a) stub or exclude `sharp` and its `@img/*` packages from the install and the bundle (not verified to be safe, see UNVERIFIED U1); (b) accept LGPL for a dynamically linked, unmodified, separately shipped binary (a licence-policy change via `kine-spec-change`); (c) choose ENGINE-WHISPERCPP.
2. **Model blocker.** `onnx-community/whisper-medium` (upstream `apps/web/src/transcription/models.ts`) is **not reachable anonymously**: the API and the `resolve/main/config.json` URL both returned HTTP 401 on 2026-12-11 (Hugging Face answers 401 for a repo that does not exist or is private). The same fetch tool read `onnx-community/whisper-tiny`, `-small` and `-large-v3-turbo` without a token. A substitute exists (`Xenova/whisper-medium`, Apache-2.0, q4 files present), so E8-T01b must either drop Medium, or the parent rules to use `Xenova/whisper-medium` and the files below get re-listed. Not decided here.
3. **Licence of the three `onnx-community` repos is not declared** on the Hub (no `license` in `cardData` or tags). The base models are declared: `openai/whisper-tiny` and `-small` and `-medium` apache-2.0, `openai/whisper-large-v3-turbo` mit. Treat as derived from those, but the repos themselves state nothing. See U2.

Why transformers over whisper.cpp for Kine: the runtime is `onnxruntime-node` (MIT, N-API, prebuilt for macOS arm64/x64 and Windows x64, no Electron rebuild), the same packaging pattern the repo already uses for `better-sqlite3` (`apps/desktop/electron-builder.yml:9-22`), upstream's models and its `chunks[].timestamp` shape are reused, and q4 files are small (98 MB tiny, 302 MB small). Why not: one native inference call blocks its thread (item 2), so it needs a `worker_threads` Worker; `sharp` is an LGPL tail. whisper.cpp (MIT) has Windows x64 prebuilt CLI zips but **no macOS CLI binary** in its releases (only an xcframework), so Kine would build and ship its own macOS binaries. NOT-FEASIBLE does not apply.

Residual UNVERIFIED (details in the last section): U1 sharp can be excluded; U2 licence of onnx-community repos; U3 sha256 of the small non-LFS files (only git SHA-1 available); U4 which host a given `resolve` URL redirects to; U5 `onnxruntime-node` loading inside Electron's utilityProcess and `worker_threads`; U6 the exact file set `pipeline()` requests (needs a live run with remote disabled); U7 medium repo.

## (1) `@huggingface/transformers`

| Fact | Value | Source |
|---|---|---|
| Upstream pin | `"@huggingface/transformers": "^3.8.1",` at line 24 of `apps/web/package.json` | upstream, `cf5e79e9` |
| Current dist-tag | `latest` is **4.3.2** (Apache-2.0); `next` is 4.4.0-next.1. Latest 3.x on the registry is **3.8.1** (the registry `time` map ends 3.8.0, 3.8.1; `3.9.0` returns 404) | `https://registry.npmjs.org/@huggingface/transformers` |
| Licence 3.8.1 | `Apache-2.0` | NPM 3.8.1 |
| 3.8.1 dependencies | `sharp ^0.34.1`, `onnxruntime-web 1.22.0-dev.20250409-89f8206ba4` (MIT), `onnxruntime-node 1.21.0` (exact, MIT), `@huggingface/jinja ^0.5.3` (MIT). No `optionalDependencies`, no `engines` | NPM 3.8.1 and the three packages' own registry entries |
| Module format | `"type": "module"`; `exports` has a `node` condition with `import` -> `./dist/transformers.node.mjs` and `require` -> `./dist/transformers.node.cjs`; default -> `./dist/transformers.web.js`. So it loads from ESM and CJS in Node | NPM 3.8.1 |
| Node backend | In `src/backends/onnx.js`: "When running in node, we use `onnxruntime-node`." (`ONNX = ONNX_NODE.default ?? ONNX_NODE`). Supported devices in Node: always `cpu`; `dml` added on win32; `cuda` only linux x64; nothing extra on darwin. Default execution providers on Node: `['cpu']`. `device: 'auto'` returns the supported list in priority order | TJS `src/backends/onnx.js` |
| `env.allowRemoteModels` | "Whether to allow loading of remote files, defaults to `true`. If set to `false`, it will have the same effect as setting `local_files_only=true` when loading pipelines, models, tokenizers, processors, etc." | TJS `src/env.js`, TJD env |
| `env.allowLocalModels` | "Whether to allow loading of local files, defaults to `false` if running in-browser, and `true` otherwise." Code: `allowLocalModels: !(IS_BROWSER_ENV \|\| IS_WEBWORKER_ENV)`. So it is `true` in Node and in a `worker_threads` Worker (a Node worker is not a web worker global scope) | TJS `src/env.js` |
| `env.localModelPath` | 3.8.1 comment: "Path to load local models from. Defaults to `/models/`." (current docs: relative to the library's installed location when a file system is available) | TJS `src/env.js`, TJD env |
| `env.cacheDir` | "The directory to use for caching files with the file system. By default, it is `./.cache`." Also `env.useFSCache` (default true if available) | TJS `src/env.js` |
| Local directory in `pipeline()` | `getModelFile` builds `localPath = validModelId ? pathJoin(env.localModelPath, requestURL) : requestURL`. So a **repo-id-shaped string** (`a/b`) is joined under `env.localModelPath`; any string that is not a valid repo id (for example an absolute path such as `/abs/dir`) is used as given. Local files are tried first; if missing and `local_files_only` or `!env.allowRemoteModels`: a required file throws "`local_files_only=true` or `env.allowRemoteModels=false` and file was not found locally at ..."; an optional file returns `null`. With remote allowed and an invalid id it throws "Local file missing at ... and download aborted due to invalid model ID". Inferred use: `env.allowRemoteModels = false; env.localModelPath = <models root>; pipeline('automatic-speech-recognition', '<modelId>', {dtype:'q4'})` with the files under `<models root>/<modelId>/...`, or pass an absolute directory. Not run (U6) | TJS `src/utils/hub.js` |
| Path layout the loader reads | `<dir>/config.json`, `<dir>/generation_config.json`, `<dir>/preprocessor_config.json`, `<dir>/tokenizer.json`, `<dir>/tokenizer_config.json`, `<dir>/onnx/<name><suffix>.onnx` (subfolder default `onnx`). For Whisper the session files are `encoder_model` and `decoder_model_merged` and the generation config is `generation_config.json` | TJS `src/models.js` (Seq2Seq branch: `model: 'encoder_model'`, `decoder_model_merged: 'decoder_model_merged'`, `generation_config: 'generation_config.json'`; I did not read the Whisper-specific branch past char 100000, U6) |
| `dtype: 'q4'` accepted | `DATA_TYPES` has `q4: 'q4'` and `DEFAULT_DTYPE_SUFFIX_MAPPING[q4] = '_q4'`. File name = `` `${fileName}${suffix}.onnx` `` so `onnx/encoder_model_q4.onnx`, `onnx/decoder_model_merged_q4.onnx`. Upstream passes `dtype: "q4"`, `device: "auto"` | TJS `src/utils/dtypes.js`, `src/models.js`; upstream `services/transcription/worker.ts` |
| External data (`.onnx_data`) | `getSession` reads `use_external_data_format` from options or the model's `config.json` (`transformers.js_config`). For an object it checks `hasOwnProperty(baseName)` then `hasOwnProperty(fileName)`, where `baseName` = `encoder_model_q4.onnx` and `fileName` = `encoder_model`. Turbo's `config.json` contains `"transformers.js_config": {"use_external_data_format": {"encoder_model.onnx": true}}`, which matches neither key, so with q4 no `.onnx_data` is requested. tiny and small configs have no such key. Inference from source, not run (U6) | TJS `src/models.js`; HF `resolve/main/config.json` of each repo |
| ASR output with `return_timestamps: true` | "`return_timestamps` (`boolean` \| `'word'`): Whether to return timestamps or not. Default is `false`." Segment form: `chunks: [ { timestamp: [0, 8], text: " And so my fellow Americans ..." }, { timestamp: [8, 11], text: " ask what you can do ..." } ]`; `'word'` gives one chunk per word with `timestamp: [start, end]`. Timestamps are seconds. The result also has `text` | TJD pipelines (AutomaticSpeechRecognitionPipeline) |
| `chunk_length_s` / `stride_length_s` | "`chunk_length_s`: The length of audio chunks to process in seconds. Default is 0 (no chunking)." "`stride_length_s`: ... If not provided, defaults to `chunk_length_s / 6`." "`language`: ... Default is `null`, meaning it should be auto-detected." Upstream passes `chunk_length_s: 30`, `stride_length_s: 5` (`transcription/audio.ts`: `DEFAULT_CHUNK_LENGTH_SECONDS = 30`, `DEFAULT_STRIDE_SECONDS = 5`, `DEFAULT_TRANSCRIPTION_SAMPLE_RATE = 16000`), `language` or `undefined` for auto, `return_timestamps: true`, no `task` | TJD pipelines; upstream `worker.ts`, `audio.ts` |
| Upstream chunk mapping | `if (chunk.timestamp && chunk.timestamp.length >= 2)`; `start: chunk.timestamp[0] ?? 0`; `end: chunk.timestamp[1] ?? chunk.timestamp[0] ?? 0`; `text: chunk.text` | upstream `services/transcription/worker.ts` |
| Input type | `Float32Array` of 16 kHz mono samples ("Whisper expects audio with a sampling rate of 16000"); the Node guide uses `wavefile` only to produce this array | `https://huggingface.co/docs/transformers.js/guides/node-audio-processing` |
| Telemetry / network | With `allowRemoteModels = false` no model fetch happens. `env.useWasmCache` (default true when a cache exists) concerns the wasm backend, which Node does not use. Whether anything else touches the network (none read in the files above) is not proven (U6) | TJD env |

Version note: 4.3.2 (latest) depends on `onnxruntime-node 1.30.0` and `sharp ^0.35.4` (NPM latest). Upstream pins `^3.8.1`; a Kine pin of 3.8.1 matches the data above. 4.x was not examined further.

## (2) `onnxruntime-node`

| Fact | Value | Source |
|---|---|---|
| Version | The one `transformers@3.8.1` installs is exactly **1.21.0**. Registry latest is **1.31.1** | NPM 3.8.1; NPM `onnxruntime-node/latest` |
| Licence | `MIT` (both 1.21.0 and 1.31.1) | NPM |
| Dependencies | 1.21.0: `tar ^7.0.1`, `global-agent ^3.0.0`, `onnxruntime-common 1.21.0`. 1.31.1: `adm-zip ^0.6.0`, `global-agent ^4.1.3`, `onnxruntime-common 1.31.1` | NPM |
| `os` field | `["win32","darwin","linux"]`; no `cpu` field | NPM |
| Prebuilt platforms | CPU: Windows x64, Windows arm64, Linux x64, Linux arm64, macOS x64, macOS arm64. DirectML: Windows x64/arm64 only. CUDA: Linux x64 only. "To use on platforms without pre-built binaries, you can build Node.js binding from source" | ORTD table; `js/node/README.md` at `rel-1.21.0` |
| Binary layout (1.21.0) | CMake writes the addon to `bin/napi-v3/${node_platform}/${NODE_ARCH}/`. 1.31.1 metadata says `"binary": {"napi_versions":[6]}` (so the napi level changed between the two) | ORT `js/node/CMakeLists.txt`; NPM 1.31.1. The package file listing could not be fetched (jsDelivr returned 403), so the exact shipped files per platform are UNVERIFIED (U5) |
| N-API addon | Yes. The addon is built with `NAPI_VERSION`. Node-API doc: "This API will be Application Binary Interface (ABI) stable across versions of Node.js. It is intended to insulate addons from changes in the underlying JavaScript engine and allow modules compiled for one major version to run on later major versions of Node.js without recompilation." Electron's native-module page (which does not mention Node-API) says other modules "will need to be recompiled for Electron". The repo already relies on the N-API rule for `better-sqlite3` (`npmRebuild: false`, `apps/desktop/electron-builder.yml:9-10`) | `https://nodejs.org/api/n-api.html`; `https://www.electronjs.org/docs/latest/tutorial/using-native-node-modules`; repo file |
| Loads in Electron utilityProcess | **UNVERIFIED (U5).** The Electron `utilityProcess` page says it "creates a child process with Node.js and Message ports enabled" and says nothing about native addons. On macOS `allowLoadingUnsignedLibraries` exists ("This will allow the utility process to load unsigned libraries", off by default); the packaged build is ad-hoc signed (electron-builder.yml header), so the `.node` and the `libonnxruntime.*.dylib` must load under that signature. Settle with a live run in the built app (E8-T01c `runtime.live.test.ts` plus the owner's check) | `https://www.electronjs.org/docs/latest/api/utility-process` |
| `InferenceSession.run` threading | **Runs on the calling thread.** `js/node/lib/backend.ts` (1.21.0): `run` wraps the native call in a Promise scheduled with `setImmediate` and does `resolve(this.#inferenceSession.run(feeds, fetches, options))`. `js/node/src/inference_session_wrap.cc`: `InferenceSessionWrap::Run` calls `session_->Run(...)` directly; there is no `Napi::AsyncWorker`. So a long `run` blocks the JS thread that calls it, hence the `worker_threads` Worker in A-E8-1. (Session intra-op thread pool is separate and not examined) | ORT `rel-1.21.0` `js/node/lib/backend.ts`, `src/inference_session_wrap.cc` |
| `worker_threads` | Node-API addons can be loaded from Worker threads only if built context-aware; whether this addon is, is not stated in the docs read. **UNVERIFIED (U5)**; settle with a live run inside a `worker_threads` Worker spawned from the utilityProcess | none found |
| postinstall download | `postinstall: node ./script/install`. In 1.21.0 the script downloads a GitHub release archive only on Linux x64 with CUDA (`ONNXRUNTIME_NODE_INSTALL_CUDA`); nothing on macOS or Windows. Build with `ONNXRUNTIME_NODE_INSTALL_CUDA=skip` or `--onnxruntime-node-install-cuda=skip` for repeatability. 1.31.1 still has the `postinstall` script, its behaviour was not read | ORT `rel-1.21.0` `js/node/script/install.js` |
| electron-builder | `asar: true` already; `.node` and dylibs cannot load from inside the asar. electron-builder `asarUnpack`: "A glob patterns relative to the app directory, which specifies which files to unpack when creating the asar archive." and `asar`: "Node modules, that must be unpacked, will be detected automatically, you don't need to explicitly set asarUnpack." The repo's precedent narrows the unpack to one platform's file: `'**/node_modules/better-sqlite3/prebuilds/${platform}-${arch}.node'` plus `files` exclusions `'!**/node_modules/better-sqlite3/prebuilds/!(${platform}-${arch}).node'` (`apps/desktop/electron-builder.yml:16-22`). For onnxruntime-node the analogue is to unpack `**/node_modules/onnxruntime-node/bin/napi-v3/${platform}/${arch}/**` and exclude the other platforms, CUDA/TensorRT/DML files not needed. Exact folder names to be confirmed from the installed package (U5) | `https://www.electron.build/v26/docs/configuration`; repo `electron-builder.yml` |

## (3) Models

Anonymous access: all four repos checked (where reachable) reported `"gated": false`; the HF APIs and `resolve/` URLs answered without a token for tiny, small, turbo. `transformers.js` sends `HF_TOKEN` only when the environment has one; Kine's downloader must not send one. Hub doc, "Downloading models": downloads follow redirects.

Licences (HFA `cardData`/tags, 2026-12-11):

| Repo | Declared licence on the repo | Base model licence (HFA) |
|---|---|---|
| `onnx-community/whisper-tiny` | none (cardData has `base_model: openai/whisper-tiny`) | `openai/whisper-tiny` apache-2.0 |
| `onnx-community/whisper-small` | none (README: ONNX weights repo "until WebML gains more traction") | `openai/whisper-small` apache-2.0 |
| `onnx-community/whisper-medium` | **repo not reachable (HTTP 401)** | `openai/whisper-medium` apache-2.0 |
| `onnx-community/whisper-large-v3-turbo` | none (cardData `base_model: openai/whisper-large-v3-turbo`) | `openai/whisper-large-v3-turbo` mit |
| `Xenova/whisper-medium` (candidate) | `apache-2.0` (tag `license:apache-2.0`) | `openai/whisper-medium` apache-2.0 |
| `onnx-community/whisper-medium-ONNX` (candidate) | none; tags only `onnx`, `whisper` | n/a |

Upstream model ids (`apps/web/src/transcription/models.ts`): `whisper-tiny`, `whisper-small`, `whisper-medium`, `whisper-large-v3-turbo`, mapped to `onnx-community/<id>`; `DEFAULT_TRANSCRIPTION_MODEL = "whisper-small"`.

Pin (head `sha` from HFA on 2026-12-11; pin to these and re-read the tree at the sha):

| Repo | Commit sha (head), lastModified |
|---|---|
| `onnx-community/whisper-tiny` | `ff4177021cc41f7db950912b73ea4fdf7d01d8e7`, 2025-06-19 |
| `onnx-community/whisper-small` | `36050c46d777d46dc4b5f43f6d90574fc38f8732`, 2025-06-19 |
| `onnx-community/whisper-large-v3-turbo` | `360ebcde2559d60bb474678be3c1de9ef347d01a`, 2025-03-06 |
| `onnx-community/whisper-medium` | UNVERIFIED (401) |
| `Xenova/whisper-medium` (candidate) | `8c5b90880ab9f79487ab33613413431bf661d595`, 2025-12-16 |

Download URL form: `https://huggingface.co/<repo>/resolve/<sha>/<file>`; tree API: `https://huggingface.co/api/models/<repo>/tree/<sha>[/<dir>]`.

File set per model (inferred from the loader, section 1): `config.json`, `generation_config.json`, `preprocessor_config.json`, `tokenizer.json`, `tokenizer_config.json`, `onnx/encoder_model_q4.onnx`, `onnx/decoder_model_merged_q4.onnx`. No `.onnx_data` is in the q4 set for any of the four (turbo has `onnx/encoder_model.onnx_data`, 2547875840 bytes, but only for the fp32 encoder; see the external-data row). The other files in the repos (`added_tokens.json`, `merges.txt`, `normalizer.json`, `vocab.json`, `special_tokens_map.json`, `quantize_config.json`, `README.md`, non-q4 onnx) are not read by the loader per the source read; U6.

Column meaning: **LFS?** yes = `lfs.oid` is the file's sha256 (HF LFS oid is a SHA-256); no = small file stored in git, the API gives only the git blob id (SHA-1 of `blob <size>\0<content>`), **not** a sha256 (U3). For LFS rows `lfs.size` equals `size`.

### onnx-community/whisper-tiny @ ff4177021cc41f7db950912b73ea4fdf7d01d8e7

| Path | Bytes | LFS? | sha256 (LFS) or git blob SHA-1 |
|---|---|---|---|
| config.json | 2243 | no | git `4497848d6f637bd64ee2105fe92e67721e412c98` |
| generation_config.json | 3772 | no | git `3f732b9ea02e0199280d759824e51b6a150de9f9` |
| preprocessor_config.json | 339 | no | git `91876762a536a746d268353c5cba57286e76b058` |
| tokenizer.json | 2480466 | no | git `1e95340ff836fad1b5932e800fb7b8c5e6d78a74` |
| tokenizer_config.json | 282683 | no | git `d13b786c04765fb1a06492b53587752cd67665ea` |
| onnx/encoder_model_q4.onnx | 9020667 | yes | `45a55cedf1ff46606520f5938ed40c94bd4f6b38beb2a646eed8636225342488` |
| onnx/decoder_model_merged_q4.onnx | 86713702 | yes | `a7573efde84f7d018d59e50e7f860c03e26623d68e23eb6037b76135367e72eb` |

Total 98,503,872 bytes (2,769,503 small + 95,734,369 onnx).

### onnx-community/whisper-small @ 36050c46d777d46dc4b5f43f6d90574fc38f8732

| Path | Bytes | LFS? | sha256 (LFS) or git blob SHA-1 |
|---|---|---|---|
| config.json | 2227 | no | git `b0447377b1ade057f991a6a0870d2a91de762f7f` |
| generation_config.json | 3893 | no | git `703dc78ee83e87fca3ace72170253cdfe4cd2d13` |
| preprocessor_config.json | 339 | no | git `91876762a536a746d268353c5cba57286e76b058` |
| tokenizer.json | 2480466 | no | git `1e95340ff836fad1b5932e800fb7b8c5e6d78a74` |
| tokenizer_config.json | 282683 | no | git `d13b786c04765fb1a06492b53587752cd67665ea` |
| onnx/encoder_model_q4.onnx | 66182104 | yes | `9f088ad0fe15ba2cf094c9fb22ac7fe1111fc9ef317c1e4d1f6a3bca38a931ba` |
| onnx/decoder_model_merged_q4.onnx | 233149327 | yes | `795c61b344576719c2b249cc9911c78b4cc552c8c6a5407be21a3380a0791b13` |

Total 302,101,039 bytes (2,769,608 small + 299,331,431 onnx).

### onnx-community/whisper-large-v3-turbo @ 360ebcde2559d60bb474678be3c1de9ef347d01a

| Path | Bytes | LFS? | sha256 (LFS) or git blob SHA-1 |
|---|---|---|---|
| config.json | 1332 | no | git `075c98fd4c7f1fe14efa6004a965b3b06103fb3a` |
| generation_config.json | 3897 | no | git `570eaecb3faa7055f6c8365a7193c2e8704bc2f3` |
| preprocessor_config.json | 340 | no | git `931c77a740890c46365c7ae0c9d350ba3cca908f` |
| tokenizer.json | 2480617 | no | git `3a5e2ba63acdcac9a19ba56cf9bd27f185bfff61` |
| tokenizer_config.json | 282843 | no | git `06ffdc8308eae6bb7bd1fdd81e94b0a881a539ab` |
| onnx/encoder_model_q4.onnx | 424942775 | yes | `7e64b20dd7b556cb7a2c1c65d9fbf31af985323c006f993d2a9dd10083547d78` |
| onnx/decoder_model_merged_q4.onnx | 334147222 | yes | `8b933ac24074a24a1635084d06a4ed37e387ef22d980f184a5fc27418e9ceeb8` |

Total 761,859,026 bytes (2,769,029 small + 759,089,997 onnx). Note: the root listing gives turbo's `config.json` as 1332 bytes and the file's `_name_or_path`-style text mentions `ylacombe/whisper-large-v3-turbo`; the 128-mel `preprocessor_config.json` differs from tiny/small (340 vs 339 bytes).

### onnx-community/whisper-medium

UNVERIFIED. Both `https://huggingface.co/api/models/onnx-community/whisper-medium` and `https://huggingface.co/onnx-community/whisper-medium/resolve/main/config.json` returned HTTP 401. A search in the author `onnx-community` for `whisper-medium` listed: `kb-whisper-medium-ONNX`, `whisper-medium-ONNX`, `whisper-medium-fr-ONNX`, `whisper-medium_timestamped`, `whisper-medium.en_timestamped`, `whisper-medium-lv-late-ONNX`. Check that would settle it: open the repo page in a browser while signed out; if "Repository not found", upstream's Medium option is broken and E8-T01b must choose a substitute.

Candidate substitutes (onnx files only; the root files were not listed, so their small-file table is UNVERIFIED):

| Repo @ sha | `onnx/encoder_model_q4.onnx` (bytes, sha256) | `onnx/decoder_model_merged_q4.onnx` (bytes, sha256) |
|---|---|---|
| `Xenova/whisper-medium` @ `8c5b90880ab9f79487ab33613413431bf661d595` (apache-2.0) | 209993363, `e22a27383d33e8eb9a07a3cd434f5ef47c43a19de5db07335fca9fa497718743` | 469835828, `72cff87d24864768d33a4f0447417a989cb2574c4142bbab2c600a63fb6581c5` |
| `onnx-community/whisper-medium-ONNX` @ `d3978248a6b5de6df7ec29ddfbde3993845fa806` (no licence declared; no `library_name`) | 209954580, `9ffbab80aa76f3b1a209c6d9490d4a2f8b1e80bca3d6db02cfa3dc8f946806cc` | 469353892, `ddd9200a8e1045a8432467e685632075fda1fca9cede9014e9556169b615bde5` |

### Download hosts (allowlist)

HFD, "Downloading behind a proxy or firewall": "downloading models and datasets requires more than just `huggingface.co`. File contents are served from separate storage and CDN hostnames". Documented table (all HTTPS 443): `huggingface.co`, `cas-server.xethub.hf.co`, `cas-server.xethub-eu.hf.co`, `transfer.xethub.hf.co`, `transfer.xethub-eu.hf.co`, `us.aws.cdn.hf.co`, `us.gcp.cdn.hf.co`, `cdn-lfs-us-1.hf.co`, `cdn-lfs-eu-1.hf.co`. The doc says: "Downloads follow HTTP redirects from `huggingface.co` to these hostnames, so allowlisting `huggingface.co` alone is not sufficient." and "These hostnames may change as our storage and CDN infrastructure evolves. Where your security policy allows it, allowlist the `hf.co` and `huggingface.co` suffixes".

Machine-readable `https://huggingface.co/.well-known/meta.json` (2026-12-11) lists `lfsDomains`: `cdn-lfs.hf.co`, `cdn-lfs-us-1.hf.co`, `cdn-lfs-eu-1.hf.co`, `transfer.xethub.hf.co`, `transfer.xethub-eu.hf.co`, `s3.us-east-1.amazonaws.com`, `s3.eu-west-3.amazonaws.com`; `cdnDomains`: `aws.cdn.hf.co`, `us.aws.cdn.hf.co`, `us-east-1.aws.cdn.hf.co`, `us-west-2.aws.cdn.hf.co`, `eu-west-3.aws.cdn.hf.co`, `ap-southeast-1.aws.cdn.hf.co`, `us.gcp.cdn.hf.co`, `us-east1.us.gcp.cdn.hf.co`, `us-central1.us.gcp.cdn.hf.co`, `us-west4.us.gcp.cdn.hf.co`, `europe-west4.us.gcp.cdn.hf.co`, `asia-southeast1.us.gcp.cdn.hf.co`; `hubDomains`: `huggingface.co`, `hf.co`, `huggingface.com`, `huggingface.cn`. The doc warns the file "changes as endpoints are added and removed".

Consequence for A-E8-2: an exact allowlist is not stable; the redirect target for a given file is UNVERIFIED (U4; the fetch tool follows redirects and does not show the `Location`). Suggested rule for the spec: first request to `huggingface.co` only; follow redirects manually, require `https`, and accept a hop only if its host is `hf.co` or ends in `.hf.co` (or equals an entry of the documented tables). The S3 hosts in `lfsDomains` are outside `hf.co`; the doc's S3 note concerns uploads. A live check from a clean machine (`curl -sI` each file, record every `Location`) settles which hosts a download really uses.

## (4) Alternative: `whisper.cpp` (comparison only)

| Fact | Value | Source |
|---|---|---|
| Licence | `MIT` (`spdx_id` from the GitHub licence API for `ggml-org/whisper.cpp`) | `https://api.github.com/repos/ggml-org/whisper.cpp/license` |
| Latest GitHub release | `v1.9.6` (2026-11-23) has **no assets**. Binary assets are on separate `b<N>` releases: `b5907` (2026-11-20) lists `whisper-bin-x64.zip`, `whisper-bin-Win32.zip`, `whisper-blas-bin-x64.zip`, `whisper-bin-win-cpu-arm64.zip`, CUDA 11.8/12.4/13.5 zips, `whisper-bin-ubuntu-x64.tar.gz`, `whisper-bin-ubuntu-arm64.tar.gz`, `whisper-b5907-xcframework.zip`. **No macOS CLI binary (neither arm64 nor x64)**; the only Apple asset is an xcframework (a library). Windows x64 CLI: `whisper-bin-x64.zip`. Asset sizes/digests were not read | `https://api.github.com/repos/ggml-org/whisper.cpp/releases` |
| CLI flags (`examples/cli/README.md`) | `-m, --model FNAME` ("model path"); `-f, --file FNAME` ("input audio file path"); `-l, --language LANG` ("spoken language ('auto' for auto-detect)", default `en`); `-t, --threads N` (default 4); `-oj, --output-json` ("output result in a JSON file"); `-ojf, --output-json-full`; `-of, --output-file FNAME` ("output file path (without file extension)"); `-ml, --max-len N` | WCPP `examples/cli/README.md` |
| Input | README: "supported audio formats: flac, mp3, ogg, wav". A 16 kHz mono requirement is not stated in the text read; whisper.cpp's long-standing doc says 16-bit 16 kHz WAV, but that is not confirmed here (UNVERIFIED) | WCPP `examples/cli/README.md`, `cli.cpp` |
| JSON shape (`cli.cpp` `output_json`) | `model`, `params` (model path, language, translate), `result.language`, and `transcription[]` with `timestamps.from/to` (formatted strings), `offsets.from/to` (integers, centiseconds: "segment times multiplied by 10" in the summarised read, i.e. milliseconds; **UNVERIFIED unit**) and `text` | WCPP `examples/cli/cli.cpp` |
| Models | `ggerganov/whisper.cpp` on the Hub (GGML). Head sha not shown. Sizes and LFS sha256 (main, 2026-12-11): `ggml-tiny.bin` 77691713 `be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21`; `ggml-small.bin` 487601967 `1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b`; `ggml-medium.bin` 1533763059 `6c14d5adee5f86394037b4e4e8b59f1673b6cee10e3cf0b11bbdbee79c156208`; `ggml-large-v3-turbo.bin` 1624555275 `1fc70f774d38eb169993ac391eea357ef47c88757ef72ee5943879b7e8e2bc69`; `ggml-medium-q5_0.bin` 539212467 `19fea4b380c3a618ec4723c3eef2eb785ffba0d0538cf43f8f235e7b3b34220f`; `ggml-large-v3-turbo-q5_0.bin` 574041195 `394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2`. No q5_0 for tiny or small. Model licence on that repo not read (UNVERIFIED) | `https://huggingface.co/api/models/ggerganov/whisper.cpp/tree/main` |

Comparison: no macOS prebuilt CLI, the binary would be built and signed by Kine CI for 2-3 targets, the GGML models are larger (small 488 MB vs 302 MB q4), but it needs no `sharp`, no ONNX runtime, and it is a separate process (no thread blocking, a crash cannot take the engine down).

## (5) ffmpeg decode to 16 kHz mono f32 on stdout

Args: `ffmpeg -nostdin -i <file> -vn -ac 1 -ar 16000 -f f32le pipe:1`

| Piece | Official text | Source |
|---|---|---|
| `-vn` | "As an output option, disables video recording i.e. automatic selection or mapping of any video stream." | FF `ffmpeg.html` |
| `-ar` | "Set the audio sampling frequency." (output streams default to the input rate) | FF `ffmpeg.html` |
| `-ac` | "Set the number of audio channels." (default: the input's) | FF `ffmpeg.html` |
| `-f f32le` | `ffmpeg-formats.html` section "Raw PCM muxers" lists `f32le`: "PCM 32-bit floating-point little-endian." (little-endian float32 is native on macOS arm64/x64 and Windows x64) | FF `ffmpeg-formats.html` |
| `pipe:1` | "number is the number corresponding to the file descriptor of the pipe" with 0, 1, 2 = stdin, stdout, stderr; example `ffmpeg -i test.wav -f avi pipe:1 \| cat > test.avi` | FF `ffmpeg-protocols.html` |
| Downmix | Not specified by these option texts (they only say the channel count is set). The level of the mono mix is ffmpeg's default downmix; transformers.js's own Node guide scales by `sqrt(2)` instead. Whether the difference matters for Whisper is not examined (UNVERIFIED) | |

Expected output size: 4 bytes per sample, 64,000 bytes per second of audio. `-nostdin` and logging flags are not examined here (not cited; the contract test `audio.ffmpeg.test.ts` covers behaviour).

## UNVERIFIED items and the check that settles each

- **U1 `sharp` exclusion.** `@huggingface/transformers@3.8.1` lists `sharp ^0.34.1` in `dependencies`, and `sharp@0.34.5` lists `@img/sharp-libvips-*` (checked `darwin-arm64`: LGPL-3.0-or-later) as optional dependencies. Not checked: whether `transformers.node.mjs/.cjs` imports `sharp` at module load (would crash if absent) or only inside image code, and whether a pnpm `overrides` entry with a stub package keeps ASR working. Check: install 3.8.1 with `sharp` overridden to an empty module and run an ASR call. If it works, the LGPL packages never enter the install; if not, rule between (b) and (c) above.
- **U2 Licence of `onnx-community/whisper-*`.** No licence is declared on tiny, small, turbo; only `base_model` is. Check: read each repo's `README.md`/`LICENSE` at the pinned sha, or ask the owners; fallback to the declared base licences (Apache-2.0, MIT), which Kine allows.
- **U3 sha256 of the five small git files per model.** The API gives git blob SHA-1 only. Check: download each at the pinned sha and compute sha256 (E8-T01b); until then the manifest may verify size plus git blob SHA-1 (`sha1("blob <size>\0" + bytes)`), or must mark these rows UNVERIFIED.
- **U4 Redirect hosts per file.** Only the documented lists above. Check: `curl -sI https://huggingface.co/<repo>/resolve/<sha>/onnx/encoder_model_q4.onnx` and follow `Location` for one LFS file of each size class; record hosts.
- **U5 `onnxruntime-node` in Electron.** Not shown: loading inside a utilityProcess and inside a `worker_threads` Worker, macOS ad-hoc signing of the `.node`/dylib, exact files per platform in the 1.21.0 tarball (jsDelivr listing returned 403). Check: `npm pack onnxruntime-node@1.21.0` and list `bin/napi-v3/*/*`; then run one q4 tiny inference in the built app.
- **U6 Exact loader file set and offline behaviour.** Derived from source up to char 100000 of `src/models.js`; the Whisper-specific class was not read. Check: E8-T01c live test with `env.allowRemoteModels=false` and only the 7 files present; any "file not found" error names a missing file.
- **U7 whisper-medium repo.** See section (3).
- **Other:** whisper.cpp 16 kHz input rule and `offsets` unit; sizes/digests of whisper.cpp release assets; `Xenova/whisper-medium` root files; transformers 4.x behaviour.
