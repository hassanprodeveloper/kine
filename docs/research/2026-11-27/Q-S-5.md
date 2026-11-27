# Q-S-5 findings (checked 2026-11-27)

## Evidence limits (read first)
- WebFetch on every docs.byteplus.com ModelArk page returned only the title, nav and "Last updated" (client-rendered shell). The bodies of create-asset-api, create-asset-group-api, get-asset-api, private-virtual-avatar-library-guide-preview (ModelArk/2333565), seedance-portrait-asset-guide (ModelArk/2608626), seedance-2-0-purchase-guide and seedance-2-0 could NOT be read. Last-updated stamps seen: create-asset-api 2026-11-20, get-asset-api 2026-09-28.
- Official-page statements below come from WebSearch result summaries of those pages. They are paraphrases by the search tool, NOT verbatim quotes, and are marked [search-summary].
- The generic signing page (https://docs.byteplus.com/en/docs/byteplus-platform/reference-how-to-calculate-a-signature) fetched correctly [official, summarized by fetch tool].
- Action/field/host/region/service details come from the byteplus-sa/ark-mcp GitHub repo (BytePlus solutions-architect org; community-style, NOT official docs) [ark-mcp]: https://raw.githubusercontent.com/byteplus-sa/ark-mcp/main/specs/SPEC_MODELARK_ASSET_LIBRARY_CONTRACT.md and https://github.com/byteplus-sa/ark-mcp/blob/main/docs/assets.md

## 1. Actions
| Item | Value | Status |
|---|---|---|
| Version | `2024-01-01` | [ark-mcp] "Action names (Version 2024-01-01)"; also [search-summary] of official Go SDK sample: service "ark", action "CreateAsset", version "2024-01-01", POST |
| Method | POST | [search-summary] (Go example). Query-form `?Action=X&Version=...` consistent with the generic signing page example "Action=ListUsers&Version=2018-01-01" |
| Host | `ark.ap-southeast-1.byteplusapi.com` | [ark-mcp]. Path `/` UNVERIFIED (not stated in any source I could read) |
| Body encoding | JSON | UNVERIFIED (not stated; ark-mcp lists JSON-shaped fields e.g. `Filter: {"GroupType":"AIGC"}`) |
| CreateAssetGroup | `Name`, `Description`, `GroupType` ("AIGC"; other value "LivenessFace" per ComfyUI page and ark-mcp), `ProjectName` | [ark-mcp]. Which are required: not stated |
| CreateAsset | `GroupId`, `URL`, `AssetType` ("Image"), `Name`, `ProjectName` | [ark-mcp]. Required set not stated; official summary: "needs a group identifier and an image URL" |
| GetAsset | `Id`, `ProjectName`; response `Result.Status`, plus `GroupId`, `AssetType`, `Name`, `Moderation`, timestamps, `URL` (temporary, sensitive) | [ark-mcp] |
| ListAssetGroups | `Filter` ({"GroupType":"AIGC"}), `MaxResults`, `ProjectName`; response `Result.Items`, `Result.NextToken`. Omitting `Filter` gives `MissingParameter.Filter` | [ark-mcp]. Official summary: supports NextToken and page-number pagination |
| ListAssets | `Filter` ({"GroupType","GroupIds":[...]}), `MaxResults`, `ProjectName` (statuses filter incl. Active/Processing/Failed) | [ark-mcp] + [search-summary] |
| DeleteAsset / DeleteAssetGroup | `Id`, `ProjectName` | [ark-mcp]; official page exists at https://docs.byteplus.com/en/docs/ModelArk/2341606 (body unreadable) |
| Create response | `Result.Id` | [ark-mcp] |
| Status values | `Active`, `Processing`, `Failed` | [search-summary]: "If the status is Failed, preprocessing has failed and the asset cannot be used for inference." / "Once the status is Active, the Asset ID (in URI format) can be used for video generation." Processing named in ListAssets sample comment |
| Async | CreateAsset is asynchronous, queueing possible, "SLA for uploading time is not guaranteed"; poll GetAsset | [search-summary] |
| Rate limits | CreateAssetGroup 10 QPS; CreateAsset limit varies by rights type; GetAsset 100 QPS (spec's figure, not re-confirmed) | [search-summary] |
| ProjectName | Library is isolated by Project; mismatched ProjectName between CreateAsset and GetAsset is the common "uploaded but not found" cause. Default value still UNVERIFIED | [search-summary] |

## 2. AK/SK signing
Official generic page (https://docs.byteplus.com/en/docs/byteplus-platform/reference-how-to-calculate-a-signature), fetched 2026-11-27:
- CanonicalRequest = Method \n CanonicalURI \n CanonicalQueryString \n CanonicalHeaders \n SignedHeaders \n HexEncode(SHA256(payload)). URI "/" when no path; query params URL-encoded, ASCII-sorted, `k=v` joined by `&`; headers lowercased `name:trimmed-value\n`, sorted; SignedHeaders lowercased, `;`-separated; `host` and `x-date` required when present as headers.
- StringToSign = `HMAC-SHA256` \n X-Date \n CredentialScope \n HexEncode(SHA256(CanonicalRequest)).
- X-Date: UTC `YYYYMMDD'T'HHMMSS'Z'`, e.g. `20201103T104027Z`.
- CredentialScope: `{YYYYMMDD}/{region}/{service}/request`.
- Key: kDate=HMAC(kSecret, YYYYMMDD); kRegion=HMAC(kDate, region); kService=HMAC(kRegion, service); kSigning=HMAC(kService, "request"). Signature = hex(HMAC(kSigning, StringToSign)).
- Authorization: `HMAC-SHA256 Credential={AccessKeyId}/{CredentialScope}, SignedHeaders={SignedHeaders}, Signature={Signature}`.
- Other BytePlus pages' examples sign `content-type;host;x-content-sha256;x-date` (X-Content-Sha256 = hex SHA256 of body); sign exactly the headers you send. STS temp creds also need `X-Security-Token` signed [ark-mcp].
- Region/service for ark asset APIs: region `ap-southeast-1`, service `ark` [ark-mcp] (service "ark" also in [search-summary] of official Go sample). Not read from an official page body directly.

## 3. CreateAsset input
- Source must be an accessible/public URL: official summary "accessible image URL"; [ark-mcp] "must be a public HTTPS URL". Base64: not stated anywhere I could read (treat as not accepted/UNVERIFIED).
- Seedream output URLs: not stated. Seedream URLs are public HTTPS, 24 h lifetime (spec), so they fit the "public URL" rule, but acceptance is UNVERIFIED (this is what S1.5 tests).
- Limits [search-summary of official guide]: aspect ratio 0.4-2.5, width and height 300-6000 px, each image < 30 MB. Formats: not stated.

## 4. Advanced Creation Rights
- [search-summary] official purchase guide https://docs.byteplus.com/en/docs/ModelArk/seedance-2-0-purchase-guide: "to access the full features of the Asset Library, you need to activate the Advanced Creation Rights"; free (Entry) tier has quota 50 assets and 50 asset groups, and "you cannot use the Assets API to create new asset groups or upload assets on that tier"; Advanced tier quota 1M.
- CONFLICT between sources: ark-mcp docs say the free Entry tier "allows API access". Unresolved.
- Error code/message when rights are missing: NOT STATED in anything readable. ark-mcp lists it as unverified (quota/project/face-mismatch codes). Keep UNVERIFIED; S1.5 must record it.
- Also: IAM policy example allows `ark:*Asset*` actions [search-summary].

## 5. Seedance reference
[search-summary] of official library guide: URI is `asset://` + Asset ID, placed in the `url` of an `image_url` content block with `role: "reference_image"`; sample `asset://asset-20260225023032-gnzwk`. Prompts refer to "Image 1" by position, not by ID. Usable only when status is Active, for Seedance 2.0 and 2.5. [ark-mcp] confirms `content[].image_url.url = asset://<asset-id>`, role `reference_image`; Seedream and Seed Audio reject `asset://` (HTTP 400 / code 45001132).

## Differences from the spec
1. Spec 05:21 says cheap test `ListAssetGroups` UNVERIFIED: still unverified; ark-mcp shows it REQUIRES `Filter` (e.g. `{"GroupType":"AIGC"}`) or returns `MissingParameter.Filter`. Spec/plan do not mention this. Likely also needs `ProjectName` behaviour check.
2. Spec 05:335 says GetAsset statuses `Active/Processing/Failed`: consistent.
3. Spec 05:21 URL has `/?Action=<X>&Version=2024-01-01` with POST implied nowhere: POST per official Go sample summary; spec should say POST.
4. Spec 05:334 says rights needed for API access: consistent with the official summary (free tier cannot create groups/assets via API) but contradicted by ark-mcp ("free Entry tier allows API access"). Flag.
5. Spec (05:312-342, Q-S-4/S1.5) places ProjectName on every call; docs summary says GetAsset must use the same ProjectName as CreateAsset.
6. New facts absent from spec: image limits (AR 0.4-2.5, 300-6000 px, <30 MB); CreateAsset rate depends on rights; STS needs `X-Security-Token`; `GetAsset` returns a temporary `URL`.
7. Still UNVERIFIED: request path, JSON body encoding, required-field sets, `ProjectName` default, base64 support, rights-missing error code.

## Recommended next step (for the parent)
Official bodies need a JS-rendering browser or the BytePlus API Explorer (https://api.byteplus.com/api-explorer); the S1.5 spike should record the true request/response shapes.
