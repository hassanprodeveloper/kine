# Freesound API facts (checked 2026-12-11)

R = https://freesound.org/docs/api/resources_apiv2.html
A = https://freesound.org/docs/api/authentication.html
O = https://freesound.org/docs/api/overview.html
T = https://freesound.org/help/tos_api/
F = https://freesound.org/help/faq/

| Fact | Value | Source |
|---|---|---|
| Search endpoint | GET /apiv2/search/ (base https://freesound.org) | R |
| Params | query, filter, sort, fields, page, page_size, group_by_pack, similar_to, similarity_space, weights | R |
| query | "Using an empty query ... will return all Freesound sounds"; supports +/- modifiers | R |
| filter | `filtername:value`, multi-word in double quotes, `type:(wav OR aiff)`; any field marked filterable in the Sound Instance table; `license` is filterable | R |
| sort | default `score`; duration_desc/asc, created_desc/asc, downloads_desc/asc, rating_desc/asc | R |
| fields | comma list; default `id,name,tags,username,license`; defaults NOT added when fields is set | R |
| page / page_size | page default 1; page_size default 15, "the maximum is page_size=150" | R |
| Response | {count, next, results[], previous} | R |
| Sound fields | id, name, username, license, duration, previews (object), download (URI), url all exist | R |
| previews keys | preview-hq-mp3 (~128kbps), preview-lq-mp3 (~64kbps), preview-hq-ogg (~192kbps), preview-lq-ogg (~80kbps) | R |
| Token auth | `Authorization: Token YOUR_API_KEY` header OR `token` GET param | A |
| OAuth2 required | Download original (GET /apiv2/sounds/<id>/download/, `Authorization: Bearer`); "It requires OAuth2 authentication". Search and sound instance work with token. OAuth2 needs HTTPS | R, A |
| Rate limits | 60 req/min and 2000 req/day standard; original downloads, upload, comment, rate, bookmark: 30/min and 500/day; higher limits by contacting admins | O |
| Errors | 400, 401 invalid creds, 403 (HTTPS-required over HTTP), 404, 405, 409, 429 (detail says which limit), 5xx; body `{"detail": "..."}` | O |
| License values (docs) | "Attribution", "Attribution NonCommercial", "Creative Commons 0" | R |
| CC-BY version | FAQ example says "CCBY 4.0"; 3.0 not mentioned | F |
| Sampling+ | FAQ: former fourth license, being removed by Creative Commons | F |
| Attribution | FAQ: "you should always mention the original creators of the sounds"; sample credit line names sound, author, link, license; credits page link allowed | F |
| Commercial API use | "Terms for commercial use of the API will be negotiated on a case by case basis with UPF"; may charge in future | T |
| Caching | "limited intermediate copies of Content only as necessary"; delete when no longer required; "Do not make full copies of the database" | T |
| Keys | "one Access Key per Application"; keys are Freesound's property; revoked if shared with third party; no sublicensing the API | T |
| Scraping | robots/scraping prohibited; use for interaction with your application only | T |

## UNVERIFIED
- Exact filter string for CC0 + CC-BY only. Docs give no license example. Inference: `filter=license:("Creative Commons 0" OR "Attribution")`. Needs a live test (quoting; whether "Attribution" matches "Attribution NonCommercial").
- Whether the JSON `license` field returns the names above or a creativecommons.org URL. The docs show no sample response. Test live. A URL-form value would also settle 3.0 vs 4.0 per sound.
- CC-BY 3.0 vs 4.0 distinction in the API: not documented.
- Preview auth requirement and preview-specific terms: no official page found (docs/api/downloading.html is 404). Previews are plain URIs in `previews`; whether they need a token is untested.
- Whether a token-only app may fetch originals: docs say OAuth2 required; no token fallback is documented. Previews may be the only token-only audio.
- Whether bundling attribution in an exported video satisfies terms: FAQ points to Creative Commons guidelines only.
- Whether one app key shared across all Kine users is allowed: T says one key per Application. User-supplied personal keys are not discussed.
