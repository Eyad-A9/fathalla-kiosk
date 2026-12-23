---
description: Mandatory Obsidian fast-recall memory workflow for Fathalla 3D Wayfinding Kiosk using vault H.
---

# Fathalla 3D Store — Persistent Agent Memory Rules

Primary fast-recall project memory lives in the local Obsidian vault **`H`** at:
`C:\Users\PCCV\OneDrive\Desktop\koshk\H\Fathalla-3D-Store\`

## Mandatory Workflow

### 1. On Session Start (Before Scanning Code or Editing)
1. **Always read `C:\Users\PCCV\OneDrive\Desktop\koshk\H\Fathalla-3D-Store\00_INDEX.md` first.**
2. **Load ONLY the 1–2 linked note(s) relevant to the user's request** (do not bulk-read all notes or scan the entire repository upfront):
   - Architecture, file map, state flow, line anchors → `01_Architecture_and_Map.md`
   - UI/UX, RTL, `unslop`, floor isolation, floor signage, camera framing, color rules, product cards → `02_UI_UX_and_3D_Rules.md`
   - Products, categories, 128-bay grid, shelf heights, 3D coordinates, routing graph → `03_Data_Schema_and_3D_Coords.md`
   - Recent milestones, known traps/gotchas, pending backlog → `04_Progress_Gotchas_and_Next.md`
3. Use the line anchors in `01_Architecture_and_Map.md` to read **only** the targeted slices of the source files you need to inspect or edit.

### 2. After Major Changes (Keep Vault `H` Synced)
Whenever you complete a feature, fix a bug, change coordinates/camera presets/UI rules, or add files:
1. Update the affected Obsidian note(s) in `C:\Users\PCCV\OneDrive\Desktop\koshk\H\Fathalla-3D-Store\` concisely (bullets/tables, preserving `[[wikilinks]]` and YAML frontmatter).
2. Bump the `updated` date (and latest commit/status in `00_INDEX.md` and `04_Progress_Gotchas_and_Next.md` when applicable).
3. Never modify unrelated notes outside `Fathalla-3D-Store/` in vault `H`.
