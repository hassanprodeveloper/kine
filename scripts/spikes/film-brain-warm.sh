#!/usr/bin/env bash
# FB0-T02 owner-run spike: does a warm (resumed) session beat replaying the pack? 15 live `claude -p` calls (spec 18 §4.7 items 1-4).
# Usage: bash scripts/spikes/film-brain-warm.sh <out-dir> [--dry-run] [--record <fixtures-dir>]
# out-dir must be outside the repo. CLI binary: ${CLAUDE_BIN:-claude}. Reads no config dir and no credential.
set -u
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
SPIKE="$REPO/scripts/spikes/film-brain-warm"
BIN="${CLAUDE_BIN:-claude}"
OUT=""; DRY=0; REC=""
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY=1 ;;
    --record) shift; REC="${1:?--record needs a dir}" ;;
    -*) echo "unknown flag: $1" >&2; exit 2 ;;
    *) OUT="$1" ;;
  esac
  shift
done
[ -n "$OUT" ] || { echo "usage: $0 <out-dir> [--dry-run] [--record <fixtures-dir>]" >&2; exit 2; }
OUT="$(node -e 'console.log(require("path").resolve(process.argv[1]))' "$OUT")"
case "$OUT/" in "$REPO"/*) echo "refusing: out-dir $OUT is inside the repo" >&2; exit 1 ;; esac

DISALLOWED='Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch,Task,mcp__*' # = DISALLOWED_TOOLS in claude-cli/args.ts
PACK="$SPIKE/pack.md"
field() { node -e 'const t=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const f=process.argv[2];console.log(f==="schema"?JSON.stringify(t.schema):t[f])' "$1" "$2"; }
uuid() { node -e 'console.log(require("crypto").randomUUID())'; }

echo "Plan: 3 runs x 5 turns = 15 calls. (a) replay: fresh session per turn. (b) session: --session-id then --resume. (c) session + model switch (turn 03 on sonnet)."
[ "$DRY" = 1 ] && echo "Dry run: nothing is executed." || { mkdir -p "$OUT"; : > "$OUT/calls.tsv"; }
SIDS=(); for r in a b c; do SIDS+=("$(uuid)"); done
sid_of() { case "$1" in a) echo "${SIDS[0]}";; b) echo "${SIDS[1]}";; c) echo "${SIDS[2]}";; esac; }

for run in a b c; do
  for t in 01 02 03 04 05; do
    f="$SPIKE/turns/$t.json"; step="$(field "$f" step)"; schema="$(field "$f" schema)"
    model=opus; [ "$run" = c ] && [ "$t" = 03 ] && model=sonnet
    if [ "$run" = a ]; then sess=(--session-id "$(uuid)")
    elif [ "$t" = 01 ]; then sess=(--session-id "$(sid_of "$run")")
    else sess=(--resume "$(sid_of "$run")"); fi
    args=(-p --output-format json "${sess[@]}" --json-schema "$schema" --tools "" --disallowedTools "$DISALLOWED"
      --permission-mode dontAsk --safe-mode --strict-mcp-config --model "$model" --effort medium --append-system-prompt-file "$PACK")
    if [ "$DRY" = 1 ]; then
      printf '%s' "$BIN"; printf ' %q' "${args[@]}"; printf ' < turns/%s.json(prompt)\n' "$t"; continue
    fi
    start=$(date +%s)
    field "$f" prompt | "$BIN" "${args[@]}" > "$OUT/$run-$t.json" 2> "$OUT/$run-$t.err"; code=$?
    printf '%s\t%s\t%s\t%s\t%s\n' "$run" "$t" "$step" "$code" "$(( $(date +%s) - start ))" >> "$OUT/calls.tsv"
  done
done

VERSION="(not run)"; [ "$DRY" = 1 ] || VERSION="$("$BIN" --version 2>&1 | head -1)"
CMD="bash scripts/spikes/film-brain-warm.sh <out-dir>"
export OUT DRY REC VERSION CMD SID_A="${SIDS[0]}" SID_B="${SIDS[1]}" SID_C="${SIDS[2]}"
node -e '
const fs=require("fs"),path=require("path");
const {OUT,DRY,REC,VERSION,CMD}=process.env, dry=DRY==="1";
const get=(o,p)=>p.split(".").reduce((x,k)=>x==null?undefined:x[k],o);
const show=v=>v===undefined||v===null?"-":String(v);
const F=["usage.input_tokens","usage.output_tokens","usage.cache_read_input_tokens","usage.cache_creation_input_tokens","usage.cache_creation.ephemeral_1h_input_tokens","usage.cache_creation.ephemeral_5m_input_tokens","total_cost_usd"];
console.log("\nrun | turn | step | exit | subtype | structured_output | input | output | cache_read | cache_write | write_1h | write_5m | cost_usd | secs");
const rows=[];
if(!dry){
  for(const line of fs.readFileSync(path.join(OUT,"calls.tsv"),"utf8").trim().split("\n")){
    const [run,turn,step,code,secs]=line.split("\t"); let j={};
    try{j=JSON.parse(fs.readFileSync(path.join(OUT,run+"-"+turn+".json"),"utf8"));}catch{}
    const r={run,turn,step,code,secs:+secs,j}; rows.push(r);
    console.log([run,turn,step,code,show(j.subtype),j.structured_output!==undefined&&j.structured_output!==null?"yes":"no",...F.map(f=>show(get(j,f))),secs].join(" | "));
  }
}
const sum=(run,f)=>rows.filter(r=>r.run===run).reduce((s,r)=>s+(+get(r.j,f)||0),0);
const secs=run=>rows.filter(r=>r.run===run).reduce((s,r)=>s+r.secs,0);
const bad=rows.filter(r=>r.run!=="a"&&r.turn!=="01"&&!(r.code==="0"&&r.j.structured_output!=null)).map(r=>r.run+"-"+r.turn);
const first=rows.filter(r=>r.run!=="a"&&r.turn==="01"&&!(r.code==="0"&&r.j.structured_output!=null)).map(r=>r.run+"-"+r.turn);
const w1=rows.reduce((s,r)=>s+(+get(r.j,"usage.cache_creation.ephemeral_1h_input_tokens")||0),0);
const w5=rows.reduce((s,r)=>s+(+get(r.j,"usage.cache_creation.ephemeral_5m_input_tokens")||0),0);
const life=[w1>0?"1h":"",w5>0?"5m":""].filter(Boolean).join("+")||"none written";
const bcost=rows.filter(r=>r.run==="b").map((r,i,a)=>i===0?+r.j.total_cost_usd:+r.j.total_cost_usd-+a[i-1].j.total_cost_usd);
const tot=run=>"input "+sum(run,"usage.input_tokens")+", cache-read "+sum(run,"usage.cache_read_input_tokens")+", cache-write "+sum(run,"usage.cache_creation_input_tokens")+", seconds "+secs(run);
console.log("\n--- Results block (paste into docs/film-brain/DECISIONS.md under \"Results recorded by owner-run rows\") ---");
console.log("FB0-T02 warm-session spike");
console.log("CLI version: "+VERSION);
console.log("Date: "+new Date().toISOString().slice(0,10));
console.log("Command: "+CMD);
if(dry){
  console.log("UV-FB-1: (not run)\nCache lifetime seen: (not run)\nRun (a) replay totals: (not run)\nRun (b) session totals: (not run)\n(b) per-turn cost: (not run)");
}else{
  console.log("UV-FB-1: "+(bad.length+first.length?"FAIL ("+bad.concat(first).join(", ")+")":"PASS"));
  console.log("Cache lifetime seen: "+life);
  console.log("Run (a) replay totals: "+tot("a"));
  console.log("Run (b) session totals: "+tot("b"));
  console.log("(b) per-turn cost (differences of cumulative total_cost_usd): "+bcost.map((c,i)=>"0"+(i+1)+" "+(Number.isFinite(c)?c.toFixed(4):"-")).join(", "));
}
console.log("Token cap (est_tokens): <owner fills from the numbers above; well under ~367K, RF/ A5>");
if(REC&&!dry){
  fs.mkdirSync(REC,{recursive:true});
  const sess={[process.env.SID_A]:"<session-a>",[process.env.SID_B]:"<session-b>",[process.env.SID_C]:"<session-c>"};
  const clean=v=>Array.isArray(v)?v.map(clean):v&&typeof v==="object"?Object.fromEntries(Object.entries(v).filter(([k])=>!/uuid|request_?id/i.test(k)).map(([k,x])=>[k,clean(x)])):v;
  for(const r of rows){
    let s=JSON.stringify(clean(r.j),null,2);
    const home=process.env.HOME; if(home) s=s.split(home).join("<home>");
    const m=r.j.session_id; if(m){ const tag=r.run==="a"?"<session-a>":sess[m]||"<session-"+r.run+">"; s=s.split(m).join(tag); }
    for(const [id,tag] of Object.entries(sess)) s=s.split(id).join(tag);
    fs.writeFileSync(path.join(REC,r.run+"-"+r.turn+".json"),s+"\n");
  }
}
'
