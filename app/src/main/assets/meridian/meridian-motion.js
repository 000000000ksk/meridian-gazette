'use strict';
// THE MERIDIAN GAZETTE v20 — Seamless Vortex Unfold, Cascade & Depth Transitions
  // =========================================================
  // PYTHAGORA CUBE-ROLL → EVA Q MULTI-WAVE BFS CASCADE ENGINE!
  // =========================================================
  function runSpiralPerimeterRoll(originEl, onMidpoint) {
    // 案B: 『内周→外周・螺旋ロール (Spiral Perimeter Cascade)』
    const bRect = boardWrap.getBoundingClientRect();
    const W = bRect.width, H = bRect.height;
    const stage = document.getElementById('cascadeStage');
    const layer = document.getElementById('cascadeLayer');
    if (W <= 0 || H <= 0 || !stage || !layer) {
      try { onMidpoint(); } finally { state.isAnimating = false; }
      return;
    }
    layer.innerHTML = '';
    stage.classList.remove('is-rolling');
    stage.classList.add('is-active');

    const cols = W < 540 ? 5 : 7;
    const rows = W < 540 ? 7 : 5;
    const cw = W / cols, ch = H / rows;
    let sc = Math.floor(cols / 2), sr = Math.floor(rows / 2);
    if (originEl) {
      const r = originEl.getBoundingClientRect();
      sc = Math.max(0, Math.min(cols - 1, Math.floor(((r.left + r.width / 2) - bRect.left) / cw)));
      sr = Math.max(0, Math.min(rows - 1, Math.floor(((r.top + r.height / 2) - bRect.top) / ch)));
    }

    // Build outward clockwise spiral sequence covering all cells
    const visited = new Set([`${sc},${sr}`]);
    const order = [{ c: sc, r: sr, dir: 'seed' }];
    const dirs = [[1,0,'left'], [0,1,'top'], [-1,0,'right'], [0,-1,'bottom']];
    let c = sc, r = sr, stepLen = 1, dirIdx = 0;
    while (order.length < cols * rows && stepLen <= Math.max(cols, rows) * 2) {
      for (let rep = 0; rep < 2; rep++) {
        const [dc, dr, edge] = dirs[dirIdx % 4];
        for (let s = 0; s < stepLen; s++) {
          c += dc; r += dr;
          if (c >= 0 && c < cols && r >= 0 && r < rows) {
            const k = `${c},${r}`;
            if (!visited.has(k)) { visited.add(k); order.push({ c, r, dir: edge }); }
          }
        }
        dirIdx++;
      }
      stepLen++;
    }

    const tempo = Math.max(0.65, Math.min(1.5, state.waveMs / 56));
    let elapsed = 0;
    order.forEach((cell, idx) => {
      const el = document.createElement('div');
      el.className = 'f-panel' + (idx === 0 ? ' is-seed is-tense' : '');
      el.style.left = `${Math.floor(cell.c * cw) - 2}px`; el.style.top = `${Math.floor(cell.r * ch) - 2}px`;
      el.style.width = `${Math.ceil(cw) + 4}px`; el.style.height = `${Math.ceil(ch) + 4}px`;
      el.innerHTML = `<div class="f-face f-front" data-scale="${idx === 0 ? 'CORE' : String(idx).padStart(2,'0')}"></div><div class="f-face f-back"></div>`;
      if (cell.dir === 'left')   { el.style.transformOrigin = 'left center';   el.style.transform = 'rotateY(-176deg)'; }
      if (cell.dir === 'right')  { el.style.transformOrigin = 'right center';  el.style.transform = 'rotateY(176deg)'; }
      if (cell.dir === 'top')    { el.style.transformOrigin = 'top center';    el.style.transform = 'rotateX(176deg)'; }
      if (cell.dir === 'bottom') { el.style.transformOrigin = 'bottom center'; el.style.transform = 'rotateX(-176deg)'; }
      layer.appendChild(el);

      // Exponentially accelerating delay: heavy slow inner ring -> rapid outer perimeter
      const gap = idx === 0 ? 0 : Math.max(10, Math.round((56 * Math.pow(0.89, idx - 1)) * tempo));
      elapsed += gap;
      const dur = Math.max(55, Math.round((130 - idx * 2.2) * tempo));
      setTimeout(() => {
        if (idx === 0) playSfx('q-crack');
        else if (idx < 6 || idx % 3 === 0) playSfx('musica', idx);
        el.style.opacity = '1';
        el.style.transition = `transform ${dur}ms cubic-bezier(0.12, 0.94, 0.22, 1)`;
        el.style.transform = 'rotateX(0deg) rotateY(0deg)';
      }, elapsed);
    });

    setTimeout(() => {
      playSfx('thud');
      try { onMidpoint(); } catch (err) { console.error("[meridian-motion]", err); }
      layer.style.transition = 'opacity 135ms ease';
      layer.style.opacity = '0';
      setTimeout(() => {
        stage.classList.remove('is-active');
        layer.innerHTML = ''; layer.style.opacity = '1'; layer.style.transition = 'none';
        state.isAnimating = false;
      }, 140);
    }, elapsed + Math.round(130 * tempo));
  }

  function runFractalDoublingUnfold(originEl, onMidpoint, withClockwork = false) {
    // v18: Mathematically Watertight Seamless-Grid 4-Arm Clockwise Spiral Vortex (ZERO GAPS!)
    const bRect = boardWrap.getBoundingClientRect();
    const W = bRect.width, H = bRect.height;
    const stage = document.getElementById('cascadeStage');
    const layer = document.getElementById('cascadeLayer');
    if (W <= 0 || H <= 0 || !stage || !layer) {
      try { onMidpoint(); } finally { state.isAnimating = false; }
      return;
    }
    layer.innerHTML = '';
    stage.classList.remove('is-rolling');
    stage.classList.add('is-active');

    const cols = W < 540 ? 6 : 8;
    const rows = W < 540 ? 8 : 6;
    const cw = W / cols, ch = H / rows;

    let sc = Math.floor(cols / 2), sr = Math.floor(rows / 2);
    if (originEl) {
      const r = originEl.getBoundingClientRect();
      sc = Math.max(0, Math.min(cols - 1, Math.floor(((r.left + r.width / 2) - bRect.left) / cw)));
      sr = Math.max(0, Math.min(rows - 1, Math.floor(((r.top + r.height / 2) - bRect.top) / ch)));
    }

    const tempo = Math.max(0.65, Math.min(1.5, state.waveMs / 56));
    const easeBrake = 'cubic-bezier(0.14, 0.96, 0.22, 1)';
    const easeSlam  = 'cubic-bezier(0.05, 0.98, 0.14, 1)';
    const easeWhip  = 'cubic-bezier(0.12, 0.94, 0.22, 1)';

    const keyOf = (c, r) => `${c},${r}`;
    const visited = new Set([keyOf(sc, sr)]);
    const cardinal = [
      { dc: 0, dr: -1, edge: 'bottom', arm: 0 },
      { dc: 1, dr: 0,  edge: 'left',   arm: 1 },
      { dc: 0, dr: 1,  edge: 'top',    arm: 2 },
      { dc: -1, dr: 0, edge: 'right',  arm: 3 }
    ];

    const seedCell = { c: sc, r: sr, edge: 'seed', ring: 0, wave: 0 };
    const beat1Cells = [];
    const frontier = [];

    cardinal.forEach(d => {
      const nc = sc + d.dc, nr = sr + d.dr;
      if (nc >= 0 && nc < cols && nr >= 0 && nr < rows) {
        visited.add(keyOf(nc, nr));
        const item = { c: nc, r: nr, edge: d.edge, ring: 1, wave: 1 };
        beat1Cells.push(item);
        frontier.push(item);
      }
    });

    const beat3Cells = [];
    while (frontier.length) {
      frontier.sort((a, b) => {
        if (a.ring !== b.ring) return a.ring - b.ring;
        const angA = ((Math.atan2(a.r - sr, a.c - sc) + Math.PI * 2) % (Math.PI / 2));
        const angB = ((Math.atan2(b.r - sr, b.c - sc) + Math.PI * 2) % (Math.PI / 2));
        return angA - angB;
      });
      const cur = frontier.shift();
      for (const d of cardinal) {
        const nc = cur.c + d.dc, nr = cur.r + d.dr;
        if (nc >= 0 && nc < cols && nr >= 0 && nr < rows && !visited.has(keyOf(nc, nr))) {
          visited.add(keyOf(nc, nr));
          const ring = Math.max(Math.abs(nc - sc), Math.abs(nr - sr));
          const angMod = ((Math.atan2(nr - sr, nc - sc) + Math.PI * 2) % (Math.PI / 2)) / (Math.PI / 2);
          const wave = ring * 2 + (angMod > 0.45 ? 1 : 0);
          const nextItem = { c: nc, r: nr, edge: d.edge, ring, wave };
          beat3Cells.push(nextItem);
          frontier.push(nextItem);
        }
      }
    }

    const makeGridPanel = (cell, label, isSeed = false, isPrimary = false) => {
      const el = document.createElement('div');
      el.className = 'f-panel' + (isSeed ? ' is-seed is-tense' : '') + (isPrimary ? ' is-primary' : '');
      el.style.left = `${Math.floor(cell.c * cw) - 2}px`;
      el.style.top = `${Math.floor(cell.r * ch) - 2}px`;
      el.style.width = `${Math.ceil(cw) + 4}px`;
      el.style.height = `${Math.ceil(ch) + 4}px`;
      el.innerHTML = `<div class="f-face f-front" data-scale="${label}">${isSeed ? '<div class="f-core-ring"></div>' : ''}</div><div class="f-face f-back"></div>`;
      if (cell.edge === 'left')   { el.style.transformOrigin = 'left center';   el.style.transform = 'rotateY(-176deg)'; }
      if (cell.edge === 'right')  { el.style.transformOrigin = 'right center';  el.style.transform = 'rotateY(176deg)'; }
      if (cell.edge === 'top')    { el.style.transformOrigin = 'top center';    el.style.transform = 'rotateX(176deg)'; }
      if (cell.edge === 'bottom') { el.style.transformOrigin = 'bottom center'; el.style.transform = 'rotateX(-176deg)'; }
      layer.appendChild(el);
      return el;
    };

    const seedEl = makeGridPanel(seedCell, withClockwork ? 'GEAR' : 'CORE', true, false);
    const beat1Els = beat1Cells.map(c => ({ cell: c, el: makeGridPanel(c, 'I', false, true) }));
    const romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
    const beat3Els = beat3Cells.map(c => ({ cell: c, el: makeGridPanel(c, romans[Math.min(romans.length - 1, c.ring)], false, false) }));

    let cwGear = null;
    if (withClockwork) {
      cwGear = document.createElement('div');
      cwGear.className = 'clockwork-core';
      const gs = Math.round(Math.min(cw, ch) * 2.1);
      const gx = (sc + 0.5) * cw, gy = (sr + 0.5) * ch;
      cwGear.style.left = `${gx - gs / 2}px`; cwGear.style.top = `${gy - gs / 2}px`;
      cwGear.style.width = `${gs}px`; cwGear.style.height = `${gs}px`;
      cwGear.innerHTML = `<svg viewBox="0 0 120 120" width="${gs}" height="${gs}" fill="none"><circle cx="60" cy="60" r="52" stroke="#c49844" stroke-width="2.2" stroke-dasharray="6 4"/><circle cx="60" cy="60" r="38" stroke="#f5e6c8" stroke-width="1.2"/><path d="M60 8 L60 112 M8 60 L112 60 M23 23 L97 97 M97 23 L23 97" stroke="#c49844" stroke-width="1.2"/><circle cx="60" cy="60" r="8" fill="#c49844"/></svg>`;
      layer.appendChild(cwGear);
    }

    const setPanelDeg = (item, deg, durMs, easing) => {
      const { el, cell } = item;
      el.style.opacity = '1';
      el.style.transition = `transform ${Math.round(durMs)}ms ${easing}`;
      if (cell.edge === 'left')   el.style.transform = `rotateY(${-deg}deg)`;
      if (cell.edge === 'right')  el.style.transform = `rotateY(${deg}deg)`;
      if (cell.edge === 'top')    el.style.transform = `rotateX(${deg}deg)`;
      if (cell.edge === 'bottom') el.style.transform = `rotateX(${-deg}deg)`;
    };

    playSfx('q-crack');
    boardEl.classList.add('is-tame-breath');
    if (cwGear) requestAnimationFrame(() => { cwGear.style.transform = 'rotate(-48deg) scale(0.92)'; });
    requestAnimationFrame(() => {
      beat1Els.forEach(item => setPanelDeg(item, 108, 68 * tempo, easeBrake));
    });

    const tBeat2 = Math.round(148 * tempo);
    setTimeout(() => {
      playSfx('q-slam');
      if (withClockwork) playSfx('musica', 5);
      if (cwGear) { cwGear.style.transition = `transform ${Math.round(180 * tempo)}ms cubic-bezier(0.08, 0.96, 0.2, 1)`; cwGear.style.transform = 'rotate(180deg) scale(1.2)'; }
      boardEl.classList.remove('is-tame-breath');
      seedEl.classList.remove('is-tense');
      seedEl.classList.add('is-locked');
      boardEl.classList.remove('is-thud');
      void boardEl.offsetWidth;
      boardEl.classList.add('is-thud');
      beat1Els.forEach(item => setPanelDeg(item, 0, 68 * tempo, easeSlam));
    }, tBeat2);

    const waveNums = [...new Set(beat3Els.map(x => x.cell.wave))].sort((a, b) => a - b);
    const tBeat3 = Math.round(224 * tempo);
    let elapsed = tBeat3;
    waveNums.forEach((wn, idx) => {
      const gap = idx === 0 ? 0 : Math.max(12, Math.round(44 * Math.pow(0.84, idx - 1) * tempo));
      elapsed += gap;
      const dur = Math.max(46, Math.round((94 - idx * 4.5) * tempo));
      const fireAt = elapsed;
      setTimeout(() => {
        playSfx(withClockwork && idx % 2 === 1 ? 'musica' : 'q-whip', idx);
        beat3Els.forEach(item => {
          if (item.cell.wave === wn) setPanelDeg(item, 0, dur, easeWhip);
        });
      }, fireAt);
    });

    setTimeout(() => {
      playSfx('thud');
      try { onMidpoint(); } catch (err) { console.error("[meridian-motion]", err); }
      layer.style.transition = 'opacity 135ms ease';
      layer.style.opacity = '0';
      setTimeout(() => {
        stage.classList.remove('is-active');
        layer.innerHTML = ''; layer.style.opacity = '1'; layer.style.transition = 'none';
        state.isAnimating = false;
      }, 140);
    }, elapsed + Math.round(105 * tempo));
  }

  function runPythagoraAndCascade(originEl, onMidpoint) {
    if (state.isAnimating) return;
    state.isAnimating = true;

    if (state.mech === 'instant') {
      playSfx('tap', 0);
      try {
        onMidpoint();
      } finally {
        state.isAnimating = false;
      }
      return;
    }

    if (state.mech === 'gc-roll') {
      playSfx('roll', 0);
      setTimeout(() => {
        try { onMidpoint(); } finally { state.isAnimating = false; }
      }, 150);
      return;
    }

    if (state.mech === 'fractal' || state.mech === 'clockwork-vortex' || state.mech === 'spiral-roll') {
      try {
        if (state.mech === 'fractal') runFractalDoublingUnfold(originEl, onMidpoint, false);
        else if (state.mech === 'clockwork-vortex') runFractalDoublingUnfold(originEl, onMidpoint, true);
        else runSpiralPerimeterRoll(originEl, onMidpoint);
      } catch (err) {
        console.error('[meridian-motion]', err);
        try { onMidpoint(); } catch (_) {}
        state.isAnimating = false;
      }
      return;
    }

    const bRect = boardWrap.getBoundingClientRect();
    const W = bRect.width, H = bRect.height;
    const stage = document.getElementById('cascadeStage');
    const layer = document.getElementById('cascadeLayer');
    if (W <= 0 || H <= 0 || !stage || !layer) {
      try { onMidpoint(); } finally { state.isAnimating = false; }
      return;
    }
    const targetCell = W < 540 ? 78 : 116;
    const cols = Math.max(4, Math.min(7, Math.round(W / targetCell)));
    const rows = Math.max(4, Math.min(8, Math.round(H / targetCell)));
    const cw = W / cols;
    const ch = H / rows;

    stage.style.setProperty('--cw', `${cw}px`);
    stage.style.setProperty('--ch', `${ch}px`);
    layer.innerHTML = '';
    stage.classList.add('is-active');

    // Determine start grid cell (sr, sc) from originEl
    let sr = Math.floor(rows / 2), sc = Math.floor(cols / 2);
    if (originEl) {
      const r = originEl.getBoundingClientRect();
      const ox = (r.left + r.width / 2) - bRect.left;
      const oy = (r.top + r.height / 2) - bRect.top;
      sc = Math.max(0, Math.min(cols - 1, Math.floor(ox / cw)));
      sr = Math.max(0, Math.min(rows - 1, Math.floor(oy / ch)));
    }

    // Build Pythagora Roll Path (1..3 steps along grid edges toward board center)
    const doRoll = state.mech === 'roll-cascade';
    const path = [];
    let cr = sr, cc = sc;
    const midR = Math.floor(rows / 2), midC = Math.floor(cols / 2);
    if (doRoll) {
      const steps = state.rollSteps;
      for (let s = 0; s < steps; s++) {
        let dr = 0, dc = 0;
        const diffC = midC - cc, diffR = midR - cr;
        if (Math.abs(diffC) >= Math.abs(diffR) && diffC !== 0) dc = Math.sign(diffC);
        else if (diffR !== 0) dr = Math.sign(diffR);
        else {
          // Already at center: do a crisp step left/up or right/down
          if (cc > 0) dc = -1; else if (cc < cols - 1) dc = 1;
          else if (cr > 0) dr = -1; else dr = 1;
        }
        path.push({ fromR: cr, fromC: cc, toR: cr + dr, toC: cc + dc, dr, dc });
        cr += dr; cc += dc;
      }
    }

    const landR = cr, landC = cc;

    const fireBfsCascade = () => {
      stage.classList.remove('is-rolling');
      layer.innerHTML = '';

      // Subtle thud on landing!
      boardEl.classList.remove('is-thud');
      void boardEl.offsetWidth;
      boardEl.classList.add('is-thud');
      playSfx('thud');

      // BFS from (landR, landC) covering EVERY cell on the board!
      const visited = Array.from({ length: rows }, () => Array(cols).fill(false));
      const queue = [{ r: landR, c: landC, dist: 0, from: 'seed' }];
      visited[landR][landC] = true;
      const order = [];
      let maxDist = 0;

      const dirs = [
        { dr: -1, dc: 0, from: 'bottom' }, // tile is above parent -> hinges on its bottom edge
        { dr:  1, dc: 0, from: 'top'    }, // tile is below parent -> hinges on its top edge
        { dr:  0, dc: -1, from: 'right' }, // tile is left of parent -> hinges on its right edge
        { dr:  0, dc:  1, from: 'left'  }  // tile is right of parent -> hinges on its left edge
      ];

      while (queue.length) {
        const cur = queue.shift();
        order.push(cur);
        if (cur.dist > maxDist) maxDist = cur.dist;
        for (const d of dirs) {
          const nr = cur.r + d.dr, nc = cur.c + d.dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !visited[nr][nc]) {
            visited[nr][nc] = true;
            queue.push({ r: nr, c: nc, dist: cur.dist + 1, from: d.from });
          }
        }
      }

      const waveStep = state.waveMs;
      const tileDur = Math.max(170, Math.min(300, waveStep * 3.8));
      const frag = document.createDocumentFragment();
      const tileEls = [];

      order.forEach(cell => {
        const el = document.createElement('div');
        el.className = 'c-tile' + (cell.dist === 0 ? ' is-seed' : '');
        el.style.left = `${Math.floor(cell.c * cw) - 2}px`;
        el.style.top = `${Math.floor(cell.r * ch) - 2}px`;
        el.style.width = `${Math.ceil(cw) + 4}px`;
        el.style.height = `${Math.ceil(ch) + 4}px`;
        el.innerHTML = `<div class="c-tile-face c-tile-front"></div><div class="c-tile-face c-tile-back"></div>`;

        if (cell.dist === 0) {
          el.style.opacity = '1';
          el.style.transform = 'none';
        } else {
          if (cell.from === 'left')   { el.style.transformOrigin = 'left center';   el.style.transform = 'rotateY(-176deg)'; }
          if (cell.from === 'right')  { el.style.transformOrigin = 'right center';  el.style.transform = 'rotateY(176deg)';  }
          if (cell.from === 'top')    { el.style.transformOrigin = 'top center';    el.style.transform = 'rotateX(176deg)';  }
          if (cell.from === 'bottom') { el.style.transformOrigin = 'bottom center'; el.style.transform = 'rotateX(-176deg)'; }
        }
        frag.appendChild(el);
        tileEls.push({ el, dist: cell.dist });
      });
      layer.appendChild(frag);

      // Fire wave by wave (d = 1, 2, 3, ... maxDist) -> "パタ・パタ・パタ・パタ〜ッ!"
      for (let d = 1; d <= maxDist; d++) {
        setTimeout(() => {
          playSfx('wave', d - 1);
          tileEls.forEach(item => {
            if (item.dist !== d) return;
            item.el.style.opacity = '1';
            item.el.style.transition = `transform ${tileDur}ms cubic-bezier(0.2, 0.9, 0.25, 1)`;
            item.el.style.transform = 'rotateX(0deg) rotateY(0deg)';
          });
        }, d * waveStep);
      }

      // Swap underlying page right as full screen is covered, then reveal crisply
      const totalCascadeMs = maxDist * waveStep + tileDur;
      setTimeout(() => {
        try { onMidpoint(); } catch (err) { console.error("[meridian-motion]", err); }
        layer.style.transition = 'opacity 140ms ease';
        layer.style.opacity = '0';
        setTimeout(() => {
          stage.classList.remove('is-active');
          layer.innerHTML = '';
          layer.style.opacity = '1';
          layer.style.transition = 'none';
          state.isAnimating = false;
        }, 150);
      }, totalCascadeMs - 30);
    };

    if (!doRoll || path.length === 0) {
      fireBfsCascade();
      return;
    }

    // Execute Pythagora Edge-Axis Cube Roll steps along the board grid!
    stage.classList.add('is-rolling');
    const cube = document.createElement('div');
    cube.className = 'roll-cube';
    cube.style.width = `${cw}px`;
    cube.style.height = `${ch}px`;
    cube.appendChild(createCoreEmblemSvg(Math.min(cw, ch) * 0.48));
    layer.appendChild(cube);

    const stepDur = 145;
    let idx = 0;

    const runRollStep = () => {
      if (idx >= path.length) {
        fireBfsCascade();
        return;
      }
      const stp = path[idx];
      cube.style.transition = 'none';
      cube.style.left = `${stp.fromC * cw}px`;
      cube.style.top = `${stp.fromR * ch}px`;
      cube.style.transform = 'none';

      let origin = 'center center', targetTf = 'none';
      if (stp.dc === 1)  { origin = 'right center';  targetTf = 'rotateY(180deg)'; }
      if (stp.dc === -1) { origin = 'left center';   targetTf = 'rotateY(-180deg)'; }
      if (stp.dr === 1)  { origin = 'bottom center'; targetTf = 'rotateX(-180deg)'; }
      if (stp.dr === -1) { origin = 'top center';    targetTf = 'rotateX(180deg)'; }
      cube.style.transformOrigin = origin;

      // Force layout before animating edge-axis roll
      void cube.offsetWidth;
      playSfx('roll', idx);
      cube.style.transition = `transform ${stepDur}ms cubic-bezier(0.32, 0.04, 0.22, 1)`;
      cube.style.transform = targetTf;

      idx++;
      setTimeout(runRollStep, stepDur + 12);
    };

    runRollStep();
  }

  function diveToDepth(targetDepth, originEl = null) {
    const nextD = Math.max(0, targetDepth);
    if (nextD === state.depth && state.boardStack.length === 0) return;
    runPythagoraAndCascade(originEl, () => {
      state.boardStack = [];
      state.depth = nextD;
      state.selectedLeafId = null;
      renderBoard(state.mech === 'gc-roll', { reuseCache: true });
      if (typeof scheduleSaveState === 'function') scheduleSaveState(240); else saveState();
    });
  }

