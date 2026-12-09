#!/usr/bin/env bash
# FB0-T03 spike (UV-FB-5, spec 18 §6/§8): can Kine read the Claude config dir's skills without a prompt or refusal?
# Owner-run, read-only. Never writes under the config dir, never follows symlinks, never runs `claude`.
# Usage: bash scripts/spikes/film-brain-skills.sh [--config-dir <dir>]
set -u
DIR=""
CMD="bash scripts/spikes/film-brain-skills.sh"
while [ $# -gt 0 ]; do
  case "$1" in
    --config-dir) DIR="${2:?--config-dir needs a path}"; CMD="$CMD --config-dir <config-dir>"; shift 2 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done
[ -n "$DIR" ] || DIR="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
DIR="${DIR%/}"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
: > "$W/refused"

scrub() { local l; while IFS= read -r l; do l=${l//"$HOME"/<home>}; l=${l//"$DIR"/<config-dir>}; printf '%s\n' "$l"; done; }

# code_of <message>: map a find/shell error text to an error code
code_of() { case "$1" in *"Permission denied"*) echo EACCES;; *"not permitted"*) echo EPERM;; *"No such file"*) echo ENOENT;; *) echo EIO;; esac; }

# walk <root> <maxdepth> <label> <out>: lines "L|D|S <relpath>" (symlink, dir, SKILL.md); errors to $W/refused
walk() {
  local root="$1" depth="$2" label="$3" out="$4" p
  : > "$out"
  [ -e "$root" ] || [ -L "$root" ] || { echo "$label ENOENT" >> "$W/refused"; return; }
  find -P "$root" -mindepth 1 -maxdepth "$depth" -print 2> "$W/find.err" | while IFS= read -r p; do
    if [ -L "$p" ]; then echo "L ${p#"$root"/}"
    elif [ -d "$p" ]; then echo "D ${p#"$root"/}"
    elif [ "${p##*/}" = "SKILL.md" ] && [ -f "$p" ]; then echo "S ${p#"$root"/}"
    fi
  done > "$out"
  while IFS= read -r e; do
    [ -n "$e" ] || continue
    local m="${e#find: }"; local path="${m%%: *}"; path="${path#[\'‘]}"; path="${path%[\'’]}"
    echo "$label/${path#"$root"/} $(code_of "$e")" >> "$W/refused"
  done < "$W/find.err"
}

