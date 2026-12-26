// BriefReady Winter Prompt Box, Organic Glacial Frost & 16-Activity Three.js Diorama Engine
// Extracted 1:1 from the verified final prototype (briefready_r2_prototype.html)
import * as THREE from 'three';

export function mountWinterPromptEngine({ getActive, getWinterEnabled }) {
        const ac = new AbortController();
        const { signal } = ac;

        const wrapEl = document.getElementById('prompt-snow-wrap');
        const stageEl = document.getElementById('prompt-input-stage');
        const physCanvas = document.getElementById('prompt-snow-physics');
        const frostCanvas = document.getElementById('prompt-corner-frost');
        const charCanvas = document.getElementById('prompt-characters-layer');
        const textarea = document.getElementById('entry-textarea');
        if (!wrapEl || !stageEl || !physCanvas || !frostCanvas || !charCanvas || !textarea) return;

        const pCtx = physCanvas.getContext('2d');
        const fCtx = frostCanvas.getContext('2d');
        if (!pCtx || !fCtx) return;
        const CHAR_OY = 112; // 112px open-air 3D headroom above prompt box for soaring kites, perspective jumps & leaping fish

        // Real Three.js WebGL 3D Perspective Engine rendered at crisp pixelated resolution (AI Studio architecture!)
        let threeReady = false;
        let renderer3D = null, scene3D = null, camera3D = null, worldGroup = null, shadowPlane = null, dirLight3D = null, hemiLight3D = null;
        let bounds3D = { zBack: -2.4, zFront: 2.4, xBackMax: 6.2, xFrontMax: 5.0 };

        function initThreeEngine() {
          if (typeof THREE === 'undefined') return false;
          try {
            renderer3D = new THREE.WebGLRenderer({
              canvas: charCanvas,
              alpha: true,
              antialias: true,
              powerPreference: 'high-performance'
            });
            renderer3D.shadowMap.enabled = true;
            renderer3D.shadowMap.type = THREE.PCFSoftShadowMap;
            renderer3D.setClearColor(0x000000, 0);

            scene3D = new THREE.Scene();
            camera3D = new THREE.PerspectiveCamera(28, 2, 0.5, 100);
            camera3D.position.set(0, 16.4, 11.4);
            camera3D.lookAt(0, 0.45, -0.25);

            // Crisp winter studio lighting: sky bounce + angled directional sun casting tight, high-res 2048px soft shadows on ice
            hemiLight3D = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.94);
            scene3D.add(hemiLight3D);

            dirLight3D = new THREE.DirectionalLight(0xfffbeb, 1.24);
            dirLight3D.position.set(-8.8, 9.2, 5.2);
            dirLight3D.castShadow = true;
            dirLight3D.shadow.mapSize.width = 2048;
            dirLight3D.shadow.mapSize.height = 2048;
            dirLight3D.shadow.camera.near = 3;
            dirLight3D.shadow.camera.far = 26;
            dirLight3D.shadow.camera.left = -7.0;
            dirLight3D.shadow.camera.right = 7.0;
            dirLight3D.shadow.camera.top = 4.6;
            dirLight3D.shadow.camera.bottom = -4.6;
            dirLight3D.shadow.radius = 1.9;
            dirLight3D.shadow.bias = -0.0003;
            dirLight3D.shadow.normalBias = 0.015;
            scene3D.add(dirLight3D);

            // Subtle icy rim light from behind-right so dark coats pop cleanly against dark glacial ice
            const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.52);
            rimLight.position.set(8, 6, -9);
            scene3D.add(rimLight);

            // Invisible ground plane at y = 0 strictly to receive real projected 3D shadows onto the ice!
            shadowPlane = new THREE.Mesh(
              new THREE.PlaneGeometry(36, 24),
              new THREE.ShadowMaterial({ opacity: 0.36 })
            );
            shadowPlane.rotation.x = -Math.PI / 2;
            shadowPlane.position.y = 0;
            shadowPlane.receiveShadow = true;
            scene3D.add(shadowPlane);

            worldGroup = new THREE.Group();
            scene3D.add(worldGroup);
            return true;
          } catch (err) {
            return false;
          }
        }
        threeReady = initThreeEngine();

        function computeGroundBounds3D(cw, ch) {
          if (!threeReady) return;
          const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
          const ray = new THREE.Raycaster();
          const hit = new THREE.Vector3();

          // Map top & bottom edges of the prompt card (inside bottom fh pixels of cw x ch canvas) onto y = 0
          const ndcTopY = 1 - 2 * ((CHAR_OY + 16) / ch);
          const ndcBotY = 1 - 2 * ((ch - 14) / ch);
          const ndcRightX = 0.91;

          ray.setFromCamera(new THREE.Vector2(ndcRightX, ndcTopY), camera3D);
          if (ray.ray.intersectPlane(groundPlane, hit)) {
            bounds3D.zBack = hit.z;
            bounds3D.xBackMax = Math.max(2.2, Math.abs(hit.x));
          }
          ray.setFromCamera(new THREE.Vector2(ndcRightX, ndcBotY), camera3D);
          if (ray.ray.intersectPlane(groundPlane, hit)) {
            bounds3D.zFront = hit.z;
            bounds3D.xFrontMax = Math.max(2.0, Math.abs(hit.x));
          }
        }

        function maxXForZ(z, margin = 0.45) {
          const spanZ = Math.max(0.1, bounds3D.zFront - bounds3D.zBack);
          const tZ = Math.max(0, Math.min(1, (z - bounds3D.zBack) / spanZ));
          return Math.max(0.8, bounds3D.xBackMax + (bounds3D.xFrontMax - bounds3D.xBackMax) * tZ - margin);
        }

        function outerEdgeX(z, pad = 0.08) {
          // Convert ndcRightX=0.91 bound back to true NDC=1.0 canvas edge + tight overhang
          return maxXForZ(z, 0) / 0.91 + pad;
        }

        function easeOutCubic(t) {
          const c = Math.max(0, Math.min(1, t));
          return 1 - Math.pow(1 - c, 3);
        }

        // Project a 3D world point (x, y, z) onto exact 2D pixel coordinates of #prompt-corner-frost!
        const _projV = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;
        function project3DToIce(x, y, z) {
          if (!threeReady || !_projV) return { sx: fw * 0.5, sy: fh * 0.5 };
          _projV.set(x, y, z).project(camera3D);
          const cw = fw, ch = fh + CHAR_OY;
          return {
            sx: (_projV.x * 0.5 + 0.5) * cw,
            sy: (1 - (_projV.y * 0.5 + 0.5)) * ch - CHAR_OY
          };
        }

        let winterEnabled = getWinterEnabled();
        let isFocused = false;
        let isFrosted = false;
        let frostProgress = 0;
        let idleTimer = null;

        let pw = 0, ph = 0;
        let fw = 0, fh = 0;
        let boxLeft = 0, boxTop = 0, boxW = 680;
        const PILE_INSET = 16; // corner taper margin along prompt box top border
        const FLAKE_BAND = 96; // vertical snowfall band above prompt box
        // Full-viewport physics layer anchored directly to #prompt-snow-wrap (position:absolute -> 0ms compositor lock on scroll, ZERO invisible screen boundaries!)
        let padLeft = 0, padTop = 120;
        physCanvas.style.cssText = 'position:absolute;pointer-events:none;z-index:25;';
        let pile = [];       // local height map [0..boxW] along prompt box top edge
        let pileCap = [];    // organic multi-mound ceiling so accumulated snow NEVER flattens
        let snowGrains = []; // deterministic powdery snow glints inside the drift
        let flakes = [];
        let puffs = [];      // velocity-driven brushed snow spray particles (viewport coords)
        let snowballs = [];  // interactive rolling/merging/flying snowballs (viewport coords)
        let lastMx = null, lastMy = null;

        let isGrabbingSnow = false;
        let snowCursorState = '';
        function setSnowCursor(next) {
          if (snowCursorState === next) return;
          snowCursorState = next;
          document.body.style.cursor = next;
        }

        function syncBoxGeometry() {
          // Canvas is position:absolute at (-padLeft, -padTop) inside wrapEl, so boxLeft & boxTop are permanently locked!
          boxLeft = padLeft;
          boxTop = padTop + 2;
        }

        function initPile(width) {
          const cols = Math.max(40, Math.ceil(width));
          pile = new Float32Array(cols);
          pileCap = new Float32Array(cols);
          snowGrains = [];
          const minX = PILE_INSET;
          const maxX = Math.max(minX + 4, cols - PILE_INSET);
          const span = Math.max(1, maxX - minX);
          // Asymmetric wind-sculpted drifts: real peaks (16–21px) and deep soft valleys (4.5–7px) so it NEVER flattens
          for (let x = minX; x < maxX; x++) {
            const norm = (x - minX) / span;
            const edgeTaper = Math.pow(Math.sin(norm * Math.PI), 0.48);
            const d1 = Math.exp(-Math.pow((norm - 0.19) / 0.14, 2)) * 13.5;
            const d2 = Math.exp(-Math.pow((norm - 0.54) / 0.19, 2)) * 16.0;
            const d3 = Math.exp(-Math.pow((norm - 0.83) / 0.13, 2)) * 12.2;
            const ripple = 1.35 * Math.sin(norm * Math.PI * 7.4 + 0.4) + 0.75 * Math.cos(norm * Math.PI * 13.8 - 0.7);
            const capH = edgeTaper * Math.max(3.8, 4.6 + d1 + d2 + d3 + ripple);
            pileCap[x] = capH;
            pile[x] = capH * 0.64;
          }
          for (let i = 0; i < 110; i++) {
            const s1 = Math.sin(i * 127.1 + 311.7) * 43758.5453;
            const s2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
            const r1 = s1 - Math.floor(s1);
            const r2 = s2 - Math.floor(s2);
            snowGrains.push({
              x: minX + r1 * span,
              depthFrac: 0.05 + r2 * 0.55,
              phase: r1 * Math.PI * 2 + r2 * 3.1
            });
          }
        }

        function resizeAll() {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const wrapRect = wrapEl.getBoundingClientRect();
          const prevW = boxW;
          boxW = Math.max(40, Math.round(wrapRect.width));
          padLeft = Math.max(24, Math.ceil(wrapRect.left));
          const padRight = Math.max(24, Math.ceil(window.innerWidth - wrapRect.right));
          padTop = Math.max(120, Math.ceil(wrapRect.top + window.scrollY));
          const dropH = Math.max(Math.ceil(wrapRect.height) + 48, Math.ceil(window.innerHeight - wrapRect.top));
          pw = padLeft + boxW + padRight;
          ph = padTop + dropH;
          physCanvas.style.left = -padLeft + 'px';
          physCanvas.style.top = -padTop + 'px';
          physCanvas.style.width = pw + 'px';
          physCanvas.style.height = ph + 'px';
          physCanvas.width = Math.round(pw * dpr);
          physCanvas.height = Math.round(ph * dpr);
          pCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          syncBoxGeometry();
          if (pile.length === 0 || Math.abs(boxW - prevW) > 6) {
            initPile(boxW);
          }

          if (flakes.length === 0) {
            for (let i = 0; i < 52; i++) {
              flakes.push(spawnFlake(true));
            }
          }

          const fRect = frostCanvas.getBoundingClientRect();
          fw = Math.max(1, fRect.width);
          fh = Math.max(1, fRect.height);
          frostCanvas.width = Math.round(fw * dpr);
          frostCanvas.height = Math.round(fh * dpr);
          fCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

          const cw = Math.max(10, fw);
          const ch = Math.max(10, fh + CHAR_OY);
          if (threeReady && renderer3D && camera3D) {
            // Crisp native HiDPI anti-aliased WebGL rendering for razor-sharp miniature AI Studio figurines
            renderer3D.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
            renderer3D.setSize(cw, ch, false);
            camera3D.aspect = cw / ch;
            camera3D.updateProjectionMatrix();
            computeGroundBounds3D(cw, ch);
          }
          buildPixelGrid(fw, fh);
        }

        function spawnFlake(randomY) {
          const depth = Math.random();
          const minX = PILE_INSET;
          const maxX = Math.max(minX + 20, boxW - PILE_INSET);
          return {
            x: boxLeft + minX + Math.random() * (maxX - minX),
            y: randomY ? (boxTop - Math.random() * FLAKE_BAND) : (boxTop - FLAKE_BAND - Math.random() * 20),
            r: 0.85 + depth * 1.45,
            vy: 0.34 + depth * 0.54,
            vx: (Math.random() - 0.5) * 0.22,
            phase: Math.random() * Math.PI * 2,
            alpha: 0.38 + depth * 0.56
          };
        }

        function spawnSnowBurst(x, y, count, baseVx = 0, baseVy = -1.2) {
          for (let k = 0; k < count; k++) {
            if (puffs.length >= 160) break;
            const ang = Math.random() * Math.PI * 2;
            const spd = 0.6 + Math.random() * 2.2;
            puffs.push({
              x: x + (Math.random() - 0.5) * 6,
              y: y + (Math.random() - 0.5) * 6,
              vx: baseVx * 0.35 + Math.cos(ang) * spd,
              vy: baseVy + Math.sin(ang) * spd * 0.8 - 0.4,
              r: 0.9 + Math.random() * 1.8,
              life: 0.65 + Math.random() * 0.45
            });
          }
        }

        function depositSnow(localCol, amount) {
          const minX = PILE_INSET;
          const maxX = pile.length - PILE_INSET;
          if (localCol < minX || localCol >= maxX) return;
          for (let dx = -7; dx <= 7; dx++) {
            const idx = localCol + dx;
            if (idx >= minX && idx < maxX) {
              const weight = Math.exp(-(dx * dx) / 18.0);
              const cap = pileCap[idx] || 0;
              if (cap <= 0.1) continue;
              const headroom = Math.max(0, cap - pile[idx]);
              // Soft asymptotic taper preserves sculpted peaks & valleys even at 99% full (zero flat shelf!)
              const softFactor = Math.pow(headroom / cap, 0.75);
              pile[idx] += Math.min(headroom, amount * weight * 1.15 * softFactor);
            }
          }
        }

        function scoopSnowAt(screenX, radius) {
          const minX = PILE_INSET;
          const maxX = pile.length - PILE_INSET;
          const localCx = Math.round(screenX - boxLeft);
          const rad = Math.max(5, Math.round(radius));
          let scooped = 0;
          for (let dx = -rad; dx <= rad; dx++) {
            const idx = localCx + dx;
            if (idx < minX || idx >= maxX) continue;
            const hHere = pile[idx];
            if (hHere <= 0.05) continue;
            const distNorm = Math.abs(dx) / rad;
            const takeFrac = distNorm < 0.55 ? 1.0 : (1 - (distNorm - 0.55) / 0.45);
            const taken = hHere * Math.max(0, Math.min(1, takeFrac));
            pile[idx] = Math.max(0, hHere - taken);
            scooped += taken;
          }
          return scooped;
        }

        function relaxPile() {
          const minX = PILE_INSET;
          const maxX = pile.length - PILE_INSET;
          for (let x = minX + 1; x < maxX - 1; x++) {
            const diffL = pile[x] - pile[x - 1];
            const diffR = pile[x] - pile[x + 1];
            if (diffL > 2.4) {
              const shift = (diffL - 2.4) * 0.12;
              pile[x] -= shift;
              pile[x - 1] += shift;
            }
            if (diffR > 2.4) {
              const shift = (diffR - 2.4) * 0.12;
              pile[x] -= shift;
              pile[x + 1] += shift;
            }
          }
        }

        function isOverSnowInteractive(mx, my) {
          const minScreenX = boxLeft + PILE_INSET;
          const maxScreenX = boxLeft + boxW - PILE_INSET;
          if (mx >= minScreenX - 24 && mx <= maxScreenX + 24 && my >= boxTop - 36 && my <= boxTop + 20) {
            return true;
          }
          for (let i = 0; i < snowballs.length; i++) {
            const sb = snowballs[i];
            if (Math.hypot(sb.x - mx, sb.y - my) <= sb.r + 16) return true;
          }
          return false;
        }

        // Full-viewport interactive snow physics: requires first touch (grab hand) to scrape/roll/bat snow!
        window.addEventListener('pointerdown', e => {
          if (!winterEnabled || !getActive()) { if (isGrabbingSnow || snowCursorState) { isGrabbingSnow = false; setSnowCursor(''); } return; }
          if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
          syncBoxGeometry();
          const pr = physCanvas.getBoundingClientRect();
          const mx = e.clientX - pr.left;
          const my = e.clientY - pr.top;
          if (isOverSnowInteractive(mx, my)) {
            isGrabbingSnow = true;
            lastMx = mx;
            lastMy = my;
            setSnowCursor('grabbing');
            if (e.cancelable) e.preventDefault();
          }
        }, { passive: false, signal });

        function releaseSnowGrab() {
          if (!isGrabbingSnow) return;
          isGrabbingSnow = false;
          setSnowCursor('');
        }
        window.addEventListener('pointerup', releaseSnowGrab, { passive: true, signal });
        window.addEventListener('pointercancel', releaseSnowGrab, { passive: true, signal });
        window.addEventListener('blur', releaseSnowGrab, { passive: true, signal });
        window.addEventListener('scroll', syncBoxGeometry, { passive: true, signal });

        window.addEventListener('pointermove', e => {
          if (!winterEnabled || !getActive()) { if (isGrabbingSnow || snowCursorState) { isGrabbingSnow = false; setSnowCursor(''); } return; }
          const pr = physCanvas.getBoundingClientRect();
          const mx = e.clientX - pr.left;
          const my = e.clientY - pr.top;
          const vx = lastMx === null ? 0 : Math.max(-22, Math.min(22, mx - lastMx));
          const vy = lastMy === null ? 0 : Math.max(-18, Math.min(18, my - lastMy));
          lastMx = mx;
          lastMy = my;
          const speed = Math.hypot(vx, vy);

          // 0) Gentle ambient cursor wind-wake swirls nearby falling snowflakes
          if (speed > 2.0) {
            for (let i = 0; i < flakes.length; i++) {
              const f = flakes[i];
              const dx = f.x - mx, dy = f.y - my;
              const d2 = dx * dx + dy * dy;
              if (d2 < 2400 && d2 > 1) {
                const fMul = (1 - Math.sqrt(d2) / 49) * 0.18;
                f.vx += vx * fMul;
                f.vy = Math.max(0.15, f.vy + vy * fMul * 0.45);
              }
            }
          }

          // Show grab hand when hovering the snowbank or any snowball; do NOT scrape until pressed!
          if (!isGrabbingSnow) {
            setSnowCursor(isOverSnowInteractive(mx, my) ? 'grab' : '');
            return;
          }
          setSnowCursor('grabbing');

          // 0b) Mid-air snowball batting while holding/dragging: flick any falling/flying snowball anywhere on screen!
          if (speed > 2.2) {
            for (let i = 0; i < snowballs.length; i++) {
              const sb = snowballs[i];
              if (!sb.falling) continue;
              const d = Math.hypot(sb.x - mx, sb.y - my);
              if (d < sb.r + 22) {
                sb.vx = sb.vx * 0.35 + vx * 0.85;
                sb.vy = sb.vy * 0.35 + vy * 0.75 - 1.4;
                spawnSnowBurst(sb.x, sb.y, 5, vx * 0.4, vy * 0.4);
              }
            }
          }

          const minScreenX = boxLeft + PILE_INSET;
          const maxScreenX = boxLeft + boxW - PILE_INSET;
          // Active snowball-rolling & clearing zone along the prompt box's top snow ridge (while grabbing)
          if (mx >= minScreenX - 24 && mx <= maxScreenX + 24 && my >= boxTop - 36 && my <= boxTop + 20) {
            const localCx = Math.round(mx - boxLeft);
            const minX = PILE_INSET;
            const maxX = pile.length - PILE_INSET;
            const dir = Math.abs(vx) > 0.3 ? Math.sign(vx) : 0;

            let snowSum = 0;
            for (let dx = -14; dx <= 14; dx++) {
              const idx = localCx + dx;
              if (idx >= minX && idx < maxX) snowSum += pile[idx];
            }

            // 1) Grab an existing on-ledge snowball near cursor (prefer one ahead of push direction)
            let sb = null;
            let bestDist = Infinity;
            for (let i = 0; i < snowballs.length; i++) {
              const cand = snowballs[i];
              if (cand.falling) continue;
              const d = Math.abs(cand.x - mx);
              const reach = Math.max(38, cand.r + 24);
              if (d < reach && d < bestDist) {
                if (dir === 0 || (cand.x - mx) * dir >= -cand.r - 12) {
                  bestDist = d;
                  sb = cand;
                }
              }
            }

            // 2) Consistently form a snowball whenever dragging horizontally through snow
            if (!sb && dir !== 0 && snowSum > 2.2 && snowballs.length < 10) {
              sb = {
                x: mx + dir * 5,
                y: boxTop - 3.6,
                r: 3.6,
                vx: dir * Math.min(8.0, Math.max(2.0, Math.abs(vx) * 0.55)),
                vy: 0,
                rot: 0,
                seed: Math.random() * 10,
                falling: false
              };
              snowballs.push(sb);
            }

            // 3) Push snowball along the ledge: scoops ALL snow cleanly to 0px, grows & transfers real fling momentum!
            if (sb && dir !== 0) {
              const prevX = sb.x;
              sb.x = mx + dir * (sb.r + 2);
              sb.vx = Math.max(-18.0, Math.min(18.0, sb.vx * 0.25 + vx * 0.78));
              sb.rot += (sb.x - prevX) / Math.max(3.5, sb.r);

              const sweepMin = Math.min(mx, sb.x);
              const sweepMax = Math.max(mx, sb.x);
              let totalScooped = 0;
              const step = Math.max(6, Math.round(sb.r * 0.8));
              for (let sx = sweepMin; sx <= sweepMax + step * 0.5; sx += step) {
                totalScooped += scoopSnowAt(Math.min(sx, sweepMax), Math.max(10, sb.r * 1.15));
              }
              if (totalScooped > 0.08) {
                sb.r = Math.min(24, Math.sqrt(sb.r * sb.r + totalScooped * 0.30));
                if (puffs.length < 140 && Math.random() < 0.65) {
                  spawnSnowBurst(sb.x - dir * sb.r * 0.55, boxTop - 3, 2, -dir * 2.2, -1.2);
                }
              }
            } else if (!sb && snowSum > 0.2) {
              const brushR = 16;
              for (let dx = -brushR; dx <= brushR; dx++) {
                const idx = localCx + dx;
                if (idx < minX || idx >= maxX) continue;
                const hHere = pile[idx];
                if (hHere <= 0.05) continue;
                const distNorm = Math.abs(dx) / brushR;
                const clearStrength = distNorm < 0.55 ? 1.0 : (1 - (distNorm - 0.55) / 0.45);
                const removed = hHere * Math.min(1, clearStrength * (0.65 + Math.min(0.35, speed * 0.05)));
                pile[idx] = Math.max(0, hHere - removed);
              }
            }
          }
        }, { passive: true, signal });

        const cardEl = document.getElementById('prompt-sheet-card') || stageEl;

        /* =========================================================
           AI STUDIO AUTHENTIC INWARD GLACIAL FREEZE + 16 ACTIVITIES
           - Freezes organically inward from all 4 outer edges of the
             prompt box with a luminous jagged crystalline frontier
             until the entire glass sheet seals with realistic ice
             cracks & perimeter frost glow.
           - Picks ONE random activity from a 16-activity winter deck
             for the entire freeze run (shuffled without immediate
             repeats).
           - Clicking/focusing/typing thaws cleanly back to the crisp
             prompt box; going idle again starts a fresh freeze run
             with a new random activity (multiple runs per page load).
        ========================================================== */
        const ACTIVITIES = [
          'kite_flying', 'hockey', 'skaters', 'ice_fishing',
          'snowman_build', 'curling', 'zamboni', 'snowball_fight',
          'sledding', 'penguins', 'speed_skating', 'campfire_cocoa',
          'snow_angels', 'ice_sculptor', 'polar_bears', 'lantern_walk'
        ];
        const ACTIVITY_DURATIONS = {
          snowman_build: 24.0,
          ice_fishing: 27.0,
          curling: 21.0,
          zamboni: 21.0,
          sledding: 19.5,
          snowball_fight: 23.0,
          ice_sculptor: 22.0,
          campfire_cocoa: 22.0,
          snow_angels: 20.0,
          skaters: 20.0,
          hockey: 22.0,
          kite_flying: 20.0,
          penguins: 20.0,
          speed_skating: 19.0,
          polar_bears: 21.0,
          lantern_walk: 20.0
        };
        let agents = []; // stateful autonomous random-steering agents initialized fresh per activity
        let activityDeck = [];
        let activeActivity = 'skaters';
        let runClock = 0;
        let actPhase = 'entering'; // 'entering' -> 'active' -> 'exiting' -> 'pause' -> next activity
        let actPhaseClock = 0;
        let actTransitionAlpha = 0;

        function nextRandomActivity(excludeAct) {
          if (activityDeck.length === 0) {
            activityDeck = ACTIVITIES.slice();
            for (let i = activityDeck.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [activityDeck[i], activityDeck[j]] = [activityDeck[j], activityDeck[i]];
            }
            if (excludeAct && activityDeck[activityDeck.length - 1] === excludeAct && activityDeck.length > 1) {
              const tmp = activityDeck[activityDeck.length - 1];
              activityDeck[activityDeck.length - 1] = activityDeck[0];
              activityDeck[0] = tmp;
            }
          }
          return activityDeck.pop();
        }

        let CELL = 2; // smooth bilinear-upscaled organic glacial frost buffer (locked 60fps)
        let fCols = 0, fRows = 0;
        let cellThresh = null;
        let cellEdgeProx = null;
        let cellRimDark = null;
        let cellRimLight = null;
        let cellNoise = null;
        let cellGrain = null;
        let iceCracks = [];
        let iceBubbles = [];
        let persistentMarks = [];
        let activityFx = []; // snowballs, chips, sparks, puffs
        const frostBufCanvas = document.createElement('canvas');
        const frostBufCtx = frostBufCanvas.getContext('2d');
        let frostBufImg = null;

        function hash2(x, y) {
          const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
          return s - Math.floor(s);
        }
        function vnoise(x, y) {
          const ix = Math.floor(x), iy = Math.floor(y);
          const fx = x - ix, fy = y - iy;
          const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
          const a = hash2(ix, iy), b = hash2(ix + 1, iy);
          const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
          return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
        }
        function fbm(x, y) {
          return vnoise(x, y) * 0.52 + vnoise(x * 2.13, y * 2.13) * 0.29 + vnoise(x * 4.27, y * 4.27) * 0.19;
        }
        function smoothstep(e0, e1, x) {
          const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
          return t * t * (3 - 2 * t);
        }

        function buildPixelGrid(w, h) {
          CELL = 2;
          fCols = Math.max(16, Math.ceil(w / CELL));
          fRows = Math.max(16, Math.ceil(h / CELL));
          frostBufCanvas.width = fCols;
          frostBufCanvas.height = fRows;
          frostBufImg = frostBufCtx.createImageData(fCols, fRows);
          cellThresh = new Float32Array(fCols * fRows);
          cellEdgeProx = new Float32Array(fCols * fRows);
          cellRimDark = new Float32Array(fCols * fRows);
          cellRimLight = new Float32Array(fCols * fRows);
          cellNoise = new Float32Array(fCols * fRows);
          cellGrain = new Float32Array(fCols * fRows);

          const invCols = 1 / Math.max(1, fCols - 1);
          const invRows = 1 / Math.max(1, fRows - 1);
          for (let r = 0; r < fRows; r++) {
            const ny = r * invRows;
            const dy = Math.min(ny, 1 - ny) * 2;
            const py = r * CELL;
            for (let c = 0; c < fCols; c++) {
              const nx = c * invCols;
              const dx = Math.min(nx, 1 - nx) * 2;
              const px = c * CELL;
              // Domain-warped organic ice crystallization from corners & edges inward
              const wx = vnoise(px * 0.018 + 3.1, py * 0.018 + 1.7) * 1.45;
              const wy = vnoise(px * 0.018 + 11.4, py * 0.018 + 7.9) * 1.45;
              const n = fbm(px * 0.026 + wx, py * 0.030 + wy);
              const crystal = vnoise(px * 0.14 + wy * 0.9, py * 0.14 - wx * 0.9);
              // Rounded soft-edge distance so corners frost naturally first without boxy rectangular steps
              const cornerSoft = Math.hypot(Math.max(0, 0.35 - dx * 0.75), Math.max(0, 0.35 - dy * 0.55));
              const edgeDist = Math.min(dy * 0.88, dx * 1.95) - cornerSoft * 0.28;
              const idx = r * fCols + c;
              const ep = Math.max(0, Math.min(1, 1 - Math.min(dy * 1.05, dx * 2.15) * 2.4 + (n - 0.5) * 0.25));
              cellThresh[idx] = Math.max(0.01, Math.min(0.96, edgeDist * 0.62 + n * 0.34 + crystal * 0.06));
              cellEdgeProx[idx] = ep;
              cellRimDark[idx] = ep * ep;
              cellRimLight[idx] = Math.pow(ep, 1.65);
              cellNoise[idx] = n;
              cellGrain[idx] = crystal;
            }
          }

          // Generate realistic branching white ice-fracture cracks (like AI Studio sealed ice)
          iceCracks = [];
          const crackSeeds = [
            { x: w * 0.06, y: h * 0.45, ang: 0.22, len: w * 0.14 },
            { x: w * 0.38, y: h * 0.96, ang: -1.78, len: h * 0.65 },
            { x: w * 0.62, y: h * 0.04, ang: 1.25, len: h * 0.45 },
            { x: w * 0.94, y: h * 0.14, ang: 2.68, len: w * 0.16 },
            { x: w * 0.97, y: h * 0.58, ang: 3.35, len: w * 0.11 }
          ];
          crackSeeds.forEach((seed, sIdx) => {
            const pts = [{ x: seed.x, y: seed.y }];
            let cx = seed.x, cy = seed.y, ang = seed.ang;
            const steps = 7;
            const segLen = seed.len / steps;
            for (let k = 0; k < steps; k++) {
              ang += (hash2(sIdx * 17 + k, k * 13) - 0.5) * 0.42;
              cx += Math.cos(ang) * segLen;
              cy += Math.sin(ang) * segLen;
              pts.push({ x: cx, y: cy });
            }
            iceCracks.push({ pts, threshold: 0.48 + sIdx * 0.08 });
          });

          // Tiny trapped air bubbles inside frozen glass
          iceBubbles = [];
          for (let i = 0; i < 42; i++) {
            iceBubbles.push({
              x: hash2(i, 7.3) * w,
              y: hash2(i, 19.1) * h,
              r: 0.6 + hash2(i, 31.7) * 1.3,
              t: 0.45 + hash2(i, 43.2) * 0.45
            });
          }
        }

        function startFreshActivity(prevAct) {
          activeActivity = nextRandomActivity(prevAct);
          runClock = 0;
          actPhase = 'entering';
          actPhaseClock = 0;
          actTransitionAlpha = 0;
          agents = [];
          sceneState = {};
          clearWorld3D();
        }

        function setFrosted(active) {
          const next = active && winterEnabled && getActive();
          if (next && !isFrosted) {
            persistentMarks = [];
            activityFx = [];
            startFreshActivity(activeActivity);
          }
          isFrosted = next;
          cardEl.classList.toggle('is-frosted', isFrosted);
          wrapEl.classList.toggle('is-frosted', isFrosted);
        }

        function scheduleIdleFrost(delayMs = 5500) {
          if (idleTimer) clearTimeout(idleTimer);
          if (!winterEnabled || !getActive()) {
            setFrosted(false);
            return;
          }
          idleTimer = setTimeout(() => {
            if (winterEnabled && getActive()) {
              setFrosted(true);
            }
          }, delayMs);
        }

        // Smooth full hover hide (frost + activities fade cleanly while activities continue invisibly underneath)
        let hoverInside = false;
        let hoverLighten = 0; // 0 = full frost & visible activities, 1 = hovered & cleanly hidden

        function instantClearFrost() {
          if (idleTimer) clearTimeout(idleTimer);
          isFrosted = false;
          frostProgress = 0;
          hoverLighten = 0;
          persistentMarks = [];
          cardEl.classList.remove('is-frosted');
          wrapEl.classList.remove('is-frosted');
          charCanvas.style.opacity = '';
          frostCanvas.style.backdropFilter = '';
          frostCanvas.style.webkitBackdropFilter = '';
          clearWorld3D();
          fCtx.clearRect(0, 0, fw, fh);
          if (threeReady && renderer3D) renderer3D.clear();
        }

        cardEl.addEventListener('pointerenter', () => {
          hoverInside = true;
        }, { passive: true, signal });

        cardEl.addEventListener('pointermove', () => {
          hoverInside = true;
        }, { passive: true, signal });

        cardEl.addEventListener('pointerleave', () => {
          hoverInside = false;
        }, { passive: true, signal });

        // Clicking or touching anywhere on the prompt box immediately clears frost, then refreezes after inactivity
        cardEl.addEventListener('pointerdown', () => {
          instantClearFrost();
          isGrabbingSnow = false;
          setSnowCursor('');
          scheduleIdleFrost(5500);
        }, { passive: true, signal });

        textarea.addEventListener('focus', () => {
          isFocused = true;
          instantClearFrost();
          scheduleIdleFrost(5500);
        }, { signal });
        textarea.addEventListener('keydown', () => {
          instantClearFrost();
          scheduleIdleFrost(5500);
        }, { signal });
        textarea.addEventListener('blur', () => {
          isFocused = false;
          scheduleIdleFrost(5200);
        }, { signal });
        textarea.addEventListener('input', () => {
          instantClearFrost();
          scheduleIdleFrost(5500);
        }, { signal });
        document.querySelectorAll('.sample-chip, #paste-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            instantClearFrost();
            scheduleIdleFrost(5500);
          }, { signal });
        });

        /* =========================================================
           THREE.JS PIXEL-3D PERSPECTIVE WINTER DIORAMA ENGINE
           - Real 3D articulated winter figurines standing upright (+Y)
             on a flat 3D ice ground plane (y = 0) with true perspective
             foreshortening when jumping out of the screen, soaring kites,
             leaping fish, and snowballs!
           - Real 3D directional lighting, PCFSoftShadowMap cast shadows,
             and synchronized vertically inverted 3D ice reflections.
           - Autonomous random-steering agents + full multi-phase
             storyboards across all 16 activities.
        ========================================================== */
        const rand = (a, b) => a + Math.random() * (b - a);
        const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
        const easeInOutCubic = (x) => {
          const t = clamp(x, 0, 1);
          return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        };
        const wrapAngle = (a) => {
          let r = a;
          while (r > Math.PI) r -= Math.PI * 2;
          while (r < -Math.PI) r += Math.PI * 2;
          return r;
        };
        // Critically damped spring-damper (zero overshoot, zero micro-oscillation, frame-rate independent)
        function smoothDamp(current, target, obj, velKey, smoothTime, maxSpeed, dt) {
          const st = Math.max(0.0001, smoothTime);
          const omega = 2 / st;
          const x = omega * dt;
          const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
          let change = current - target;
          const maxChange = maxSpeed * st;
          change = clamp(change, -maxChange, maxChange);
          const adjTarget = current - change;
          const vel = obj[velKey] || 0;
          const temp = (vel + omega * change) * dt;
          obj[velKey] = (vel - omega * temp) * exp;
          let out = adjTarget + (change + temp) * exp;
          if ((target - current > 0) === (out > target)) {
            out = target;
            obj[velKey] = 0;
          }
          return out;
        }
        function smoothDampAngle(current, target, obj, velKey, smoothTime, maxSpeed, dt) {
          const delta = wrapAngle(target - current);
          return smoothDamp(current, current + delta, obj, velKey, smoothTime, maxSpeed, dt);
        }

        // Shared 3D geometry & material caches (zero GPU memory leaks across repeated freeze cycles)
        const geoCache = {};
        function getGeo(key, factory) {
          if (!geoCache[key]) geoCache[key] = factory();
          return geoCache[key];
        }
        const matCache = {};
        function getMat(hex, opts = {}) {
          const key = hex + '_' + (opts.emissive || 0) + '_' + (opts.opacity ?? 1) + '_' + (opts.wireframe ? 1 : 0) + '_' + (opts.doubleSide ? 1 : 0) + '_' + (opts.roughness ?? 0.72) + '_' + (opts.metalness ?? 0.08);
          if (matCache[key]) return matCache[key];
          const m = new THREE.MeshStandardMaterial({
            color: hex,
            roughness: opts.roughness ?? 0.72,
            metalness: opts.metalness ?? 0.08,
            emissive: opts.emissive || 0x000000,
            emissiveIntensity: opts.emissiveIntensity || 0,
            transparent: (opts.opacity ?? 1) < 1,
            opacity: opts.opacity ?? 1,
            wireframe: !!opts.wireframe,
            side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide
          });
          matCache[key] = m;
          return m;
        }

        // 3D ice-shaving spray particle pool (for sharp skate carves, hockey stops & ice-hole chopping)
        let iceSpray = [];
        function spawnIceSpray(x, y, z, vx, vz, count = 3, opts = {}) {
          if (!worldGroup || iceSpray.length > 56) return;
          const g = opts.smoke
            ? getGeo('smoke_puff', () => new THREE.SphereGeometry(0.075, 6, 6))
            : getGeo('spray_chip', () => new THREE.BoxGeometry(0.055, 0.04, 0.055));
          const m = opts.smoke
            ? getMat(0xcbd5e1, { roughness: 1.0, opacity: 0.42 })
            : (opts.sparkle
              ? getMat(0xe0f2fe, { emissive: 0x38bdf8, emissiveIntensity: 0.9, opacity: 0.92 })
              : getMat(0xf8fafc, { roughness: 0.4, opacity: 0.88 }));
          for (let i = 0; i < count; i++) {
            const mesh = new THREE.Mesh(g, m);
            mesh.position.set(x + rand(-0.08, 0.08), y + rand(0.02, 0.08), z + rand(-0.08, 0.08));
            const s = opts.smoke ? rand(0.7, 1.2) : rand(0.55, 1.15);
            mesh.scale.set(s, s, s);
            worldGroup.add(mesh);
            const maxL = opts.smoke ? rand(0.85, 1.35) : (opts.sparkle ? rand(0.55, 0.9) : rand(0.28, 0.48));
            iceSpray.push({
              mesh,
              vx: vx + rand(-0.45, 0.45),
              vy: opts.smoke ? rand(0.45, 0.85) : (opts.sparkle ? rand(0.65, 1.25) : rand(0.75, 1.65)),
              vz: vz + rand(-0.45, 0.45),
              grav: opts.smoke ? -0.18 : (opts.sparkle ? 0.35 : 5.2),
              grow: !!opts.smoke,
              life: maxL,
              maxLife: maxL
            });
          }
        }
        function updateIceSpray(dt) {
          for (let i = iceSpray.length - 1; i >= 0; i--) {
            const p = iceSpray[i];
            p.life -= dt;
            if (p.life <= 0) {
              if (worldGroup) worldGroup.remove(p.mesh);
              iceSpray.splice(i, 1);
              continue;
            }
            p.vy -= p.grav * dt;
            p.mesh.position.x += p.vx * dt;
            p.mesh.position.y = Math.max(0.015, p.mesh.position.y + p.vy * dt);
            p.mesh.position.z += p.vz * dt;
            const tNorm = Math.max(0.05, p.life / p.maxLife);
            p.mesh.scale.setScalar(p.grow ? (1.6 - tNorm * 0.8) * Math.min(1, tNorm * 2.2) : tNorm);
          }
        }

        // 2D water ripple rings (used when fish leaps out of the ice hole)
        let iceRipples = [];

        function clearWorld3D() {
          iceSpray = [];
          iceRipples = [];
          _activeShadowDiscs = [];
          if (!worldGroup) return;
          worldGroup.traverse((obj) => {
            if (obj.geometry && obj.geometry.userData && obj.geometry.userData._dynamic) {
              obj.geometry.dispose();
            }
            if (obj.material && obj.material.userData && obj.material.userData._dynamic) {
              obj.material.dispose();
            }
          });
          while (worldGroup.children.length > 0) {
            worldGroup.remove(worldGroup.children[0]);
          }
        }

        const P3D_CREAM = { coat: 0xe5e0d5, hat: 0x3b5266, cuff: 0xf8fafc, scarf: 0xd97706, pants: 0x334155 };
        const P3D_RED   = { coat: 0xe8e4dc, hat: 0xb9382c, cuff: 0xf8fafc, scarf: 0xb9382c, pants: 0x1e293b };
        const P3D_TEAL  = { coat: 0x3b6978, hat: 0x204051, cuff: 0xe2e8f0, scarf: 0xfbbf24, pants: 0x1e293b };
        const P3D_SLATE = { coat: 0x475569, hat: 0x1e293b, cuff: 0xcbd5e1, scarf: 0xe11d48, pants: 0x0f172a };

        // Shared soft feathered radial contact shadow texture (replaces hard flat shadow circles across all characters & props!)
        let _softShadowTex = null;
        let _activeShadowDiscs = [];
        function getSoftShadowTex() {
          if (_softShadowTex || typeof THREE === 'undefined') return _softShadowTex;
          const c = document.createElement('canvas');
          c.width = 64; c.height = 64;
          const ctx = c.getContext('2d');
          const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
          g.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
          g.addColorStop(0.42, 'rgba(255, 255, 255, 0.48)');
          g.addColorStop(0.78, 'rgba(255, 255, 255, 0.12)');
          g.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 64, 64);
          _softShadowTex = new THREE.CanvasTexture(c);
          return _softShadowTex;
        }
        function createSoftShadowDisc(rx = 0.32, rz = 0.32, baseOpacity = 0.36) {
          const isDarkNow = document.documentElement.classList.contains('dark');
          const mat = new THREE.MeshBasicMaterial({
            color: isDarkNow ? 0x020617 : 0x1e3a5f,
            alphaMap: getSoftShadowTex(),
            transparent: true,
            opacity: baseOpacity * (isDarkNow ? 1.0 : 0.62),
            depthWrite: false
          });
          mat.userData._dynamic = true;
          const mesh = new THREE.Mesh(getGeo('soft_sh_plane', () => new THREE.PlaneGeometry(2, 2)), mat);
          mesh.rotation.x = -Math.PI / 2;
          mesh.position.y = 0.008;
          mesh.scale.set(rx, rz, 1);
          mesh.userData._baseOpacity = baseOpacity;
          mesh.userData._baseRx = rx;
          mesh.userData._baseRz = rz;
          _activeShadowDiscs.push(mesh);
          return mesh;
        }
        function updateFloatingShadow(shDisc, heightY) {
          if (!shDisc) return;
          const h = Math.max(0, heightY);
          const sc = Math.max(0.28, 1 - h * 0.24);
          shDisc.scale.set(shDisc.userData._baseRx * sc, shDisc.userData._baseRz * sc, 1);
          shDisc.material.opacity = shDisc.userData._baseOpacity * Math.max(0.14, 1 - h * 0.34);
        }

        // Sculpted 3D A-frame alpine winter tent (pitched canvas roof, ridgepole, open dark doorway, folded flaps, interior warm lantern glow, stakes)
        function create3DTent() {
          const g = new THREE.Group();
          const mCanvas = getMat(0xd97706, { roughness: 0.86, doubleSide: true });
          const mTrim = getMat(0xfef3c7, { roughness: 0.8 });
          const mDark = getMat(0x0f172a, { roughness: 0.95 });
          const mWood = getMat(0x78350f, { roughness: 0.9 });
          const mGlow = getMat(0xfde047, { emissive: 0xf59e0b, emissiveIntensity: 1.35, roughness: 0.3 });

          // Triangular prism A-frame shell
          const tentGeo = getGeo('tent_aframe', () => {
            const shape = new THREE.Shape();
            shape.moveTo(-0.56, 0);
            shape.lineTo(0, 0.92);
            shape.lineTo(0.56, 0);
            shape.closePath();
            const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.05, bevelEnabled: false });
            geo.center();
            return geo;
          });
          const shell = new THREE.Mesh(tentGeo, mCanvas);
          shell.position.y = 0.46; shell.castShadow = true; shell.receiveShadow = true;
          g.add(shell);

          // Snow-dusted pitched roof blanket & wooden ridgepole
          const snowRoofL = new THREE.Mesh(getGeo('tent_snw', () => new THREE.BoxGeometry(0.54, 0.045, 1.08)), getMat(0xf8fafc, { roughness: 0.9 }));
          snowRoofL.position.set(-0.26, 0.72, 0); snowRoofL.rotation.z = 1.02; snowRoofL.castShadow = true;
          const snowRoofR = new THREE.Mesh(getGeo('tent_snw', () => new THREE.BoxGeometry(0.54, 0.045, 1.08)), getMat(0xf8fafc, { roughness: 0.9 }));
          snowRoofR.position.set(0.26, 0.72, 0); snowRoofR.rotation.z = -1.02; snowRoofR.castShadow = true;
          const ridge = new THREE.Mesh(getGeo('tent_ridge', () => new THREE.CylinderGeometry(0.035, 0.035, 1.22, 6)), mWood);
          ridge.rotation.x = Math.PI / 2;
          ridge.position.set(0, 0.93, 0); ridge.castShadow = true;
          g.add(snowRoofL, snowRoofR, ridge);

          // Front triangular dark doorway + rolled-back cream canvas flaps + cozy glowing lantern inside
          const doorGeo = getGeo('tent_door', () => {
            const s = new THREE.Shape();
            s.moveTo(-0.26, 0); s.lineTo(0, 0.56); s.lineTo(0.26, 0); s.closePath();
            return new THREE.ShapeGeometry(s);
          });
          const door = new THREE.Mesh(doorGeo, mDark);
          door.position.set(0, 0.02, 0.532);
          g.add(door);

          const flapGeo = getGeo('tent_flap', () => new THREE.BoxGeometry(0.11, 0.44, 0.04));
          const flapL = new THREE.Mesh(flapGeo, mTrim);
          flapL.position.set(-0.22, 0.24, 0.54); flapL.rotation.z = -0.38;
          const flapR = new THREE.Mesh(flapGeo, mTrim);
          flapR.position.set(0.22, 0.24, 0.54); flapR.rotation.z = 0.38;
          g.add(flapL, flapR);

          const innerLantern = new THREE.Mesh(getGeo('tent_lant', () => new THREE.SphereGeometry(0.075, 8, 6)), mGlow);
          innerLantern.position.set(0, 0.22, 0.48);
          g.add(innerLantern);

          // Corner wooden pegs
          const gPeg = getGeo('tent_peg', () => new THREE.CylinderGeometry(0.022, 0.015, 0.16, 5));
          [[-0.64, 0.52], [0.64, 0.52], [-0.64, -0.52], [0.64, -0.52]].forEach(([px, pz]) => {
            const peg = new THREE.Mesh(gPeg, mWood);
            peg.position.set(px, 0.06, pz);
            peg.rotation.z = px < 0 ? 0.35 : -0.35;
            g.add(peg);
          });

          g.add(createSoftShadowDisc(0.78, 0.72, 0.46));
          g.rotation.y = Math.PI * 0.18;
          worldGroup.add(g);
          return g;
        }

        // Sculpted 3D winter trout (streamlined body, dorsal/pectoral fins, articulated wiggling forked tail, dark eye)
        function create3DFish() {
          const g = new THREE.Group();
          const mBody = getMat(0x38bdf8, { metalness: 0.48, roughness: 0.24 });
          const mBack = getMat(0x0284c7, { metalness: 0.35, roughness: 0.32 });
          const mBelly = getMat(0xe0f2fe, { metalness: 0.25, roughness: 0.35 });
          const mFin = getMat(0x7dd3fc, { opacity: 0.85, roughness: 0.4, doubleSide: true });

          const torso = new THREE.Mesh(getGeo('fsh_torso', () => new THREE.SphereGeometry(0.11, 10, 8)), mBody);
          torso.scale.set(1.75, 0.72, 0.48); torso.castShadow = true;
          const belly = new THREE.Mesh(getGeo('fsh_belly', () => new THREE.SphereGeometry(0.095, 8, 6)), mBelly);
          belly.scale.set(1.5, 0.48, 0.42); belly.position.set(0.01, -0.032, 0);
          const dorsal = new THREE.Mesh(getGeo('fsh_dors', () => new THREE.ConeGeometry(0.055, 0.11, 4)), mBack);
          dorsal.position.set(-0.02, 0.085, 0); dorsal.rotation.z = 0.42;

          // Articulated forked tail pivot
          const tailPivot = new THREE.Group();
          tailPivot.position.set(-0.18, 0, 0);
          const tailFin = new THREE.Mesh(getGeo('fsh_tail', () => {
            const s = new THREE.Shape();
            s.moveTo(0, 0); s.lineTo(-0.14, 0.10); s.lineTo(-0.09, 0); s.lineTo(-0.14, -0.10); s.closePath();
            return new THREE.ShapeGeometry(s);
          }), mFin);
          tailPivot.add(tailFin);

          const eye = new THREE.Mesh(getGeo('fsh_eye', () => new THREE.SphereGeometry(0.018, 6, 6)), getMat(0x0f172a));
          eye.position.set(0.125, 0.02, 0.038);
          const eye2 = eye.clone(); eye2.position.z = -0.038;

          const stripe = new THREE.Mesh(getGeo('fsh_str', () => new THREE.BoxGeometry(0.24, 0.025, 0.115)), getMat(0xfb7185, { roughness: 0.35 }));
          stripe.position.set(0.0, 0.0, 0);
          g.add(torso, belly, stripe, dorsal, tailPivot, eye, eye2);
          g.scale.setScalar(1.32);
          worldGroup.add(g);
          return { group: g, tailPivot };
        }

        // Sculpted 3D wooden bucket with iron hoops
        function create3DBucket(x, z) {
          const g = new THREE.Group();
          const mWood = getMat(0x92400e, { roughness: 0.85 });
          const mIron = getMat(0x475569, { metalness: 0.7, roughness: 0.35 });
          const body = new THREE.Mesh(getGeo('bkt_body', () => new THREE.CylinderGeometry(0.15, 0.115, 0.24, 10)), mWood);
          body.position.y = 0.12; body.castShadow = true;
          const rimT = new THREE.Mesh(getGeo('bkt_rimt', () => new THREE.TorusGeometry(0.148, 0.014, 6, 12)), mIron);
          rimT.rotation.x = Math.PI / 2; rimT.position.y = 0.21;
          const rimB = new THREE.Mesh(getGeo('bkt_rimb', () => new THREE.TorusGeometry(0.126, 0.013, 6, 12)), mIron);
          rimB.rotation.x = Math.PI / 2; rimB.position.y = 0.07;
          const water = new THREE.Mesh(getGeo('bkt_wat', () => new THREE.CircleGeometry(0.135, 10)), getMat(0x0ea5e9, { roughness: 0.15, metalness: 0.3 }));
          water.rotation.x = -Math.PI / 2; water.position.y = 0.22;
          const caughtTail = new THREE.Mesh(getGeo('bkt_ftail', () => new THREE.ConeGeometry(0.065, 0.14, 4)), getMat(0x38bdf8, { metalness: 0.4, roughness: 0.28 }));
          caughtTail.position.set(0.03, 0.28, 0); caughtTail.rotation.z = -0.35; caughtTail.visible = false;
          g.add(body, rimT, rimB, water, caughtTail, createSoftShadowDisc(0.20, 0.20, 0.36));
          g.userData.caughtTail = caughtTail;
          g.position.set(x, 0, z);
          worldGroup.add(g);
          return g;
        }

        // Sculpted 3D rolling snowball with packed-snow organic bumps + soft ground shadow
        function create3DSnowball(radius = 0.22) {
          const g = new THREE.Group();
          const ball = new THREE.Group();
          const mSnow = getMat(0xf8fafc, { roughness: 0.9 });
          const mHi = getMat(0xffffff, { roughness: 0.85 });
          const core = new THREE.Mesh(getGeo('sb_core', () => new THREE.IcosahedronGeometry(radius, 2)), mSnow);
          core.castShadow = true;
          const lump1 = new THREE.Mesh(getGeo('sb_lump', () => new THREE.SphereGeometry(radius * 0.42, 7, 6)), mHi);
          lump1.position.set(radius * 0.55, radius * 0.25, 0.03);
          const lump2 = new THREE.Mesh(getGeo('sb_lump', () => new THREE.SphereGeometry(radius * 0.42, 7, 6)), mHi);
          lump2.position.set(-radius * 0.5, -radius * 0.22, -0.04);
          ball.add(core, lump1, lump2);
          const sh = createSoftShadowDisc(radius * 1.3, radius * 1.25, 0.36);
          g.add(ball, sh);
          worldGroup.add(g);
          return { group: g, ball, shadow: sh };
        }

        // Sculpted 3D stacked-brick snow fort (for snowball fight)
        function create3DSnowFort(x, z, facingRight) {
          const g = new THREE.Group();
          const mSnow = getMat(0xf1f5f9, { roughness: 0.9 });
          const mTop = getMat(0xffffff, { roughness: 0.85 });
          const gBlk = getGeo('fort_blk', () => new THREE.BoxGeometry(0.24, 0.16, 0.30));
          for (let row = 0; row < 3; row++) {
            const count = row === 2 ? 2 : 3;
            for (let col = 0; col < count; col++) {
              const blk = new THREE.Mesh(gBlk, row === 2 ? mTop : mSnow);
              const zOff = (col - (count - 1) / 2) * 0.32;
              const curveX = (facingRight ? -1 : 1) * Math.abs(zOff) * 0.28;
              blk.position.set(curveX, 0.08 + row * 0.155, zOff);
              blk.castShadow = true;
              g.add(blk);
            }
          }
          g.add(createSoftShadowDisc(0.32, 0.62, 0.38));
          g.position.set(x, 0, z);
          worldGroup.add(g);
          return g;
        }

        // Sculpted 3D wooden toboggan sled with steel runners & curled front prow
        function create3DSled() {
          const g = new THREE.Group();
          const mWood = getMat(0x92400e, { roughness: 0.8 });
          const mSteel = getMat(0xe2e8f0, { metalness: 0.8, roughness: 0.22 });
          const deck = new THREE.Mesh(getGeo('sld_deck', () => new THREE.BoxGeometry(0.46, 0.05, 0.86)), mWood);
          deck.position.y = 0.09; deck.castShadow = true;
          const prow = new THREE.Mesh(getGeo('sld_prow', () => new THREE.CylinderGeometry(0.05, 0.05, 0.46, 8)), mWood);
          prow.rotation.z = Math.PI / 2; prow.position.set(0, 0.14, 0.44);
          const gRun = getGeo('sld_run', () => new THREE.BoxGeometry(0.032, 0.04, 0.96));
          const runL = new THREE.Mesh(gRun, mSteel); runL.position.set(-0.19, 0.025, 0.02); runL.castShadow = true;
          const runR = new THREE.Mesh(gRun, mSteel); runR.position.set(0.19, 0.025, 0.02); runR.castShadow = true;
          g.add(deck, prow, runL, runR);
          worldGroup.add(g);
          return g;
        }

        // Sculpted 3D Zamboni ice resurfacer with wheels, cab, conditioner blade & rooftop beacon
        function create3DZamboni() {
          const g = new THREE.Group();
          const body = new THREE.Mesh(getGeo('zam_body', () => new THREE.BoxGeometry(1.18, 0.44, 0.64)), getMat(0xe2e8f0, { roughness: 0.45 }));
          body.position.y = 0.36; body.castShadow = true;
          const stripe = new THREE.Mesh(getGeo('zam_str', () => new THREE.BoxGeometry(1.20, 0.13, 0.66)), getMat(0x0ea5e9, { roughness: 0.4 }));
          stripe.position.y = 0.34;
          const cab = new THREE.Mesh(getGeo('zam_cab', () => new THREE.BoxGeometry(0.40, 0.34, 0.48)), getMat(0x1e293b, { roughness: 0.3, metalness: 0.25 }));
          cab.position.set(-0.22, 0.72, 0); cab.castShadow = true;
          const beacon = new THREE.Mesh(getGeo('zam_bcn', () => new THREE.CylinderGeometry(0.055, 0.065, 0.10, 8)), getMat(0xf59e0b, { emissive: 0xf59e0b, emissiveIntensity: 1.5 }));
          beacon.position.set(-0.22, 0.93, 0);
          const blade = new THREE.Mesh(getGeo('zam_bld', () => new THREE.BoxGeometry(0.18, 0.14, 0.74)), getMat(0x64748b, { metalness: 0.6, roughness: 0.35 }));
          blade.position.set(-0.62, 0.09, 0); blade.castShadow = true;
          const gWh = getGeo('zam_wh', () => new THREE.CylinderGeometry(0.12, 0.12, 0.09, 10));
          const mTire = getMat(0x0f172a, { roughness: 0.9 });
          [[-0.34, 0.33], [0.34, 0.33], [-0.34, -0.33], [0.34, -0.33]].forEach(([wx, wz]) => {
            const wh = new THREE.Mesh(gWh, mTire);
            wh.rotation.x = Math.PI / 2; wh.position.set(wx, 0.12, wz); wh.castShadow = true;
            g.add(wh);
          });
          const headL = new THREE.Mesh(getGeo('zam_hl', () => new THREE.SphereGeometry(0.055, 6, 6)), getMat(0xfef08a, { emissive: 0xfde047, emissiveIntensity: 1.4 }));
          headL.position.set(0.59, 0.40, 0.20);
          const headR = headL.clone(); headR.position.z = -0.20;
          g.add(body, stripe, cab, beacon, blade, headL, headR, createSoftShadowDisc(0.76, 0.46, 0.44));
          worldGroup.add(g);
          return g;
        }

        // Build an articulated real 3D winter figurine + synchronized inverted 3D ice reflection!
        function create3DFigurine(pal, opts = {}) {
          const root = new THREE.Group();
          const body = new THREE.Group();
          root.add(body);

          const mCoat = getMat(pal.coat, { roughness: 0.78 });
          const mHat = getMat(pal.hat, { roughness: 0.85 });
          const mCuff = getMat(pal.cuff, { roughness: 0.85 });
          const mScarf = getMat(pal.scarf, { roughness: 0.85 });
          const mPants = getMat(pal.pants, { roughness: 0.8 });
          const mSkin = getMat(0xecc4a4, { roughness: 0.65 });
          const mEye = getMat(0x0f172a, { roughness: 0.2 });
          const mBlade = getMat(0xf1f5f9, { metalness: 0.8, roughness: 0.2 });

          const gLeg = getGeo('fig_leg', () => new THREE.CylinderGeometry(0.065, 0.055, 0.26, 6));
          const gBoot = getGeo('fig_boot', () => new THREE.BoxGeometry(0.11, 0.09, 0.17));
          const gBlade = getGeo('fig_blade', () => new THREE.BoxGeometry(0.025, 0.035, 0.22));
          function makeLeg(xOff) {
            const pivot = new THREE.Group();
            pivot.position.set(xOff, 0.34, 0);
            const leg = new THREE.Mesh(gLeg, mPants);
            leg.position.y = -0.13; leg.castShadow = true;
            const boot = new THREE.Mesh(gBoot, getMat(0x1e293b));
            boot.position.set(0, -0.28, 0.03); boot.castShadow = true;
            const blade = new THREE.Mesh(gBlade, mBlade);
            blade.position.set(0, -0.33, 0.03);
            pivot.add(leg, boot, blade);
            return pivot;
          }
          const legL = makeLeg(-0.095);
          const legR = makeLeg(0.095);
          body.add(legL, legR);

          // Cozy rounded winter parka + horizontal jersey stripe (matching AI Studio miniature figurines)
          const torso = new THREE.Mesh(getGeo('fig_torso', () => new THREE.CylinderGeometry(0.17, 0.21, 0.42, 12)), mCoat);
          torso.position.y = 0.55; torso.castShadow = true;
          const stripe = new THREE.Mesh(getGeo('fig_stripe', () => new THREE.CylinderGeometry(0.195, 0.205, 0.10, 12)), mScarf);
          stripe.position.y = 0.54;
          const shoulders = new THREE.Mesh(getGeo('fig_shld', () => new THREE.SphereGeometry(0.175, 10, 8)), mCoat);
          shoulders.position.y = 0.74; shoulders.scale.set(1.05, 0.65, 0.95);
          body.add(torso, stripe, shoulders);

          // Scarf collar + 3-segment physics-waving 3D scarf tail
          const collar = new THREE.Mesh(getGeo('fig_collar', () => new THREE.TorusGeometry(0.15, 0.055, 6, 10)), mScarf);
          collar.rotation.x = Math.PI / 2; collar.position.y = 0.78;
          body.add(collar);
          const gScarf = getGeo('fig_scarf', () => new THREE.BoxGeometry(0.075, 0.05, 0.14));
          const scarfSegs = [];
          for (let k = 0; k < 3; k++) {
            const seg = new THREE.Mesh(gScarf, k % 2 === 0 ? mScarf : mCuff);
            seg.position.set(0, 0.76 - k * 0.03, -0.18 - k * 0.12);
            body.add(seg);
            scarfSegs.push(seg);
          }

          // 3D Head + crisp tiny eyes
          const head = new THREE.Mesh(getGeo('fig_head', () => new THREE.SphereGeometry(0.185, 10, 8)), mSkin);
          head.position.y = 0.96; head.castShadow = true;
          body.add(head);
          const gEye = getGeo('fig_eye', () => new THREE.BoxGeometry(0.035, 0.045, 0.03));
          const eyeL = new THREE.Mesh(gEye, mEye);
          eyeL.position.set(-0.065, 0.97, 0.165);
          const eyeR = new THREE.Mesh(gEye, mEye);
          eyeR.position.set(0.065, 0.97, 0.165);
          body.add(eyeL, eyeR);

          // Striped 3D knit beanie + white cuff + fluffy pom-pom
          const beanie = new THREE.Mesh(getGeo('fig_beanie', () => new THREE.SphereGeometry(0.20, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56)), mHat);
          beanie.position.y = 0.99; beanie.castShadow = true;
          const cuff = new THREE.Mesh(getGeo('fig_cuff', () => new THREE.TorusGeometry(0.19, 0.045, 6, 12)), mCuff);
          cuff.rotation.x = Math.PI / 2; cuff.position.y = 1.02;
          const pom = new THREE.Mesh(getGeo('fig_pom', () => new THREE.SphereGeometry(0.065, 6, 6)), mCuff);
          pom.position.y = 1.22; pom.castShadow = true;
          body.add(beanie, cuff, pom);

          // Articulated 3D arms + mittens
          const gArm = getGeo('fig_arm', () => new THREE.CylinderGeometry(0.055, 0.048, 0.28, 6));
          const gMit = getGeo('fig_mit', () => new THREE.SphereGeometry(0.055, 6, 6));
          function makeArm(xOff) {
            const piv = new THREE.Group();
            piv.position.set(xOff, 0.72, 0);
            const arm = new THREE.Mesh(gArm, mCoat);
            arm.position.y = -0.13; arm.castShadow = true;
            const mit = new THREE.Mesh(gMit, mScarf);
            mit.position.y = -0.28;
            piv.add(arm, mit);
            return piv;
          }
          const armL = makeArm(-0.22);
          const armR = makeArm(0.22);
          body.add(armL, armR);

          // Optional 3D backpack
          let packMesh = null;
          if (opts.backpack) {
            packMesh = new THREE.Mesh(getGeo('fig_pack', () => new THREE.BoxGeometry(0.24, 0.28, 0.14)), getMat(0x92400e));
            packMesh.position.set(0, 0.58, -0.22); packMesh.castShadow = true;
            body.add(packMesh);
          }

          // Optional 3D hockey stick
          if (opts.hockeyStick) {
            const stick = new THREE.Group();
            const shaft = new THREE.Mesh(getGeo('hk_shaft', () => new THREE.CylinderGeometry(0.018, 0.018, 0.68, 5)), getMat(0xd6c3a5));
            shaft.position.set(0.22, 0.36, 0.22); shaft.rotation.x = 0.45;
            const blade = new THREE.Mesh(getGeo('hk_blade', () => new THREE.BoxGeometry(0.035, 0.06, 0.22)), getMat(0x0f172a));
            blade.position.set(0.22, 0.04, 0.44);
            stick.add(shaft, blade);
            body.add(stick);
          }

          // Optional 3D pickaxe
          let pickMesh = null;
          if (opts.pickaxe) {
            pickMesh = new THREE.Group();
            const h = new THREE.Mesh(getGeo('pk_handle', () => new THREE.CylinderGeometry(0.02, 0.02, 0.46, 5)), getMat(0x92400e));
            h.position.y = 0.2;
            const headP = new THREE.Mesh(getGeo('pk_head', () => new THREE.BoxGeometry(0.32, 0.05, 0.05)), getMat(0xe2e8f0, { metalness: 0.7 }));
            headP.position.y = 0.42;
            pickMesh.add(h, headP);
            pickMesh.position.set(0, -0.24, 0.06);
            pickMesh.rotation.x = Math.PI * 0.4;
            armR.add(pickMesh);
          }

          // Optional 3D glowing lantern
          if (opts.lantern) {
            const lant = new THREE.Mesh(
              getGeo('fig_lant', () => new THREE.BoxGeometry(0.12, 0.18, 0.12)),
              getMat(0xfde047, { emissive: 0xf59e0b, emissiveIntensity: 1.4 })
            );
            lant.position.set(0, -0.34, 0.08);
            armR.add(lant);
          }

          // Soft feathered radial contact shadow right on y = 0.008 so skates feel physically grounded on the ice!
          const contactDisc = createSoftShadowDisc(0.32, 0.32, 0.42);
          root.add(contactDisc);

          // TRUE inverted 3D ice reflection silhouette directly below y = 0!
          const refl = new THREE.Group();
          const rBody = new THREE.Mesh(getGeo('fig_rbody', () => new THREE.CylinderGeometry(0.15, 0.18, 0.42, 6)), getMat(pal.coat, { opacity: 0.22 }));
          rBody.position.y = -0.24;
          const rHead = new THREE.Mesh(getGeo('fig_rhead', () => new THREE.SphereGeometry(0.16, 6, 6)), getMat(pal.hat, { opacity: 0.18 }));
          rHead.position.y = -0.52;
          refl.add(rBody, rHead);
          root.add(refl);

          const s = opts.scale || 0.45;
          root.scale.set(s, s, s);
          worldGroup.add(root);

          return {
            root, body, refl, legL, legR, armL, armR, scarfSegs, packMesh, pickMesh,
            animate(step, jumpH = 0, sitting = false, armWave = false, bankAngle = 0, glideFactor = 0, plantedFeet = false, windPhase = 0) {
              body.position.y = jumpH;
              refl.visible = jumpH < 0.55;
              refl.position.y = -jumpH * 0.45;
              updateFloatingShadow(contactDisc, jumpH);

              // Planted feet for standing work (digging, stacking, throwing) vs smooth push-then-glide skating
              const strideAmp = (sitting || plantedFeet) ? 0 : (0.56 * (1 - glideFactor * 0.82));
              const sw = Math.sin(step) * strideAmp;
              legL.rotation.x = sitting ? -1.35 : sw;
              legR.rotation.x = sitting ? -1.35 : -sw;
              if (armWave === 'chop') {
                armL.rotation.x = -0.55;
                armR.rotation.x = -1.65 + Math.sin(step * 1.8) * 0.95;
              } else if (armWave) {
                armL.rotation.x = -2.25 + Math.sin(step * 1.6) * 0.35;
                armR.rotation.x = -2.25 - Math.sin(step * 1.6) * 0.35;
              } else {
                armL.rotation.x = -sw * 0.68;
                armR.rotation.x = sw * 0.68;
              }
              // Smoothly banked carve lean + subtle forward skating posture
              body.rotation.z = sitting ? 0 : bankAngle;
              body.rotation.x = sitting ? 0 : (plantedFeet ? 0.04 : (0.09 * (1 - glideFactor * 0.45)));
              const wBase = windPhase || step * 0.9;
              scarfSegs.forEach((sg, k) => {
                sg.position.x = Math.sin(wBase + k * 0.85) * (0.04 + k * 0.03) - bankAngle * (0.14 + k * 0.07);
              });
            }
          };
        }

        function create3DGoalNet(x, z, facingDir) {
          const g = new THREE.Group();
          const mRed = getMat(0xdc2626, { roughness: 0.35, metalness: 0.4 });
          const mMesh = getMat(0xf1f5f9, { opacity: 0.45, wireframe: true });
          const w = 0.28, h = 0.52, d = 0.68;
          const netBox = new THREE.Mesh(getGeo('goal_net', () => new THREE.BoxGeometry(w, h, d, 3, 4, 5)), mMesh);
          netBox.position.set(0, h * 0.5, 0);
          g.add(netBox);
          const gPost = getGeo('goal_post', () => new THREE.CylinderGeometry(0.032, 0.032, h, 6));
          const postF1 = new THREE.Mesh(gPost, mRed);
          postF1.position.set(facingDir * w * 0.5, h * 0.5, d * 0.5); postF1.castShadow = true;
          const postF2 = new THREE.Mesh(gPost, mRed);
          postF2.position.set(facingDir * w * 0.5, h * 0.5, -d * 0.5); postF2.castShadow = true;
          const crossbar = new THREE.Mesh(getGeo('goal_bar', () => new THREE.CylinderGeometry(0.032, 0.032, d, 6)), mRed);
          crossbar.rotation.x = Math.PI / 2;
          crossbar.position.set(facingDir * w * 0.5, h, 0); crossbar.castShadow = true;
          g.add(postF1, postF2, crossbar);
          g.position.set(x, 0, z);
          worldGroup.add(g);
          return g;
        }

        function create3DKite(colorHex) {
          const g = new THREE.Group();
          const kiteShapeGeo = getGeo('kite_diamond', () => {
            const shape = new THREE.Shape();
            shape.moveTo(0, 0.36); shape.lineTo(0.21, 0.05); shape.lineTo(0, -0.30); shape.lineTo(-0.21, 0.05); shape.closePath();
            return new THREE.ShapeGeometry(shape);
          });
          const kiteMesh = new THREE.Mesh(kiteShapeGeo, getMat(colorHex, { roughness: 0.5, doubleSide: true }));
          const spar = new THREE.Mesh(getGeo('kite_spar', () => new THREE.BoxGeometry(0.40, 0.022, 0.022)), getMat(0xf8fafc));
          spar.position.y = 0.08;
          g.add(kiteMesh, spar);
          const tail = [];
          const gTail = getGeo('kite_tail', () => new THREE.BoxGeometry(0.055, 0.14, 0.02));
          for (let k = 0; k < 4; k++) {
            const seg = new THREE.Mesh(gTail, getMat(k % 2 === 0 ? colorHex : 0xf8fafc));
            seg.position.set(0, -0.52 - k * 0.14, 0);
            g.add(seg); tail.push(seg);
          }
          // 6-vertex curved catenary kite string (disposed cleanly on clearWorld3D)
          const pts = [];
          for (let k = 0; k < 6; k++) pts.push(new THREE.Vector3());
          const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
          lineGeo.userData._dynamic = true;
          const lineMat = new THREE.LineBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.84 });
          lineMat.userData._dynamic = true;
          const line = new THREE.Line(lineGeo, lineMat);
          worldGroup.add(g, line);
          return { group: g, tail, line, kx: 0, ky: 3.1, kz: 0, initialized: false };
        }

        function create3DPenguin(scale = 0.52) {
          const g = new THREE.Group();
          const b = new THREE.Group(); g.add(b);
          const body = new THREE.Mesh(getGeo('peng_body', () => new THREE.CylinderGeometry(0.14, 0.18, 0.44, 8)), getMat(0x0f172a));
          body.position.y = 0.25; body.castShadow = true;
          const belly = new THREE.Mesh(getGeo('peng_belly', () => new THREE.SphereGeometry(0.145, 8, 8)), getMat(0xf8fafc));
          belly.position.set(0, 0.24, 0.06);
          const head = new THREE.Mesh(getGeo('peng_head', () => new THREE.SphereGeometry(0.14, 8, 8)), getMat(0x0f172a));
          head.position.y = 0.52; head.castShadow = true;
          const beak = new THREE.Mesh(getGeo('peng_beak', () => new THREE.ConeGeometry(0.05, 0.14, 5)), getMat(0xf59e0b));
          beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.51, 0.16);
          b.add(body, belly, head, beak);
          g.add(createSoftShadowDisc(0.26, 0.26, 0.36));
          g.scale.set(scale, scale, scale);
          worldGroup.add(g);
          return { root: g, body: b };
        }

        function create3DPolarBear(scale = 0.54) {
          const g = new THREE.Group();
          const mWhite = getMat(0xf8fafc, { roughness: 0.85 });
          const torso = new THREE.Mesh(getGeo('bear_torso', () => new THREE.BoxGeometry(0.42, 0.36, 0.72)), mWhite);
          torso.position.y = 0.34; torso.castShadow = true;
          const head = new THREE.Mesh(getGeo('bear_head', () => new THREE.BoxGeometry(0.28, 0.24, 0.32)), mWhite);
          head.position.set(0, 0.44, 0.44); head.castShadow = true;
          const nose = new THREE.Mesh(getGeo('bear_nose', () => new THREE.BoxGeometry(0.08, 0.07, 0.06)), getMat(0x0f172a));
          nose.position.set(0, 0.42, 0.61);
          const gBLeg = getGeo('bear_leg', () => new THREE.BoxGeometry(0.11, 0.24, 0.11));
          const legs = [];
          [[-0.14, 0.22], [0.14, 0.22], [-0.14, -0.22], [0.14, -0.22]].forEach(([lx, lz]) => {
            const lg = new THREE.Mesh(gBLeg, mWhite);
            lg.position.set(lx, 0.12, lz); lg.castShadow = true;
            g.add(lg); legs.push(lg);
          });
          g.add(torso, head, nose);
          g.add(createSoftShadowDisc(0.36, 0.52, 0.38));
          g.scale.set(scale, scale, scale);
          worldGroup.add(g);
          return { root: g, legs };
        }

        // Helper: sample a safe interior waypoint well inside the frustum ice plane
        function pickSafeWaypoint(a, margin) {
          const zLo = bounds3D.zBack + 0.55;
          const zHi = bounds3D.zFront - 0.55;
          a.tz = rand(zLo, zHi);
          const tmx = Math.max(0.6, maxXForZ(a.tz, margin + 0.52));
          // Cross-rink bias produces long sweeping AI Studio arcs instead of tight loops
          const sideBias = a.x > 0 ? rand(-tmx * 0.92, tmx * 0.15) : rand(-tmx * 0.15, tmx * 0.92);
          a.tx = clamp(sideBias, -tmx, tmx);
        }

        // Autonomous critically-damped 3D ice agent (ZERO heading-velocity feedback jitter, ZERO wall pinning!)
        function create3DAgent(pal, opts = {}) {
          const margin = opts.margin || 0.65;
          const z = rand(bounds3D.zBack + 0.6, bounds3D.zFront - 0.6);
          const edgeX = outerEdgeX(z, 0.08);
          // Spawn strictly at/just outside the true left/right canvas edge facing inward!
          const fromLeft = opts.team ? (opts.team === 'red') : (Math.random() < 0.5);
          const x = fromLeft ? -edgeX : edgeX;
          const ang = fromLeft ? rand(1.30, 1.84) : rand(-1.84, -1.30);
          const baseSpd = opts.speed || rand(1.25, 1.85); // calm, natural world units per second
          const fig = opts.customMesh || create3DFigurine(pal, opts);
          fig.root.position.set(x, 0, z);
          fig.root.rotation.y = ang;
          const agent = {
            fig, x, z,
            vx: Math.sin(ang) * Math.max(baseSpd, 1.9),
            vz: Math.cos(ang) * Math.max(baseSpd, 1.9),
            curSpeed: Math.max(baseSpd, 1.9),
            speedVel: 0,
            heading: ang,
            angVel: 0,
            visRot: ang,
            visRotVel: 0,
            bank: 0,
            bankVel: 0,
            tx: 0, tz: 0,
            speed: baseSpd,
            step: rand(0, 10),
            glideClock: rand(0, 6),
            pause: 0,
            jumpH: 0, jumpV: 0,
            sprayCD: 0,
            retargetTimer: rand(1.1, 2.2),
            seed: rand(0, 10),
            team: opts.team || null,
            role: opts.role || 'free',
            entering: true
          };
          pickSafeWaypoint(agent, margin);
          return agent;
        }

        function step3DAgent(a, margin = 0.65, allowJump = false, dt = 0.016, customSteer = false, departing = false) {
          const prevX = a.x, prevZ = a.z;
          a.glideClock += dt;
          if (a.sprayCD > 0) a.sprayCD -= dt;

          // Natural push-then-glide rhythm (2–3 rhythmic strokes, then graceful coasting glide)
          const glideWave = Math.sin(a.glideClock * 1.15 + a.seed);
          const glideFactor = glideWave > 0.12 ? Math.min(1, (glideWave - 0.12) * 1.38) : 0;

          if (a.pause > 0) {
            a.pause -= dt;
            a.curSpeed = smoothDamp(a.curSpeed, 0, a, 'speedVel', 0.35, 8, dt);
            a.bank = smoothDamp(a.bank, 0, a, 'bankVel', 0.22, 4, dt);
          } else {
            if (departing) {
              const exitEdge = outerEdgeX(a.z, 0.25);
              a.tx = a.x >= 0 ? exitEdge : -exitEdge;
              a.tz = clamp(a.z, bounds3D.zBack + 0.6, bounds3D.zFront - 0.6);
              a.pause = 0;
            }
            const dx = a.tx - a.x, dz = a.tz - a.z;
            const dist = Math.hypot(dx, dz);
            if (!departing && !customSteer && dist < 0.92) {
              pickSafeWaypoint(a, margin);
              if (Math.random() < 0.12) a.pause = rand(0.45, 1.0);
            }

            // 1) Desired steering vector from waypoint
            let steerX = dist > 0.05 ? dx / dist : Math.sin(a.heading);
            let steerZ = dist > 0.05 ? dz / dist : Math.cos(a.heading);

            // 2) Soft separation blended into steering direction (NEVER slapped onto vx/vz as jitter!)
            for (let j = 0; j < agents.length; j++) {
              const other = agents[j];
              if (!other || other === a || typeof other.x !== 'number') continue;
              const ox = a.x - other.x, oz = a.z - other.z;
              const od = Math.hypot(ox, oz);
              if (od > 0.02 && od < 1.05) {
                const w = ((1.05 - od) / 1.05) * 1.45;
                steerX += (ox / od) * w;
                steerZ += (oz / od) * w;
              }
            }

            // 3) Smooth tangential + inward rink-turn steering field near edges (ZERO wall-pinning!)
            const curMx = Math.max(0.7, maxXForZ(a.z, margin));
            const edgeBand = 0.95;
            if (!a.entering && !departing) {
              if (a.x > curMx - edgeBand) {
                const t = clamp((a.x - (curMx - edgeBand)) / edgeBand, 0, 1);
                steerX -= t * 2.4;
                steerZ += (a.z >= 0 ? -0.65 : 0.65) * t;
              } else if (a.x < -curMx + edgeBand) {
                const t = clamp(((-curMx + edgeBand) - a.x) / edgeBand, 0, 1);
                steerX += t * 2.4;
                steerZ += (a.z >= 0 ? -0.65 : 0.65) * t;
              }
            }
            if (a.z < bounds3D.zBack + 0.85) {
              const t = clamp(((bounds3D.zBack + 0.85) - a.z) / 0.85, 0, 1);
              steerZ += t * 2.4;
            } else if (a.z > bounds3D.zFront - 0.78) {
              const t = clamp((a.z - (bounds3D.zFront - 0.78)) / 0.78, 0, 1);
              steerZ -= t * 2.4;
            }

            // 4) Critically damped heading integration (decoupled from velocity!)
            const desiredAngle = Math.atan2(steerX, steerZ);
            a.heading = smoothDampAngle(a.heading, desiredAngle, a, 'angVel', 0.34, 3.4, dt);

            const targetSpd = a.entering ? Math.max(a.speed, 1.9) : a.speed * (1 - glideFactor * 0.18);
            a.curSpeed = smoothDamp(a.curSpeed, targetSpd, a, 'speedVel', 0.38, 10, dt);

            // 5) Smoothly damped carve banking from angular velocity (ZERO micro-wobble!)
            const speedRatio = clamp(a.curSpeed / Math.max(0.5, a.speed), 0, 1.2);
            const targetBank = clamp(-a.angVel * 0.115 * speedRatio, -0.32, 0.32);
            a.bank = smoothDamp(a.bank, targetBank, a, 'bankVel', 0.18, 4.5, dt);

            // 6) Emit crisp 3D ice-shaving spray on hard carved turns!
            if (Math.abs(a.angVel) > 1.35 && a.curSpeed > 1.65 && a.jumpH < 0.05 && a.sprayCD <= 0) {
              const perpX = Math.cos(a.heading) * (a.angVel > 0 ? 1 : -1);
              const perpZ = -Math.sin(a.heading) * (a.angVel > 0 ? 1 : -1);
              spawnIceSpray(a.x, 0.04, a.z, perpX * 1.15, perpZ * 1.15, 2);
              a.sprayCD = 0.14;
            }
          }

          // Smooth skate-edge velocity grip along heading
          const targetVx = Math.sin(a.heading) * a.curSpeed;
          const targetVz = Math.cos(a.heading) * a.curSpeed;
          const grip = 1 - Math.exp(-8.8 * dt);
          a.vx += (targetVx - a.vx) * grip;
          a.vz += (targetVz - a.vz) * grip;

          a.x += a.vx * dt;
          a.z += a.vz * dt;

          // Extreme failsafe soft clamp (bleeds outward component so edge pinning cannot happen)
          const zLo = bounds3D.zBack + 0.32, zHi = bounds3D.zFront - 0.28;
          if (a.z < zLo) { a.z = zLo; if (a.vz < 0) a.vz *= -0.15; }
          if (a.z > zHi) { a.z = zHi; if (a.vz > 0) a.vz *= -0.15; }
          const mx = maxXForZ(a.z, margin);
          if (a.entering && Math.abs(a.x) <= mx - 0.15) a.entering = false;
          if (!a.entering && !departing) {
            if (a.x > mx) { a.x = mx; if (a.vx > 0) a.vx *= -0.15; }
            if (a.x < -mx) { a.x = -mx; if (a.vx < 0) a.vx *= -0.15; }
          }

          const spd = Math.hypot(a.vx, a.vz);
          a.step += spd * dt * (5.2 * (1 - glideFactor * 0.58));

          // True 3D perspective jump out of the ice plane toward the camera!
          if (allowJump && a.jumpH === 0 && spd > 1.55 && Math.random() < 0.26 * dt) {
            a.jumpV = rand(5.2, 6.8);
            spawnIceSpray(a.x, 0.04, a.z, -a.vx * 0.35, -a.vz * 0.35, 3);
          }
          if (a.jumpH > 0 || a.jumpV > 0) {
            a.jumpH += a.jumpV * dt;
            a.jumpV -= 19.5 * dt;
            if (a.jumpH <= 0) {
              a.jumpH = 0; a.jumpV = 0;
              spawnIceSpray(a.x, 0.04, a.z, a.vx * 0.25, a.vz * 0.25, 3);
            }
          }

          a.fig.root.position.set(a.x, 0, a.z);
          // Deadzone lock: never twitch visual yaw when nearly stationary
          if (spd > 0.14) {
            a.visRot = smoothDampAngle(a.visRot, a.heading, a, 'visRotVel', 0.14, 7.0, dt);
          }
          a.fig.root.rotation.y = a.visRot;

          if (a.fig.animate) {
            const planted = spd < 0.18 && a.jumpH === 0;
            a.fig.animate(a.step, a.jumpH, false, a.jumpH > 0.24, a.bank, glideFactor, planted, runClock * 3.8 + a.seed);
          }
          return { prevX, prevZ, spd, carving: Math.abs(a.angVel) > 1.15 };
        }

        function addIceMark3D(x1, z1, x2, z2, kind = 'skate', carving = false) {
          const p1 = project3DToIce(x1, 0, z1);
          const p2 = project3DToIce(x2, 0, z2);
          const segLen = Math.hypot(p2.sx - p1.sx, p2.sy - p1.sy);
          if (kind !== 'paw' && segLen < 0.35) return;
          const depthT = clamp((z2 - bounds3D.zBack) / Math.max(0.1, bounds3D.zFront - bounds3D.zBack), 0, 1);
          const bladeSep = 1.15 + depthT * 1.15;
          let nx = 0, ny = 1;
          if (segLen > 0.01) {
            nx = -(p2.sy - p1.sy) / segLen;
            ny = (p2.sx - p1.sx) / segLen;
          }
          persistentMarks.push({
            x1: p1.sx, y1: p1.sy, x2: p2.sx, y2: p2.sy,
            nx: nx * bladeSep, ny: ny * bladeSep,
            kind, carving, life: 1.0
          });
          if (persistentMarks.length > 480) persistentMarks.shift();
        }

        // Scene state holders for 3D storyboard activities
        let sceneState = {};

        function renderActivity(act, t, alpha, isDark, dt) {
          if (!threeReady && typeof THREE !== 'undefined') {
            threeReady = initThreeEngine();
            if (threeReady) resizeAll();
          }
          if (!threeReady || !renderer3D || !scene3D || !camera3D) return;

          if (shadowPlane) shadowPlane.material.opacity = (isDark ? 0.46 : 0.24) * alpha;
          for (let i = 0; i < _activeShadowDiscs.length; i++) {
            const sd = _activeShadowDiscs[i];
            if (sd && sd.material) {
              sd.material.color.setHex(isDark ? 0x020617 : 0x1e3a5f);
            }
          }
          charCanvas.style.opacity = isFrosted ? String(Math.min(1, alpha)) : '0';

          // Draw perspective-scaled carved 2D ice marks projected from 3D skate positions onto fCtx!
          fCtx.save();
          const markDecay = 0.055 * dt;
          for (let i = persistentMarks.length - 1; i >= 0; i--) {
            const m = persistentMarks[i];
            m.life -= markDecay;
            if (m.life <= 0) { persistentMarks.splice(i, 1); continue; }
            if (m.kind === 'paw') {
              fCtx.fillStyle = isDark ? `rgba(226,238,248,${(m.life * 0.28 * alpha).toFixed(3)})` : `rgba(71,85,105,${(m.life * 0.24 * alpha).toFixed(3)})`;
              fCtx.fillRect(Math.round(m.x1), Math.round(m.y1), 2, 2);
            } else if (m.kind === 'polish') {
              fCtx.strokeStyle = isDark ? `rgba(186,230,253,${(m.life * 0.13 * alpha).toFixed(3)})` : `rgba(255,255,255,${(m.life * 0.35 * alpha).toFixed(3)})`;
              fCtx.lineWidth = 12;
              fCtx.beginPath(); fCtx.moveTo(m.x1, m.y1); fCtx.lineTo(m.x2, m.y2); fCtx.stroke();
            } else {
              const boost = m.carving ? 1.35 : 1.0;
              fCtx.strokeStyle = isDark
                ? `rgba(226,242,255,${(Math.min(0.65, m.life * 0.36 * boost) * alpha).toFixed(3)})`
                : `rgba(71,85,105,${(Math.min(0.55, m.life * 0.28 * boost) * alpha).toFixed(3)})`;
              fCtx.lineWidth = m.carving ? 0.95 : 0.65;
              fCtx.beginPath();
              fCtx.moveTo(m.x1 - m.nx * 0.5, m.y1 - m.ny * 0.5);
              fCtx.lineTo(m.x2 - m.nx * 0.5, m.y2 - m.ny * 0.5);
              fCtx.moveTo(m.x1 + m.nx * 0.5, m.y1 + m.ny * 0.5);
              fCtx.lineTo(m.x2 + m.nx * 0.5, m.y2 + m.ny * 0.5);
              fCtx.stroke();
            }
          }
          // Expanding 2D water ripple rings (for leaping fish)
          for (let i = iceRipples.length - 1; i >= 0; i--) {
            const rp = iceRipples[i];
            rp.life -= dt * 1.1;
            if (rp.life <= 0) { iceRipples.splice(i, 1); continue; }
            const prog = 1 - rp.life;
            fCtx.strokeStyle = `rgba(186,230,253,${(rp.life * 0.55 * alpha).toFixed(3)})`;
            fCtx.lineWidth = 1.0;
            fCtx.beginPath();
            fCtx.ellipse(rp.sx, rp.sy, 6 + prog * 14, 2.5 + prog * 5.5, 0, 0, Math.PI * 2);
            fCtx.stroke();
          }
          fCtx.restore();

          const windGust = Math.sin(t * 0.95) * 0.48 + Math.sin(t * 2.25) * 0.22;
          const actDur = ACTIVITY_DURATIONS[act] || 20.0;
          const isDeparting = (t >= actDur - 1.8) || (actPhase === 'exiting');

          if (act === 'kite_flying') {
            if (agents.length === 0) {
              clearWorld3D();
              const kCols = [0xdc2626, 0xf59e0b, 0x0ea5e9];
              agents = [P3D_TEAL, P3D_CREAM, P3D_RED].map((pal, i) => {
                const a = create3DAgent(pal, { margin: 0.9, speed: rand(0.82, 1.18) });
                a.kite = create3DKite(kCols[i]);
                return a;
              });
            }
            const kiteUp = easeInOutCubic(Math.min(1, t / 2.6));
            const kiteDown = t > actDur - 2.8 ? (1 - easeInOutCubic(Math.min(1, (t - (actDur - 2.8)) / 2.4))) : 1;
            const kiteLift = kiteUp * kiteDown;
            agents.forEach(a => {
              const { prevX, prevZ, spd, carving } = step3DAgent(a, 0.9, false, dt, false, isDeparting);
              if (spd > 0.25) addIceMark3D(prevX, prevZ, a.x, a.z, 'skate', carving);
              const targetKx = clamp(a.x - 1.15 + windGust * 0.72 + Math.sin(t * 1.1 + a.seed) * 0.32, -bounds3D.xBackMax + 0.65, bounds3D.xBackMax - 0.65);
              const targetKy = 0.85 + kiteLift * (2.30 + Math.cos(t * 1.45 + a.seed) * 0.30 + windGust * 0.20);
              const targetKz = a.z - 0.55;
              if (!a.kite.initialized) {
                a.kite.kx = a.x; a.kite.ky = 0.85; a.kite.kz = a.z; a.kite.initialized = true;
              } else {
                const kLerp = 1 - Math.exp(-3.2 * dt);
                a.kite.kx += (targetKx - a.kite.kx) * kLerp;
                a.kite.ky += (targetKy - a.kite.ky) * kLerp;
                a.kite.kz += (targetKz - a.kite.kz) * kLerp;
              }
              a.kite.group.position.set(a.kite.kx, a.kite.ky, a.kite.kz);
              a.kite.group.rotation.z = Math.sin(t * 1.8 + a.seed) * 0.18 - 0.24 + windGust * 0.14;
              a.kite.group.rotation.y = Math.sin(t * 1.1 + a.seed) * 0.28;
              a.kite.tail.forEach((sg, k) => { sg.position.x = Math.sin(t * 4.6 + a.seed + k * 0.85) * (0.06 + k * 0.04) + windGust * 0.06; });
              const posAttr = a.kite.line.geometry.attributes.position;
              const x0 = a.x, y0 = 0.52, z0 = a.z;
              const x1 = a.kite.kx, y1 = a.kite.ky - 0.18, z1 = a.kite.kz;
              for (let s = 0; s < 6; s++) {
                const u = s / 5;
                const sag = Math.sin(u * Math.PI) * 0.22;
                const sway = Math.sin(u * Math.PI) * windGust * 0.12;
                posAttr.setXYZ(s, x0 + (x1 - x0) * u + sway, y0 + (y1 - y0) * u - sag, z0 + (z1 - z0) * u);
              }
              posAttr.needsUpdate = true;
            });
          } else if (act === 'skaters') {
            if (agents.length === 0) {
              clearWorld3D();
              agents = [P3D_CREAM, P3D_TEAL, P3D_RED, P3D_SLATE].map(pal =>
                create3DAgent(pal, { margin: 0.55, speed: rand(1.48, 2.08) })
              );
            }
            agents.forEach(a => {
              const { prevX, prevZ, spd, carving } = step3DAgent(a, 0.55, !isDeparting, dt, false, isDeparting);
              if (a.jumpH < 0.05 && spd > 0.25) addIceMark3D(prevX, prevZ, a.x, a.z, 'skate', carving);
            });
          } else if (act === 'hockey') {
            const gx = Math.max(2.6, bounds3D.xFrontMax - 0.85);
            if (agents.length === 0) {
              clearWorld3D();
              create3DGoalNet(-gx, 0, 1);
              create3DGoalNet(gx, 0, -1);
              const puckMesh = new THREE.Mesh(getGeo('hk_puck', () => new THREE.CylinderGeometry(0.09, 0.09, 0.04, 10)), getMat(0x0f172a));
              puckMesh.position.set(0, 0.025, 0); puckMesh.castShadow = true;
              worldGroup.add(puckMesh);
              // Goalies skate in from the outer corners into their creases during setup!
              const gEdge = outerEdgeX(0, 0.08);
              const gL = create3DFigurine(P3D_RED, { hockeyStick: true }); gL.root.position.set(-gEdge, 0, -0.8); gL.root.rotation.y = Math.PI / 2;
              const gR = create3DFigurine(P3D_TEAL, { hockeyStick: true }); gR.root.position.set(gEdge, 0, 0.8); gR.root.rotation.y = -Math.PI / 2;
              sceneState = {
                puck: { mesh: puckMesh, x: 0, z: 0, vx: rand(-2.4, 2.4), vz: rand(-1.3, 1.3), hitCD: 0 },
                gL, gR
              };
              agents = [
                create3DAgent(P3D_RED,  { margin: 1.15, speed: 1.95, hockeyStick: true, team: 'red',  role: 'chaser' }),
                create3DAgent(P3D_RED,  { margin: 1.15, speed: 1.72, hockeyStick: true, team: 'red',  role: 'wing' }),
                create3DAgent(P3D_TEAL, { margin: 1.15, speed: 1.95, hockeyStick: true, team: 'teal', role: 'chaser' }),
                create3DAgent(P3D_TEAL, { margin: 1.15, speed: 1.72, hockeyStick: true, team: 'teal', role: 'wing' })
              ];
            }
            const pk = sceneState.puck;
            const setupDone = t >= 2.2;
            if (setupDone) {
              if (pk.hitCD > 0) pk.hitCD -= dt;
              pk.x += pk.vx * dt; pk.z += pk.vz * dt;
              const puckDrag = Math.exp(-0.68 * dt);
              pk.vx *= puckDrag; pk.vz *= puckDrag;
              if (Math.abs(pk.x) > gx - 0.46) {
                pk.vx *= -0.88;
                pk.x = clamp(pk.x, -(gx - 0.46), gx - 0.46);
                spawnIceSpray(pk.x, 0.04, pk.z, -Math.sign(pk.x) * 1.1, rand(-0.6, 0.6), 2);
              }
              if (pk.z < bounds3D.zBack + 0.38 || pk.z > bounds3D.zFront - 0.38) {
                pk.vz *= -0.88;
                pk.z = clamp(pk.z, bounds3D.zBack + 0.38, bounds3D.zFront - 0.38);
              }
            }
            pk.mesh.position.set(pk.x, 0.025, pk.z);
            const gZ = clamp(pk.z, -0.52, 0.52);
            const gLerp = 1 - Math.exp(-4.0 * dt);
            sceneState.gL.root.position.x += ((-gx + 0.36) - sceneState.gL.root.position.x) * gLerp;
            sceneState.gL.root.position.z += (gZ - sceneState.gL.root.position.z) * gLerp;
            sceneState.gR.root.position.x += ((gx - 0.36) - sceneState.gR.root.position.x) * gLerp;
            sceneState.gR.root.position.z += (gZ - sceneState.gR.root.position.z) * gLerp;
            sceneState.gL.animate(t * 2.5, 0, false, false, 0, setupDone ? 0.85 : 0.25, setupDone, t * 3);
            sceneState.gR.animate(t * 2.5, 0, false, false, 0, setupDone ? 0.85 : 0.25, setupDone, t * 3 + 1);
            agents.forEach(a => {
              a.retargetTimer -= dt;
              if (a.retargetTimer <= 0) {
                if (a.role === 'chaser') {
                  a.tx = clamp(pk.x + pk.vx * 0.25, -(gx - 0.72), gx - 0.72);
                  a.tz = clamp(pk.z + pk.vz * 0.25, bounds3D.zBack + 0.45, bounds3D.zFront - 0.45);
                  a.retargetTimer = rand(0.95, 1.55);
                } else {
                  const laneOffset = a.team === 'red' ? 0.95 : -0.95;
                  a.tx = clamp(pk.x + laneOffset + rand(-0.8, 0.8), -(gx - 0.78), gx - 0.78);
                  a.tz = clamp(-pk.z * 0.55 + rand(-0.6, 0.6), bounds3D.zBack + 0.48, bounds3D.zFront - 0.48);
                  a.retargetTimer = rand(1.6, 2.4);
                }
              }
              if (isDeparting) {
                a.tx = a.team === 'red' ? -(gx - 0.5) : (gx - 0.5);
                a.tz = a.role === 'chaser' ? -0.6 : 0.6;
              }
              const { prevX, prevZ, spd, carving } = step3DAgent(a, 1.12, false, dt, true, isDeparting);
              if (spd > 0.25) addIceMark3D(prevX, prevZ, a.x, a.z, 'skate', carving);
              if (setupDone && pk.hitCD <= 0 && Math.hypot(a.x - pk.x, a.z - pk.z) < 0.56) {
                const aimX = a.team === 'red' ? gx - 0.35 : -gx + 0.35;
                const ang = Math.atan2(rand(-0.55, 0.55) - pk.z, aimX - pk.x);
                const pwr = rand(3.4, 5.0);
                pk.vx = Math.cos(ang) * pwr; pk.vz = Math.sin(ang) * pwr;
                pk.hitCD = 0.52;
                spawnIceSpray(pk.x, 0.04, pk.z, pk.vx * 0.25, pk.vz * 0.25, 3);
              }
            });
          } else if (act === 'snowman_build') {
            // FULL 5-PHASE 24s STORYBOARD: Calm walk-in from edges -> Roll growing snowballs -> Stack snowman -> Celebrate -> Calm walk-out!
            const cycle = Math.min(t, 24.0);
            if (agents.length === 0) {
              clearWorld3D();
              const k1 = create3DFigurine(P3D_TEAL, { backpack: true });
              const k2 = create3DFigurine(P3D_RED,  { backpack: true });
              const b1 = new THREE.Mesh(getGeo('sm_b1', () => new THREE.IcosahedronGeometry(0.33, 2)), getMat(0xf8fafc, { roughness: 0.9 })); b1.castShadow = true;
              const b2 = new THREE.Mesh(getGeo('sm_b2', () => new THREE.IcosahedronGeometry(0.24, 2)), getMat(0xffffff, { roughness: 0.88 })); b2.castShadow = true;
              const b3 = new THREE.Mesh(getGeo('sm_b3', () => new THREE.IcosahedronGeometry(0.175, 2)), getMat(0xffffff, { roughness: 0.85 })); b3.castShadow = true;
              const nose = new THREE.Mesh(getGeo('sm_nose', () => new THREE.ConeGeometry(0.038, 0.19, 6)), getMat(0xf97316)); nose.rotation.x = Math.PI / 2;
              const hatB = new THREE.Mesh(getGeo('sm_hatb', () => new THREE.CylinderGeometry(0.19, 0.19, 0.032, 12)), getMat(0x1e293b));
              const hatRib = new THREE.Mesh(getGeo('sm_hatr', () => new THREE.CylinderGeometry(0.132, 0.136, 0.05, 12)), getMat(0xdc2626));
              const hatT = new THREE.Mesh(getGeo('sm_hatt', () => new THREE.CylinderGeometry(0.125, 0.132, 0.22, 12)), getMat(0x1e293b));
              const scarf = new THREE.Mesh(getGeo('sm_scarf', () => new THREE.TorusGeometry(0.175, 0.048, 6, 12)), getMat(0xdc2626)); scarf.rotation.x = Math.PI / 2;
              const scarfTail = new THREE.Mesh(getGeo('sm_stail', () => new THREE.BoxGeometry(0.06, 0.22, 0.04)), getMat(0xdc2626));
              const mCoal = getMat(0x0f172a, { roughness: 0.5 });
              const gCoal = getGeo('sm_coal', () => new THREE.SphereGeometry(0.025, 6, 6));
              const details = new THREE.Group();
              [0.64, 0.74, 0.83].forEach(by => {
                const bt = new THREE.Mesh(gCoal, mCoal); bt.position.set(0, by, 0.225); details.add(bt);
              });
              const smEyeL = new THREE.Mesh(gCoal, mCoal); smEyeL.position.set(-0.06, 1.11, 0.155);
              const smEyeR = new THREE.Mesh(gCoal, mCoal); smEyeR.position.set(0.06, 1.11, 0.155);
              const gTwig = getGeo('sm_twig', () => new THREE.CylinderGeometry(0.016, 0.02, 0.44, 5));
              const mTwig = getMat(0x78350f, { roughness: 0.9 });
              const twigL = new THREE.Mesh(gTwig, mTwig); twigL.position.set(-0.34, 0.78, 0); twigL.rotation.z = 1.05; twigL.castShadow = true;
              const twigR = new THREE.Mesh(gTwig, mTwig); twigR.position.set(0.34, 0.78, 0); twigR.rotation.z = -1.05; twigR.castShadow = true;
              details.add(smEyeL, smEyeR, twigL, twigR);

              const smShadow = createSoftShadowDisc(0.46, 0.44, 0.44);
              const snowman = new THREE.Group();
              b1.position.y = 0.28; b2.position.y = 0.72; b3.position.y = 1.07;
              nose.position.set(0, 1.06, 0.23); scarf.position.y = 0.90; scarfTail.position.set(0.14, 0.78, 0.14);
              hatB.position.y = 1.23; hatRib.position.y = 1.27; hatT.position.y = 1.35;
              snowman.add(smShadow, b1, b2, b3, nose, scarf, scarfTail, hatB, hatRib, hatT, details);

              const rollL = create3DSnowball(0.22);
              const rollR = create3DSnowball(0.22);
              worldGroup.add(snowman);
              agents = [k1, k2];
              sceneState = { k1, k2, snowman, smShadow, b1, b2, b3, nose, scarf, scarfTail, hatB, hatRib, hatT, details, rollL, rollR, r1: Math.PI / 2, r1v: 0, r2: -Math.PI / 2, r2v: 0 };
            }
            const st = sceneState;
            const { k1, k2, smShadow, b1, b2, b3, nose, scarf, scarfTail, hatB, hatRib, hatT, details, rollL, rollR } = st;
            const edgeX = outerEdgeX(0.2);
            let targetR1 = Math.PI / 2, targetR2 = -Math.PI / 2;
            if (cycle < 4.2) {
              const p = easeOutCubic(cycle / 4.2);
              k1.root.position.set(-edgeX + (edgeX - 2.15) * p, 0, 0.2);
              k2.root.position.set(edgeX - (edgeX - 2.15) * p, 0, 0.2);
              k1.animate(t * 5.2, 0, false, false, 0, 0.2, false, t * 3.0);
              k2.animate(t * 5.2 + 1, 0, false, false, 0, 0.2, false, t * 3.0 + 1);
              [smShadow, b1, b2, b3, nose, scarf, scarfTail, hatB, hatRib, hatT, details].forEach(m => m.visible = false);
              rollL.group.visible = rollR.group.visible = false;
            } else if (cycle < 10.5) {
              const p = easeInOutCubic((cycle - 4.2) / 6.3);
              const x1 = -2.15 + 1.35 * p, x2 = 2.15 - 1.35 * p;
              k1.root.position.set(x1, 0, 0.2);
              k2.root.position.set(x2, 0, 0.2);
              k1.animate(t * 5.6, 0, false, false, 0, 0.15, false, t * 3.0);
              k2.animate(t * 5.6 + 1, 0, false, false, 0, 0.15, false, t * 3.0 + 1);
              addIceMark3D(x1 + 0.35, 0.2, x1 + 0.42, 0.2, 'skate');
              addIceMark3D(x2 - 0.35, 0.2, x2 - 0.42, 0.2, 'skate');
              const sc = 0.42 + p * 0.78;
              rollL.group.visible = rollR.group.visible = true;
              rollL.group.position.set(x1 + 0.42, 0, 0.2);
              rollL.ball.scale.setScalar(sc); rollL.ball.position.y = 0.22 * sc; rollL.ball.rotation.z = -p * Math.PI * 4.5;
              rollL.shadow.scale.set(0.28 * sc, 0.27 * sc, 1);
              rollR.group.position.set(x2 - 0.42, 0, 0.2);
              rollR.ball.scale.setScalar(sc); rollR.ball.position.y = 0.22 * sc; rollR.ball.rotation.z = p * Math.PI * 4.5;
              rollR.shadow.scale.set(0.28 * sc, 0.27 * sc, 1);
              [smShadow, b1, b2, b3, nose, scarf, scarfTail, hatB, hatRib, hatT, details].forEach(m => m.visible = false);
            } else if (cycle < 17.0) {
              const p = (cycle - 10.5) / 6.5;
              rollL.group.visible = rollR.group.visible = false;
              smShadow.visible = true;
              b1.visible = true; b2.visible = p > 0.25; b3.visible = p > 0.55;
              nose.visible = scarf.visible = scarfTail.visible = hatB.visible = hatRib.visible = hatT.visible = details.visible = p > 0.76;
              const x1 = -0.80 - easeInOutCubic(Math.min(1, p * 3)) * 0.16;
              k1.root.position.set(x1, 0, 0.2);
              k2.root.position.set(-x1, 0, 0.2);
              k1.animate(t * 4.8, 0, false, true, 0, 1, true, t * 2.8);
              k2.animate(t * 4.8 + 1, 0, false, true, 0, 1, true, t * 2.8 + 1);
            } else if (cycle < 20.8) {
              rollL.group.visible = rollR.group.visible = false;
              [smShadow, b1, b2, b3, nose, scarf, scarfTail, hatB, hatRib, hatT, details].forEach(m => m.visible = true);
              targetR1 = 0.45; targetR2 = -0.45;
              const j1 = Math.abs(Math.sin(t * 5.2)) * 0.65;
              const j2 = Math.abs(Math.sin(t * 5.2 + 1.4)) * 0.65;
              k1.root.position.set(-1.02, 0, 0.2);
              k2.root.position.set(1.02, 0, 0.2);
              k1.animate(t * 5.5, j1, false, true, 0, 0.8, true, t * 3.2);
              k2.animate(t * 5.5, j2, false, true, 0, 0.8, true, t * 3.2 + 1);
            } else {
              const p = easeInOutCubic((cycle - 20.8) / 3.2);
              targetR1 = -Math.PI / 2; targetR2 = Math.PI / 2;
              k1.root.position.set(-1.02 - (edgeX - 1.02) * p, 0, 0.2);
              k2.root.position.set(1.02 + (edgeX - 1.02) * p, 0, 0.2);
              k1.animate(t * 5.2, 0, false, false, 0, 0.2, false, t * 3.0);
              k2.animate(t * 5.2 + 1, 0, false, false, 0, 0.2, false, t * 3.0 + 1);

              // Natural staggered top-down snow melt: head softens & sinks first, torso slumps, twigs droop, hat tilts & slides as one unit
              const mTop  = easeInOutCubic(clamp(p / 0.62, 0, 1));
              const mMid  = easeInOutCubic(clamp((p - 0.16) / 0.68, 0, 1));
              const mBase = easeInOutCubic(clamp((p - 0.30) / 0.70, 0, 1));

              // Base sphere widens into a low slushy mound then subsides
              const b1Sy = Math.max(0.06, 1 - mBase * 0.94);
              const b1Sx = 1 + Math.sin(mBase * Math.PI * 0.72) * 0.42;
              b1.scale.set(b1Sx, b1Sy, b1Sx);
              b1.position.y = Math.max(0.02, 0.28 * (1 - mBase * 0.90));
              b1.visible = mBase < 0.985;

              // Middle torso softens and sinks down into the widening base
              const b2Sy = Math.max(0.05, 1 - mMid * 0.95);
              const b2Sx = 1 + Math.sin(mMid * Math.PI * 0.68) * 0.32;
              b2.scale.set(b2Sx, b2Sy, b2Sx);
              b2.position.y = Math.max(0.03, 0.72 - mMid * 0.56 - mBase * 0.13);
              b2.visible = mMid < 0.94;

              // Head melts first, shrinking & settling into torso
              const b3Sy = Math.max(0.04, 1 - mTop * 0.96);
              const b3Sx = 1 + Math.sin(mTop * Math.PI * 0.62) * 0.18 - mTop * 0.32;
              b3.scale.set(Math.max(0.15, b3Sx), b3Sy, Math.max(0.15, b3Sx));
              b3.position.y = Math.max(0.04, 1.07 - mTop * 0.68 - mMid * 0.34);
              b3.visible = mTop < 0.88;

              // Scarf settles gently downward as neck melts away
              const scarfY = Math.max(0.03, 0.90 - mTop * 0.44 - mMid * 0.42);
              scarf.position.y = scarfY;
              scarf.scale.set(1 + mMid * 0.22, 1 + mMid * 0.22, Math.max(0.25, 1 - mBase * 0.72));
              scarfTail.position.set(0.14 + mMid * 0.08, Math.max(0.03, scarfY - 0.10 * (1 - mMid * 0.65)), 0.14);
              scarfTail.rotation.z = mMid * 0.48;
              scarf.visible = scarfTail.visible = mBase < 0.94;

              // Carrot nose tips downward and slides off the shrinking head
              nose.position.set(mTop * 0.06, Math.max(0.03, b3.position.y - 0.02 - mTop * 0.12), 0.23 - mTop * 0.05);
              nose.rotation.x = Math.PI / 2 + mTop * 0.95;
              nose.rotation.z = mTop * 0.42;
              nose.visible = mBase < 0.92;

              // Assembled top hat tilts & slides off the crown as a single rigid piece
              const hatDrop = mTop * 0.72 + mMid * 0.44;
              const hatTilt = mTop * 0.46 + mMid * 0.18;
              const hatOffX = mTop * 0.18 + mMid * 0.08;
              const hatBaseY = Math.max(0.03, 1.23 - hatDrop);
              const sinH = Math.sin(hatTilt), cosH = Math.cos(hatTilt);
              hatB.position.set(hatOffX, hatBaseY, 0);
              hatRib.position.set(hatOffX + sinH * 0.04, hatBaseY + cosH * 0.04, 0);
              hatT.position.set(hatOffX + sinH * 0.12, hatBaseY + cosH * 0.12, 0);
              hatB.rotation.z = hatRib.rotation.z = hatT.rotation.z = -hatTilt;
              hatB.visible = hatRib.visible = hatT.visible = mBase < 0.93;

              // Coal buttons, eyes, and drooping twig arms
              const btnYs = [0.64, 0.74, 0.83];
              for (let bi = 0; bi < 3; bi++) {
                const bt = details.children[bi];
                if (bt) {
                  bt.position.y = Math.max(0.025, btnYs[bi] - mMid * (0.48 + bi * 0.08) - mBase * 0.14);
                  bt.position.z = 0.225 + mMid * 0.05;
                  bt.visible = mBase < 0.93;
                }
              }
              const eyeL = details.children[3], eyeR = details.children[4];
              if (eyeL && eyeR) {
                const eyeY = Math.max(0.03, b3.position.y + 0.04 * (1 - mTop));
                eyeL.position.set(-0.06 - mTop * 0.04, eyeY, 0.155);
                eyeR.position.set(0.06 + mTop * 0.04, eyeY, 0.155);
                eyeL.visible = eyeR.visible = mTop < 0.86;
              }
              const twigL = details.children[5], twigR = details.children[6];
              if (twigL && twigR) {
                const twigY = Math.max(0.04, 0.78 - mMid * 0.56 - mBase * 0.18);
                twigL.position.set(-0.34 - mMid * 0.08, twigY, 0);
                twigR.position.set(0.34 + mMid * 0.08, twigY, 0);
                twigL.rotation.z = 1.05 + mMid * 0.72;
                twigR.rotation.z = -1.05 - mMid * 0.72;
                twigL.visible = twigR.visible = mBase < 0.95;
              }

              // Soft contact shadow widens gently as mound spreads, then fades
              const shSc = 1 + mBase * 0.34;
              smShadow.scale.set(shSc, shSc, 1);
              smShadow.visible = mBase < 0.98;

              // Feathered dark-icy wet-glaze sheen blending naturally back into the frost
              const pp = project3DToIce(0, 0, 0.02);
              const glazeA = Math.sin(clamp(p * 1.08, 0, 1) * Math.PI) * (isDark ? 0.32 : 0.26) * alpha;
              if (glazeA > 0.008) {
                const rx = 12 + mBase * 18;
                const ry = 4.5 + mBase * 6.8;
                fCtx.save();
                fCtx.translate(pp.sx, pp.sy + 1.5);
                fCtx.scale(1, ry / rx);
                const gGrad = fCtx.createRadialGradient(0, 0, rx * 0.12, 0, 0, rx);
                if (isDark) {
                  gGrad.addColorStop(0, `rgba(12, 24, 38, ${(glazeA * 1.15).toFixed(3)})`);
                  gGrad.addColorStop(0.55, `rgba(30, 58, 86, ${(glazeA * 0.65).toFixed(3)})`);
                  gGrad.addColorStop(1, 'rgba(30, 58, 86, 0)');
                } else {
                  gGrad.addColorStop(0, `rgba(71, 108, 138, ${(glazeA * 0.92).toFixed(3)})`);
                  gGrad.addColorStop(0.55, `rgba(148, 184, 210, ${(glazeA * 0.48).toFixed(3)})`);
                  gGrad.addColorStop(1, 'rgba(186, 214, 232, 0)');
                }
                fCtx.fillStyle = gGrad;
                fCtx.beginPath();
                fCtx.arc(0, 0, rx, 0, Math.PI * 2);
                fCtx.fill();
                fCtx.restore();
              }
            }
            st.r1 = smoothDampAngle(st.r1, targetR1, st, 'r1v', 0.24, 5.5, dt);
            st.r2 = smoothDampAngle(st.r2, targetR2, st, 'r2v', 0.24, 5.5, dt);
            k1.root.rotation.y = st.r1;
            k2.root.rotation.y = st.r2;
          } else if (act === 'ice_fishing') {
            // FULL 6-PHASE 27s STORYBOARD: Calm walk-in -> Pitch tent -> Chop hole -> Catch 2 trout -> Pack tent -> Calm walk-out!
            const cycle = Math.min(t, 27.0);
            const campX = -1.65, holeX = 1.1, fz = 0.25;
            if (agents.length === 0) {
              clearWorld3D();
              const angler = create3DFigurine(P3D_TEAL, { backpack: true, pickaxe: true });
              const tent = create3DTent();
              tent.position.set(campX, 0, fz - 0.14);
              const bucket = create3DBucket(holeX - 1.15, fz);
              const fish = create3DFish();
              const fishShadow = createSoftShadowDisc(0.20, 0.14, 0.34);
              worldGroup.add(fishShadow);
              const rodGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
              rodGeo.userData._dynamic = true;
              const rodMat = new THREE.LineBasicMaterial({ color: 0xe2e8f0 });
              rodMat.userData._dynamic = true;
              const rodLine = new THREE.Line(rodGeo, rodMat);
              worldGroup.add(rodLine);
              agents = [angler];
              sceneState = { angler, tent, bucket, fish, fishShadow, rodLine, rot: Math.PI / 2, rotV: 0, ax: -outerEdgeX(fz), chopCD: 0, splashFlag: false };
            }
            const st = sceneState;
            const { angler, tent, bucket, fish, fishShadow, rodLine } = st;
            const edgeX = outerEdgeX(fz);

            function drawHole2D(openP, refreezeP = 0, animT = 0) {
              const oP = clamp(openP, 0, 1);
              const rP = clamp(refreezeP, 0, 1);
              if (oP <= 0.04 || (rP >= 0.995 && alpha <= 0.01)) return;
              const hp = project3DToIce(holeX, 0, fz);
              const rxBase = 12.4 * oP;
              const ryBase = 5.1 * oP;
              const N = 22;

              function buildJaggedPath(ctx, scale, yOff, jitterAmp) {
                ctx.beginPath();
                for (let i = 0; i < N; i++) {
                  const ang = (i / N) * Math.PI * 2;
                  const j = 1 + (hash2(i * 7.31, 19.7) - 0.5) * jitterAmp + Math.sin(ang * 3 + 0.9) * 0.07;
                  const px = hp.sx + Math.cos(ang) * rxBase * scale * j;
                  const py = hp.sy + yOff + Math.sin(ang) * ryBase * scale * j;
                  if (i === 0) ctx.moveTo(px, py);
                  else ctx.lineTo(px, py);
                }
                ctx.closePath();
              }

              const waterOpen = Math.max(0, 1 - easeInOutCubic(clamp(rP / 0.84, 0, 1)));
              const scarFade = rP > 0.72 ? (1 - easeInOutCubic(clamp((rP - 0.72) / 0.28, 0, 1))) : 1;
              if (scarFade <= 0.008) return;

              fCtx.save();
              fCtx.globalAlpha = alpha * scarFade;

              // 1. Subtle chipped outer snow/ice bevel rim
              buildJaggedPath(fCtx, 1.16, 0.4, 0.22);
              fCtx.fillStyle = isDark ? 'rgba(148, 197, 224, 0.16)' : 'rgba(255, 255, 255, 0.46)';
              fCtx.fill();

              // 2. Clipped hole interior: deep cold water + translucent cyan ice wall + surface shimmer
              fCtx.save();
              buildJaggedPath(fCtx, 1.0, 0, 0.20);
              fCtx.clip();

              // Base frozen/slushy floor beneath water
              fCtx.fillStyle = isDark ? 'rgba(26, 48, 68, 0.86)' : 'rgba(176, 212, 234, 0.88)';
              fCtx.fillRect(hp.sx - rxBase * 1.4, hp.sy - ryBase * 1.6, rxBase * 2.8, ryBase * 3.2);

              // Open dark water pool (shrinks organically inward during refreeze)
              if (waterOpen > 0.03) {
                const wScale = 0.14 + 0.86 * waterOpen;
                const wGrad = fCtx.createRadialGradient(hp.sx - 1.5, hp.sy - 0.6, 1, hp.sx, hp.sy + 0.6, rxBase * wScale * 1.15);
                wGrad.addColorStop(0, 'rgba(2, 8, 23, 0.96)');
                wGrad.addColorStop(0.62, 'rgba(8, 28, 52, 0.93)');
                wGrad.addColorStop(1, 'rgba(18, 62, 96, 0.82)');
                buildJaggedPath(fCtx, wScale, 0.55 * (1 - waterOpen * 0.5), 0.24 + rP * 0.18);
                fCtx.fillStyle = wGrad;
                fCtx.fill();

                // Gentle cold water shimmer line
                const shimX = hp.sx + Math.sin(animT * 1.9) * rxBase * 0.22 * waterOpen;
                fCtx.strokeStyle = `rgba(186, 230, 253, ${(0.24 * waterOpen).toFixed(3)})`;
                fCtx.lineWidth = 0.85;
                fCtx.beginPath();
                fCtx.ellipse(shimX, hp.sy - 0.4, rxBase * 0.36 * waterOpen, ryBase * 0.22 * waterOpen, 0, 0.2, Math.PI * 0.85);
                fCtx.stroke();
              }

              // Visible cut-ice thickness inner wall along the upper back edge
              fCtx.fillStyle = isDark ? 'rgba(125, 195, 232, 0.46)' : 'rgba(218, 240, 252, 0.78)';
              fCtx.beginPath();
              for (let i = 0; i < N; i++) {
                const ang = (i / N) * Math.PI * 2;
                const j = 1 + (hash2(i * 7.31, 19.7) - 0.5) * 0.20 + Math.sin(ang * 3 + 0.9) * 0.07;
                const px = hp.sx + Math.cos(ang) * rxBase * j;
                const py = hp.sy + Math.sin(ang) * ryBase * j;
                if (i === 0) fCtx.moveTo(px, py); else fCtx.lineTo(px, py);
              }
              fCtx.closePath();
              for (let i = 0; i < N; i++) {
                const ang = (i / N) * Math.PI * 2;
                const j = 1 + (hash2(i * 7.31, 19.7) - 0.5) * 0.20 + Math.sin(ang * 3 + 0.9) * 0.07;
                const px = hp.sx + Math.cos(ang) * rxBase * 0.92 * j;
                const py = hp.sy + 1.55 + Math.sin(ang) * ryBase * 0.86 * j;
                if (i === 0) fCtx.moveTo(px, py); else fCtx.lineTo(px, py);
              }
              fCtx.closePath();
              fCtx.fill('evenodd');

              // Organic rim-inward crystalline frost tendrils & slush collar during refreeze
              if (rP > 0.02) {
                const tendrilReach = easeInOutCubic(clamp(rP * 1.12, 0, 1));
                fCtx.strokeStyle = isDark ? `rgba(210, 238, 252, ${(0.58 * scarFade).toFixed(3)})` : `rgba(255, 255, 255, ${(0.82 * scarFade).toFixed(3)})`;
                fCtx.lineWidth = 0.85;
                const T_COUNT = 12;
                for (let k = 0; k < T_COUNT; k++) {
                  const ang = (k / T_COUNT) * Math.PI * 2 + (hash2(k, 41.3) - 0.5) * 0.24;
                  const lenF = (0.35 + hash2(k * 3.1, 9.7) * 0.65) * tendrilReach;
                  const x0 = hp.sx + Math.cos(ang) * rxBase * 1.02;
                  const y0 = hp.sy + Math.sin(ang) * ryBase * 1.02;
                  const x1 = hp.sx + Math.cos(ang) * rxBase * Math.max(0.02, 1 - lenF);
                  const y1 = hp.sy + Math.sin(ang) * ryBase * Math.max(0.02, 1 - lenF);
                  fCtx.beginPath();
                  fCtx.moveTo(x0, y0);
                  fCtx.lineTo(x1, y1);
                  // Delicate V-barbs on growing ice needles
                  if (lenF > 0.24) {
                    const mx = x0 + (x1 - x0) * 0.62;
                    const my = y0 + (y1 - y0) * 0.62;
                    const bAng1 = ang + Math.PI * 0.76;
                    const bAng2 = ang - Math.PI * 0.76;
                    const bLen = 2.4 * lenF;
                    fCtx.moveTo(mx, my);
                    fCtx.lineTo(mx + Math.cos(bAng1) * bLen, my + Math.sin(bAng1) * bLen * 0.45);
                    fCtx.moveTo(mx, my);
                    fCtx.lineTo(mx + Math.cos(bAng2) * bLen, my + Math.sin(bAng2) * bLen * 0.45);
                  }
                  fCtx.stroke();
                }
                // Faint hairline refrozen seam crack once water closes
                if (rP > 0.62) {
                  const seamA = Math.min(1, (rP - 0.62) / 0.22) * scarFade * 0.45;
                  fCtx.strokeStyle = isDark ? `rgba(224, 242, 254, ${seamA.toFixed(3)})` : `rgba(100, 116, 139, ${seamA.toFixed(3)})`;
                  fCtx.lineWidth = 0.65;
                  fCtx.beginPath();
                  fCtx.moveTo(hp.sx - rxBase * 0.65, hp.sy - 0.4);
                  fCtx.lineTo(hp.sx - rxBase * 0.1, hp.sy + 0.5);
                  fCtx.lineTo(hp.sx + rxBase * 0.58, hp.sy - 0.2);
                  fCtx.stroke();
                }
              }
              fCtx.restore();

              // 3. Crisp chiseled rim edge + scattered ice chips around the hole
              buildJaggedPath(fCtx, 1.0, 0, 0.20);
              fCtx.strokeStyle = isDark
                ? `rgba(186, 230, 253, ${(0.52 * (1 - rP * 0.45)).toFixed(3)})`
                : `rgba(148, 197, 224, ${(0.74 * (1 - rP * 0.45)).toFixed(3)})`;
              fCtx.lineWidth = 0.95;
              fCtx.stroke();

              const chipFade = Math.max(0, 1 - rP * 0.85);
              if (chipFade > 0.05) {
                fCtx.fillStyle = isDark
                  ? `rgba(203, 232, 248, ${(0.42 * chipFade).toFixed(3)})`
                  : `rgba(255, 255, 255, ${(0.78 * chipFade).toFixed(3)})`;
                for (let c = 0; c < 10; c++) {
                  const cAng = (c / 10) * Math.PI * 2 + hash2(c, 5.2) * 0.5;
                  const cRad = 1.18 + hash2(c * 2.7, 13.4) * 0.36;
                  const cx = hp.sx + Math.cos(cAng) * rxBase * cRad;
                  const cy = hp.sy + Math.sin(cAng) * ryBase * cRad;
                  const cw = 1.1 + hash2(c, 29.1) * 1.4;
                  const ch = 0.7 + hash2(c, 37.9) * 0.8;
                  fCtx.fillRect(cx - cw * 0.5, cy - ch * 0.5, cw, ch);
                }
              }
              fCtx.restore();
            }

            let targetX = st.ax, targetRot = Math.PI / 2;
            if (cycle < 4.0) {
              const p = easeOutCubic(cycle / 4.0);
              targetX = -edgeX + (campX + 0.95 + edgeX) * p;
              targetRot = Math.PI / 2;
              angler.animate(t * 5.2, 0, false, false, 0, 0.15, false, t * 2.8);
              if (angler.pickMesh) angler.pickMesh.visible = false;
              if (angler.packMesh) angler.packMesh.visible = true;
              tent.visible = bucket.visible = fish.group.visible = fishShadow.visible = rodLine.visible = false;
            } else if (cycle < 7.8) {
              const p = (cycle - 4.0) / 3.8;
              tent.visible = true;
              const ts = easeInOutCubic(Math.min(1, p * 1.25));
              tent.scale.set(0.4 + 0.6 * ts, Math.max(0.04, ts), 0.4 + 0.6 * ts);
              bucket.visible = fish.group.visible = fishShadow.visible = rodLine.visible = false;
              if (angler.packMesh) angler.packMesh.visible = false;
              targetX = campX + 0.98; targetRot = -Math.PI / 2;
              angler.animate(t * 4.5, 0, false, true, 0, 1, true, t * 2.8);
            } else if (cycle < 12.2) {
              const p = (cycle - 7.8) / 4.4;
              tent.visible = true; tent.scale.set(1, 1, 1);
              bucket.visible = fish.group.visible = fishShadow.visible = rodLine.visible = false;
              const digX = holeX - 0.56;
              const walking = p < 0.35;
              targetX = walking ? (campX + 0.98) + (digX - (campX + 0.98)) * easeInOutCubic(p / 0.35) : digX;
              targetRot = Math.PI / 2;
              if (angler.pickMesh) angler.pickMesh.visible = !walking;
              angler.animate(t * 6.5, 0, false, walking ? false : 'chop', 0, walking ? 0.2 : 1, !walking, t * 2.8);
              if (!walking) {
                st.chopCD -= dt;
                if (st.chopCD <= 0) {
                  spawnIceSpray(holeX, 0.06, fz, rand(-0.6, 0.6), rand(-0.5, 0.5), 2);
                  st.chopCD = 0.30;
                }
              }
              drawHole2D(walking ? 0 : (p - 0.35) / 0.65, 0, t);
            } else if (cycle < 20.2) {
              const ft = cycle - 12.2, fc = ft % 4.0, catching = fc > 2.2;
              tent.visible = bucket.visible = rodLine.visible = true;
              if (angler.pickMesh) angler.pickMesh.visible = false;
              drawHole2D(1, 0, t);
              targetX = holeX - 0.72; targetRot = Math.PI / 2;
              angler.animate(t * 3.8, 0, true, catching, 0, 1, true, t * 2.8);
              const bob = catching ? -0.1 : Math.sin(t * 3.0) * 0.06;
              const pos = rodLine.geometry.attributes.position;
              pos.setXYZ(0, targetX + 0.18, 0.55, fz);
              pos.setXYZ(1, holeX - 0.1, 1.05 + bob, fz);
              pos.setXYZ(2, holeX, 0.02 + bob, fz);
              pos.needsUpdate = true;
              fish.group.visible = fishShadow.visible = catching;
              if (catching) {
                if (!st.splashFlag) {
                  const hp = project3DToIce(holeX, 0, fz);
                  iceRipples.push({ sx: hp.sx, sy: hp.sy, life: 1.0 });
                  spawnIceSpray(holeX, 0.08, fz, rand(-0.4, 0.4), rand(-0.4, 0.4), 3);
                  st.splashFlag = true;
                }
                const fp = (fc - 2.2) / 1.8;
                if (fp > 0.88 && bucket.userData.caughtTail) bucket.userData.caughtTail.visible = true;
                const fx = holeX + (holeX - 1.15 - holeX) * fp;
                const fy = Math.sin(fp * Math.PI) * 1.85;
                fish.group.position.set(fx, fy, fz);
                fish.group.rotation.y = Math.PI;
                fish.group.rotation.z = -Math.cos(fp * Math.PI) * 0.95;
                fish.tailPivot.rotation.y = Math.sin(t * 24) * 0.55;
                fishShadow.position.set(fx, 0.009, fz);
                updateFloatingShadow(fishShadow, fy);
              } else {
                st.splashFlag = false;
              }
            } else if (cycle < 23.4) {
              const p = (cycle - 20.2) / 3.2;
              // Slight natural delay: hole stays open while angler walks back, then begins crusting over as tent packs up
              const packFreeze = p > 0.45 ? ((p - 0.45) / 0.55) * 0.25 : 0;
              drawHole2D(1, packFreeze, t);
              const ts = Math.max(0.02, 1 - easeInOutCubic(Math.min(1, p * 1.15)));
              tent.visible = true; tent.scale.set(0.4 + 0.6 * ts, ts, 0.4 + 0.6 * ts);
              bucket.visible = fish.group.visible = fishShadow.visible = rodLine.visible = false;
              if (angler.packMesh) angler.packMesh.visible = p > 0.4;
              const walkBack = p < 0.40;
              targetX = walkBack ? (holeX - 0.72) + ((campX + 0.95) - (holeX - 0.72)) * easeInOutCubic(p / 0.40) : (campX + 0.95);
              targetRot = -Math.PI / 2;
              angler.animate(t * 4.8, 0, false, !walkBack, 0, walkBack ? 0.2 : 1, !walkBack, t * 2.8);
            } else {
              const p = easeInOutCubic((cycle - 23.4) / 3.6);
              // Ice hole completes organic rim-inward refreezing with frost tendrils as angler walks off
              drawHole2D(1, 0.25 + p * 0.75, t);
              tent.visible = bucket.visible = fish.group.visible = fishShadow.visible = rodLine.visible = false;
              if (angler.packMesh) angler.packMesh.visible = true;
              targetX = (campX + 0.95) - (campX + 0.95 + edgeX) * p;
              targetRot = -Math.PI / 2;
              angler.animate(t * 5.2, 0, false, false, 0, 0.15, false, t * 2.8);
            }
            st.ax = targetX;
            st.rot = smoothDampAngle(st.rot, targetRot, st, 'rotV', 0.24, 5.5, dt);
            angler.root.position.set(st.ax, 0, fz);
            angler.root.rotation.y = st.rot;
          } else if (act === 'curling') {
            // FULL 4-PHASE 21s STORYBOARD: Walk in from left edge -> Throw #1 + Sweep -> Reset & Throw #2 -> Celebrate & Walk off!
            const houseX = maxXForZ(0, 1.05);
            const edgeX = outerEdgeX(0);
            const startX = -houseX + 0.45;
            const hp = project3DToIce(houseX, 0, 0);
            const houseIn = easeInOutCubic(Math.min(1, t / 2.2));
            const houseOut = t > 17.8 ? (1 - easeInOutCubic(Math.min(1, (t - 17.8) / 2.8))) : 1;
            const houseFade = houseIn * houseOut;
            fCtx.save(); fCtx.globalAlpha = alpha * 0.45 * houseFade;
            [[22, '#38bdf8'], [14, '#f8fafc'], [7, '#e11d48']].forEach(([rad, col]) => {
              fCtx.strokeStyle = col; fCtx.lineWidth = 2.2;
              fCtx.beginPath(); fCtx.ellipse(hp.sx, hp.sy, rad, rad * 0.42, 0, 0, Math.PI * 2); fCtx.stroke();
            });
            fCtx.restore();
            if (agents.length === 0) {
              clearWorld3D();
              const stoneG = new THREE.Group();
              const body = new THREE.Mesh(getGeo('curl_stone', () => new THREE.CylinderGeometry(0.21, 0.23, 0.13, 14)), getMat(0x64748b, { roughness: 0.35, metalness: 0.25 }));
              body.position.y = 0.065; body.castShadow = true;
              const band = new THREE.Mesh(getGeo('curl_band', () => new THREE.CylinderGeometry(0.232, 0.232, 0.035, 14)), getMat(0xcbd5e1, { metalness: 0.65, roughness: 0.2 }));
              band.position.y = 0.065;
              const handle = new THREE.Mesh(getGeo('curl_hdl', () => new THREE.BoxGeometry(0.15, 0.06, 0.05)), getMat(0xdc2626, { roughness: 0.35 }));
              handle.position.set(0.02, 0.16, 0);
              stoneG.add(body, band, handle, createSoftShadowDisc(0.28, 0.28, 0.38));
              worldGroup.add(stoneG);
              const f1 = create3DFigurine(P3D_CREAM); const f2 = create3DFigurine(P3D_TEAL);
              agents = [f1, f2]; sceneState = { stone: stoneG, f1, f2, r1: Math.PI / 2, r1v: 0, r2: Math.PI / 2, r2v: 0 };
            }
            const st = sceneState;
            let tr1 = Math.PI / 2, tr2 = -Math.PI / 2;
            if (t < 3.8) {
              // Walk in from left edge carrying stone into starting hack
              const p = easeOutCubic(t / 3.8);
              const x1 = -edgeX + (startX - 0.5 + edgeX) * p;
              const x2 = -edgeX + (startX + 0.65 + edgeX) * p;
              tr1 = Math.PI / 2; tr2 = Math.PI / 2;
              st.stone.position.set(x1 + 0.5, 0, 0);
              st.f1.root.position.set(x1, 0, 0.2); st.f1.animate(t * 5.0, 0, false, false, 0, 0.2, false, t * 2.8);
              st.f2.root.position.set(x2, 0, -0.25); st.f2.animate(t * 5.0 + 1, 0, false, false, 0, 0.2, false, t * 2.8 + 1);
            } else if (t < 11.2) {
              // Throw #1 slides cleanly across the ice while sweeper glides ahead
              const p = Math.min(1, (t - 3.8) / 6.2);
              const ease = 1 - Math.pow(1 - p, 2.3);
              const sx = startX + (houseX - 0.18 - startX) * ease;
              st.stone.position.set(sx, 0, 0);
              st.stone.rotation.y = ease * Math.PI * 2.8;
              st.f1.root.position.set(startX - 0.5, 0, 0.2); st.f1.animate(0, 0, false, false, 0, 1, true, t * 2.5);
              st.f2.root.position.set(Math.min(houseX - 0.45, sx + 0.68), 0, -0.25);
              st.f2.animate(t * 8.0, 0, false, p < 0.9 ? 'chop' : false, 0, 0.4, p >= 0.9, t * 3.0);
            } else if (t < 17.8) {
              // Throw #2: sweeper walks back slightly & second stone settles right on the bullseye!
              const p = Math.min(1, (t - 11.2) / 5.8);
              const ease = 1 - Math.pow(1 - p, 2.4);
              const sx = startX + (houseX - startX) * ease;
              st.stone.position.set(sx, 0, 0);
              st.stone.rotation.y = ease * Math.PI * 3.2;
              st.f1.root.position.set(startX - 0.5, 0, 0.2); st.f1.animate(t * 4, 0, false, p > 0.85, 0, 1, true, t * 2.5);
              st.f2.root.position.set(Math.min(houseX - 0.42, sx + 0.68), 0, -0.25);
              st.f2.animate(t * 8.0, 0, false, p < 0.85 ? 'chop' : true, 0, 0.4, p >= 0.85, t * 3.0);
            } else {
              // Calm walk-off toward left & right edges
              const p = easeInOutCubic((t - 17.8) / 3.2);
              tr1 = -Math.PI / 2; tr2 = Math.PI / 2;
              st.stone.position.set(houseX, 0, 0);
              st.f1.root.position.set((startX - 0.5) - (edgeX + startX - 0.5) * p, 0, 0.2);
              st.f2.root.position.set((houseX - 0.42) + (edgeX - (houseX - 0.42)) * p, 0, -0.25);
              st.f1.animate(t * 5.0, 0, false, false, 0, 0.2, false, t * 2.8);
              st.f2.animate(t * 5.0 + 1, 0, false, false, 0, 0.2, false, t * 2.8 + 1);
            }
            st.r1 = smoothDampAngle(st.r1, tr1, st, 'r1v', 0.24, 5.5, dt);
            st.r2 = smoothDampAngle(st.r2, tr2, st, 'r2v', 0.24, 5.5, dt);
            st.f1.root.rotation.y = st.r1;
            st.f2.root.rotation.y = st.r2;
          } else if (act === 'zamboni') {
            // FULL 21s SINGLE-PASS RESURFACING: Calm pass left->right -> smooth U-turn -> pass right->left!
            if (agents.length === 0) {
              clearWorld3D();
              const zG = create3DZamboni();
              agents = [zG];
              sceneState = { rot: 0, rotV: 0 };
            }
            const mx = maxXForZ(0.1, 0.78);
            const entryX = outerEdgeX(-0.46, 0.15);
            let zx, zz, targetRot;
            if (t < 9.5) {
              const p = easeOutCubic(t / 9.5);
              zx = -entryX + p * (entryX + mx);
              zz = -0.46;
              targetRot = 0;
              addIceMark3D(zx - 0.45, zz, zx - 0.75, zz, 'polish');
            } else if (t < 11.5) {
              const p = easeInOutCubic((t - 9.5) / 2.0);
              zx = mx;
              zz = -0.46 + p * 1.02;
              targetRot = Math.PI * p;
            } else {
              const p = easeInOutCubic(Math.min(1, (t - 11.5) / 9.5));
              zx = mx - p * (mx + entryX);
              zz = 0.56;
              targetRot = Math.PI;
              addIceMark3D(zx + 0.45, zz, zx + 0.75, zz, 'polish');
            }
            sceneState.rot = smoothDampAngle(sceneState.rot, targetRot, sceneState, 'rotV', 0.26, 4.5, dt);
            agents[0].position.set(zx, 0, zz);
            agents[0].rotation.y = sceneState.rot;
          } else if (act === 'snowball_fight') {
            // FULL 4-PHASE 23s STORYBOARD: Walk in from edges -> Build brick snow forts -> 5 snowball volleys -> Walk off!
            const lx = -2.2, rx = 2.2;
            const edgeX = outerEdgeX(0.1);
            if (agents.length === 0) {
              clearWorld3D();
              const k1 = create3DFigurine(P3D_TEAL); const k2 = create3DFigurine(P3D_RED);
              const fortL = create3DSnowFort(lx + 0.58, 0.1, true);
              const fortR = create3DSnowFort(rx - 0.58, 0.1, false);
              fortL.visible = fortR.visible = false;
              const ball = new THREE.Mesh(getGeo('sb_proj', () => new THREE.IcosahedronGeometry(0.11, 1)), getMat(0xffffff, { roughness: 0.85 }));
              ball.castShadow = true; ball.visible = false;
              const ballShadow = createSoftShadowDisc(0.16, 0.16, 0.34); ballShadow.visible = false;
              worldGroup.add(ball, ballShadow);
              agents = [k1, k2];
              sceneState = { k1, k2, fortL, fortR, ball, ballShadow, lastVolley: -1, r1: Math.PI / 2, r1v: 0, r2: -Math.PI / 2, r2v: 0 };
            }
            const st = sceneState;
            let tr1 = Math.PI / 2, tr2 = -Math.PI / 2;
            if (t < 3.8) {
              const p = easeOutCubic(t / 3.8);
              st.k1.root.position.set(-edgeX + (lx + edgeX) * p, 0, 0.1);
              st.k2.root.position.set(edgeX - (edgeX - rx) * p, 0, 0.1);
              st.k1.animate(t * 5.2, 0, false, false, 0, 0.2, false, t * 3);
              st.k2.animate(t * 5.2 + 1, 0, false, false, 0, 0.2, false, t * 3 + 1);
              st.fortL.visible = st.fortR.visible = st.ball.visible = st.ballShadow.visible = false;
            } else if (t < 7.8) {
              const p = easeInOutCubic((t - 3.8) / 4.0);
              st.fortL.visible = st.fortR.visible = true;
              st.fortL.scale.set(1, Math.max(0.05, p), 1);
              st.fortR.scale.set(1, Math.max(0.05, p), 1);
              st.ball.visible = st.ballShadow.visible = false;
              st.k1.root.position.set(lx, 0, 0.1); st.k2.root.position.set(rx, 0, 0.1);
              st.k1.animate(t * 5.0, 0, false, true, 0, 1, true, t * 3);
              st.k2.animate(t * 5.0 + 1, 0, false, true, 0, 1, true, t * 3 + 1);
            } else if (t < 19.2) {
              st.fortL.visible = st.fortR.visible = st.ball.visible = st.ballShadow.visible = true;
              st.fortL.scale.set(1, 1, 1); st.fortR.scale.set(1, 1, 1);
              const ft = t - 7.8;
              const volleyIdx = Math.floor(ft * 0.52);
              const vp = (ft * 0.52) % 1, fromL = volleyIdx % 2 === 0;
              const bx = fromL ? lx + (rx - lx) * vp : rx - (rx - lx) * vp;
              const by = 0.65 + Math.sin(vp * Math.PI) * 2.35;
              st.ball.position.set(bx, by, 0.1);
              st.ball.rotation.z = t * 7;
              st.ballShadow.position.set(bx, 0.009, 0.1);
              updateFloatingShadow(st.ballShadow, by);
              if (vp > 0.90 && st.lastVolley !== volleyIdx) {
                st.lastVolley = volleyIdx;
                spawnIceSpray(fromL ? rx - 0.52 : lx + 0.52, 0.55, 0.1, fromL ? -0.9 : 0.9, rand(-0.6, 0.6), 4);
              }
              st.k1.root.position.set(lx, 0, 0.1); st.k1.animate(t * 4.5, 0, false, fromL && vp < 0.28, 0, 1, true, t * 3);
              st.k2.root.position.set(rx, 0, 0.1); st.k2.animate(t * 4.5, 0, false, !fromL && vp < 0.28, 0, 1, true, t * 3 + 1);
            } else {
              const p = easeInOutCubic((t - 19.2) / 3.8);
              st.ball.visible = st.ballShadow.visible = false;
              const cr = easeInOutCubic(Math.min(1, p * 1.1));
              st.fortL.scale.set(1 + cr * 0.22, Math.max(0.14, 1 - cr * 0.86), 1 + cr * 0.18);
              st.fortR.scale.set(1 + cr * 0.22, Math.max(0.14, 1 - cr * 0.86), 1 + cr * 0.18);
              if (cr > 0.15 && cr < 0.6 && Math.random() < 3.5 * dt) {
                spawnIceSpray(lx + 0.58, 0.18, 0.1, rand(-0.4, 0.4), rand(-0.4, 0.4), 1);
                spawnIceSpray(rx - 0.58, 0.18, 0.1, rand(-0.4, 0.4), rand(-0.4, 0.4), 1);
              }
              tr1 = -Math.PI / 2; tr2 = Math.PI / 2;
              st.k1.root.position.set(lx - (edgeX + lx) * p, 0, 0.1);
              st.k2.root.position.set(rx + (edgeX - rx) * p, 0, 0.1);
              st.k1.animate(t * 5.2, 0, false, false, 0, 0.2, false, t * 3);
              st.k2.animate(t * 5.2 + 1, 0, false, false, 0, 0.2, false, t * 3 + 1);
            }
            st.r1 = smoothDampAngle(st.r1, tr1, st, 'r1v', 0.24, 5.5, dt);
            st.r2 = smoothDampAngle(st.r2, tr2, st, 'r2v', 0.24, 5.5, dt);
            st.k1.root.rotation.y = st.r1;
            st.k2.root.rotation.y = st.r2;
          } else if (act === 'sledding') {
            // FULL 4-PHASE 19.5s STORYBOARD: Pull sled in from left edge -> Ride + Ramp Jump -> Smooth turn & Return Jump -> Coast to edge!
            if (agents.length === 0) {
              clearWorld3D();
              const sled = create3DSled();
              const sledShadow = createSoftShadowDisc(0.55, 0.36, 0.40);
              worldGroup.add(sledShadow);
              const rider = create3DFigurine(P3D_RED);
              agents = [rider]; sceneState = { sled, sledShadow, rider, rot: Math.PI / 2, rotV: 0, wasAir: false };
            }
            const st = sceneState;
            const mx = maxXForZ(0.1, 0.65);
            const entryX = outerEdgeX(0.1);
            const launchX = -mx + 0.9;
            let sx, jumpH = 0, sitting = true, tr = Math.PI / 2;
            if (t < 3.4) {
              // Walk in calmly from left outer edge pulling the sled into launch position
              const p = easeOutCubic(t / 3.4);
              sx = -entryX + p * (launchX - (-entryX));
              sitting = false;
              st.sled.position.set(sx - 0.55, 0, 0.1);
              st.sledShadow.position.set(sx - 0.55, 0.009, 0.1);
              updateFloatingShadow(st.sledShadow, 0);
              st.rider.root.position.set(sx, 0, 0.1);
              st.rider.animate(t * 4.8, 0, false, false, 0, 0.2, false, t * 3);
            } else if (t < 11.0) {
              const p = easeInOutCubic((t - 3.4) / 7.6);
              sx = launchX + (mx - launchX) * p;
              jumpH = Math.abs(p - 0.5) < 0.17 ? Math.cos(((p - 0.5) / 0.17) * Math.PI * 0.5) * 1.45 : 0;
              if (jumpH < 0.08) addIceMark3D(sx - 0.25, 0.1, sx, 0.1, 'skate');
              st.sled.position.set(sx, jumpH, 0.1);
              st.sledShadow.position.set(sx, 0.009, 0.1);
              updateFloatingShadow(st.sledShadow, jumpH);
              st.rider.root.position.set(sx, 0, 0.1);
              st.rider.animate(t * 4.5, jumpH + 0.10, true, jumpH > 0.35, 0, 1, true, t * 3.5);
            } else if (t < 12.2) {
              // Smooth turn-around pause at right edge
              sx = mx; tr = -Math.PI / 2;
              st.sled.position.set(sx, 0, 0.1);
              st.sledShadow.position.set(sx, 0.009, 0.1);
              st.rider.root.position.set(sx, 0, 0.1);
              st.rider.animate(t * 3.5, 0.10, true, false, 0, 1, true, t * 3);
            } else {
              const p = easeInOutCubic(Math.min(1, (t - 12.2) / 7.3));
              tr = -Math.PI / 2;
              sx = mx - (mx + entryX) * p;
              jumpH = Math.abs(p - 0.5) < 0.17 ? Math.cos(((p - 0.5) / 0.17) * Math.PI * 0.5) * 1.45 : 0;
              if (jumpH < 0.08) addIceMark3D(sx + 0.25, 0.1, sx, 0.1, 'skate');
              st.sled.position.set(sx, jumpH, 0.1);
              st.sledShadow.position.set(sx, 0.009, 0.1);
              updateFloatingShadow(st.sledShadow, jumpH);
              st.rider.root.position.set(sx, 0, 0.1);
              st.rider.animate(t * 4.5, jumpH + 0.10, true, jumpH > 0.35, 0, 1, true, t * 3.5);
            }
            if (st.wasAir && jumpH <= 0.04) {
              spawnIceSpray(sx, 0.05, 0.1, rand(-0.8, 0.8), rand(-0.8, 0.8), 4);
              st.wasAir = false;
            } else if (jumpH > 0.35) {
              st.wasAir = true;
            }
            st.rot = smoothDampAngle(st.rot, tr, st, 'rotV', 0.26, 5.0, dt);
            st.sled.rotation.y = st.rot;
            st.sled.rotation.x = jumpH > 0.05 ? -0.18 : 0;
            st.rider.root.rotation.y = st.rot;
          } else if (act === 'penguins') {
            if (agents.length === 0) {
              clearWorld3D();
              for (let k = 0; k < 4; k++) {
                const pMesh = create3DPenguin(0.54);
                const sliding = k % 2 === 1;
                const a = create3DAgent(P3D_SLATE, { margin: 0.6, speed: sliding ? rand(1.3, 1.65) : rand(0.72, 1.05), customMesh: pMesh });
                a.sliding = sliding;
                agents.push(a);
              }
            }
            agents.forEach(a => {
              const { prevX, prevZ, spd, carving } = step3DAgent(a, 0.6, false, dt, false, isDeparting);
              if (a.sliding && spd > 0.25) addIceMark3D(prevX, prevZ, a.x, a.z, 'skate', carving);
              a.fig.body.rotation.x = a.sliding ? Math.PI * 0.45 : 0;
              a.fig.body.position.y = a.sliding ? 0.12 : Math.abs(Math.sin(a.step * 2)) * 0.06;
            });
          } else if (act === 'speed_skating') {
            if (agents.length === 0) {
              clearWorld3D();
              agents = [P3D_CREAM, P3D_TEAL, P3D_RED].map(pal =>
                create3DAgent(pal, { margin: 0.55, speed: rand(2.25, 2.85) })
              );
            }
            agents.forEach(a => {
              const { prevX, prevZ, spd, carving } = step3DAgent(a, 0.55, !isDeparting, dt, false, isDeparting);
              if (a.jumpH < 0.05 && spd > 0.25) addIceMark3D(prevX, prevZ, a.x, a.z, 'skate', carving);
            });
          } else if (act === 'campfire_cocoa') {
            // FULL 4-PHASE 22s STORYBOARD: Walk in from edges -> Build stone pit & light fire -> Sit & warm up -> Fire dies down & walk out!
            const edgeX = outerEdgeX(0.25);
            if (agents.length === 0) {
              clearWorld3D();
              const pit = new THREE.Group();
              const gStone = getGeo('cf_stone', () => new THREE.DodecahedronGeometry(0.085, 0));
              const mStone = getMat(0x64748b, { roughness: 0.92 });
              for (let k = 0; k < 8; k++) {
                const ang = (k / 8) * Math.PI * 2;
                const stn = new THREE.Mesh(gStone, mStone);
                stn.position.set(Math.cos(ang) * 0.34, 0.05, Math.sin(ang) * 0.34);
                stn.castShadow = true; pit.add(stn);
              }
              const gLog = getGeo('cf_log', () => new THREE.CylinderGeometry(0.055, 0.06, 0.56, 6));
              const mLog = getMat(0x78350f, { roughness: 0.92 });
              const log1 = new THREE.Mesh(gLog, mLog); log1.rotation.z = Math.PI / 2; log1.rotation.y = 0.45; log1.position.y = 0.06; log1.castShadow = true;
              const log2 = new THREE.Mesh(gLog, mLog); log2.rotation.z = Math.PI / 2; log2.rotation.y = -0.45; log2.position.y = 0.06; log2.castShadow = true;
              const flameOut = new THREE.Mesh(getGeo('cf_fl1', () => new THREE.ConeGeometry(0.19, 0.50, 6)), getMat(0xea580c, { emissive: 0xf97316, emissiveIntensity: 1.35, opacity: 0.88 }));
              flameOut.position.y = 0.25;
              const flameIn = new THREE.Mesh(getGeo('cf_fl2', () => new THREE.ConeGeometry(0.11, 0.34, 6)), getMat(0xfef08a, { emissive: 0xfde047, emissiveIntensity: 1.7 }));
              flameIn.position.y = 0.20;
              pit.add(log1, log2, flameOut, flameIn, createSoftShadowDisc(0.46, 0.44, 0.38));
              pit.position.set(0, 0, 0.2);
              worldGroup.add(pit);
              const f1 = create3DFigurine(P3D_TEAL, { backpack: true });
              const f2 = create3DFigurine(P3D_CREAM, { backpack: true });
              agents = [f1, f2];
              sceneState = { pit, flameOut, flameIn, f1, f2, r1: Math.PI / 2, r1v: 0, r2: -Math.PI / 2, r2v: 0 };
            }
            const st = sceneState;
            const flick = 0.85 + Math.sin(t * 13) * 0.15;
            let fireAmt = 0, tr1 = Math.PI / 2, tr2 = -Math.PI / 2;
            if (t < 4.2) {
              const p = easeOutCubic(t / 4.2);
              st.pit.visible = false;
              st.f1.root.position.set(-edgeX + (edgeX - 1.12) * p, 0, 0.25);
              st.f2.root.position.set(edgeX - (edgeX - 1.12) * p, 0, 0.25);
              st.f1.animate(t * 5.0, 0, false, false, 0, 0.2, false, t * 2.6);
              st.f2.animate(t * 5.0 + 1, 0, false, false, 0, 0.2, false, t * 2.6 + 1);
            } else if (t < 7.2) {
              const p = easeInOutCubic((t - 4.2) / 3.0);
              st.pit.visible = true;
              st.pit.scale.setScalar(Math.max(0.05, p));
              fireAmt = Math.max(0, (p - 0.35) / 0.65);
              st.f1.root.position.set(-1.12, 0, 0.25); st.f2.root.position.set(1.12, 0, 0.25);
              st.f1.animate(t * 4.5, 0, false, true, 0, 1, true, t * 2.6);
              st.f2.animate(t * 4.5 + 1, 0, false, true, 0, 1, true, t * 2.6 + 1);
            } else if (t < 18.2) {
              st.pit.visible = true; st.pit.scale.setScalar(1);
              fireAmt = t > 16.5 ? Math.max(0, 1 - (t - 16.5) / 1.7) : 1;
              st.f1.root.position.set(-1.12, 0, 0.25); st.f2.root.position.set(1.12, 0, 0.25);
              st.f1.animate(t * 2.8, 0, true, false, 0, 1, true, t * 2.4);
              st.f2.animate(t * 2.8, 0, true, false, 0, 1, true, t * 2.4 + 1);
            } else {
              const p = easeInOutCubic((t - 18.2) / 3.8);
              st.pit.visible = true; st.pit.scale.setScalar(1);
              fireAmt = 0;
              if (p < 0.72 && Math.random() < 3.6 * dt) {
                spawnIceSpray(0, 0.14, 0.2, rand(-0.15, 0.15), rand(-0.15, 0.15), 1, { smoke: true });
              }
              tr1 = -Math.PI / 2; tr2 = Math.PI / 2;
              st.f1.root.position.set(-1.12 - (edgeX - 1.12) * p, 0, 0.25);
              st.f2.root.position.set(1.12 + (edgeX - 1.12) * p, 0, 0.25);
              st.f1.animate(t * 5.0, 0, false, false, 0, 0.2, false, t * 2.6);
              st.f2.animate(t * 5.0 + 1, 0, false, false, 0, 0.2, false, t * 2.6 + 1);
            }
            st.flameOut.visible = st.flameIn.visible = fireAmt > 0.02;
            st.flameOut.scale.set(fireAmt, flick * fireAmt, fireAmt);
            st.flameIn.scale.set(fireAmt, (0.9 + Math.cos(t * 18) * 0.2) * fireAmt, fireAmt);
            if (fireAmt > 0.02) {
              const fp = project3DToIce(0, 0, 0.2);
              fCtx.save(); fCtx.globalAlpha = alpha * fireAmt;
              const glow = fCtx.createRadialGradient(fp.sx, fp.sy, 2, fp.sx, fp.sy, 48 * flick);
              glow.addColorStop(0, 'rgba(251, 146, 60, 0.48)');
              glow.addColorStop(0.55, 'rgba(245, 158, 11, 0.15)');
              glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
              fCtx.fillStyle = glow; fCtx.beginPath(); fCtx.ellipse(fp.sx, fp.sy, 50, 21, 0, 0, Math.PI * 2); fCtx.fill();
              fCtx.restore();
            }
            st.r1 = smoothDampAngle(st.r1, tr1, st, 'r1v', 0.24, 5.5, dt);
            st.r2 = smoothDampAngle(st.r2, tr2, st, 'r2v', 0.24, 5.5, dt);
            st.f1.root.rotation.y = st.r1;
            st.f2.root.rotation.y = st.r2;
          } else if (act === 'snow_angels') {
            // FULL 5-PHASE 20s STORYBOARD: Walk in from edges -> Lie back smoothly -> Make snow angels -> Stand up -> Walk out!
            const edgeX = outerEdgeX(0.1);
            if (agents.length === 0) {
              clearWorld3D();
              const f1 = create3DFigurine(P3D_TEAL);
              const f2 = create3DFigurine(P3D_RED);
              agents = [f1, f2];
              sceneState = { r1: Math.PI / 2, r1v: 0, r2: -Math.PI / 2, r2v: 0 };
            }
            const st = sceneState;
            const [f1, f2] = agents;
            let tr1 = Math.PI / 2, tr2 = -Math.PI / 2;
            if (t < 4.0) {
              const p = easeOutCubic(t / 4.0);
              f1.root.position.set(-edgeX + (edgeX - 1.35) * p, 0, 0.1);
              f2.root.position.set(edgeX - (edgeX - 1.35) * p, 0, 0.1);
              f1.root.rotation.x = f2.root.rotation.x = 0;
              f1.armL.rotation.z = f1.armR.rotation.z = f1.legL.rotation.z = f1.legR.rotation.z = 0;
              f2.armL.rotation.z = f2.armR.rotation.z = f2.legL.rotation.z = f2.legR.rotation.z = 0;
              f1.animate(t * 5.0, 0, false, false, 0, 0.2, false, t * 2.8);
              f2.animate(t * 5.0 + 1, 0, false, false, 0, 0.2, false, t * 2.8 + 1);
            } else if (t < 5.6) {
              const p = easeInOutCubic((t - 4.0) / 1.6);
              tr1 = 0; tr2 = 0;
              f1.root.position.set(-1.35, 0.16 * p, 0.1);
              f2.root.position.set(1.35, 0.16 * p, 0.1);
              f1.root.rotation.x = f2.root.rotation.x = -Math.PI / 2 * p;
              f1.animate(0, 0, false, false, 0, 1, true, t * 2.5);
              f2.animate(0, 0, false, false, 0, 1, true, t * 2.5);
            } else if (t < 14.6) {
              tr1 = 0; tr2 = 0;
              f1.root.position.set(-1.35, 0.16, 0.1);
              f2.root.position.set(1.35, 0.16, 0.1);
              f1.root.rotation.x = f2.root.rotation.x = -Math.PI / 2;
              agents.forEach((f, i) => {
                const fl = Math.sin(t * 4.5 + i * 1.5) * 0.52;
                f.armL.rotation.z = -0.8 - fl; f.armR.rotation.z = 0.8 + fl;
                f.legL.rotation.z = -0.25 - fl * 0.4; f.legR.rotation.z = 0.25 + fl * 0.4;
              });
            } else if (t < 16.2) {
              const p = 1 - easeInOutCubic((t - 14.6) / 1.6);
              tr1 = -Math.PI / 2; tr2 = Math.PI / 2;
              f1.root.position.set(-1.35, 0.16 * p, 0.1);
              f2.root.position.set(1.35, 0.16 * p, 0.1);
              f1.root.rotation.x = f2.root.rotation.x = -Math.PI / 2 * p;
              agents.forEach(f => {
                f.armL.rotation.z *= p; f.armR.rotation.z *= p;
                f.legL.rotation.z *= p; f.legR.rotation.z *= p;
              });
            } else {
              const p = easeInOutCubic((t - 16.2) / 3.8);
              tr1 = -Math.PI / 2; tr2 = Math.PI / 2;
              f1.root.position.set(-1.35 - (edgeX - 1.35) * p, 0, 0.1);
              f2.root.position.set(1.35 + (edgeX - 1.35) * p, 0, 0.1);
              f1.root.rotation.x = f2.root.rotation.x = 0;
              f1.animate(t * 5.0, 0, false, false, 0, 0.2, false, t * 2.8);
              f2.animate(t * 5.0 + 1, 0, false, false, 0, 0.2, false, t * 2.8 + 1);
            }
            // Progressive twin snow-angel wing & skirt imprints etched on the ice (stay behind & frost over as kids walk away!)
            if (t >= 5.6) {
              const impIn = Math.min(1, (t - 5.6) / 4.2);
              const impOut = t > 16.4 ? (1 - easeInOutCubic(Math.min(1, (t - 16.4) / 3.4))) : 1;
              const impA = impIn * impOut * 0.36 * alpha;
              if (impA > 0.01) {
                fCtx.save();
                fCtx.fillStyle = isDark ? `rgba(226,242,255,${impA.toFixed(3)})` : `rgba(100,116,139,${(impA * 0.75).toFixed(3)})`;
                [-1.35, 1.35].forEach(ax => {
                  const ap = project3DToIce(ax, 0, 0.1);
                  // Twin fanned wings + snow-angel skirt wedge
                  fCtx.beginPath();
                  fCtx.ellipse(ap.sx - 10, ap.sy - 2, 11 * impIn, 5.5 * impIn, -0.35, 0, Math.PI * 2);
                  fCtx.ellipse(ap.sx + 10, ap.sy - 2, 11 * impIn, 5.5 * impIn, 0.35, 0, Math.PI * 2);
                  fCtx.moveTo(ap.sx, ap.sy - 2);
                  fCtx.lineTo(ap.sx - 9 * impIn, ap.sy + 11 * impIn);
                  fCtx.lineTo(ap.sx + 9 * impIn, ap.sy + 11 * impIn);
                  fCtx.closePath();
                  fCtx.fill();
                });
                fCtx.restore();
              }
            }
            st.r1 = smoothDampAngle(st.r1, tr1, st, 'r1v', 0.24, 5.5, dt);
            st.r2 = smoothDampAngle(st.r2, tr2, st, 'r2v', 0.24, 5.5, dt);
            f1.root.rotation.y = st.r1;
            f2.root.rotation.y = st.r2;
          } else if (act === 'ice_sculptor') {
            // FULL 4-PHASE 22s STORYBOARD: Walk in from left edge -> Chisel crystal sculpture -> Step back & admire -> Walk out!
            const edgeX = outerEdgeX(0.15);
            if (agents.length === 0) {
              clearWorld3D();
              const ped = new THREE.Mesh(getGeo('sc_ped', () => new THREE.CylinderGeometry(0.42, 0.48, 0.20, 8)), getMat(0xe0f2fe, { opacity: 0.72, roughness: 0.2, metalness: 0.15 }));
              ped.position.set(0, 0.10, 0.1); ped.castShadow = true;
              const pedSh = createSoftShadowDisc(0.55, 0.52, 0.36); pedSh.position.set(0, 0.008, 0.1);
              const crystalG = new THREE.Group();
              const mIce = getMat(0xbae6fd, { opacity: 0.82, metalness: 0.22, roughness: 0.12, emissive: 0x38bdf8, emissiveIntensity: 0.28 });
              const mainShard = new THREE.Mesh(getGeo('sc_crys', () => new THREE.OctahedronGeometry(0.48, 0)), mIce);
              mainShard.scale.set(0.85, 1.35, 0.85); mainShard.castShadow = true;
              const side1 = new THREE.Mesh(getGeo('sc_crys', () => new THREE.OctahedronGeometry(0.48, 0)), mIce);
              side1.scale.set(0.42, 0.85, 0.42); side1.position.set(0.26, -0.12, 0.12); side1.rotation.z = -0.35; side1.castShadow = true;
              const side2 = new THREE.Mesh(getGeo('sc_crys', () => new THREE.OctahedronGeometry(0.48, 0)), mIce);
              side2.scale.set(0.38, 0.75, 0.38); side2.position.set(-0.24, -0.15, -0.10); side2.rotation.z = 0.38; side2.castShadow = true;
              crystalG.add(mainShard, side1, side2);
              crystalG.position.set(0, 0.68, 0.1);
              worldGroup.add(ped, pedSh, crystalG);
              const sc = create3DFigurine(P3D_SLATE, { pickaxe: true });
              agents = [sc]; sceneState = { crystal: crystalG, sc, chipCD: 0, rot: Math.PI / 2, rotV: 0 };
            }
            const st = sceneState;
            let tr = Math.PI / 2;
            st.crystal.rotation.y = t * 0.55;
            if (t < 4.0) {
              const p = easeOutCubic(t / 4.0);
              st.crystal.scale.setScalar(0.38);
              st.sc.root.position.set(-edgeX + (edgeX - 1.05) * p, 0, 0.15);
              st.sc.animate(t * 5.0, 0, false, false, 0, 0.2, false, t * 2.8);
            } else if (t < 15.5) {
              const p = easeInOutCubic((t - 4.0) / 11.5);
              st.crystal.scale.setScalar(0.38 + p * 0.72);
              st.sc.root.position.set(-1.05, 0, 0.15);
              st.sc.animate(t * 6.8, 0, false, 'chop', 0, 1, true, t * 2.8);
              st.chipCD -= dt;
              if (st.chipCD <= 0) {
                spawnIceSpray(-0.35, 0.55, 0.12, rand(-0.9, -0.2), rand(-0.6, 0.6), 2);
                st.chipCD = 0.34;
              }
            } else if (t < 18.5) {
              const p = easeInOutCubic((t - 15.5) / 3.0);
              st.crystal.scale.setScalar(1.10);
              st.sc.root.position.set(-1.05 - 0.35 * Math.min(1, p * 2), 0, 0.15);
              st.sc.animate(t * 4.2, 0, false, true, 0, 1, true, t * 2.8);
            } else {
              const p = easeInOutCubic((t - 18.5) / 3.5);
              // Crystal sublimates cleanly into sparkling rising ice motes as sculptor departs!
              st.crystal.scale.setScalar(Math.max(0.04, 1.10 * (1 - p * 0.96)));
              if (p < 0.8 && Math.random() < 4.5 * dt) {
                spawnIceSpray(0, 0.45, 0.1, rand(-0.25, 0.25), rand(-0.25, 0.25), 1, { sparkle: true });
              }
              tr = -Math.PI / 2;
              st.sc.root.position.set(-1.40 - (edgeX - 1.40) * p, 0, 0.15);
              st.sc.animate(t * 5.0, 0, false, false, 0, 0.2, false, t * 2.8);
            }
            st.rot = smoothDampAngle(st.rot, tr, st, 'rotV', 0.24, 5.5, dt);
            st.sc.root.rotation.y = st.rot;
          } else if (act === 'polar_bears') {
            if (agents.length === 0) {
              clearWorld3D();
              const mom = create3DPolarBear(0.62);
              const cub = create3DPolarBear(0.38);
              const aMom = create3DAgent(P3D_CREAM, { margin: 0.9, speed: 0.78, customMesh: mom });
              cub.root.position.set(aMom.x - Math.sin(aMom.heading) * 0.95, 0, aMom.z - Math.cos(aMom.heading) * 0.95);
              agents = [aMom]; sceneState = { aMom, cub, cubRot: aMom.heading, cubRotV: 0 };
            }
            const st = sceneState;
            const { aMom, cub } = st;
            const { prevX, prevZ } = step3DAgent(aMom, 0.9, false, dt, false, isDeparting);
            if (Math.random() < 3.2 * dt) addIceMark3D(prevX, prevZ, prevX, prevZ, 'paw');
            aMom.fig.legs.forEach((lg, i) => { lg.rotation.x = Math.sin(aMom.step * 2 + (i % 2 ? Math.PI : 0)) * 0.4; });
            const targetX = aMom.x - Math.sin(aMom.visRot) * 0.95;
            const targetZ = aMom.z - Math.cos(aMom.visRot) * 0.95;
            const cLerp = 1 - Math.exp(-3.0 * dt);
            cub.root.position.x += (targetX - cub.root.position.x) * cLerp;
            cub.root.position.z += (targetZ - cub.root.position.z) * cLerp;
            st.cubRot = smoothDampAngle(st.cubRot, aMom.visRot, st, 'cubRotV', 0.28, 4.5, dt);
            cub.root.rotation.y = st.cubRot;
            cub.legs.forEach((lg, i) => { lg.rotation.x = Math.sin(aMom.step * 2.5 + (i % 2 ? Math.PI : 0)) * 0.45; });
          } else {
            if (agents.length === 0) {
              clearWorld3D();
              agents = [P3D_SLATE, P3D_TEAL, P3D_CREAM].map(pal =>
                create3DAgent(pal, { margin: 0.7, speed: rand(0.78, 1.12), lantern: true })
              );
            }
            agents.forEach(a => {
              step3DAgent(a, 0.7, false, dt, false, isDeparting);
              const lp = project3DToIce(a.x, 0, a.z);
              fCtx.save(); fCtx.globalAlpha = alpha;
              const lg = fCtx.createRadialGradient(lp.sx, lp.sy, 1, lp.sx, lp.sy, 26);
              lg.addColorStop(0, 'rgba(253, 224, 71, 0.45)');
              lg.addColorStop(0.55, 'rgba(251, 146, 60, 0.14)');
              lg.addColorStop(1, 'rgba(251, 146, 60, 0)');
              fCtx.fillStyle = lg; fCtx.beginPath(); fCtx.ellipse(lp.sx, lp.sy, 26, 12, 0, 0, Math.PI * 2); fCtx.fill();
              fCtx.restore();
            });
          }

          updateIceSpray(dt);
          renderer3D.render(scene3D, camera3D);
        }

        // Offscreen static frost cache (cuts idle per-frame CPU by ~75% once glacial ice seals!)
        const frostCacheCanvas = document.createElement('canvas');
        const frostCacheCtx = frostCacheCanvas.getContext('2d');
        let frostCacheKey = '';

        function drawFrostSurfaceTo(ctx, p, isDark, mul) {
          if (!frostBufImg || !cellThresh || mul <= 0.003) return;
          const data = frostBufImg.data;
          const total = fCols * fRows;
          for (let i = 0; i < total; i++) {
            const o = i * 4;
            const delta = p - cellThresh[i];
            if (delta <= -0.025) {
              data[o + 3] = 0;
              continue;
            }
            const cov = smoothstep(-0.025, 0.14, delta);
            const front = Math.max(0, 1 - Math.abs(delta - 0.015) / 0.055) * (1 - smoothstep(0.92, 1.0, p));
            const n = cellNoise[i];
            const gr = cellGrain[i];
            const sparkle = gr > 0.80 ? (gr - 0.80) * 2.2 : 0;

            let rC, gC, bC, baseA;
            if (isDark) {
              const rim = cellRimDark[i];
              rC = 17 + rim * 66 + n * 18 + front * 56 + sparkle * 46;
              gC = 31 + rim * 84 + n * 24 + front * 72 + sparkle * 52;
              bC = 44 + rim * 96 + n * 30 + front * 82 + sparkle * 58;
              baseA = (0.58 + rim * 0.24 + n * 0.09 + front * 0.16) * cov * mul;
            } else {
              const rim = cellRimLight[i];
              rC = 196 + rim * 48 - n * 12 + front * 22 + sparkle * 26;
              gC = 222 + rim * 28 - n * 8 + front * 16 + sparkle * 18;
              bC = 240 + rim * 14 - n * 5 + front * 10 + sparkle * 12;
              baseA = (0.48 + rim * 0.26 + n * 0.10 + front * 0.14) * cov * mul;
            }
            data[o]     = rC > 255 ? 255 : rC | 0;
            data[o + 1] = gC > 255 ? 255 : gC | 0;
            data[o + 2] = bC > 255 ? 255 : bC | 0;
            data[o + 3] = Math.max(0, Math.min(255, Math.round(baseA * 255)));
          }
          frostBufCtx.putImageData(frostBufImg, 0, 0);

          ctx.save();
          ctx.imageSmoothingEnabled = true;
          ctx.drawImage(frostBufCanvas, 0, 0, fw, fh);

          if (p > 0.30) {
            const sheenA = smoothstep(0.30, 0.85, p) * mul;
            const sGrad = ctx.createLinearGradient(fw * 0.10, 0, fw * 0.90, fh);
            if (isDark) {
              sGrad.addColorStop(0, 'rgba(186, 230, 253, 0)');
              sGrad.addColorStop(0.32, `rgba(186, 230, 253, ${(0.055 * sheenA).toFixed(3)})`);
              sGrad.addColorStop(0.52, 'rgba(186, 230, 253, 0)');
              sGrad.addColorStop(0.76, `rgba(224, 242, 254, ${(0.048 * sheenA).toFixed(3)})`);
              sGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
            } else {
              sGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
              sGrad.addColorStop(0.36, `rgba(255, 255, 255, ${(0.20 * sheenA).toFixed(3)})`);
              sGrad.addColorStop(0.56, 'rgba(255, 255, 255, 0)');
              sGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
            }
            ctx.fillStyle = sGrad;
            ctx.fillRect(0, 0, fw, fh);
          }

          // Soft organic hairline ice fractures
          iceCracks.forEach(cr => {
            if (p < cr.threshold) return;
            const cp = Math.min(1, (p - cr.threshold) / 0.24) * mul;
            ctx.strokeStyle = isDark
              ? `rgba(218, 238, 252, ${(0.24 * cp).toFixed(3)})`
              : `rgba(71, 85, 105, ${(0.22 * cp).toFixed(3)})`;
            ctx.lineWidth = 0.65;
            ctx.beginPath();
            ctx.moveTo(cr.pts[0].x, cr.pts[0].y);
            const maxSeg = Math.max(1, Math.floor((cr.pts.length - 1) * cp));
            for (let k = 1; k <= maxSeg; k++) ctx.lineTo(cr.pts[k].x, cr.pts[k].y);
            ctx.stroke();
          });

          // Tiny trapped air bubbles
          iceBubbles.forEach(b => {
            if (p < b.t) return;
            const ba = Math.min(1, (p - b.t) / 0.22) * (isDark ? 0.18 : 0.34) * mul;
            ctx.fillStyle = isDark ? `rgba(218, 238, 252, ${ba.toFixed(3)})` : `rgba(255, 255, 255, ${ba.toFixed(3)})`;
            ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
          });
          ctx.restore();
        }

        function renderCornerFrost(p, isDark, dt) {
          fCtx.clearRect(0, 0, fw, fh);
          if (threeReady && renderer3D) renderer3D.clear();
          if (p <= 0.01 || !cellThresh) {
            frostCacheKey = '';
            return;
          }

          const hoverAlpha = 1 - Math.exp(-8.5 * dt);
          hoverLighten += ((hoverInside ? 1 : 0) - hoverLighten) * hoverAlpha;
          const globalHoverMul = Math.max(0, 1 - hoverLighten);
          const blurPx = (Math.max(0, p - 0.15) / 0.85) * 2.1 * globalHoverMul;
          const blurVal = blurPx > 0.08 ? `blur(${blurPx.toFixed(2)}px)` : 'none';
          frostCanvas.style.backdropFilter = blurVal;
          frostCanvas.style.webkitBackdropFilter = blurVal;

          if (globalHoverMul > 0.004) {
            if (p >= 0.995) {
              const key = `${fw}x${fh}_${isDark ? 'd' : 'l'}_${fRows}x${fCols}`;
              if (frostCacheKey !== key) {
                frostCacheCanvas.width = Math.max(1, Math.round(fw));
                frostCacheCanvas.height = Math.max(1, Math.round(fh));
                frostCacheCtx.clearRect(0, 0, frostCacheCanvas.width, frostCacheCanvas.height);
                drawFrostSurfaceTo(frostCacheCtx, 1.0, isDark, 1.0);
                frostCacheKey = key;
              }
              fCtx.save();
              fCtx.globalAlpha = globalHoverMul;
              fCtx.drawImage(frostCacheCanvas, 0, 0, fw, fh);
              fCtx.restore();
            } else {
              frostCacheKey = '';
              drawFrostSurfaceTo(fCtx, p, isDark, globalHoverMul);
            }
          }

          if (p > 0.18 && fw > 220 && fh > 90) {
            const frostReveal = Math.min(1, (p - 0.18) / 0.20);
            const dur = ACTIVITY_DURATIONS[activeActivity] || 14.5;
            const ENTER_DUR = 0.16;
            const EXIT_DUR = 0.40;

            actPhaseClock += dt;
            if (actPhase === 'entering') {
              runClock += dt;
              actTransitionAlpha = easeInOutCubic(Math.min(1, actPhaseClock / ENTER_DUR));
              if (actPhaseClock >= ENTER_DUR) {
                actPhase = 'active';
                actPhaseClock = 0;
                actTransitionAlpha = 1;
              }
            } else if (actPhase === 'active') {
              runClock += dt;
              actTransitionAlpha = 1;
              // Overlap exit fade with the final 0.45s of edge walk-off so the box never sits empty
              if (runClock >= Math.max(2.0, dur - EXIT_DUR)) {
                actPhase = 'exiting';
                actPhaseClock = 0;
              }
            } else if (actPhase === 'exiting') {
              runClock += dt;
              actTransitionAlpha = 1 - easeInOutCubic(Math.min(1, actPhaseClock / EXIT_DUR));
              for (let i = persistentMarks.length - 1; i >= 0; i--) {
                persistentMarks[i].life -= dt * 2.2;
              }
              if (actPhaseClock >= EXIT_DUR) {
                persistentMarks = [];
                startFreshActivity(activeActivity);
              }
            } else {
              persistentMarks = [];
              startFreshActivity(activeActivity);
            }

            if (actPhase !== 'pause' && actTransitionAlpha > 0.005) {
              // Activities ALWAYS advance seamlessly (even invisibly while hovered); visibility tracks globalHoverMul
              const actAlpha = frostReveal * actTransitionAlpha * globalHoverMul;
              renderActivity(activeActivity, runClock, actAlpha, isDark, dt);
            } else {
              charCanvas.style.opacity = '0';
              if (threeReady && renderer3D) renderer3D.clear();
            }
          }
        }

        // Graceful WebGL context-loss recovery & visibility pause
        if (charCanvas) {
          charCanvas.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            threeReady = false;
          }, { signal });
        }
        let lastTickTime = 0;
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) lastTickTime = 0;
        }, { signal });

        let destroyed = false;
        let rafId = 0;
        let prevCanRun = winterEnabled && getActive();
        function tick(now) {
          if (destroyed) return;
          rafId = requestAnimationFrame(tick);
          winterEnabled = getWinterEnabled();
          const canRun = winterEnabled && getActive();
          if (canRun !== prevCanRun) {
            prevCanRun = canRun;
            if (!canRun) {
              instantClearFrost();
            } else {
              resizeAll();
              scheduleIdleFrost(5500);
            }
          }
          if (document.hidden) return;
          const ts = typeof now === 'number' ? now : performance.now();
          const dt = lastTickTime ? clamp((ts - lastTickTime) / 1000, 0.001, 0.05) : 0.016;
          lastTickTime = ts;
          const dt60 = dt * 60;

          if (!canRun) {
            pCtx.clearRect(0, 0, pw, ph);
            fCtx.clearRect(0, 0, fw, fh);
            if (threeReady && renderer3D) renderer3D.clear();
            frostProgress = 0;
            return;
          }

          const isDark = document.documentElement.classList.contains('dark');
          syncBoxGeometry();
          pCtx.clearRect(0, 0, pw, ph);

          const minX = PILE_INSET;
          const maxX = Math.max(minX + 4, pile.length - PILE_INSET);
          const minScreenX = boxLeft + minX;
          const maxScreenX = boxLeft + maxX;

          // 1) Update & draw falling micro-snow dust above prompt box (with cursor wind-wake!)
          for (let i = 0; i < flakes.length; i++) {
            const f = flakes[i];
            f.phase += dt;
            f.vx *= Math.pow(0.94, dt60);
            f.x += (f.vx + Math.sin(f.phase) * 0.24) * dt60;
            f.y += f.vy * (isFocused ? 0.65 : 1) * dt60;

            const localCol = Math.round(f.x - boxLeft);
            const surfaceY = (localCol >= minX && localCol < maxX) ? (boxTop - pile[localCol]) : boxTop;

            if (f.y >= surfaceY) {
              depositSnow(localCol, 0.72 + f.r * 0.45);
              flakes[i] = spawnFlake(false);
              continue;
            }
            if (f.x < boxLeft - 12 || f.x > boxLeft + boxW + 12) {
              flakes[i] = spawnFlake(false);
              continue;
            }

            const topFade = Math.min(1, Math.max(0, (f.y - (boxTop - FLAKE_BAND)) / 22));
            pCtx.fillStyle = isDark
              ? `rgba(241, 245, 249, ${(f.alpha * topFade * 0.88).toFixed(3)})`
              : `rgba(100, 116, 139, ${(f.alpha * topFade * 0.44).toFixed(3)})`;
            pCtx.beginPath();
            pCtx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
            pCtx.fill();
            if (!isDark) {
              pCtx.fillStyle = `rgba(255, 255, 255, ${(f.alpha * topFade * 0.95).toFixed(3)})`;
              pCtx.beginPath();
              pCtx.arc(f.x - 0.25, f.y - 0.25, f.r * 0.7, 0, Math.PI * 2);
              pCtx.fill();
            }
          }

          // 2) Relax & draw natural 2-layer wind-sculpted snowbank resting on prompt box top edge
          relaxPile();
          if (maxX > minX) {
            // Back depth drift (subtle cool-shaded snowbank peeking behind front ridge)
            pCtx.save();
            pCtx.beginPath();
            pCtx.moveTo(minScreenX, boxTop + 0.5);
            for (let x = minX; x < maxX; x++) {
              const srcIdx = Math.min(maxX - 1, Math.max(minX, x + 9));
              pCtx.lineTo(boxLeft + x, boxTop - pile[srcIdx] * 0.82);
            }
            pCtx.lineTo(maxScreenX, boxTop + 0.5);
            pCtx.closePath();
            pCtx.fillStyle = isDark ? 'rgba(186, 208, 232, 0.34)' : 'rgba(198, 214, 232, 0.55)';
            pCtx.fill();
            pCtx.restore();

            // Main front wind-sculpted snowdrift
            pCtx.save();
            pCtx.beginPath();
            pCtx.moveTo(minScreenX, boxTop + 0.5);
            for (let x = minX; x < maxX; x++) {
              pCtx.lineTo(boxLeft + x, boxTop - pile[x]);
            }
            pCtx.lineTo(maxScreenX, boxTop + 0.5);
            pCtx.closePath();

            const grad = pCtx.createLinearGradient(0, boxTop - 22, 0, boxTop + 1);
            if (isDark) {
              grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
              grad.addColorStop(0.38, 'rgba(238, 245, 252, 0.94)');
              grad.addColorStop(0.76, 'rgba(203, 219, 236, 0.80)');
              grad.addColorStop(1, 'rgba(156, 178, 204, 0.44)');
            } else {
              grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
              grad.addColorStop(0.42, 'rgba(244, 248, 253, 0.98)');
              grad.addColorStop(0.78, 'rgba(216, 228, 241, 0.90)');
              grad.addColorStop(1, 'rgba(176, 194, 216, 0.62)');
            }
            pCtx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.45)' : 'rgba(100, 116, 139, 0.24)';
            pCtx.shadowBlur = isDark ? 6 : 5;
            pCtx.shadowOffsetY = 1.5;
            pCtx.fillStyle = grad;
            pCtx.fill();
            pCtx.shadowColor = 'transparent';

            pCtx.clip();

            const aoGrad = pCtx.createLinearGradient(0, boxTop - 6, 0, boxTop + 1);
            aoGrad.addColorStop(0, 'rgba(148, 172, 200, 0)');
            aoGrad.addColorStop(1, isDark ? 'rgba(100, 128, 164, 0.30)' : 'rgba(128, 152, 182, 0.28)');
            pCtx.fillStyle = aoGrad;
            pCtx.fillRect(minScreenX, boxTop - 6, maxScreenX - minScreenX, 7);

            const nowSec = ts * 0.001;
            for (let i = 0; i < snowGrains.length; i++) {
              const g = snowGrains[i];
              const col = Math.round(g.x);
              if (col < minX || col >= maxX) continue;
              const h = pile[col];
              if (h < 3.0) continue;
              const gy = boxTop - h * (1 - g.depthFrac);
              const twinkle = 0.2 + 0.8 * Math.pow(Math.max(0, Math.sin(nowSec * 1.4 + g.phase)), 2);
              pCtx.fillStyle = `rgba(255, 255, 255, ${(twinkle * (isDark ? 0.72 : 0.92)).toFixed(2)})`;
              pCtx.fillRect(boxLeft + g.x, gy, 1.1, 1.1);
            }

            pCtx.beginPath();
            let drawing = false;
            for (let x = minX; x < maxX; x++) {
              if (pile[x] > 0.6) {
                const ry = boxTop - pile[x] + 0.85;
                if (!drawing) { pCtx.moveTo(boxLeft + x, ry); drawing = true; }
                else pCtx.lineTo(boxLeft + x, ry);
              } else {
                drawing = false;
              }
            }
            pCtx.strokeStyle = isDark ? 'rgba(255,255,255,0.62)' : 'rgba(255,255,255,0.92)';
            pCtx.lineWidth = 1.7;
            pCtx.stroke();
            pCtx.restore();
          }

          // 3) Draw snow spray dust puffs (with gentle air drag & gravity across full viewport)
          for (let i = puffs.length - 1; i >= 0; i--) {
            const pf = puffs[i];
            pf.vx *= Math.pow(0.97, dt60);
            pf.x += pf.vx * dt60;
            pf.y += pf.vy * dt60;
            pf.vy += 0.055 * dt60;
            pf.life -= 0.028 * dt60;
            if (pf.life <= 0) { puffs.splice(i, 1); continue; }
            pCtx.fillStyle = isDark
              ? `rgba(248,250,252,${(pf.life * 0.85).toFixed(3)})`
              : `rgba(148,163,184,${(pf.life * 0.58).toFixed(3)})`;
            pCtx.beginPath();
            pCtx.arc(pf.x, pf.y, pf.r, 0, Math.PI * 2);
            pCtx.fill();
          }

          // 3b) Update snowballs (roll on ledge, merge on collision, arc & fly across ENTIRE viewport!)
          for (let i = snowballs.length - 1; i >= 0; i--) {
            const sb = snowballs[i];
            if (!sb.falling) {
              sb.x += sb.vx * dt60;
              sb.rot += (sb.vx * dt60) / Math.max(3, sb.r);
              sb.vx *= Math.pow(0.96, dt60);
              if (Math.abs(sb.vx) > 0.35) {
                const scooped = scoopSnowAt(sb.x, Math.max(8, sb.r * 0.95));
                if (scooped > 0.08) {
                  sb.r = Math.min(24, Math.sqrt(sb.r * sb.r + scooped * 0.28));
                }
              }
              sb.y = boxTop - sb.r + 0.8;
              // Roll off left or right edge of prompt box -> true parabolic arc across full screen!
              if (sb.x < minScreenX - 2 || sb.x > maxScreenX + 2) {
                sb.falling = true;
                sb.vx = sb.x < minScreenX ? Math.min(-1.5, sb.vx) : Math.max(1.5, sb.vx);
                sb.vy = -Math.min(3.5, Math.abs(sb.vx) * 0.22) - 0.5;
              }
            } else {
              sb.x += sb.vx * dt60;
              sb.vy += 0.44 * dt60;
              sb.y += sb.vy * dt60;
              sb.rot += (sb.vx * dt60) / Math.max(3, sb.r);
              // Only remove once completely outside the REAL browser viewport!
              if (sb.y - sb.r > ph + 40 || sb.x + sb.r < -40 || sb.x - sb.r > pw + 40) {
                snowballs.splice(i, 1);
                continue;
              }
            }
          }

          // 3c) Snowball-to-snowball merging (conserves area/mass + momentum + powdery impact burst!)
          for (let i = 0; i < snowballs.length; i++) {
            for (let j = snowballs.length - 1; j > i; j--) {
              const a = snowballs[i];
              const b = snowballs[j];
              const dist = Math.hypot(a.x - b.x, a.y - b.y);
              if (dist < (a.r + b.r) * 0.88) {
                const mA = a.r * a.r;
                const mB = b.r * b.r;
                const mTot = mA + mB;
                a.x = (a.x * mA + b.x * mB) / mTot;
                a.y = (a.y * mA + b.y * mB) / mTot;
                a.vx = (a.vx * mA + b.vx * mB) / mTot;
                a.vy = (a.vy * mA + b.vy * mB) / mTot;
                a.r = Math.min(25, Math.sqrt(mTot));
                a.falling = a.falling && b.falling;
                if (!a.falling) a.y = boxTop - a.r + 0.8;
                spawnSnowBurst(a.x, a.y, 8, a.vx * 0.35, -1.6);
                snowballs.splice(j, 1);
              }
            }
          }

          // 3d) Draw organic hand-packed snowballs (soft slightly lumpy rotating contour, never sterile circles)
          for (let i = 0; i < snowballs.length; i++) {
            const sb = snowballs[i];
            pCtx.save();
            pCtx.shadowColor = isDark ? 'rgba(15,23,42,0.52)' : 'rgba(100,116,139,0.24)';
            pCtx.shadowBlur = 8;
            pCtx.shadowOffsetY = 2;

            const lobes = 12;
            pCtx.beginPath();
            for (let k = 0; k <= lobes; k++) {
              const ang = (k / lobes) * Math.PI * 2;
              const lump = 1 + 0.055 * Math.sin(ang * 3 + sb.rot + (sb.seed || 0))
                             + 0.035 * Math.cos(ang * 5 - sb.rot * 0.7 + (sb.seed || 0));
              const px = sb.x + Math.cos(ang) * sb.r * lump;
              const py = sb.y + Math.sin(ang) * sb.r * lump;
              if (k === 0) pCtx.moveTo(px, py);
              else pCtx.lineTo(px, py);
            }
            pCtx.closePath();

            const sg = pCtx.createRadialGradient(
              sb.x - sb.r * 0.28, sb.y - sb.r * 0.32, sb.r * 0.08,
              sb.x, sb.y, sb.r * 1.06
            );
            sg.addColorStop(0, '#ffffff');
            sg.addColorStop(0.62, isDark ? '#eaf1f8' : '#f4f8fc');
            sg.addColorStop(1, isDark ? '#b4c8df' : '#c6d5e6');
            pCtx.fillStyle = sg;
            pCtx.fill();
            pCtx.shadowColor = 'transparent';

            if (sb.r >= 5.5) {
              pCtx.save();
              pCtx.clip();
              pCtx.strokeStyle = isDark ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.68)';
              pCtx.lineWidth = Math.max(1.0, sb.r * 0.11);
              pCtx.beginPath();
              pCtx.arc(sb.x, sb.y, sb.r * 0.60, sb.rot, sb.rot + 1.15);
              pCtx.stroke();
              pCtx.restore();
            }

            pCtx.strokeStyle = isDark ? 'rgba(255,255,255,0.52)' : 'rgba(148,163,184,0.34)';
            pCtx.lineWidth = 0.75;
            pCtx.stroke();
            pCtx.restore();
          }

          // 4) Update & draw organic inward glacial frost (gradual, unhurried crystallization)
          if (isFrosted) {
            frostProgress = Math.min(1, frostProgress + 0.34 * dt);
          } else {
            frostProgress = Math.max(0, frostProgress - 5.7 * dt);
          }
          renderCornerFrost(frostProgress, isDark, dt);
        }


        resizeAll();
        window.addEventListener('resize', resizeAll, { passive: true, signal });
        if (!window.matchMedia || !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          rafId = requestAnimationFrame(tick);
          scheduleIdleFrost(7500);
        }

        return function destroyWinterEngine() {
          destroyed = true;
          ac.abort();
          if (rafId) cancelAnimationFrame(rafId);
          if (idleTimer) clearTimeout(idleTimer);
          instantClearFrost();
          snowballs.length = 0;
          puffs.length = 0;
          pCtx.clearRect(0, 0, pw, ph);
          physCanvas.style.cssText = '';
          if (renderer3D) {
            try { renderer3D.dispose(); } catch {}
          }
        };

}