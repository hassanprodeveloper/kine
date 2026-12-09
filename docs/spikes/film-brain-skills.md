# Film brain skills access spike (UV-FB-5)

## Purpose

Records UV-FB-5 (spec 18 §8) on the owner's machine: can Kine list the Claude Code skills under the config dir without a macOS consent prompt or any refusal (spec 18 §6 "Access", assumption A-FB-3)? It also records the real shape of `plugins/installed_plugins.json` (`RF/` A6, `FB/OPEN.md` A-FB0-T03-1). It never runs `claude`, so whether the CLI loads nested skills stays UNVERIFIED (A-FB0-T03-2).

## Command

```
bash scripts/spikes/film-brain-skills.sh [--config-dir <dir>]
```

Config dir: `--config-dir`, else `$CLAUDE_CONFIG_DIR`, else `$HOME/.claude`. Output replaces `$HOME` with `<home>`.

## What it reads

- The directory tree of `<dir>/skills` to depth 5, and the frontmatter block of each `SKILL.md` found.
- `<dir>/plugins/installed_plugins.json` (shape only; values only for `scope`, `version`).
- From `<dir>/settings.json`, only the `enabledPlugins` key.
- For each enabled plugin with an `installPath`: the tree of `<installPath>/skills` to depth 10 and its `SKILL.md` frontmatter.

## What it never does

- Write, rename, `chmod` or create anything under the config dir.
- Follow symlinks (`find -P`; they are reported as symlinks).
- Read any other file or settings key, or print file bodies, keys or tokens.
- Ask for or work around access: a refused read is listed with its error code (`EACCES`, `EPERM`, `ENOENT`) and treated as "not available".
- Call the Claude CLI or any provider.

## Recording the result

Run the command, answer the last line (`macOS consent prompt shown: yes/no`, a script cannot see a system dialog), and paste the results block into `FB/DECISIONS.md` under "Results recorded by owner-run rows".

**Rule:** if the owner reports a consent prompt, or any refusal of `<dir>/skills`, the Claude Code skills source stays off and FB4 closes with that note (`FB/OPEN.md` A-FB-3).

## Results

