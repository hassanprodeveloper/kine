# Screen map: what to build from what

Source of truth, in strict order:
1. `reference/<name>.html` : the exact markup, inline styles and `k-*` classes of the approved screen. Copy structure and class names from here.
2. `components/bundle.css` + `tokens/tokens.css` : the only CSS vocabulary. If a class or token is not in these files, it does not exist.
3. `reference/png/<name>.png` : the rendered result. Use it only to verify your output, never as the thing you read values from.
4. `docs/*.md` and `components/*.md` : rules, do and don't, states.

| Screen | HTML (reference/) | PNG size | Notes |
| --- | --- | --- | --- |
| Home, variant A, with history | `home-a-history.html` | 1440x1480 | Hero composer, then History grid |
| Home, variant A, empty | `home-a-empty.html` | 1440x900 | "How it works" under the composer |
| Home, variant B, with history | `home-b-history.html` | 1440x900 | Icon rail, 400px generate panel, 3-column grid |
| Home, variant B, empty | `home-b-empty.html` | 1440x900 | |
| Home behavior spec | `home-spec.html` | 1480x2300 | Model menu, options per model, reference tiles, all card states |
| Canvas, app view | `canvas-app-view.html` | 1440x900 | Shell + canvas + inspector |
| Canvas, full pipeline | `canvas-full-pipeline.html` | 3528x1560 | Every node type wired in order |
| Canvas node spec | `canvas-node-spec.html` | 1480x2680 | Anatomy, states, level of detail |
| Scene review panel | `scene-review.html` | 1440x1640 | Right panel, Generate videos locked |
| Scene approve dialog | `scene-approve-confirm.html` | 1440x1640 | Irreversible confirmation |
| Scene approved | `scene-approved.html` | 1440x1640 | Generate videos unlocked |
| Setup A1 welcome | `setup-a1-welcome.html` | 1440x900 | Wizard variant, no tabs |
| Setup A2 Claude Code (failing) | `setup-a2-claude-code.html` | 1440x900 | Stepper in left panel |
| Setup A3 providers | `setup-a3-providers.html` | 1440x1080 | Works, empty and rejected key rows |
| Setup A4 storage | `setup-a4-storage.html` | 1440x900 | |
| Setup A5 ready | `setup-a5-ready.html` | 1440x900 | |
| Setup B checklist | `setup-b-checklist.html` | 1440x1000 | Single-screen variant, checks failing |
| Setup B complete | `setup-b-complete.html` | 1440x900 | |
| Setup spec | `setup-spec.html` | 1480x1500 | Row and key-field states, rules |
| Providers page | `providers-list.html` | 1440x900 | Banner, list, BytePlus detail panel |
| Providers empty | `providers-empty.html` | 1440x900 | |
| Add provider dialog | `providers-add-dialog.html` | 1440x900 | |
| Skills page | `skills-list-editor.html` | 1440x900 | List, filter, editor panel |
| Providers and skills spec | `providers-skills-spec.html` | 1480x1780 | Row states, remove-key dialog, unspecified list |

Home variant: the product owner picks A or B. Build only the chosen one. Do not mix them.
Setup variant: the product owner picks the wizard (A1 to A5) or the checklist (B). Build only the chosen one; the check rows are shared with Settings, Setup checklist. If no choice is given, ask.

## Class vocabulary (all in `components/bundle.css`)

Shell: `k-sidebar`, `k-nav`, `k-statusbar`, `k-tab`, `k-inspector`, `k-rail`, `k-tree`.
Controls: `k-btn` (`--primary|--secondary|--outline|--danger|--sm|--lg`), `k-iconbtn`, `k-chip`, `k-seg`, `k-switch`, `k-input`, `k-sel`, `k-menu`, `k-dialog` + `k-scrim`, `k-badge`, `k-progress`, `k-kbd`.
Setup and management: `k-steps`, `k-step`, `k-setup` (`--sel`, `--bad`), `k-fact`, `k-model`, `k-field`.
Generation: `k-composer`, `k-refs`, `k-ref`, `k-gen`, `k-hgrid`, `k-fav`, `k-empty`.
Canvas: `k-node` (`--idea|script|sheet|scenes|shots|film|editor|planned`), `k-handle`, `k-vcard`, `k-vstrip`, `k-srow`, `k-frow`, `k-detail`, `k-stage`.

## Icons

Production uses `lucide-react`, `strokeWidth={1.75}`. The reference HTML draws equivalent inline strokes. Map by the reference's icon key:

| Ref key | Lucide | Ref key | Lucide | Ref key | Lucide |
| --- | --- | --- | --- | --- | --- |
| home | Home | skills | BookOpen | key | KeyRound |
| film | Film | image | Image | sparkle | Sparkles |
| search | Search | plus | Plus | x | X |
| check | Check | chevd | ChevronDown | chevr | ChevronRight |
| play | Play (filled) | pause | Pause | clock | Clock |
| loader | Loader2 | alert | AlertTriangle | info | Info |
| star | Star | download | Download | upload | Upload |
| refresh | RefreshCw | trash | Trash2 | settings | Settings |
| folder | Folder | folderplus | FolderPlus | sliders | SlidersHorizontal |
| mic | Mic | wave | AudioLines | arrowup | ArrowUp |
| lock | Lock | link | Link | copy | Copy |
| pause | Pause | wifioff | WifiOff | skills | BookOpen |
| wifioff | WifiOff | script | FileText | user | User |

If a key is not listed, stop and ask. Do not pick a lookalike.
