'use strict';
// THE MERIDIAN GAZETTE v20 — 1-Bit Copperplate InkEngine, Engravings & Procedural Audio
  // =========================================================
  // v15: ANALOG COPPERPLATE / PEN-PLOTTER DRAWING ENGINE (InkEngine)
  // Extracts fine hairline weight, sweeping spline momentum,
  // multi-pass ink density pooling, & crisp 1-bit ink bite
  // =========================================================
  const InkEngine = {
    hash(n) {
      const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
      return s - Math.floor(s);
    },
    // Ultra-fine variable-nib hairline with subtle paper-fiber drift & optional double-pass density
    hairline(ctx, x1, y1, x2, y2, opts = {}) {
      const { width = 0.72, jitter = 0.38, passes = 1, color = null, segs = 12 } = opts;
      if (color) ctx.strokeStyle = color;
      for (let p = 0; p < passes; p++) {
        ctx.lineWidth = Math.max(0.38, width * (p === 0 ? 1 : 0.62));
        ctx.beginPath();
        for (let i = 0; i <= segs; i++) {
          const t = i / segs;
          const taper = Math.sin(t * Math.PI);
          const n = this.hash(i * 19.3 + p * 71.7 + x1 * 0.13 + y1 * 0.29) - 0.5;
          const ox = n * jitter * 2 * (0.25 + 0.75 * taper);
          const oy = (this.hash(i * 31.1 + p * 43.9 + y2 * 0.17) - 0.5) * jitter * 1.6;
          const px = x1 + (x2 - x1) * t + ox;
          const py = y1 + (y2 - y1) * t + oy;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
    },
    // Sweeping Catmull-Rom spline rendered with variable-weight plotter nib + fine echo hairlines
    curve(ctx, pts, opts = {}) {
      if (pts.length < 2) return;
      const { width = 0.85, passes = 2, spread = 0.9, color = null } = opts;
      if (color) ctx.strokeStyle = color;
      for (let p = 0; p < passes; p++) {
        const offset = (p - (passes - 1) / 2) * spread;
        ctx.lineWidth = Math.max(0.42, width * (p === 0 ? 1 : 0.58));
        ctx.beginPath();
        for (let i = 0; i < pts.length - 1; i++) {
          const p0 = pts[Math.max(0, i - 1)];
          const p1 = pts[i];
          const p2 = pts[i + 1];
          const p3 = pts[Math.min(pts.length - 1, i + 2)];
          const steps = 10;
          for (let s = 0; s <= steps; s++) {
            const t = s / steps, t2 = t * t, t3 = t2 * t;
            const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
            const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
            const drift = (this.hash(i * 41 + s * 7 + p * 101) - 0.5) * 0.42;
            if (i === 0 && s === 0) ctx.moveTo(x + drift, y + offset + drift * 0.7);
            else ctx.lineTo(x + drift, y + offset + drift * 0.7);
          }
        }
        ctx.stroke();
      }
    },
    // Multi-pass copperplate compass circle (fine overlapping orbits with subtle organic drift)
    circle(ctx, cx, cy, r, opts = {}) {
      const { width = 0.75, passes = 2, wobble = 0.45, color = null, steps = 72 } = opts;
      if (color) ctx.strokeStyle = color;
      for (let p = 0; p < passes; p++) {
        ctx.lineWidth = Math.max(0.4, width * (p === 0 ? 1 : 0.6));
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const a = (i / steps) * Math.PI * 2;
          const dr = Math.sin(a * 3 + p * 2.1 + r * 0.05) * wobble + (this.hash(i * 13 + p * 57) - 0.5) * wobble * 0.65;
          const px = cx + Math.cos(a) * (r + dr);
          const py = cy + Math.sin(a) * (r + dr);
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
    },
    // Crisp 1-bit monochrome ink threshold pass (removes muddy gray anti-aliasing like vintage monograph prints)
    crispInkPass(ctx, w, h, paperHex = [223, 209, 180], inkHex = [18, 16, 13]) {
      const img = ctx.getImageData(0, 0, w, h);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        // Ordered micro-grain threshold so thin lines stay crisp 1-bit ink without gray blur
        const grain = ((i * 2654435761 >>> 24) & 31) - 16;
        if (lum + grain < 168) {
          d[i] = inkHex[0]; d[i + 1] = inkHex[1]; d[i + 2] = inkHex[2]; d[i + 3] = 255;
        } else {
          d[i] = paperHex[0]; d[i + 1] = paperHex[1]; d[i + 2] = paperHex[2]; d[i + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    },
    // Sharp pen-plotter coordinate axis with filled arrowhead & optional outer ticks
    arrowAxis(ctx, x1, y1, x2, y2, opts = {}) {
      const { color = '#12100d', width = 0.95, headLen = 6, ticks = 0, tickSize = 3.5 } = opts;
      this.hairline(ctx, x1, y1, x2, y2, { width, jitter: 0.22, passes: 2, color, segs: 14 });
      const ang = Math.atan2(y2 - y1, x2 - x1);
      ctx.save();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(ang - 0.34), y2 - headLen * Math.sin(ang - 0.34));
      ctx.lineTo(x2 - headLen * 0.72 * Math.cos(ang), y2 - headLen * 0.72 * Math.sin(ang));
      ctx.lineTo(x2 - headLen * Math.cos(ang + 0.34), y2 - headLen * Math.sin(ang + 0.34));
      ctx.closePath();
      ctx.fill();
      if (ticks > 0) {
        const nx = -Math.sin(ang), ny = Math.cos(ang);
        for (let i = 1; i <= ticks; i++) {
          const t = i / (ticks + 1);
          const tx = x1 + (x2 - x1) * t;
          const ty = y1 + (y2 - y1) * t;
          ctx.strokeStyle = color; ctx.lineWidth = 0.75;
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(tx + nx * tickSize, ty + ny * tickSize);
          ctx.stroke();
        }
      }
      ctx.restore();
    },
    // 1-bit ink stippling cluster for organic etching density
    stippleDots(ctx, x, y, spreadX, spreadY, count, color, seed = 1) {
      ctx.save();
      ctx.fillStyle = color;
      for (let i = 0; i < count; i++) {
        const rx = (this.hash(seed * 37 + i * 17.3) - 0.5) * spreadX;
        const ry = this.hash(seed * 53 + i * 29.1) * spreadY;
        const sz = this.hash(seed * 71 + i * 11.7) > 0.65 ? 1.15 : 0.75;
        ctx.fillRect(x + rx, y + ry, sz, sz);
      }
      ctx.restore();
    },
    // Quantize muddy anti-aliased alpha into crisp 1-bit ink bite on transparent canvases
    crispAlphaPass(ctx, w, h) {
      if (w < 4 || h < 4) return;
      try {
        const img = ctx.getImageData(0, 0, w, h);
        const d = img.data;
        for (let i = 0; i < d.length; i += 4) {
          const a = d[i + 3];
          if (a === 0 || a === 255) continue;
          const grain = ((i * 2654435761 >>> 24) & 31) - 16;
          d[i + 3] = (a + grain > 96) ? 255 : 0;
        }
        ctx.putImageData(img, 0, 0);
      } catch (_) {}
    }
  };

  function makeSpecimenDataUrl(seed = 0) {
    const c = document.createElement('canvas');
    c.width = 680; c.height = 510;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#dfd1b4'; ctx.fillRect(0, 0, c.width, c.height);

    ctx.strokeStyle = '#12100d';
    // Hand-engraved double plate frame via InkEngine
    InkEngine.hairline(ctx, 18, 18, c.width - 18, 18, { width: 2.0, passes: 2, jitter: 0.45 });
    InkEngine.hairline(ctx, c.width - 18, 18, c.width - 18, c.height - 18, { width: 2.0, passes: 2, jitter: 0.45 });
    InkEngine.hairline(ctx, c.width - 18, c.height - 18, 18, c.height - 18, { width: 2.0, passes: 2, jitter: 0.45 });
    InkEngine.hairline(ctx, 18, c.height - 18, 18, 18, { width: 2.0, passes: 2, jitter: 0.45 });
    InkEngine.hairline(ctx, 25, 25, c.width - 25, 25, { width: 0.65, jitter: 0.35 });
    InkEngine.hairline(ctx, c.width - 25, 25, c.width - 25, c.height - 25, { width: 0.65, jitter: 0.35 });
    InkEngine.hairline(ctx, c.width - 25, c.height - 25, 25, c.height - 25, { width: 0.65, jitter: 0.35 });
    InkEngine.hairline(ctx, 25, c.height - 25, 25, 25, { width: 0.65, jitter: 0.35 });

    const mode = seed % 3;
    const cx = c.width / 2, cy = c.height / 2 - 14;

    if (mode === 0) {
      // Plate I: Ultra-Dense Copperplate Solar Astrolabe (42 fine orbital hairlines + 72 vernier rays)
      for (let ring = 0; ring < 42; ring++) {
        const rx = 46 + ring * 4.2;
        const ry = 32 + ring * 3.1;
        const tilt = -0.42 + ring * 0.015 + Math.sin(ring * 0.3) * 0.04;
        const pts = [];
        for (let a = 0; a <= 72; a++) {
          const rad = (a / 72) * Math.PI * 2;
          const ex = Math.cos(rad) * rx, ey = Math.sin(rad) * ry;
          pts.push([cx + ex * Math.cos(tilt) - ey * Math.sin(tilt), cy + ex * Math.sin(tilt) + ey * Math.cos(tilt)]);
        }
        InkEngine.curve(ctx, pts, { width: ring % 6 === 0 ? 0.85 : 0.42, passes: ring % 9 === 0 ? 2 : 1, spread: 0.45 });
      }
      [172, 164, 152, 108, 42, 36].forEach((rr, idx) => {
        InkEngine.circle(ctx, cx, cy, rr, { width: idx % 2 === 0 ? 1.05 : 0.48, passes: idx < 2 ? 2 : 1, wobble: 0.35, steps: 96 });
      });
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        const major = i % 6 === 0;
        const r0 = major ? 36 : (i % 2 === 0 ? 108 : 152);
        const r1 = major ? 182 : 172;
        InkEngine.hairline(ctx, cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, { width: major ? 0.8 : 0.42, jitter: 0.22, segs: 4 });
      }
      InkEngine.arrowAxis(ctx, cx - 230, cy, cx + 230, cy, { width: 0.75, headLen: 7, ticks: 16, tickSize: 3 });
      InkEngine.arrowAxis(ctx, cx, cy + 190, cx, cy - 190, { width: 0.75, headLen: 7, ticks: 12, tickSize: 3 });
    } else if (mode === 1) {
      // Plate II: High-Density Musica-Piccolino Brass Organ & Micro-Toothed Escapement Mechanism
      const gears = [
        { x: cx - 92, y: cy - 18, r: 92, teeth: 42 },
        { x: cx + 62, y: cy - 52, r: 62, teeth: 32 },
        { x: cx + 56, y: cy + 68, r: 74, teeth: 36 },
        { x: cx - 12, y: cy + 88, r: 42, teeth: 24 },
        { x: cx + 168, y: cy + 12, r: 46, teeth: 26 }
      ];
      gears.forEach(g => {
        [1.0, 0.92, 0.78, 0.72, 0.32, 0.22].forEach((f, idx) => {
          InkEngine.circle(ctx, g.x, g.y, g.r * f, { width: idx === 0 ? 1.05 : 0.48, passes: idx < 2 ? 2 : 1, wobble: 0.32, steps: 72 });
        });
        for (let t = 0; t < g.teeth; t++) {
          const a = (t / g.teeth) * Math.PI * 2;
          InkEngine.hairline(ctx, g.x + Math.cos(a) * g.r * 0.92, g.y + Math.sin(a) * g.r * 0.92, g.x + Math.cos(a) * (g.r + 8), g.y + Math.sin(a) * (g.r + 8), { width: 0.65, jitter: 0.18, segs: 2 });
        }
        for (let sp = 0; sp < 12; sp++) {
          const a = (sp / 12) * Math.PI * 2;
          InkEngine.hairline(ctx, g.x + Math.cos(a) * g.r * 0.22, g.y + Math.sin(a) * g.r * 0.22, g.x + Math.cos(a) * g.r * 0.78, g.y + Math.sin(a) * g.r * 0.78, { width: sp % 2 === 0 ? 0.7 : 0.42, jitter: 0.2, segs: 4 });
        }
      });
      for (let wv = 0; wv < 26; wv++) {
        const pts = [];
        for (let x = 44; x <= c.width - 44; x += 14) {
          const t = (x - 44) / (c.width - 88);
          pts.push([x, cy + Math.sin(t * Math.PI * 4.2 + wv * 0.16) * (32 + wv * 4.8) * Math.sin(t * Math.PI)]);
        }
        InkEngine.curve(ctx, pts, { width: wv % 5 === 0 ? 0.75 : 0.42, passes: 1 });
      }
    } else {
      // Plate III: Ultra-Dense 54-Line Tateyama Alpine Contour Relief + Slope Hachures
      const totalRows = 54;
      for (let row = 0; row < totalRows; row++) {
        const baseY = 66 + row * 6.5;
        const pts = [];
        for (let x = 44; x <= c.width - 44; x += 12) {
          const t = (x - 44) / (c.width - 88);
          const env = Math.sin((row / totalRows) * Math.PI);
          const peak1 = Math.exp(-Math.pow((t - 0.34) * 5.0, 2)) * 96 * env;
          const peak2 = Math.exp(-Math.pow((t - 0.66) * 5.8, 2)) * 78 * env;
          const peak3 = Math.exp(-Math.pow((t - 0.51) * 9.5, 2)) * 42 * env;
          const ripple = Math.sin(t * 22 + row * 0.35) * 3.2 + Math.cos(t * 9 - row * 0.2) * 2.4;
          pts.push([x, baseY - peak1 - peak2 - peak3 + ripple]);
        }
        InkEngine.curve(ctx, pts, { width: row % 6 === 0 ? 0.92 : 0.42, passes: row % 12 === 0 ? 2 : 1, spread: 0.4 });
        if (row % 2 === 0 && row > 6 && row < totalRows - 6) {
          for (let k = 8; k < pts.length - 8; k += 2) {
            const slope = pts[k + 1][1] - pts[k][1];
            if (slope > 1.8) {
              InkEngine.hairline(ctx, pts[k][0], pts[k][1], pts[k][0] + 2.5, pts[k][1] + Math.min(7, slope * 2.2), { width: 0.42, jitter: 0.12, segs: 2 });
            }
          }
        }
      }
      InkEngine.arrowAxis(ctx, 44, c.height - 76, c.width - 40, c.height - 76, { width: 0.75, headLen: 6, ticks: 12, tickSize: 3 });
      InkEngine.arrowAxis(ctx, 44, c.height - 76, 44, 46, { width: 0.75, headLen: 6, ticks: 8, tickSize: -3 });
    }

    // Apply 1-bit crisp monograph ink quantization (exact razor-sharp analog print bite!)
    InkEngine.crispInkPass(ctx, c.width, c.height);

    ctx.fillStyle = '#12100d'; ctx.fillRect(110, c.height - 58, c.width - 220, 24);
    ctx.fillStyle = '#dfd1b4'; ctx.font = '700 13.5px Georgia, serif'; ctx.textAlign = 'center';
    const titles = ['TABULA I · SOLSTICE ASTROLABE', 'TABULA II · MONSTRO ORGANUM', 'TABULA III · TATEYAMA CONTOUR'];
    ctx.fillText(titles[mode], cx, c.height - 41);
    return c.toDataURL('image/png');
  }

  const FOLIO_DISPATCHES = [
    {
      kicker: 'MORNING EDITION', sideTag: 'FRONT PAGE',
      headline: 'TODAY’S FRONT PAGE',
      headlineJp: '第0面 · 記事欄',
      body: 'この記事枠をタップして「この枠を編集」から、お好みのサイトURLやRSSフィードを設定できます。枠ごとに別々のサイトを購読し、最新見出しを新聞紙面のように並べて読めます。',
      city: 'TOYAMA', temp: 9, hpa: '1018.4', note: '北西の微風・視程良好', caption: 'PLATE I'
    },
    {
      kicker: 'FOLIO 01', sideTag: 'DISPATCH',
      headline: 'SECOND PAGE COLUMN',
      headlineJp: '第1面 · 記事欄',
      body: '組版モードまたは記事ビューアーの「この枠を編集」から、ニュースサイトやブログのURLを設定できます。通常のWebサイトURLでもRSSを自動検出して取り込みます。',
      city: 'TOYAMA', temp: 9, hpa: '1018.0', note: '気圧安定・静穏', caption: 'PLATE II'
    },
    {
      kicker: 'FOLIO 02', sideTag: 'NOTES',
      headline: 'THIRD PAGE COLUMN',
      headlineJp: '第2面 · 記事欄',
      body: '写真乾板や蓄音機、三行電報メモなどと組み合わせて、自分だけの紙面を構成できます。記事欄にはそれぞれ独立したサイトを割り当て可能です。',
      city: 'TOYAMA', temp: 8, hpa: '1017.2', note: '静穏', caption: 'PLATE III'
    },
    {
      kicker: 'FOLIO 03', sideTag: 'EDITION',
      headline: 'FOURTH PAGE COLUMN',
      headlineJp: '第3面 · 記事欄',
      body: 'この枠専用のサイトURLやRSSを設定すると、見出し・本文・元サイト名が自動更新されます。',
      city: 'TOYAMA', temp: 8, hpa: '1016.5', note: '静穏', caption: 'PLATE IV'
    }
  ];

  const LEGACY_LORE_SUBTITLES = new Set([
    '極北低温書庫からの定時観測電文',
    '冬至過ぎの静穏な気圧配置と朝の書斎手帖',
    '鉛活字の鋳造規律と銅版観測図録',
    '冬季乾板写真の階調と稜線測量メモ'
  ]);

  const _halftoneArtCache = new Map();
  function _fnv1a32(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h.toString(36);
  }
  function drawHalftoneImageToCanvas(canvas, imgSrc, size = 56) {
    if (!canvas || !imgSrc) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.max(128, Math.min(320, Math.round(size * dpr * 1.4)));
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px; canvas.height = px;
    }
    const seq = (canvas._htSeq = (canvas._htSeq || 0) + 1);
    // v52/v77: Positive dark rotogravure ink onto archival paper (#ece3cf) with FNV-1a cache key
    const cacheKey = `${px}|pos_v52|${imgSrc.length}|${_fnv1a32(imgSrc)}`;
    const cached = _halftoneArtCache.get(cacheKey);
    if (cached) {
      const cctx = canvas.getContext('2d');
      if (cctx) { cctx.clearRect(0, 0, px, px); cctx.drawImage(cached, 0, 0, px, px); }
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onerror = () => {};
    img.onload = () => {
      if (canvas._htSeq !== seq) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const off = document.createElement('canvas');
      off.width = px; off.height = px;
      const octx = off.getContext('2d');
      if (!octx) return;
      const sw = img.naturalWidth || px, sh = img.naturalHeight || px;
      const side = Math.min(sw, sh);
      const sx = (sw - side) / 2, sy = (sh - side) / 2;
      try {
        octx.drawImage(img, sx, sy, side, side, 0, 0, px, px);
      } catch (_) { return; }
      let id;
      try {
        id = octx.getImageData(0, 0, px, px);
      } catch (_) {
        try { ctx.clearRect(0, 0, px, px); ctx.drawImage(off, 0, 0, px, px); } catch (__) {}
        return;
      }
      const data = id.data;
      const ir = 18, ig = 15, ib = 11;
      const pr = 236, pg = 227, pb = 207; // Archival paper mat (#ece3cf)
      const b4 = [
        [0, 8, 2, 10],
        [12, 4, 14, 6],
        [3, 11, 1, 9],
        [15, 7, 13, 5]
      ];
      // v52: Positive Daily Prophet rotogravure baked onto archival paper so dark themes never negative-invert album art
      for (let y = 0; y < px; y++) {
        for (let x = 0; x < px; x++) {
          const i = (y * px + x) * 4;
          const rawLum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
          const s = Math.max(0, Math.min(1, (rawLum - 0.04) / 0.92));
          const curved = s * s * (3 - 2 * s);
          const tone = 0.62 * curved + 0.38 * s;
          const h = ((x * 374761393 + y * 668265263) ^ ((x * y) << 3)) >>> 0;
          const paperGrain = (((h & 255) / 255) - 0.5) * 0.15;
          const microScreen = (((b4[y & 3][x & 3] + 0.5) / 16) - 0.5) * 0.14;
          const inkDensity = Math.max(0, Math.min(1, (1 - tone) * 1.06 + paperGrain + microScreen));
          const alpha = inkDensity < 0.04 ? 0 : Math.min(1, Math.pow(inkDensity, 0.88));
          data[i] = Math.round(pr * (1 - alpha) + ir * alpha);
          data[i + 1] = Math.round(pg * (1 - alpha) + ig * alpha);
          data[i + 2] = Math.round(pb * (1 - alpha) + ib * alpha);
          data[i + 3] = 255;
        }
      }
      if (canvas._htSeq !== seq) return;
      ctx.clearRect(0, 0, px, px);
      ctx.putImageData(id, 0, 0);
      try {
        const snap = document.createElement('canvas');
        snap.width = px; snap.height = px;
        snap.getContext('2d')?.putImageData(id, 0, 0);
        if (_halftoneArtCache.size > 16) _halftoneArtCache.delete(_halftoneArtCache.keys().next().value);
        _halftoneArtCache.set(cacheKey, snap);
      } catch (_) {}
    };
    img.src = imgSrc;
  }

  // =========================================================
  // TONE.JS SYNTH (Roll Thuds + Ascending Cascade Paper Flaps)
  // =========================================================
  let audioReady = false, _audioInitPromise = null, noiseSynth = null, clickSynth = null, toneSynth = null;
  async function ensureAudio() {
    if (!state.sfx || typeof Tone === 'undefined') return false;
    if (audioReady) return true;
    if (_audioInitPromise) return _audioInitPromise;
    _audioInitPromise = (async () => {
      try {
        await Tone.start();
        noiseSynth = new Tone.NoiseSynth({ noise: { type: 'pink' }, envelope: { attack: 0.003, decay: 0.042, sustain: 0 } }).toDestination();
        noiseSynth.volume.value = -22;
        clickSynth = new Tone.MembraneSynth({ pitchDecay: 0.015, octaves: 2.2, envelope: { attack: 0.001, decay: 0.06, sustain: 0 } }).toDestination();
        clickSynth.volume.value = -19;
        toneSynth = new Tone.Synth({ oscillator: { type: 'triangle' }, envelope: { attack: 0.002, decay: 0.05, sustain: 0 } }).toDestination();
        toneSynth.volume.value = -24;
        audioReady = true;
        return true;
      } catch (_) {
        _audioInitPromise = null;
        return false;
      }
    })();
    return _audioInitPromise;
  }

  const WAVE_NOTES = ['C4', 'D4', 'E4', 'G4', 'A4', 'C5', 'D5', 'E5'];
  const ROLL_NOTES = ['D2', 'F#2', 'A2', 'D3'];
  const Q_WHIP_NOTES = ['D4', 'F4', 'A4', 'C5', 'E5', 'G5'];

  let _nativeAudioCtx = null;
  let _nativeNoiseBuf = null;
  function getNativeAudioCtx() {
    try {
      if (!_nativeAudioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        _nativeAudioCtx = new AC();
      }
      if (_nativeAudioCtx.state === 'suspended') {
        _nativeAudioCtx.resume().catch(() => {});
      }
      return _nativeAudioCtx;
    } catch (_) { return null; }
  }
  function playNativeClickSfx(kind = 'tap') {
    const ac = getNativeAudioCtx();
    if (!ac) return;
    try {
      const t = ac.currentTime;
      const isSnap = kind === 'snap' || kind === 'q-slam' || kind === 'thud';
      const isRoll = kind === 'roll' || kind === 'q-whip';
      // 1) Crisp mechanical transient click
      if (!_nativeNoiseBuf) {
        const len = Math.floor(ac.sampleRate * 0.035);
        _nativeNoiseBuf = ac.createBuffer(1, len, ac.sampleRate);
        const data = _nativeNoiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.16));
      }
      const src = ac.createBufferSource();
      src.buffer = _nativeNoiseBuf;
      const filt = ac.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(isSnap ? 1450 : (isRoll ? 2400 : 1950), t);
      filt.Q.setValueAtTime(2.2, t);
      const ng = ac.createGain();
      ng.gain.setValueAtTime(isSnap ? 0.22 : (isRoll ? 0.11 : 0.16), t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
      src.connect(filt); filt.connect(ng); ng.connect(ac.destination);
      src.start(t);

      // 2) Short wooden/letterpress body thump
      const osc = ac.createOscillator();
      osc.type = 'triangle';
      const f0 = isSnap ? 210 : (isRoll ? 360 : 285);
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f0 * 0.42, t + 0.032);
      const og = ac.createGain();
      og.gain.setValueAtTime(isSnap ? 0.18 : (isRoll ? 0.08 : 0.13), t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.034);
      osc.connect(og); og.connect(ac.destination);
      osc.start(t); osc.stop(t + 0.036);
    } catch (_) {}
  }

  function playSfx(kind = 'tap', stepIdx = 0) {
    if (!state.sfx) return;
    stepIdx = Math.max(0, Math.floor(Number(stepIdx) || 0));
    if (kind === 'tap' || kind === 'snap' || kind === 'roll' || kind === 'thud' || kind === 'q-slam' || kind === 'q-crack' || kind === 'q-whip') {
      playNativeClickSfx(kind);
      try {
        if (navigator && typeof navigator.vibrate === 'function' && (kind === 'tap' || kind === 'snap' || kind === 'q-slam')) {
          navigator.vibrate(kind === 'q-slam' ? 16 : (kind === 'snap' ? 11 : 7));
        }
      } catch (_) {}
      if (kind === 'tap' || kind === 'snap') return;
    }
    ensureAudio().then(ok => {
      if (!ok) return;
      try {
        const now = Tone.now();
        if (kind === 'roll') {
          clickSynth.triggerAttackRelease(ROLL_NOTES[stepIdx % ROLL_NOTES.length], '32n', now);
        } else if (kind === 'q-crack') {
          // Beat 1: Heavy mechanical latch crack + brief metallic tension
          clickSynth.triggerAttackRelease('F2', '32n', now);
          toneSynth.triggerAttackRelease('A4', '64n', now + 0.012);
        } else if (kind === 'q-slam') {
          // Beat 2: Hard zero-bounce slam lock
          clickSynth.triggerAttackRelease('C2', '16n', now);
          noiseSynth.triggerAttackRelease('16n', now);
          toneSynth.triggerAttackRelease('G3', '32n', now + 0.008);
        } else if (kind === 'q-whip') {
          // Beat 3: Exponentially accelerating whip-flutter (パ・タ・タタタタタッ!)
          const note = Q_WHIP_NOTES[Math.min(stepIdx, Q_WHIP_NOTES.length - 1)];
          noiseSynth.triggerAttackRelease('64n', now);
          clickSynth.triggerAttackRelease(note, '64n', now);
          toneSynth.triggerAttackRelease(note, '64n', now + 0.004);
        } else if (kind === 'thud') {
          clickSynth.triggerAttackRelease('C2', '16n', now);
          noiseSynth.triggerAttackRelease('32n', now);
        } else if (kind === 'wave') {
          noiseSynth.triggerAttackRelease('64n', now);
          toneSynth.triggerAttackRelease(WAVE_NOTES[stepIdx % WAVE_NOTES.length], '64n', now);
        } else if (kind === 'musica') {
          const scale = ['C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'D6', 'E6'];
          const n = scale[Math.abs(stepIdx) % scale.length];
          toneSynth.triggerAttackRelease(n, '16n', now);
          clickSynth.triggerAttackRelease('G3', '64n', now);
        } else if (kind === 'snap') {
          clickSynth.triggerAttackRelease('A3', '64n', now);
        } else {
          clickSynth.triggerAttackRelease('E3', '64n', now);
        }
      } catch (_) {}
    });
  }

  // =========================================================
  // MULTI-REPERTOIRE BACKING SUBSTRATE RENDERER
  // (Newsprint Bleed / Parchment / Athenaeum Topographic / Relict-0 Cryo Hex)
  // =========================================================
  function renderBackingSubstrate() {
    const canvas = document.getElementById('bleedCanvas');
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth, h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const sub = state.substrate;

    if (sub === 'topo') {
      // ATHENAEUM: Parnassus Topographic Contour Lines + Survey Crosshairs
      ctx.strokeStyle = '#1f4f5c';
      ctx.lineWidth = 0.85;
      const centers = [
        { x: w * 0.25, y: h * 0.32, rMax: Math.max(w, h) * 0.55 },
        { x: w * 0.78, y: h * 0.68, rMax: Math.max(w, h) * 0.48 }
      ];
      centers.forEach((c, ci) => {
        for (let r = 24; r < c.rMax; r += 22) {
          ctx.beginPath();
          for (let a = 0; a <= 72; a++) {
            const rad = (a / 72) * Math.PI * 2;
            const warp = 1 + 0.16 * Math.sin(rad * 3 + ci) + 0.09 * Math.cos(rad * 5 - r * 0.015);
            const px = c.x + Math.cos(rad) * r * warp;
            const py = c.y + Math.sin(rad) * r * warp * 0.82;
            if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
        }
      });
      // Survey grid crosshairs
      ctx.strokeStyle = 'rgba(181, 56, 42, 0.55)';
      ctx.lineWidth = 0.7;
      for (let gx = 60; gx < w; gx += 120) {
        for (let gy = 60; gy < h; gy += 120) {
          ctx.beginPath();
          ctx.moveTo(gx - 6, gy); ctx.lineTo(gx + 6, gy);
          ctx.moveTo(gx, gy - 6); ctx.lineTo(gx, gy + 6);
          ctx.stroke();
        }
      }
      return;
    }

    if (sub === 'cryo-hex') {
      // RELICT-0: Svalbard Micro-Hexagonal Cryo Terrain + UV Pulse Rings
      const size = 20;
      const dx = size * 1.5;
      const dy = size * Math.sqrt(3);
      ctx.strokeStyle = '#4b5ce6';
      ctx.lineWidth = 0.65;
      for (let col = -1; col * dx < w + size; col++) {
        for (let row = -1; row * dy < h + size; row++) {
          const cx = col * dx;
          const cy = row * dy + (col % 2 === 0 ? 0 : dy / 2);
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (Math.PI / 3) * i;
            const px = cx + size * Math.cos(a);
            const py = cy + size * Math.sin(a);
            if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.stroke();
        }
      }
      // Soft UV concentric calibration rings
      ctx.strokeStyle = '#6a62e8';
      ctx.lineWidth = 1.2;
      [120, 220, 340].forEach(rr => {
        ctx.beginPath(); ctx.arc(w * 0.5, h * 0.46, rr, 0, Math.PI * 2); ctx.stroke();
      });
      return;
    }

    if (sub === 'blueprint') {
      // Cyanotype precision drafting grid + registration marks
      ctx.strokeStyle = 'rgba(150, 212, 255, 0.52)';
      ctx.lineWidth = 0.55;
      const step = 28;
      for (let gx = 0; gx < w; gx += step) {
        ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke();
      }
      for (let gy = 0; gy < h; gy += step) {
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(220, 240, 255, 0.78)';
      ctx.lineWidth = 0.95;
      for (let gx = step * 4; gx < w; gx += step * 4) {
        ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke();
      }
      for (let gy = step * 4; gy < h; gy += step * 4) {
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.45, Math.min(w, h) * 0.32, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }

    if (sub === 'monstro') {
      // MUSICA PICCOLINO: TAKORASU-inspired Brass Clockwork Gears, Bellows & Tuning Forks
      ctx.strokeStyle = '#6b4c1b';
      const gears = [
        { x: w * 0.22, y: h * 0.28, r: 78, teeth: 18 },
        { x: w * 0.42, y: h * 0.44, r: 52, teeth: 12 },
        { x: w * 0.78, y: h * 0.34, r: 92, teeth: 22 },
        { x: w * 0.64, y: h * 0.72, r: 66, teeth: 16 },
        { x: w * 0.24, y: h * 0.76, r: 44, teeth: 10 }
      ];
      gears.forEach(g => {
        ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2); ctx.stroke();
        ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.arc(g.x, g.y, g.r * 0.68, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(g.x, g.y, g.r * 0.22, 0, Math.PI * 2); ctx.stroke();
        for (let i = 0; i < g.teeth; i++) {
          const a = (i / g.teeth) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(g.x + Math.cos(a) * g.r, g.y + Math.sin(a) * g.r);
          ctx.lineTo(g.x + Math.cos(a) * (g.r + 8), g.y + Math.sin(a) * (g.r + 8));
          ctx.stroke();
        }
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI;
          ctx.beginPath();
          ctx.moveTo(g.x - Math.cos(a) * g.r * 0.68, g.y - Math.sin(a) * g.r * 0.68);
          ctx.lineTo(g.x + Math.cos(a) * g.r * 0.68, g.y + Math.sin(a) * g.r * 0.68);
          ctx.stroke();
        }
      });
      // Connecting push-rods & bellows accordion lines
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(gears[0].x, gears[0].y); ctx.lineTo(gears[1].x, gears[1].y); ctx.lineTo(gears[3].x, gears[3].y); ctx.stroke();
      for (let by = h * 0.52; by < h * 0.68; by += 7) {
        ctx.beginPath(); ctx.moveTo(w * 0.08, by); ctx.lineTo(w * 0.34, by + 3); ctx.stroke();
      }
      return;
    }

    // NEWSPRINT / PARCHMENT: Mirrored Broadsheet Reverse Bleed-Through
    ctx.save();
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.fillStyle = 'rgba(18,14,10,0.92)';
    ctx.strokeStyle = 'rgba(18,14,10,0.92)';
    ctx.font = '900 34px Georgia, serif';
    ctx.fillText('MERIDIAN GAZETTE · ARCHIVE', 18, 72);
    ctx.fillRect(18, 84, w - 36, 3);

    const cols = w > 720 ? 5 : 3;
    const gap = 14, padX = 18;
    const colW = (w - padX * 2 - gap * (cols - 1)) / cols;
    ctx.lineWidth = 0.8;
    for (let c = 0; c < cols; c++) {
      const x = padX + c * (colW + gap);
      if (c > 0) { ctx.beginPath(); ctx.moveTo(x - gap / 2, 96); ctx.lineTo(x - gap / 2, h - 30); ctx.stroke(); }
      let y = 104, li = 0;
      while (y < h - 36) {
        if (li % 11 === 0) { ctx.fillRect(x, y, colW * 0.88, 7); y += 13; }
        else { ctx.fillRect(x, y, colW * (li % 6 === 5 ? 0.65 : 0.95), 2.4); y += 6.5; }
        li++;
      }
    }
    ctx.restore();
  }

  // =========================================================
  // DENSE VICTORIAN ENGRAVINGS
  // =========================================================
  function drawWoodcutSolar(canvas, sizePx, seed = 1) {
    // v15: InkEngine Fine-Hairline Solar Astrolabe + Musica-Piccolino Brass Escapement Cut
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const s = Math.max(56, Math.floor(sizePx));
    canvas.style.width = `${s}px`; canvas.style.height = `${s}px`;
    const pw = Math.floor(s * dpr);
    if (canvas.width !== pw || canvas.height !== pw) { canvas.width = pw; canvas.height = pw; }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, s, s);
    const st = getComputedStyle(document.body);
    const ink = st.getPropertyValue('--ink').trim();
    const gold = st.getPropertyValue('--accent-gold').trim();
    const cx = s / 2, cy = s / 2, r = s * 0.44;

    // High-density multi-pass elliptical orbital hairlines via InkEngine (14 fine orbits + 48 rays)
    for (let k = 0; k < 14; k++) {
      const tilt = (k / 14) * Math.PI + seed * 0.25;
      const rx = r * (0.64 + (k % 4) * 0.09);
      const ry = r * (0.28 + (k % 3) * 0.14);
      const pts = [];
      for (let a = 0; a <= 44; a++) {
        const rad = (a / 44) * Math.PI * 2;
        const ex = Math.cos(rad) * rx, ey = Math.sin(rad) * ry;
        pts.push([cx + ex * Math.cos(tilt) - ey * Math.sin(tilt), cy + ex * Math.sin(tilt) + ey * Math.cos(tilt)]);
      }
      InkEngine.curve(ctx, pts, { width: k % 4 === 0 ? 0.65 : 0.4, passes: 1, color: k % 5 === 0 ? gold : ink });
    }
    InkEngine.circle(ctx, cx, cy, r * 0.94, { width: 0.85, passes: 2, wobble: 0.3, color: ink });
    InkEngine.circle(ctx, cx, cy, r * 0.84, { width: 0.45, passes: 1, wobble: 0.2, color: ink });
    InkEngine.circle(ctx, cx, cy, r * 0.52, { width: 0.55, passes: 1, wobble: 0.22, color: gold });
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      const major = i % 4 === 0;
      InkEngine.hairline(ctx, cx + Math.cos(a) * r * (major ? 0.72 : 0.84), cy + Math.sin(a) * r * (major ? 0.72 : 0.84), cx + Math.cos(a) * r * (major ? 1.0 : 0.94), cy + Math.sin(a) * r * (major ? 1.0 : 0.94), { width: major ? 0.75 : 0.42, jitter: 0.15, segs: 2, color: major ? gold : ink });
    }
    ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(cx, cy, r * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = gold; ctx.beginPath(); ctx.arc(cx, cy, 2.2, 0, Math.PI * 2); ctx.fill();
  }

  function drawVictorianClock(canvas, sizePx, dateObj) {
    // v17/v77: Copperplate & Ruling-Pen 1-Bit Engraved Chronometer Dial
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const s = Math.max(58, Math.floor(sizePx));
    if (canvas.style.width !== `${s}px`) canvas.style.width = `${s}px`;
    if (canvas.style.height !== `${s}px`) canvas.style.height = `${s}px`;
    const pw = Math.floor(s * dpr);
    if (canvas.width !== pw || canvas.height !== pw) { canvas.width = pw; canvas.height = pw; }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, s, s);
    const st = getComputedStyle(document.body);
    const ink = st.getPropertyValue('--ink').trim();
    const ox = st.getPropertyValue('--accent-oxblood').trim();
    const gold = st.getPropertyValue('--accent-gold').trim();
    const cx = s / 2, cy = s / 2, r = s * 0.455;

    // Multi-pass compass double bezel + inner railroad track
    InkEngine.circle(ctx, cx, cy, r, { width: 1.3, passes: 2, wobble: 0.38, color: ink, steps: 64 });
    InkEngine.circle(ctx, cx, cy, r * 0.94, { width: 0.55, passes: 1, wobble: 0.22, color: ink, steps: 64 });
    InkEngine.circle(ctx, cx, cy, r * 0.86, { width: 0.6, passes: 2, wobble: 0.28, color: ink, steps: 64 });

    // 60 individual ruling-pen radial ticks
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2 - Math.PI / 2, isHr = i % 5 === 0;
      const r0 = r * (isHr ? 0.81 : 0.865), r1 = r * 0.985;
      InkEngine.hairline(ctx, cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, {
        width: isHr ? 1.25 : 0.5, passes: isHr ? 2 : 1, jitter: 0.16, segs: 2, color: ink
      });
    }

    // Subtle cardinal crosshair axes inside dial
    for (let q = 0; q < 4; q++) {
      const qa = (q / 4) * Math.PI * 2;
      InkEngine.hairline(ctx, cx + Math.cos(qa) * r * 0.14, cy + Math.sin(qa) * r * 0.14, cx + Math.cos(qa) * r * 0.54, cy + Math.sin(qa) * r * 0.54, {
        width: 0.42, jitter: 0.15, segs: 4, color: ink
      });
    }

    // Musica-Piccolino engraved brass escapement wheel inside dial
    InkEngine.circle(ctx, cx, cy, r * 0.46, { width: 0.72, passes: 2, wobble: 0.25, color: gold, steps: 48 });
    InkEngine.circle(ctx, cx, cy, r * 0.34, { width: 0.5, passes: 1, wobble: 0.2, color: gold, steps: 36 });
    const gearRot = (dateObj.getSeconds() / 60) * Math.PI * 2;
    for (let g = 0; g < 18; g++) {
      const ga = gearRot + (g / 18) * Math.PI * 2;
      InkEngine.hairline(ctx, cx + Math.cos(ga) * r * 0.34, cy + Math.sin(ga) * r * 0.34, cx + Math.cos(ga) * r * 0.47, cy + Math.sin(ga) * r * 0.47, {
        width: 0.65, jitter: 0.14, segs: 2, color: gold
      });
    }

    // Crisp Roman numerals
    const romans = ['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI'];
    ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const showAll = s >= 80;
    ctx.font = `700 ${Math.max(6.5, Math.floor(s * 0.095))}px Georgia, serif`;
    for (let i = 0; i < 12; i++) {
      if (!showAll && i % 3 !== 0) continue;
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      ctx.fillText(romans[i], cx + Math.cos(a) * r * 0.69, cy + Math.sin(a) * r * 0.69);
    }

    // Breguet-style tapered inked hands with pierced moon-eye
    const hrs = dateObj.getHours() % 12, mins = dateObj.getMinutes(), secs = dateObj.getSeconds();
    const aH = ((hrs + mins / 60) / 12) * Math.PI * 2 - Math.PI / 2;
    const aM = ((mins + secs / 60) / 60) * Math.PI * 2 - Math.PI / 2;
    const aS = (secs / 60) * Math.PI * 2 - Math.PI / 2;

    const drawBreguetHand = (ang, len, back, halfW, eyePos) => {
      const cos = Math.cos(ang), sin = Math.sin(ang);
      const nx = -sin, ny = cos;
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.moveTo(cx - cos * back + nx * halfW * 0.6, cy - sin * back + ny * halfW * 0.6);
      ctx.lineTo(cx + cos * len * 0.65 + nx * halfW, cy + sin * len * 0.65 + ny * halfW);
      ctx.lineTo(cx + cos * len, cy + sin * len);
      ctx.lineTo(cx + cos * len * 0.65 - nx * halfW, cy + sin * len * 0.65 - ny * halfW);
      ctx.lineTo(cx - cos * back - nx * halfW * 0.6, cy - sin * back - ny * halfW * 0.6);
      ctx.closePath();
      ctx.fill();
      if (s >= 72) {
        ctx.strokeStyle = ink; ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(cx + cos * len * eyePos, cy + sin * len * eyePos, Math.max(1.8, halfW * 1.45), 0, Math.PI * 2);
        ctx.stroke();
      }
    };
    drawBreguetHand(aH, r * 0.52, r * 0.12, 1.5, 0.72);
    drawBreguetHand(aM, r * 0.78, r * 0.14, 1.05, 0.78);

    // Fine oxblood seconds needle with circular counterweight
    InkEngine.hairline(ctx, cx - Math.cos(aS) * r * 0.22, cy - Math.sin(aS) * r * 0.22, cx + Math.cos(aS) * r * 0.84, cy + Math.sin(aS) * r * 0.84, {
      width: 0.85, jitter: 0.1, segs: 4, color: ox
    });
    ctx.strokeStyle = ox; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.arc(cx - Math.cos(aS) * r * 0.15, cy - Math.sin(aS) * r * 0.15, 2.0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(cx, cy, 2.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = gold; ctx.beginPath(); ctx.arc(cx, cy, 1.1, 0, Math.PI * 2); ctx.fill();
    InkEngine.crispAlphaPass(ctx, canvas.width, canvas.height);
  }

  function drawWeatherCurve(canvas, seed = 1, series24h = null, currentHpa = null) {
    // v17/v77: 1-Bit Scientific Pen-Plotter Barograph Widget (Arrowed Axes + Multi-Pass Trajectory + Cross-Hatch/Stipple)
    if (!canvas) return;
    const parent = canvas.parentElement || canvas;
    const w = Math.max(60, Math.floor(parent.clientWidth || canvas.offsetWidth || 150));
    const h = Math.max(36, Math.floor(parent.clientHeight || canvas.offsetHeight || 90));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.floor(w * dpr), ch = Math.floor(h * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    const st = getComputedStyle(document.body);
    const ink = st.getPropertyValue('--ink').trim();
    const ox = st.getPropertyValue('--accent-oxblood').trim();
    const showLabels = w >= 120 && h >= 58;
    const padL = showLabels ? 28 : 10, padR = 8, padT = 8, padB = showLabels ? 15 : 8;
    const pw = w - padL - padR, ph = h - padT - padB;
    if (pw < 20 || ph < 14) return;

    ctx.save();
    ctx.setLineDash([1.5, 4]);
    ctx.strokeStyle = ink; ctx.globalAlpha = 0.58; ctx.lineWidth = 0.5;
    for (let i = 0; i <= 2; i++) {
      const gy = padT + (ph * i) / 2;
      ctx.beginPath(); ctx.moveTo(padL, gy); ctx.lineTo(w - padR, gy); ctx.stroke();
    }
    ctx.restore();

    InkEngine.hairline(ctx, padL, padT, padL, h - padB, { width: 0.85, jitter: 0.16, segs: 8, color: ink });
    InkEngine.hairline(ctx, padL, h - padB, w - padR, h - padB, { width: 0.85, jitter: 0.16, segs: 10, color: ink });

    const rawSeries = (series24h && Array.isArray(series24h) && series24h.length >= 6)
      ? series24h
      : (state.liveWeather && Array.isArray(state.liveWeather.series24h) && state.liveWeather.series24h.length >= 6 ? state.liveWeather.series24h : null);
    const cleanedSeries = rawSeries ? rawSeries.map(Number).filter(v => Number.isFinite(v) && v > 850 && v < 1100) : null;
    const curVal = Number(currentHpa !== null ? currentHpa : (state.liveWeather && state.liveWeather.hpa));
    const hasCur = Number.isFinite(curVal) && curVal > 850 && curVal < 1100;
    const liveSeries = (cleanedSeries && cleanedSeries.length >= 6) ? cleanedSeries.slice() : null;
    if (liveSeries && hasCur) {
      liveSeries[liveSeries.length - 1] = curVal;
    }
    let yMax = 1020, yMin = 1012;
    if (liveSeries) {
      const allPts = hasCur ? [...liveSeries, curVal] : liveSeries;
      const rawMax = Math.max(...allPts);
      const rawMin = Math.min(...allPts);
      const padVal = Math.max(1.5, (rawMax - rawMin) * 0.24);
      yMax = Math.ceil(rawMax + padVal);
      yMin = Math.floor(rawMin - padVal);
      if (yMax - yMin < 4) { yMax += 2; yMin -= 2; }
      if ((yMax - yMin) % 2 !== 0) yMax += 1;
    }
    const yMid = String(Math.round((yMax + yMin) / 2));

    if (showLabels) {
      ctx.fillStyle = ink; ctx.font = '700 7.5px Georgia, serif';
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      [String(yMax), String(yMid), String(yMin)].forEach((lbl, i) => {
        const gy = padT + (ph * i) / 2;
        ctx.fillText(lbl, padL - 3, gy);
      });
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      [[liveSeries ? '-24h' : '00h', 0], [liveSeries ? '-12h' : '12h', 0.5], [liveSeries ? 'NOW' : '24h', 1]].forEach(([lbl, r]) => {
        const gx = padL + pw * r;
        ctx.fillText(lbl, r === 0 ? gx + 9 : (r === 1 ? gx - 9 : gx), h - padB + 3);
      });
    }

    const pts = [];
    if (liveSeries) {
      const N = liveSeries.length - 1;
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const norm = (liveSeries[i] - yMin) / Math.max(0.1, yMax - yMin);
        pts.push([padL + 1 + t * (pw - 2), padT + (1 - Math.max(0.06, Math.min(0.94, norm))) * ph]);
      }
    } else {
      for (let i = 0; i < 11; i++) {
        const t = i / 10;
        const v = 0.46 + 0.32 * Math.sin(t * 2.5 + seed) + 0.1 * Math.cos(t * 5.2 + seed);
        pts.push([padL + 1 + t * (pw - 2), padT + (1 - Math.max(0.12, Math.min(0.9, v))) * ph]);
      }
    }

    ctx.save();
    ctx.beginPath(); ctx.moveTo(pts[0][0], h - padB);
    pts.forEach(p => ctx.lineTo(p[0], p[1])); ctx.lineTo(pts[pts.length - 1][0], h - padB); ctx.closePath(); ctx.clip();
    ctx.strokeStyle = ink; ctx.lineWidth = 0.48; ctx.globalAlpha = 0.65;
    for (let x = -h; x < w + h; x += 5.2) { ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x + h, 0); ctx.stroke(); }
    ctx.globalAlpha = 0.52;
    for (let x = -h; x < w + h; x += 10.4) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + h, h); ctx.stroke(); }
    ctx.globalAlpha = 0.85;
    pts.forEach((p, idx) => InkEngine.stippleDots(ctx, p[0], p[1] + 2, 12, 12, 6, ink, seed * 10 + idx));
    ctx.restore();

    InkEngine.curve(ctx, pts, { width: 0.78, passes: 3, spread: 0.75, color: ink });

    const lastP = pts[pts.length - 1];
    ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(lastP[0], lastP[1], 2.2, 0, Math.PI * 2); ctx.fill();
    InkEngine.crispAlphaPass(ctx, canvas.width, canvas.height);
  }

  function createCoreEmblemSvg(sizePx) {
    const s = Math.max(22, Math.min(44, Math.floor(sizePx)));
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 48 48'); svg.setAttribute('width', String(s)); svg.setAttribute('height', String(s));
    svg.innerHTML = `<circle cx="24" cy="24" r="19" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="24" cy="24" r="14" fill="none" stroke="#d6a53a" stroke-width="0.9" stroke-dasharray="2 1.5"/><polygon points="24,4 28,20 44,24 28,28 24,44 20,28 4,24 20,20" fill="none" stroke="currentColor" stroke-width="1"/><circle cx="24" cy="24" r="3" fill="#d14d42"/>`;
    return svg;
  }

