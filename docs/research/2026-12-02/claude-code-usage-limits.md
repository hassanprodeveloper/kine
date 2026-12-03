# Claude Code subscription usage limits: what is officially exposed

Date checked: 2026-12-02. Researcher: kine-researcher. No recommendation is made here.

## 1. Rate-limit info in `claude -p --output-format stream-json`

**VERIFIED (partly): an SDK message `rate_limit_event` exists.**
Source: https://code.claude.com/docs/en/agent-sdk/typescript (section `SDKRateLimitEvent`).
Quote: "Emitted when the session encounters a rate limit."

```typescript
type SDKRateLimitEvent = {
  type: "rate_limit_event";
  rate_limit_info: {
    status: "allowed" | "allowed_warning" | "rejected";
    resetsAt?: number;
    utilization?: number;
    errorCode?: "credits_required";
    canUserPurchaseCredits?: boolean;
    hasChargeableSavedPaymentMethod?: boolean;
    overageEnabled?: boolean;
  };
  uuid: UUID;
  session_id: string;
};
```

- `errorCode`, `canUserPurchaseCredits` and `hasChargeableSavedPaymentMethod`: "Requires Claude Code v2.1.181 or later."
- `overageEnabled` (on `allowed_warning`): "Requires Claude Code v2.1.295 or later."
- `SDKRateLimitEvent` is a member of the `SDKMessage` union (same page).
- Version that added the event type: **VERIFIED, v2.1.45**, but only second-hand. GitHub issue https://github.com/anthropics/claude-code/issues/26392 quotes the changelog: "Added `SDKRateLimitInfo` and `SDKRateLimitEvent` types to the SDK, enabling consumers to receive rate limit status updates including utilization, reset times, and overage information." I did not read the CHANGELOG line itself (the file is about 1.4 MB and my fetch was truncated).

**UNVERIFIED (official docs do not state them):**
- `rate_limit_info.rateLimitType` (five_hour, seven_day, seven_day_opus, seven_day_sonnet, overage). The official type above has no such field. Only third-party sources list it (a Meridian proxy `.d.ts`, the hexdocs ClaudeCode Elixir wrapper).
- `rate_limit_info.unifiedWindows` (per-window utilization). Only seen in community issue 91857 on claudeissues.com.
- Whether `utilization` is present at `status: "allowed"`. Community issues (claudeissues.com #41185 and #50518) report it appears only after a warning threshold. The official page marks it optional (`utilization?`).
- Whether the `claude -p --output-format stream-json` stdout carries this event with the same field names as the SDK type. The SDK page documents the SDK message. No official CLI page states it for `-p`. The SDK drives the same CLI process, so it is likely, but it is not stated.
- `--output-format json` (single result object): no official statement that it carries rate-limit info. UNVERIFIED.
- Event timing: the doc says "when the session encounters a rate limit". It does not say the event is sent on every turn. UNVERIFIED.
- The unit of `resetsAt` (seconds or ms) is not stated on the official page. UNVERIFIED.

## 2. Statusline JSON input: `rate_limits`

**VERIFIED.** Source: https://code.claude.com/docs/en/statusline (field table).
Quotes:
- "`rate_limits.five_hour.used_percentage`, `rate_limits.seven_day.used_percentage` | Percentage of the 5-hour or 7-day rate limit consumed, from 0 to 100"
- "`rate_limits.five_hour.resets_at`, `rate_limits.seven_day.resets_at` | Unix epoch seconds when the 5-hour or 7-day rate limit window resets"
- Also `rate_limits.spend_limit.used_percentage` / `.resets_at` (Claude apps gateway; "Requires Claude Code v2.1.251 or later"), and `.used_usd`, `.limit_usd`, `.period` ("v2.1.284 or later").
- Presence: "`rate_limits`: appears only for claude.ai Pro, Max, and Ultra subscribers, or behind a Claude apps gateway that sets a spend limit for you. Even then, it appears only after the first API response in the session. Each window (`five_hour`, `seven_day`, `spend_limit`) may be independently absent, and Claude Code drops a window once its `resets_at` time passes."
- Example payload: `"five_hour": {"used_percentage": 23.5, "resets_at": 1738425600}`, `"seven_day": {"used_percentage": 41.2, "resets_at": 1738857600}`.
- **No Opus or model-specific weekly window is documented.** The officially listed windows are only `five_hour`, `seven_day` and `spend_limit`. VERIFIED absent. A feature request exists: https://github.com/anthropics/claude-code/issues/82656 ("Expose model-scoped rate limits and extra_usage in the statusLine JSON payload"). I did not read it.
- Version that added `rate_limits`: **v2.1.80**, second-hand. Web search results (claude-world.com, a changelog digest and a GitHub issue quoting the changelog) name v2.1.80. I did not read the official CHANGELOG line, so the version is UNVERIFIED from an official source. Official statusline page does not give a version for the base fields.
- Reliability: open GitHub issues report the field missing or null on some builds (anthropics/claude-code #40094, #45133, #95918). Not an official resolution.
- Context: this is data for a statusLine command running inside an interactive Claude Code session. Whether `claude -p` runs a statusLine command at all is UNVERIFIED.

## 3. Headless usage command

**VERIFIED that `/usage` exists in interactive mode.** Source: https://code.claude.com/docs/en/commands.
Quote: "`/usage` | Show session cost, plan usage limits, and activity stats. ... `/cost` and `/stats` are aliases".

**Partly VERIFIED about `-p`.** The SDK page for `SDKLocalCommandOutputMessage` (https://code.claude.com/docs/en/agent-sdk/typescript) says: "Claude Code doesn't emit this message type. When you send a command such as `/context` or `/usage` as a prompt, its output arrives as an `SDKAssistantMessage`."
- So the SDK path documents sending `/usage` as a prompt and receiving text output in an assistant message. That is free text, not structured fields. The doc does not say it works under `claude -p "/usage"`, and does not say whether it costs a model call. UNVERIFIED for the CLI `-p` form and for cost.
- The commands page notes `/color` "Also available in non-interactive mode (`-p`)". It makes no such statement for `/usage`.
- **No `claude usage` subcommand is documented.** The CLI reference (https://code.claude.com/docs/en/cli-reference) lists `claude auth status`, `claude update`, `claude install`, `claude gateway` and others. No usage command appeared in my search of that page. VERIFIED absent.

## 4. OAuth "usage" HTTP endpoint

**UNVERIFIED. No official page documents it. Not recommended.**
- No code.claude.com, docs.claude.com or support.claude.com page describes an OAuth usage endpoint.
- Only community reports exist (GitHub issues, for example anthropics/claude-code #30930, #31021, #31637, #81015). They describe the endpoint as undocumented, heavily 429-limited, and needing the `user:profile` scope.
- Issue #81015 requests an official read-only usage path, which suggests none exists.
- One community project raised a Consumer Terms of Service concern about using the OAuth token outside Claude Code. That is an open question, not a ruling.

## 5. Current Claude Code version

**VERIFIED: 2.1.334**, dated December 1, 2026.
Source: https://code.claude.com/docs/en/changelog (top entry; mirror of https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md). The raw GitHub CHANGELOG.md also showed 2.1.334 at the top. Neither fetch showed the date for the GitHub file. The docs mirror gave the date.

## Open items for the parent
- To confirm the `-p` stream-json shape and `resetsAt` units, run `claude -p --output-format stream-json --verbose "hi"` locally and inspect the `rate_limit_event` lines. That is a spike, not an official source.
- To confirm the v2.1.45 and v2.1.80 version claims, read the lines in https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md directly.