# FM: frontmatter check of SKILL.md files given as "<root>\0<rel>" args; prints "rel<TAB>status"
read -r -d '' FM <<'JS'
const fs = require('fs'), path = require('path');
const [root, ...rels] = process.argv.slice(1);
for (const rel of rels) {
  let st = 'ok';
  try {
    const fd = fs.openSync(path.join(root, rel), 'r'); const b = Buffer.alloc(65536);
    const n = fs.readSync(fd, b, 0, b.length, 0); fs.closeSync(fd);
    const lines = b.toString('utf8', 0, n).split(/\r?\n/);
    if (lines[0] !== '---') st = 'no-frontmatter';
    else {
      const end = lines.indexOf('---', 1);
      const fm = end < 0 ? [] : lines.slice(1, end);
      const get = (k) => { const l = fm.find((x) => x.startsWith(k + ':')); return l === undefined ? null : l.slice(k.length + 1).trim().replace(/^["']|["']$/g, ''); };
      const name = get('name'), desc = get('description');
      const folder = path.basename(path.dirname(rel));
      if (end < 0) st = 'no-frontmatter';
      else if (!name) st = 'missing-name';
      else if (desc === null) st = 'missing-description';
      else if (name !== folder) st = 'name-mismatch';
    }
  } catch (e) { st = 'READ-' + (e.code || 'EIO'); }
  console.log(rel + '\t' + st);
}
JS

# JSON: shape of installed_plugins.json and the enabledPlugins key only; writes install paths to $W/paths
read -r -d '' JSON <<'JS'
const fs = require('fs'), path = require('path');
const [dir, work] = process.argv.slice(1);
const ty = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);
const refused = [];
let top = null;
try { top = JSON.parse(fs.readFileSync(path.join(dir, 'plugins', 'installed_plugins.json'), 'utf8')); }
catch (e) { refused.push('plugins/installed_plugins.json ' + (e.code || 'PARSE')); }
const records = new Map();
if (top !== null) {
  console.log('installed_plugins.json shape: top-level ' + ty(top) + (ty(top) === 'object' ? ', keys [' + Object.keys(top).join(', ') + ']' : ''));
  let cont = top;
  if (ty(top) === 'object' && top.plugins && typeof top.plugins === 'object') { cont = top.plugins; console.log('  plugins: ' + ty(cont)); }
  for (const [k, v] of Object.entries(top)) if (k !== 'plugins') console.log('  ' + k + ': ' + ty(v));
  const ents = Array.isArray(cont) ? cont.map((v, i) => [String(i), v]) : Object.entries(cont);
  const tc = {};
  for (const [, v] of ents) tc[ty(v)] = (tc[ty(v)] || 0) + 1;
  console.log('  entries: ' + ents.length + ', value types ' + JSON.stringify(tc));
  let first = null;
  for (const [k, v] of ents) {
    const recs = Array.isArray(v) ? v : [v];
    for (const r of recs) if (r && typeof r === 'object') {
      first = first || r;
      const id = (typeof r.id === 'string' && r.id) || (typeof r.name === 'string' && r.name) || k;
      if (typeof r.installPath === 'string') records.set(id, r.installPath);
    }
  }
  if (first) console.log('  record fields [' + Object.keys(first).join(', ') + ']; scope=' + JSON.stringify(first.scope) + ' version=' + JSON.stringify(first.version) + ' installPath=' + (typeof first.installPath === 'string' ? '<path>' : 'none'));
}
let enabled = null;
try { const s = JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')); enabled = s && typeof s === 'object' ? s.enabledPlugins : undefined; }
catch (e) { refused.push('settings.json ' + (e.code || 'PARSE')); }
const paths = [];
if (enabled && typeof enabled === 'object') {
  let t = 0, f = 0; const forms = {};
  for (const [id, on] of Object.entries(enabled)) {
    on === true ? t++ : f++;
    const at = id.lastIndexOf('@'); const suf = at < 0 ? 'none' : id.slice(at + 1);
    const form = ['inline', 'skills-dir', 'synced'].includes(suf) ? '@' + suf : at < 0 ? 'no-@' : '@<marketplace>';
    forms[form] = (forms[form] || 0) + 1;
    if (on === true && records.has(id)) paths.push(id.replace(/[^\w.@-]/g, '_') + '\t' + records.get(id));
  }
  console.log('enabledPlugins: ' + t + ' true, ' + f + ' false; form: ' + Object.entries(forms).map(([k, n]) => k + ' x' + n).join(', '));
} else if (enabled === undefined || enabled === null) console.log('enabledPlugins: absent');
fs.writeFileSync(path.join(work, 'paths'), paths.join('\n') + (paths.length ? '\n' : ''));
fs.writeFileSync(path.join(work, 'json-refused'), refused.join('\n') + (refused.length ? '\n' : ''));
JS

main() {
  echo "== Film brain skills spike (read-only)"
  echo "config dir: ${DIR}"
  echo
  echo "== home skills (<config-dir>/skills, depth 5)"
  walk "$DIR/skills" 5 skills "$W/home"
  local sym d1 deep=0 nosf=0 d
  sym=$(grep -c '^L ' "$W/home")
  echo "symlinks met (not followed): $sym"; grep '^L ' "$W/home" | sed 's/^L /  /'
  local d1n=0 invalid=0 bad="" rel
  : > "$W/skillfiles"
  while IFS= read -r l; do
    rel="${l#S }"; local n; n=$(awk -F/ '{print NF-1}' <<< "$rel")
    echo "$rel" >> "$W/skillfiles"
    if [ "$n" -eq 1 ]; then d1n=$((d1n+1)); else deep=$((deep+1)); echo "  nested SKILL.md depth $n: skills/$rel" >> "$W/nested"; fi
  done < <(grep '^S ' "$W/home")
  echo "home skills at depth 1 with SKILL.md: $d1n"
  echo "nested SKILL.md under skills/: $deep"; [ -f "$W/nested" ] && cat "$W/nested"
  while IFS= read -r l; do
    d="${l#D }"; case "$d" in */*) continue;; esac
    grep -q "^S $d/" "$W/home" || { nosf=$((nosf+1)); echo "  folder without SKILL.md: skills/$d" >> "$W/nosf"; }
  done < <(grep '^D ' "$W/home")
  # a depth-1 folder that could not be read is a refusal, not "without SKILL.md"
  if [ -s "$W/refused" ]; then
    while IFS= read -r l; do
      d="${l%% *}"; d="${d#skills/}"; [ -f "$W/nosf" ] && grep -qF "skills/$d" "$W/nosf" && nosf=$((nosf-1))
    done < "$W/refused"
  fi
  echo "skill folders without SKILL.md: $nosf"; [ "$nosf" -gt 0 ] && [ -f "$W/nosf" ] && cat "$W/nosf"
  echo
  echo "== frontmatter (name and description present, name matches folder)"
  local files=(); while IFS= read -r l; do [ -n "$l" ] && files+=("$l"); done < "$W/skillfiles"
  if [ ${#files[@]} -gt 0 ]; then node -e "$FM" "$DIR/skills" "${files[@]}" > "$W/fm"; else : > "$W/fm"; fi
  local ok bad_n
  ok=$(grep -c "	ok$" "$W/fm"); bad_n=$(grep -vc "	ok$" "$W/fm")
  echo "valid: $ok"; echo "invalid: $bad_n"; grep -v "	ok$" "$W/fm" | sed 's/^/  skills\//; s/\t/  /'
  echo
  echo "== plugins"
  node -e "$JSON" "$DIR" "$W" > "$W/json.out"; cat "$W/json.out"
  local pn=0 pinv=0
  while IFS=$'\t' read -r id ip; do
    [ -n "$id" ] || continue
    case "$ip" in /*) ;; *) ip="$DIR/$ip";; esac
    walk "$ip/skills" 10 "plugin:$id" "$W/pl-$id"
    local pf=(); while IFS= read -r l; do pf+=("${l#S }"); done < <(grep '^S ' "$W/pl-$id")
    if [ ${#pf[@]} -gt 0 ]; then
      node -e "$FM" "$ip/skills" "${pf[@]}" > "$W/plfm-$id"
      pn=$((pn+${#pf[@]})); pinv=$((pinv+$(grep -vc "	ok$" "$W/plfm-$id")))
      grep -v "	ok$" "$W/plfm-$id" | sed "s|^|  invalid plugin skill ($id) |"
    fi
  done < "$W/paths"
  echo "plugin skills (enabled plugins, depth 10): $pn"; echo "plugin skills invalid: $pinv"
  cat "$W/json-refused" >> "$W/refused"
  echo
  echo "== reads refused"
  if [ -s "$W/refused" ]; then sed 's/^/  /' "$W/refused"; else echo "  none"; fi
  echo
  echo "== results block (paste into FB/DECISIONS.md, 'Results recorded by owner-run rows')"
  echo "date: $(date -u +%Y-%m-%d)"
  if command -v sw_vers >/dev/null 2>&1; then echo "macOS: $(sw_vers -productVersion)"; else echo "os: $(uname -sr)"; fi
  echo "command: $CMD"
  echo "UV-FB-5:"
  echo "  installed_plugins.json shape: $(grep -m1 '^installed_plugins.json shape' "$W/json.out" | sed 's/^installed_plugins.json shape: //')"
  echo "  enabledPlugins form: $(grep -m1 '^enabledPlugins' "$W/json.out" | sed 's/^enabledPlugins: //')"
  echo "  nested SKILL.md under skills/: $deep"
  echo "  reads refused: $( [ -s "$W/refused" ] && tr '\n' ';' < "$W/refused" || echo none)"
  echo "  macOS consent prompt shown: <owner fills yes/no>"
}
main | scrub
