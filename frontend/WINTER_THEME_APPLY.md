# BriefReady — Final Winter Theme Frontend Patch

Drop-in files for `frontend/` in `pantheon-builds/BriefReady`.

## Included Files (8 Code Files)
1. `package.json` — adds `three` (`^0.128.0`) and `@types/three`
2. `types/brief.ts` — extends `PetMode` with `'sleepy' | 'sunlit'`
3. `app/globals.css` — organic glacial frost styles, disabled prompt glow halo/ring, snow toggle styles, Winter Pip tokens/animations (`sleepy` & `sunlit`)
4. `components/Header.tsx` — snowflake winter toggle button
5. `components/BriefReadyWorkspace.tsx` — `winterEnabled` state (`body.snow-off`) + Dark/Light Pip reactions
6. `components/StageEntry.tsx` — snow, frost, and 3D diorama canvas layers + `<WinterPromptOverlay />`
7. `components/PipCompanion.tsx` — crafted Winter Pip SVG gear (ribbed beanie, alpine goggles, fluffy pom-pom, swaying striped scarf, breath puff) + `sleepy`/`sunlit` faces
8. `lib/winterEngine.js` & `components/WinterPromptOverlay.tsx` — Antigravity top snow pile, locked-60fps `CELL=2` organic frost, 16 full-arc Three.js winter activities, chiseled ice-fishing hole + refreezing, top-down snowman melt, immediate hover hide/return with invisible continue, 6s first freeze, and 5.2–5.5s inactivity refreeze (even when text is typed)

## How to Apply (2 Steps)
```bash
# 1. Unzip directly into your BriefReady/frontend directory
unzip -o BriefReady_Winter_Theme_Frontend_Patch.zip -d path/to/BriefReady/frontend

# 2. Install Three.js and run
cd path/to/BriefReady/frontend
npm install
npm run dev
```
