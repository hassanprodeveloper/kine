# First-run setup

Artboards: "Kine setup: welcome", "Claude Code", "providers", "storage", "ready" (variant A, wizard), "Kine setup checklist" and "complete" (variant B, one screen), and "Kine setup spec". CSS: `k-steps`, `k-step`, `k-setup`, `k-setup__*`, `k-fact`, plus `k-field`, `k-input`, `k-badge`, `k-banner`, `k-progress`.

## Flow

Welcome, then Claude Code, Providers, Storage, Ready. Variant B shows the same four checks on one screen. The rows are shared with Settings, Setup checklist.

| ID | Behavior | Src |
| --- | --- | --- |
| O1 | Shown on first launch in a full window with no tabs. Reopened from Settings, Setup checklist. | S |
| O2 | Required: Claude Code installed and signed in, at least one provider key that works, a writable project folder. Continue and Open Kine stay disabled until met, with the reason beside the button. | D |
| O3 | Skip for now is always available and opens Home with a warning banner linking back to setup. | A |
| O4 | Checks run when a step opens and on Check again or Test key. No background polling. | A |
| O5 | Keys are masked, only the last four characters are shown, and a key is tested only when the user presses Test key. Failure copy names the provider and the next step. | S |
| O6 | Offline pauses key tests; the row says "Paused". Never a failure. | S |
| O7 | Back keeps entered values. Step changes are instant. | A |
| O8 | Welcome states what stays on this computer, what goes to providers, and what goes to Anthropic. | S |

## Row states

Checking (brand), Pass (success), Fail (danger, red border, fix action), Needed (warning), Paused (warning, offline). Always a word plus an icon.

## Unspecified

The storage mechanism for keys (the copy says only that keys stay on this computer), the minimum free disk space, which providers are listed beyond BytePlus, Kling and MiniMax, and what Skip for now does to features that need Claude Code.
