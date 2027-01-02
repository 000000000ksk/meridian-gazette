'use strict';

  function compressImageFile(file, maxDim = 800, quality = 0.78) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          try {
            let w = img.naturalWidth || img.width;
            let h = img.naturalHeight || img.height;
            if (w > maxDim || h > maxDim) {
              const scale = maxDim / Math.max(w, h);
              w = Math.max(1, Math.round(w * scale));
              h = Math.max(1, Math.round(h * scale));
            }
            const c = document.createElement('canvas');
            c.width = w; c.height = h;
            const ctx = c.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            const out = c.toDataURL('image/jpeg', quality);
            resolve(out && out.length < reader.result.length ? out : reader.result);
          } catch (_) {
            resolve(reader.result);
          }
        };
        img.onerror = () => resolve(reader.result);
        img.src = reader.result;
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  }
// THE MERIDIAN GAZETTE v20 — Board Renderer, Viewer, Inspector, Plate Ledger, Folio Tree & Init
  // =========================================================
  // RENDER LEAF MODULES & BOARD
  // =========================================================
  const liveCanvases = { clocks: [], weathers: [] };
  const boardEl = document.getElementById('board');
  const boardNeighborEl = document.getElementById('boardNeighbor');
  const boardWrap = document.getElementById('boardWrap');
  let badgeVersion = 0;

  // =========================================================
  // ANDROID NATIVE LAUNCHER BRIDGE (auto-active in APK)
  // =========================================================
  const HAS_ANDROID_BRIDGE = typeof window.AndroidBridge !== 'undefined' && window.AndroidBridge && typeof window.AndroidBridge.launchApp === 'function';
  let androidBadges = {};
  const nativeIconCache = new Map();
  const USE_VIRTUAL_ICON_URL = HAS_ANDROID_BRIDGE && location.hostname === 'appassets.androidplatform.net';
  let nativeIconCacheBust = 1;

  function getNativeCopperplateIcon(pkg) {
    if (!HAS_ANDROID_BRIDGE || !pkg || state.nativeIcons === false) return '';
    if (USE_VIRTUAL_ICON_URL) {
      return `https://appassets.androidplatform.net/icons/${encodeURIComponent(pkg)}.png?v=${nativeIconCacheBust}`;
    }
    if (typeof window.AndroidBridge.getAppIconDataUrl !== 'function') return '';
    if (nativeIconCache.has(pkg)) return nativeIconCache.get(pkg);
    try {
      const url = window.AndroidBridge.getAppIconDataUrl(pkg) || '';
      nativeIconCache.set(pkg, url);
      return url;
    } catch (_) {
      nativeIconCache.set(pkg, '');
      return '';
    }
  }

  const nativeIconHatchCache = new Map();
  function getNativeHatchedIcon(pkg) {
    if (!HAS_ANDROID_BRIDGE || !pkg || state.nativeIcons === false) return '';
    if (USE_VIRTUAL_ICON_URL) {
      return `https://appassets.androidplatform.net/icons-hatch/${encodeURIComponent(pkg)}.png?v=${nativeIconCacheBust}`;
    }
    if (typeof window.AndroidBridge.getAppIconHatchDataUrl !== 'function') return getNativeCopperplateIcon(pkg);
    if (nativeIconHatchCache.has(pkg)) return nativeIconHatchCache.get(pkg);
    try {
      const url = window.AndroidBridge.getAppIconHatchDataUrl(pkg) || '';
      nativeIconHatchCache.set(pkg, url);
      return url || getNativeCopperplateIcon(pkg);
    } catch (_) {
      nativeIconHatchCache.set(pkg, '');
      return getNativeCopperplateIcon(pkg);
    }
  }

  function getShelfEffectiveStyle(cfg) {
    const st = (cfg && cfg.shelfStyle && cfg.shelfStyle !== 'inherit') ? cfg.shelfStyle : (state.shelfStyle || 'medallion');
    return ['medallion', 'hatching', 'dropcap', 'classifieds', 'classic'].includes(st) ? st : 'medallion';
  }

  function makeDropCapGlyph(name, fallbackGlyph) {
    const raw = (name || fallbackGlyph || 'A').trim();
    const ascii = raw.replace(/[^A-Za-z0-9]/g, '');
    if (ascii.length >= 2) return ascii.slice(0, 2).toUpperCase();
    return raw.slice(0, 2).toUpperCase();
  }

  function formatAppChipLabel(app) {
    const nm = (app.name || '').trim();
    const gl = (app.glyph || '').trim();
    if (!gl || !nm) return nm || gl;
    if (nm.toUpperCase().startsWith(gl.toUpperCase())) return nm;
    return `${gl} ${nm}`;
  }

  function normalizeWebUrl(rawInput) {
    const raw = (rawInput || '').trim();
    if (!raw) return '';
    if (/^(https?:|mailto:|tel:|android-app:)/i.test(raw)) return raw;
    if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(raw)) return 'https://' + raw;
    return raw;
  }

  function applyPhotoCropStyle(imgEl, crop) {
    if (!imgEl) return;
    const x = crop && typeof crop.x === 'number' ? Math.max(0, Math.min(100, crop.x)) : 50;
    const y = crop && typeof crop.y === 'number' ? Math.max(0, Math.min(100, crop.y)) : 50;
    const z = crop && typeof crop.zoom === 'number' ? Math.max(1, Math.min(4, crop.zoom)) : 1;
    imgEl.style.objectPosition = `${x.toFixed(1)}% ${y.toFixed(1)}%`;
    imgEl.style.transformOrigin = `${x.toFixed(1)}% ${y.toFixed(1)}%`;
    imgEl.style.transform = z > 1.005 ? `scale(${z.toFixed(3)})` : '';
  }

  async function readMeridianClipboardText() {
    try {
      if (HAS_ANDROID_BRIDGE && window.AndroidBridge && typeof window.AndroidBridge.getClipboardText === 'function') {
        const t = window.AndroidBridge.getClipboardText();
        if (t && t.trim()) return t.trim();
      }
    } catch (_) {}
    try {
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        const t = await navigator.clipboard.readText();
        if (t && t.trim()) return t.trim();
      }
    } catch (_) {}
    return '';
  }

  function clipArticleToScrapbook(title, text, url) {
    const cleanTitle = String(title || '').trim() || '記事の切り抜き';
    const cleanUrl = String(url || '').trim();
    const cleanText = String(text || '').trim().slice(0, 260);
    if (!Array.isArray(state.scrapbook)) state.scrapbook = [];
    const exists = state.scrapbook.some(it => (cleanUrl && it.url === cleanUrl) || (it.title === cleanTitle && it.text === cleanText));
    if (exists) {
      showToast('すでに切り抜き帳に保存済みです');
      return false;
    }
    state.scrapbook.unshift({
      id: 'sc_' + Date.now(),
      title: cleanTitle,
      text: cleanText,
      url: cleanUrl,
      createdAt: Date.now()
    });
    if (state.scrapbook.length > 80) state.scrapbook = state.scrapbook.slice(0, 80);
    saveState();
    if (typeof updateScrapbookButtonLabel === 'function') updateScrapbookButtonLabel();
    playSfx('snap');
    showToast('切り抜き帳に保存しました');
    return true;
  }

  function launchNativeOrUrl(url, label, pkgHint) {
    try {
      const rawUrl = normalizeWebUrl(url);
      const uPkg = pkgHint || (rawUrl.startsWith('android-app://') ? rawUrl.slice('android-app://'.length).trim() : '');
      if (uPkg) {
        if (!state.appUsage || typeof state.appUsage !== 'object') state.appUsage = {};
        state.appUsage[uPkg] = (Number(state.appUsage[uPkg]) || 0) + 1;
        scheduleSaveState(600);
      }
    } catch (_) {}
    const raw = normalizeWebUrl(url);
    const checkPkg = pkgHint || (raw.startsWith('android-app://') ? raw.slice('android-app://'.length).trim() : '');
    if (typeof getActiveAppSeal === 'function') {
      const seal = getActiveAppSeal(checkPkg) || getActiveAppSeal(label);
      if (seal) {
        playSfx('tap');
        showToast(`「${seal.name || label || checkPkg}」は時限封印中（残り ${formatSealRemaining(seal.until - Date.now())}）`);
        return true;
      }
    }
    if (HAS_ANDROID_BRIDGE) {
      const pkg = pkgHint || (raw.startsWith('android-app://') ? raw.slice('android-app://'.length).trim() : '');
      if (pkg) {
        const ok = window.AndroidBridge.launchApp(pkg);
        if (ok) { showToast(`${label || pkg} を起動しました`); return true; }
      }
      if (/^https?:|^mailto:|^tel:/i.test(raw)) {
        window.AndroidBridge.openUrl(raw);
        showToast(`${label || raw} を開きました`);
        return true;
      }
      return false;
    }
    if (/^https?:|^mailto:|^tel:/i.test(raw)) {
      window.open(raw, '_blank', 'noopener,noreferrer');
      showToast(`${label || 'APP'} を開きました`);
      return true;
    }
    return false;
  }

  const APP_CATALOG_CACHE_KEY = 'meridian_app_catalog_cache_v1';
  let _androidAppsLoaded = false;
  let _lastNativePkgSig = '';
  function hydrateCachedAndroidAppsEarly() {
    if (!HAS_ANDROID_BRIDGE) return;
    try {
      const raw = localStorage.getItem(APP_CATALOG_CACHE_KEY);
      if (!raw) return;
      const cached = JSON.parse(raw);
      if (Array.isArray(cached) && cached.length) {
        const ovs = (state.appOverrides && typeof state.appOverrides === 'object') ? state.appOverrides : {};
        const appliedCached = cached.map(a => (a && a.pkg && ovs[a.pkg]) ? { ...a, ...ovs[a.pkg], pkg: a.pkg } : a);
        const defaultWebIds = new Set(DEFAULT_APP_CATALOG.map(a => a.id));
        const customUserApps = APP_CATALOG.filter(a => !a.pkg && !defaultWebIds.has(a.id));
        APP_CATALOG.length = 0;
        APP_CATALOG.push(...customUserApps, ...appliedCached);
        _lastNativePkgSig = cached.map(a => a.pkg || a.id).join('|');
      }
    } catch (_) {}
  }
  function syncAndroidInstalledApps(force = false) {
    if (!HAS_ANDROID_BRIDGE) return;
    if (_androidAppsLoaded && !force) return;
    try {
      const nativeApps = JSON.parse(window.AndroidBridge.getInstalledApps() || '[]');
      if (Array.isArray(nativeApps) && nativeApps.length) {
        const nextSig = nativeApps.map(a => a.pkg || a.id).join('|');
        try { localStorage.setItem(APP_CATALOG_CACHE_KEY, JSON.stringify(nativeApps)); } catch (_) {}
        if (!force && _lastNativePkgSig && nextSig === _lastNativePkgSig) {
          _androidAppsLoaded = true;
          return;
        }
        _lastNativePkgSig = nextSig;
        const ovs = (state.appOverrides && typeof state.appOverrides === 'object') ? state.appOverrides : {};
        const appliedNative = nativeApps.map(a => (a && a.pkg && ovs[a.pkg]) ? { ...a, ...ovs[a.pkg], pkg: a.pkg } : a);
        const defaultWebIds = new Set(DEFAULT_APP_CATALOG.map(a => a.id));
        const customUserApps = APP_CATALOG.filter(a => !a.pkg && !defaultWebIds.has(a.id));
        const merged = [...customUserApps, ...appliedNative];
        APP_CATALOG.length = 0;
        merged.forEach(a => APP_CATALOG.push(a));
        _androidAppsLoaded = true;
      }
    } catch (_) {}
  }

  function syncAndroidStatusOnly() {
    if (!HAS_ANDROID_BRIDGE) return;
    try {
      androidBadges = JSON.parse(window.AndroidBridge.getUnreadBadgesJson() || '{}') || {};
    } catch (_) { androidBadges = {}; }
    try {
      const bat = JSON.parse(window.AndroidBridge.getBatteryJson() || '{}');
      if (typeof bat.level === 'number' && bat.level >= 0) {
        const batTxt = `${bat.level}%${bat.charging ? '+' : ''}`;
        const vBat = document.getElementById('valAndroidBat');
        if (vBat) vBat.textContent = `BAT ${batTxt}`;
        const sc = document.getElementById('stripClock');
        if (sc) sc.dataset.bat = batTxt;
      }
    } catch (_) {}
    const ctrl = document.getElementById('androidLauncherCtrl');
    if (ctrl) ctrl.style.display = '';
    const iconBtn = document.getElementById('btnAndroidIconMode');
    if (iconBtn) {
      const on = state.nativeIcons !== false;
      iconBtn.classList.toggle('is-active', on);
      iconBtn.textContent = on ? '銅版画アイコン' : '活字グリフ';
    }
  }

  function syncAndroidNativeData(forceApps = false) {
    if (!HAS_ANDROID_BRIDGE) return;
    syncAndroidStatusOnly();
    if (!_androidAppsLoaded || forceApps) syncAndroidInstalledApps(forceApps);
  }

  function recordRecentApp(appLike) {
    if (!appLike) return;
    const key = appLike.pkg || appLike.id || appLike.url || appLike.name;
    if (!key) return;
    if (!Array.isArray(state.recentApps)) state.recentApps = [];
    state.recentApps = state.recentApps.filter(r => (r.pkg || r.id || r.url || r.name) !== key);
    state.recentApps.unshift({
      id: appLike.id || '',
      pkg: appLike.pkg || '',
      name: appLike.name || 'APP',
      glyph: appLike.glyph || (appLike.name || 'A').slice(0, 1).toUpperCase(),
      url: appLike.url || ''
    });
    if (state.recentApps.length > 6) state.recentApps = state.recentApps.slice(0, 6);
    saveState();
  }

  window.meridianSyncAndroid = () => {
    // Instant 0ms visual cleanup on Home return
    document.querySelectorAll('.is-pressed').forEach(el => el.classList.remove('is-pressed'));
    updateLiveClocks();
    syncBoardMediaPlayback();
    // Defer Binder IPC by 1 frame so Home animation lands at 60fps with zero jank
    requestAnimationFrame(() => {
      const prevEd = state.edition;
      const prevCalSig = `${androidNextEvent.granted}|${androidNextEvent.title}|${androidNextEvent.startMs}`;
      syncAndroidNativeData();
      syncAndroidMediaAndCalendar();
      evaluateAutoEdition(false);
      if (document.getElementById('indexSheet')?.classList.contains('is-open')) {
        renderClassifiedDirectory(document.getElementById('telegraphInput')?.value || '');
      }
      const nextCalSig = `${androidNextEvent.granted}|${androidNextEvent.title}|${androidNextEvent.startMs}`;
      const needFullRender = (state.edition !== prevEd) || (prevCalSig !== nextCalSig && Boolean(boardEl.querySelector('[data-leaf-type="almanac"]')));
      if (needFullRender && !state.isEditMode && !state.isAnimating) {
        renderBoard(false);
        return;
      }
      badgeVersion++;
      if (activeFolioEntry) {
        syncEntryBadgesIfNeeded(activeFolioEntry);
        hydrateLazyIconsInContainer(activeFolioEntry.el);
      }
      refreshPhonographWidgetsInPlace();
      refreshDispatchWidgetsInPlace();
      refreshGaugeWidgetsInPlace();
      if (typeof updateBulletinStrip === 'function') updateBulletinStrip();
    });
  };

  window.meridianOnPackagesChanged = () => {
    nativeIconCacheBust++;
    nativeIconCache.clear();
    nativeIconHatchCache.clear();
    syncAndroidNativeData(true);
    if (document.getElementById('indexSheet')?.classList.contains('is-open')) renderClassifiedDirectory(document.getElementById('telegraphInput')?.value || '');
    if (!state.isAnimating) renderBoard(false);
  };

  let androidMediaState = { active: false, isPlaying: false, title: '', artist: '', album: '', positionMs: 0, durationMs: 0, artDataUrl: '', packageName: '' };
  let androidNextEvent = { granted: false, title: '', startMs: 0, endMs: 0, allDay: false, location: '' };
  let androidNotifications = [];
  let androidTelemetry = null;
  let androidUpcomingEvents = { granted: false, events: [] };

  window.meridianOnNotificationsChanged = (jsonStr) => {
    try {
      const arr = JSON.parse(jsonStr || '[]');
      if (Array.isArray(arr)) androidNotifications = arr;
    } catch (_) {}
    refreshDispatchWidgetsInPlace();
    if (typeof updateBulletinStrip === 'function') updateBulletinStrip();
  };

  function syncAndroidMediaAndCalendar() {
    if (!HAS_ANDROID_BRIDGE) return;
    try {
      if (typeof window.AndroidBridge.getMediaStateJson === 'function') {
        const parsed = JSON.parse(window.AndroidBridge.getMediaStateJson() || '{}');
        if (parsed && typeof parsed === 'object') {
          parsed._syncedAt = Date.now();
          androidMediaState = parsed;
        }
      }
    } catch (_) {}
    try {
      if (typeof window.AndroidBridge.getNextCalendarEventJson === 'function') {
        const cal = JSON.parse(window.AndroidBridge.getNextCalendarEventJson() || '{}');
        if (cal && typeof cal === 'object') androidNextEvent = cal;
      }
    } catch (_) {}
    try {
      if (typeof window.AndroidBridge.getRecentNotificationsJson === 'function') {
        const arr = JSON.parse(window.AndroidBridge.getRecentNotificationsJson() || '[]');
        if (Array.isArray(arr)) androidNotifications = arr;
      }
    } catch (_) {}
    try {
      if (typeof window.AndroidBridge.getTelemetryJson === 'function') {
        const tel = JSON.parse(window.AndroidBridge.getTelemetryJson() || '{}');
        if (tel && typeof tel === 'object') androidTelemetry = tel;
      }
    } catch (_) {}
    try {
      if (typeof window.AndroidBridge.getUpcomingCalendarEventsJson === 'function') {
        const up = JSON.parse(window.AndroidBridge.getUpcomingCalendarEventsJson(6) || '{}');
        if (up && typeof up === 'object') androidUpcomingEvents = up;
      }
    } catch (_) {}
  }

  let _phonoSeeking = false;
  let _phonoPlayLockUntil = 0;
  function fmtMediaTime(ms) {
    const s = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }
  function getCurrentMediaPositionMs(m) {
    if (!m || !m.active) return 0;
    let pos = Number(m.positionMs) || 0;
    if (m.isPlaying && m._syncedAt) {
      const sp = Number(m.playbackSpeed) > 0 ? Number(m.playbackSpeed) : 1;
      pos += Math.max(0, Date.now() - m._syncedAt) * sp;
    }
    if (m.durationMs > 0 && pos > m.durationMs) pos = m.durationMs;
    return Math.max(0, pos);
  }
  function syncPhonographProgressBars() {
    if (document.hidden || _phonoSeeking || isSwipeSettling || (bGesture && bGesture.axis === 'x') || (mGesture && mGesture.axis === 'x')) return;
    if (!androidMediaState.active || !androidMediaState.durationMs) return;
    const pos = getCurrentMediaPositionMs(androidMediaState);
    const pct = Math.max(0, Math.min(100, (pos / androidMediaState.durationMs) * 100));
    const curTxt = fmtMediaTime(pos);
    const durTxt = fmtMediaTime(androidMediaState.durationMs);
    document.querySelectorAll('.phono-seek-wrap').forEach(w => {
      const fill = w.querySelector('.phono-prog-fill');
      const thumb = w.querySelector('.phono-prog-thumb');
      const cur = w.querySelector('.phono-time.is-cur');
      const dur = w.querySelector('.phono-time.is-dur');
      if (fill) fill.style.width = `${pct.toFixed(2)}%`;
      if (thumb) thumb.style.left = `${pct.toFixed(2)}%`;
      if (cur && cur.textContent !== curTxt) cur.textContent = curTxt;
      if (dur && dur.textContent !== durTxt) dur.textContent = durTxt;
    });
  }
  function bindPhonographSeekbar(seekWrap, getMediaFn, onSeekFn) {
    const prog = seekWrap.querySelector('.phono-prog');
    if (!prog) return;
    const applyClientX = (clientX, commit) => {
      const m = getMediaFn();
      if (!m || !m.durationMs) return;
      const rect = prog.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const targetMs = Math.round(ratio * m.durationMs);
      const pct = (ratio * 100).toFixed(2);
      const fill = seekWrap.querySelector('.phono-prog-fill');
      const thumb = seekWrap.querySelector('.phono-prog-thumb');
      const cur = seekWrap.querySelector('.phono-time.is-cur');
      if (fill) fill.style.width = `${pct}%`;
      if (thumb) thumb.style.left = `${pct}%`;
      if (cur) cur.textContent = fmtMediaTime(targetMs);
      if (commit) onSeekFn(targetMs);
    };
    prog.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      _phonoSeeking = true;
      try { prog.setPointerCapture(e.pointerId); } catch (_) {}
      applyClientX(e.clientX, false);
    });
    prog.addEventListener('pointermove', (e) => {
      if (!_phonoSeeking) return;
      e.stopPropagation();
      applyClientX(e.clientX, false);
    });
    const endSeek = (e) => {
      if (!_phonoSeeking) return;
      e.stopPropagation();
      _phonoSeeking = false;
      applyClientX(e.clientX, true);
    };
    const cancelSeek = (e) => {
      if (!_phonoSeeking) return;
      e.stopPropagation();
      _phonoSeeking = false;
    };
    prog.addEventListener('pointerup', endSeek);
    prog.addEventListener('pointercancel', cancelSeek);
    prog.addEventListener('click', (e) => e.stopPropagation());
  }

  // v69: Unified 1.35px woodcut/copperplate SVG icons & editorial helpers
  const PHONO_PREV_SVG = '<svg class="meridian-ico" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="square" aria-hidden="true"><line x1="3.5" y1="3.5" x2="3.5" y2="12.5"/><polygon points="12.5,3.5 6,8 12.5,12.5" fill="currentColor"/></svg>';
  const PHONO_NEXT_SVG = '<svg class="meridian-ico" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="square" aria-hidden="true"><line x1="12.5" y1="3.5" x2="12.5" y2="12.5"/><polygon points="3.5,3.5 10,8 3.5,12.5" fill="currentColor"/></svg>';
  const PHONO_PLAY_SVG = '<svg class="meridian-ico" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="square" aria-hidden="true"><polygon points="4.5,3 13,8 4.5,13" fill="currentColor"/></svg>';
  const PHONO_PAUSE_SVG = '<svg class="meridian-ico" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><line x1="5.5" y1="3.5" x2="5.5" y2="12.5"/><line x1="10.5" y1="3.5" x2="10.5" y2="12.5"/></svg>';
  const PHONO_DISC_PLACEHOLDER_SVG = '<svg width="34" height="34" viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.25" aria-hidden="true"><circle cx="18" cy="18" r="14"/><circle cx="18" cy="18" r="10" stroke-dasharray="2.5 2"/><circle cx="18" cy="18" r="6" stroke-dasharray="1.8 2"/><circle cx="18" cy="18" r="2.2" fill="currentColor"/><line x1="29" y1="7" x2="21.5" y2="15.5"/><circle cx="29" cy="7" r="1.4" fill="currentColor"/></svg>';
  const ALMANAC_CAL_SVG = '<svg class="meridian-ico" width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="square" aria-hidden="true"><rect x="2.2" y="3.5" width="11.6" height="10.3"/><line x1="2.2" y1="6.8" x2="13.8" y2="6.8"/><line x1="5.4" y1="1.8" x2="5.4" y2="4.2"/><line x1="10.6" y1="1.8" x2="10.6" y2="4.2"/></svg>';

  function isLowValueArticleThumb(url) {
    if (!url || typeof url !== 'string') return true;
    const u = url.toLowerCase();
    return /wikiru\.jp|favicon|site[-_]?icon|apple-touch-icon|default[-_]?ogp|ogp[-_]?default|no[-_]?image|noimg|placeholder|blank\.|\/logo\b|[_-]logo\b|logo\.(png|jpg|jpeg|svg|gif|webp)|avatar|gravatar|s2\/favicons|icon-192|icon-512/.test(u);
  }

  function refreshPhonographWidgetsInPlace() {
    const plates = document.querySelectorAll('[data-leaf-type="phonograph"]');
    if (!plates.length) return;
    const m = (HAS_ANDROID_BRIDGE && androidMediaState.active) ? androidMediaState : null;
    let needsRebuild = false;
    plates.forEach(el => {
      if (!m && el.dataset.phonoMode === 'demo') return;
      const tag = el.querySelector('.mod-folio-tag');
      const isCompactPhono = el.clientWidth > 0 && el.clientWidth < 165;
      if (tag) tag.textContent = (m && m.isPlaying) ? (isCompactPhono ? 'PLAY' : 'PLAYING') : (isCompactPhono ? 'IDLE' : 'STANDBY');
      const hasMain = !!el.querySelector('.phono-main');
      if ((!!m) !== hasMain) {
        needsRebuild = true;
        return;
      }
      if (!m) return;
      const ttl = el.querySelector('.phono-title');
      if (ttl && ttl.textContent !== (m.title || 'UNTITLED')) ttl.textContent = m.title || 'UNTITLED';
      const art = el.querySelector('.phono-artist');
      if (art && art.textContent !== (m.artist || '')) art.textContent = m.artist || '';
      const playBtn = el.querySelector('.phono-btn.is-play');
      if (playBtn) playBtn.innerHTML = m.isPlaying ? PHONO_PAUSE_SVG : PHONO_PLAY_SVG;
      if (m.durationMs > 0) {
        const pos = getCurrentMediaPositionMs(m);
        const pct = Math.max(0, Math.min(100, (pos / m.durationMs) * 100));
        const fill = el.querySelector('.phono-prog-fill');
        const thumb = el.querySelector('.phono-prog-thumb');
        const cur = el.querySelector('.phono-time.is-cur');
        const dur = el.querySelector('.phono-time.is-dur');
        if (fill) fill.style.width = `${pct.toFixed(2)}%`;
        if (thumb) thumb.style.left = `${pct.toFixed(2)}%`;
        if (cur) cur.textContent = fmtMediaTime(pos);
        if (dur) dur.textContent = fmtMediaTime(m.durationMs);
      }
      const artBox = el.querySelector('.phono-art-box');
      const cv = artBox ? artBox.querySelector('canvas') : null;
      if (artBox && cv) {
        const artKey = m.artDataUrl ? `${m.artDataUrl.length}:${m.artDataUrl.slice(-24)}` : 'none';
        if (cv.dataset.artKey !== artKey) {
          cv.dataset.artKey = artKey;
          if (m.artDataUrl) {
            artBox.classList.add('is-art-loading');
            artBox.classList.remove('has-art');
            drawHalftoneImageToCanvas(cv, m.artDataUrl, 56);
            requestAnimationFrame(() => {
              artBox.classList.remove('is-art-loading');
              artBox.classList.add('has-art');
            });
          } else {
            artBox.classList.add('is-art-loading');
            artBox.classList.remove('has-art');
            const ctx = cv.getContext('2d');
            if (ctx) ctx.clearRect(0, 0, cv.width, cv.height);
          }
        }
      }
    });
    if (needsRebuild && !state.isAnimating) {
      renderBoard(false, { currentOnly: true });
      return;
    }
    const vPlay = document.getElementById('vPhPlay');
    if (vPlay && m) vPlay.textContent = m.isPlaying ? '❚❚' : '▶';
  }

  function applyIncomingMediaState(parsed) {
    if (!parsed || typeof parsed !== 'object') return;
    if (Date.now() < _phonoPlayLockUntil && androidMediaState.active && parsed.title === androidMediaState.title) {
      parsed.isPlaying = androidMediaState.isPlaying;
    }
    parsed._syncedAt = Date.now();
    androidMediaState = parsed;
  }

  function pollAndroidMediaFast() {
    if (!HAS_ANDROID_BRIDGE || document.hidden || _phonoSeeking) return;
    if (!document.querySelector('[data-leaf-type="phonograph"]') && !document.getElementById('vPhPlay')) return;
    try {
      if (typeof window.AndroidBridge.getMediaStateJson === 'function') {
        const parsed = JSON.parse(window.AndroidBridge.getMediaStateJson() || '{}');
        applyIncomingMediaState(parsed);
        if (!state.isAnimating) refreshPhonographWidgetsInPlace();
      }
    } catch (_) {}
  }

  window.meridianOnMediaChanged = (mediaJson) => {
    try {
      const parsed = JSON.parse(mediaJson || '{}');
      applyIncomingMediaState(parsed);
      if (!state.isAnimating) refreshPhonographWidgetsInPlace();
    } catch (_) {}
  };

  window.meridianOnCalendarChanged = () => {
    syncAndroidMediaAndCalendar();
    if (!state.isAnimating) renderBoard(false);
  };

  window.meridianOnBadgesChanged = (badgesJson) => {
    try {
      androidBadges = JSON.parse(badgesJson || '{}') || {};
      badgeVersion++;
      if (document.getElementById('indexSheet')?.classList.contains('is-open')) {
        renderClassifiedDirectory(document.getElementById('telegraphInput')?.value || '');
      }
      // Lightweight in-place badge refresh without destroying the board
      document.querySelectorAll('.sq-tile[data-pkg]').forEach(tile => {
        const pkg = tile.dataset.pkg;
        const cnt = pkg ? (androidBadges[pkg] || 0) : 0;
        let b = tile.querySelector('.sq-tile-badge');
        if (cnt > 0) {
          if (!b) { b = document.createElement('span'); b.className = 'sq-tile-badge'; tile.appendChild(b); }
          b.textContent = cnt > 99 ? '99+' : String(cnt);
        } else if (b) {
          b.remove();
        }
      });
    } catch (_) {}
  };

  window.meridianHandleBack = () => {
    const imeEl = document.getElementById('imeInputDock');
    if (imeEl && imeEl.classList.contains('is-open')) { if (typeof closeImeDock === 'function') closeImeDock(true); return true; }
    const cropEl = document.getElementById('cropSheet');
    if (cropEl && cropEl.classList.contains('is-open')) { closeCropModal(null); return true; }
    const concEl = document.getElementById('concordanceOverlay');
    if (concEl && concEl.classList.contains('is-open')) { if (typeof closeConcordance === 'function') closeConcordance(); return true; }
    if (viewer && viewer.classList.contains('is-open')) { closeViewer(); return true; }
    const openSheet = document.querySelector('.sheet-backdrop.is-open');
    if (openSheet) { closeAllSheets(); return true; }
    if (state.isEditMode) { setEditMode(false); return true; }
    if (state.boardStack.length > 0 || state.depth > 0) { goUpLevel(); return true; }
    return true;
  };

  window.meridianOnHomePress = () => {
    const imeEl = document.getElementById('imeInputDock');
    if (imeEl && imeEl.classList.contains('is-open') && typeof window.closeImeDock === 'function') { window.closeImeDock(true); return; }
    const concEl = document.getElementById('concordanceOverlay');
    if (concEl && concEl.classList.contains('is-open') && typeof closeConcordance === 'function') { closeConcordance(); return; }
    const cropEl = document.getElementById('cropSheet');
    if (cropEl && cropEl.classList.contains('is-open')) { closeCropModal(null); return; }
    if (viewer && viewer.classList.contains('is-open')) { closeViewer(); return; }
    if (document.querySelector('.sheet-backdrop.is-open')) { closeAllSheets(); return; }
    if (state.isEditMode) { setEditMode(false); return; }
    const targetHome = typeof getResolvedHomeFolio === 'function' ? getResolvedHomeFolio() : (state.homeFolio || 0);
    if (state.homeResetToFirst !== false && (state.boardStack.length > 0 || state.depth !== targetHome)) {
      state.boardStack = [];
      state.depth = targetHome;
      renderBoard(false, { reuseCache: true });
      scheduleSaveState(250);
    }
  };


  function renderLeafContent(leafEl, node, w, h) {
    leafEl.innerHTML = '';
    const isMicro = w < 90 || h < 70;
    const isCompact = !isMicro && (w < 164 || h < 120);
    leafEl.classList.toggle('sz-micro', isMicro);
    leafEl.classList.toggle('sz-compact', isCompact);
    leafEl.classList.remove('rules-horiz', 'rules-vert', 'rules-grid');
    if (node.rules && node.rules !== 'none') leafEl.classList.add(`rules-${node.rules}`);
    leafEl.style.setProperty('--leaf-alpha', String(node.alpha ?? 1));

    const cfg = node.config || {};
    const now = new Date();

    if (node.type === 'shelf') {
      const rawItems = Array.isArray(cfg.items) ? cfg.items : [];
      const visEntries = [];
      for (let ri = 0; ri < rawItems.length; ri++) {
        const it = rawItems[ri];
        if (!isAppHidden(it)) visEntries.push({ item: it, rawIdx: ri });
      }
      const sortMode = cfg.sortMode || 'default';
      if (sortMode === 'az') {
        visEntries.sort((a, b) => String(a.item?.name || a.item?.label || '').localeCompare(String(b.item?.name || b.item?.label || ''), 'ja'));
      } else if (sortMode === 'freq') {
        const usage = (state.appUsage && typeof state.appUsage === 'object') ? state.appUsage : {};
        const getCnt = (it) => {
          const p = it?.pkg || (typeof it?.url === 'string' && it.url.startsWith('android-app://') ? it.url.slice(14) : '');
          return Number(usage[p]) || 0;
        };
        visEntries.sort((a, b) => (getCnt(b.item) - getCnt(a.item)) || (a.rawIdx - b.rawIdx));
      }
      const items = visEntries.map(e => e.item);
      if (!isMicro) {
        const head = document.createElement('div');
        head.className = 'mod-head';
        const sortLabel = sortMode === 'az' ? 'A-Z' : (sortMode === 'freq' ? '頻度' : '標準');
        head.innerHTML = `<span class="mod-kicker is-banner">${escapeHtml(cfg.kicker || 'RULED SHELF')}</span><span class="mod-head-tools"><button type="button" class="mod-head-mini-btn" title="並び順を切替（標準 / A-Z / 頻度）">${sortLabel}</button><span class="mod-folio-tag">${items.length} ITEMS</span></span>`;
        head.querySelector('.mod-head-mini-btn')?.addEventListener('click', (e) => {
          e.stopPropagation();
          if (state.isEditMode) return;
          const nextMap = { default: 'az', az: 'freq', freq: 'default' };
          cfg.sortMode = nextMap[cfg.sortMode || 'default'] || 'default';
          saveState();
          renderBoard(false, { currentOnly: true });
          playSfx('snap');
        });
        leafEl.appendChild(head);
      }
      const scroller = document.createElement('div');
      scroller.className = 'shelf-scroll';
      const colDenStr = String(cfg.colDensity || '');
      const colCls = (colDenStr === '4' || colDenStr === '5') ? ` cols-${colDenStr}` : '';
      const sStyle = getShelfEffectiveStyle(cfg);
      const stage = document.createElement('div');
      stage.className = `shelf-stage h-${cfg.hAlign || 'right'} v-${cfg.vAlign || 'bottom'}${colCls} style-${sStyle}`;
      const sqBase = isMicro ? 34 : Math.max(40, Math.min(64, Number(cfg.sqSize) || 44));
      let colCount = 1;
      if (colDenStr === '4') colCount = 4;
      else if (colDenStr === '5') colCount = 5;
      else {
        const innerW = Math.max(44, (w || 160) - 14);
        const gapPx = 5;
        colCount = Math.max(1, Math.min(8, Math.floor((innerW + gapPx) / (sqBase + gapPx))));
      }
      stage.style.setProperty('--shelf-cols', String(colCount));
      stage.style.setProperty('--sq-size', `${sqBase}px`);
      const catById = new Map(), catByPkg = new Map(), catByName = new Map();
      for (let i = 0; i < APP_CATALOG.length; i++) {
        const a = APP_CATALOG[i];
        if (a.id && !catById.has(a.id)) catById.set(a.id, a);
        if (a.pkg && !catByPkg.has(a.pkg)) catByPkg.set(a.pkg, a);
        if (a.name) { const ln = a.name.toLowerCase(); if (!catByName.has(ln)) catByName.set(ln, a); }
      }
      const useHatch = (sStyle === 'hatching');
      const useRing = (sStyle === 'medallion' || sStyle === 'hatching' || sStyle === 'classifieds');
      const useDropCap = (sStyle === 'dropcap');
      const frag = document.createDocumentFragment();
      for (let idx = 0; idx < items.length; idx++) {
        const item = items[idx];
        const tile = document.createElement('div');
        tile.className = 'sq-tile';
        tile.dataset.itemIdx = String(idx);
        tile.dataset.rawIdx = String(visEntries[idx].rawIdx);
        tile.dataset.idx = String(idx + 1).padStart(2, '0');
        const catMatch0 = (item.pkg && catByPkg.get(item.pkg)) || (item.id && catById.get(item.id)) || (item.name && catByName.get(item.name.toLowerCase())) || null;
        const itemPkg = item.pkg || (catMatch0 && catMatch0.pkg) || (item.url && item.url.startsWith('android-app://') ? item.url.slice('android-app://'.length).trim() : '');
        if (itemPkg) tile.dataset.pkg = itemPkg;
        const iconMap = useHatch ? nativeIconHatchCache : nativeIconCache;
        const canSyncIcon = !useDropCap && !item.imgSrc && itemPkg && (USE_VIRTUAL_ICON_URL || idx < 25 || iconMap.has(itemPkg));
        const copperIcon = canSyncIcon ? (useHatch ? getNativeHatchedIcon(itemPkg) : getNativeCopperplateIcon(itemPkg)) : '';
        const needsLazyIcon = !useDropCap && !item.imgSrc && itemPkg && state.nativeIcons !== false && HAS_ANDROID_BRIDGE && !canSyncIcon;
        if (needsLazyIcon) {
          tile.dataset.lazyIcon = itemPkg;
          if (useHatch) tile.dataset.lazyStyle = 'hatching';
        }
        if (item.imgSrc) {
          tile.innerHTML = `<img class="sq-tile-img flt-halftone" decoding="async" alt="${escapeAttr(item.name || '')}">`;
        } else if (useDropCap) {
          tile.innerHTML = `<span class="sq-tile-dropcap">${escapeHtml(makeDropCapGlyph(item.name, item.glyph))}</span><span class="sq-tile-label">${escapeHtml(item.name || '')}</span>`;
        } else if (useRing) {
          const inner = copperIcon
            ? `<img class="sq-tile-icon" decoding="async" src="${copperIcon}" alt="${escapeAttr(item.name || '')}">`
            : `<span class="sq-tile-glyph">${escapeHtml((item.glyph || 'A').slice(0, 2))}</span>`;
          tile.innerHTML = `<span class="sq-tile-icon-ring">${inner}</span><span class="sq-tile-label">${escapeHtml(item.name || '')}</span>`;
        } else {
          tile.innerHTML = copperIcon
            ? `<img class="sq-tile-icon" decoding="async" src="${copperIcon}" alt="${escapeAttr(item.name || '')}"><span class="sq-tile-label">${escapeHtml(item.name || '')}</span>`
            : `<span class="sq-tile-glyph">${escapeHtml((item.glyph || 'A').slice(0, 2))}</span><span class="sq-tile-label">${escapeHtml(item.name || '')}</span>`;
        }
        const bCnt = itemPkg && androidBadges[itemPkg] ? androidBadges[itemPkg] : 0;
        if (bCnt > 0) {
          const bEl = document.createElement('span');
          bEl.className = 'sq-tile-badge';
          bEl.textContent = bCnt > 99 ? '99+' : String(bCnt);
          tile.appendChild(bEl);
        }
        if (item.imgSrc) {
          const tImg = tile.querySelector('.sq-tile-img');
          PhotoVault.resolve(item.imgSrc, tImg, '');
          applyPhotoCropStyle(tImg, item.crop);
        }
        frag.appendChild(tile);
      }
      stage.appendChild(frag);
      if (HAS_ANDROID_BRIDGE && state.nativeIcons !== false && items.length > 25) {
        requestAnimationFrame(() => hydrateLazyIconsInContainer(stage));
      }
      stage.addEventListener('click', (e) => {
        if (state.isEditMode || Date.now() < suppressBoardClickUntil) return;
        const tile = e.target && e.target.closest ? e.target.closest('.sq-tile') : null;
        if (!tile) return;
        const idx = Number(tile.dataset.itemIdx);
        const item = items[idx];
        if (!item) return;
        e.stopPropagation();
        const catMatch = APP_CATALOG.find(a => a.id === item.id || (a.pkg && item.pkg && a.pkg === item.pkg) || (a.name && item.name && a.name.toLowerCase() === item.name.toLowerCase()));
        const rawUrl = (item.url && item.url.trim()) ? item.url.trim() : (catMatch && catMatch.url ? catMatch.url.trim() : '');
        const targetUrl = normalizeWebUrl(rawUrl);
        const targetPkg = item.pkg || (catMatch && catMatch.pkg) || '';
        if (targetPkg || (targetUrl && /^android-app:|^https?:|^mailto:|^tel:/i.test(targetUrl))) {
          playSfx('musica', idx);
          recordRecentApp({ id: item.id, pkg: targetPkg, name: item.name, glyph: item.glyph, url: targetUrl });
          if (launchNativeOrUrl(targetUrl, item.name || 'APP', targetPkg)) return;
        }
        openLeafViewer(tile, {
          type: item.imgSrc ? 'photo' : 'app',
          config: item.imgSrc ? { caption: item.name || 'Plate', src: item.imgSrc, filter: 'newsprint' } : { glyph: item.glyph, name: item.name, url: targetUrl }
        });
      });
      // v53: Long-press broadsheet app context menu (zero interference with taps or horizontal swipes)
      (() => {
        let lpTimer = null, lpX = 0, lpY = 0;
        const cancelLp = () => { if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; } };
        const triggerLpForTile = (tile) => {
          if (!tile || !tile.isConnected || state.isEditMode || document.hidden) return;
          if (typeof clearActiveLeafPress === 'function') clearActiveLeafPress();
          const idx = Number(tile.dataset.itemIdx);
          const rawIdx = Number(tile.dataset.rawIdx);
          const item = items[idx];
          if (!item) return;
          suppressBoardClickUntil = Date.now() + 520;
          playSfx('snap');
          try { if (navigator.vibrate) navigator.vibrate(16); } catch (_) {}
          openAppContextMenu(node, rawIdx, item, tile.dataset.pkg || item.pkg || '');
        };
        scroller.addEventListener('scroll', cancelLp, { passive: true });
        stage.addEventListener('touchstart', (ev) => {
          if (state.isEditMode || ev.touches.length !== 1 || document.documentElement.classList.contains('is-booting')) return;
          const tile = ev.target && ev.target.closest ? ev.target.closest('.sq-tile') : null;
          if (!tile) return;
          if (typeof clearActiveLeafPress === 'function') clearActiveLeafPress();
          lpX = ev.touches[0].clientX;
          lpY = ev.touches[0].clientY;
          cancelLp();
          lpTimer = setTimeout(() => { lpTimer = null; triggerLpForTile(tile); }, 440);
        }, { passive: true });
        stage.addEventListener('touchmove', (ev) => {
          if (!lpTimer || !ev.touches.length) return;
          if (Math.hypot(ev.touches[0].clientX - lpX, ev.touches[0].clientY - lpY) > 10) cancelLp();
        }, { passive: true });
        stage.addEventListener('touchend', cancelLp, { passive: true });
        stage.addEventListener('touchcancel', cancelLp, { passive: true });
        stage.addEventListener('contextmenu', (ev) => {
          if (state.isEditMode) return;
          const tile = ev.target && ev.target.closest ? ev.target.closest('.sq-tile') : null;
          if (!tile) return;
          ev.preventDefault();
          ev.stopPropagation();
          cancelLp();
          triggerLpForTile(tile);
        });
      })();
      scroller.appendChild(stage);
      leafEl.appendChild(scroller);
      return;
    }

    if (node.type === 'clock') {
      if (!isMicro) {
        const head = document.createElement('div');
        head.className = 'mod-head';
        head.innerHTML = `<span class="mod-kicker is-banner">${w < 155 ? 'CLOCK' : 'CHRONOMETER'}</span><span style="display:inline-flex;align-items:center"><span class="mod-folio-tag">${escapeHtml(w < 140 ? 'JST' : (cfg.label || 'JST'))}</span><button class="stack-flip-btn" type="button" title="重ね刷り切替 (時計↔天気)">⇅</button></span>`;
        head.querySelector('.stack-flip-btn').addEventListener('click', (e) => {
          e.stopPropagation(); pushLayoutUndo();
          node.type = 'weather'; const d = FOLIO_DISPATCHES[state.depth % FOLIO_DISPATCHES.length];
          node.config = { city: d.city, temp: d.temp, hpa: d.hpa, note: d.note, seed: state.depth + 2 };
          saveState(); renderBoard(false); playSfx('musica', 2); showToast('重ね刷り：気象計へ切替', true);
        });
        leafEl.appendChild(head);
      }
      const wrap = document.createElement('div');
      wrap.className = 'clk-wrap' + (w < h * 1.15 ? ' is-vertical' : '');
      if (!isMicro && w >= 120 && h >= 104) {
        const dialSize = Math.min(96, Math.floor(Math.min(w * 0.56, h * 0.58)));
        const cv = document.createElement('canvas'); cv.className = 'clk-canvas';
        drawVictorianClock(cv, dialSize, now);
        liveCanvases.clocks.push({ canvas: cv, size: dialSize });
        wrap.appendChild(cv);
      }
      const ro = document.createElement('div'); ro.className = 'clk-readout';
      const hh = String(now.getHours()).padStart(2, '0'), mm = String(now.getMinutes()).padStart(2, '0'), ss = String(now.getSeconds()).padStart(2, '0');
      ro.innerHTML = `<div class="clk-time" data-live-clock="hm" style="font-size:${isMicro ? 15 : (isCompact ? 18 : 23)}px">${hh}:${mm}${isMicro ? '' : `<span class="clk-sec" data-live-clock="s">:${ss}</span>`}</div>${isMicro ? '' : `<div class="clk-date">${now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</div>`}`;
      wrap.appendChild(ro);
      leafEl.appendChild(wrap);
      return;
    }

    if (node.type === 'weather') {
      if (isMicro) { leafEl.innerHTML = `<div class="wx-temp" style="font-size:18px">${escapeHtml(String(cfg.temp ?? 9))}°</div>`; return; }
      const head = document.createElement('div'); head.className = 'mod-head';
      head.innerHTML = `<span class="mod-kicker is-banner">WEATHER · ${escapeHtml(cfg.city || 'TOYAMA')}</span><span style="display:inline-flex;align-items:center"><span class="mod-folio-tag">${w < 145 ? '' : 'BARO'}</span><button class="stack-flip-btn" type="button" title="重ね刷り切替 (天気↔時計)">⇅</button></span>`;
      head.querySelector('.stack-flip-btn').addEventListener('click', (e) => {
        e.stopPropagation(); pushLayoutUndo();
        node.type = 'clock'; node.config = { label: 'TOYAMA · JST' };
        saveState(); renderBoard(false); playSfx('musica', 4); showToast('重ね刷り：天文時計へ切替', true);
      });
      leafEl.appendChild(head);
      const wrap = document.createElement('div'); wrap.className = 'wx-wrap';
      wrap.innerHTML = `<div class="wx-metrics"><span class="wx-temp" style="font-size:${isCompact ? 20 : 26}px">${escapeHtml(String(cfg.temp ?? 9))}°C</span><span class="wx-hpa">${escapeHtml(String(cfg.hpa || '1018.4'))} hPa</span></div>`;
      if (h >= 112) {
        const box = document.createElement('div'); box.className = 'wx-chart-box';
        const cv = document.createElement('canvas'); cv.className = 'wx-canvas';
        box.appendChild(cv); wrap.appendChild(box);
        liveCanvases.weathers.push({ canvas: cv, seed: cfg.seed || 1, hpa: cfg.hpa || (state.liveWeather && state.liveWeather.hpa) || null });
      }
      if (!isCompact) {
        const note = document.createElement('div');
        note.className = 'wx-note';
        let noteTxt = cfg.note || '';
        if (w < 230) noteTxt = noteTxt.replace(/（Open-Meteo）|\(Open-Meteo\)/g, '').trim();
        note.textContent = noteTxt;
        if (state.liveWeather && state.liveWeather.offline && state.liveWeather.updatedAt) {
          const cd = new Date(state.liveWeather.updatedAt);
          const hhmm = `${String(cd.getHours()).padStart(2, '0')}:${String(cd.getMinutes()).padStart(2, '0')}`;
          const tag = document.createElement('span');
          tag.className = 'wx-cached-tag';
          tag.textContent = `CACHED ${hhmm}`;
          note.appendChild(tag);
        }
        wrap.appendChild(note);
      }
      leafEl.appendChild(wrap);
      return;
    }

    if (node.type === 'memo') {
      if (!Array.isArray(cfg.items)) {
        cfg.items = [
          { id: nextId(), text: '今日の予定と確認事項', done: false },
          { id: nextId(), text: '読みたい記事をRSSから確認', done: false }
        ];
      }
      cfg.items = cfg.items.filter(it => it && String(it.text || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim().length > 0);
      if (!isMicro) {
        const head = document.createElement('div'); head.className = 'mod-head';
        const remain = cfg.items.filter(it => !it.done).length;
        head.innerHTML = `<span class="mod-kicker is-banner">${escapeHtml(cfg.title || 'TELEGRAM · 三行電報')}</span><span class="mod-head-tools"><button type="button" class="mod-head-mini-btn" title="クリップボードから1タップ追記">CLIP</button><span class="mod-folio-tag">${remain}/${cfg.items.length}</span></span>`;
        head.querySelector('.mod-head-mini-btn')?.addEventListener('click', async (e) => {
          e.stopPropagation();
          if (state.isEditMode) return;
          const clip = await readMeridianClipboardText();
          const line = String(clip || '').replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140);
          if (!line) { showToast('クリップボードが空です'); return; }
          cfg.items.push({ id: nextId(), text: line, done: false });
          saveState();
          renderBoard(false, { currentOnly: true });
          if (typeof updateBulletinStrip === 'function') updateBulletinStrip();
          playSfx('snap');
          showToast(`貼付追記：${line.slice(0, 28)}`);
        });
        leafEl.appendChild(head);
      }
      const wrap = document.createElement('div'); wrap.className = 'memo-wrap';
      if (!isMicro) {
        wrap.addEventListener('pointerdown', (e) => { if (!state.isEditMode) e.stopPropagation(); });
        wrap.addEventListener('click', (e) => { if (!state.isEditMode) e.stopPropagation(); });
      }
      const list = document.createElement('div'); list.className = 'memo-list';
      cfg.items.forEach((it) => {
        const row = document.createElement('div');
        row.className = 'memo-row' + (it.done ? ' is-done' : '');
        const chk = document.createElement('input');
        chk.type = 'checkbox'; chk.className = 'memo-chk'; chk.checked = !!it.done;
        chk.addEventListener('change', () => {
          it.done = chk.checked; scheduleSaveState(150); renderBoard(false, { currentOnly: true }); playSfx('tap');
        });
        const txt = document.createElement('span');
        txt.className = 'memo-txt'; txt.textContent = it.text || '';
        txt.addEventListener('click', () => {
          it.done = !it.done; scheduleSaveState(150); renderBoard(false, { currentOnly: true }); playSfx('tap');
        });
        const del = document.createElement('button');
        del.type = 'button'; del.className = 'memo-del'; del.textContent = '×';
        del.addEventListener('click', () => {
          cfg.items = cfg.items.filter(x => x.id !== it.id);
          scheduleSaveState(150); renderBoard(false, { currentOnly: true }); playSfx('snap');
        });
        row.appendChild(chk); row.appendChild(txt); row.appendChild(del);
        list.appendChild(row);
      });
      wrap.appendChild(list);

      if (!isMicro) {
        const bar = document.createElement('div'); bar.className = 'memo-add-bar';
        bar.addEventListener('pointerdown', (e) => e.stopPropagation());
        bar.addEventListener('click', (e) => e.stopPropagation());
        const inp = document.createElement('input');
        inp.type = 'text'; inp.className = 'memo-input'; inp.placeholder = '電報メモを1行入力…';
        inp.setAttribute('autocomplete', 'off');
        inp.setAttribute('aria-label', 'TELEGRAM · 電報メモ');
        inp.dataset.imeSubmit = '1';
        const addFn = () => {
          const v = String(inp.value || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
          inp.value = '';
          try { inp.blur(); } catch (_) {}
          if (!v) return;
          cfg.items.unshift({ id: nextId(), text: v, done: false });
          saveState(); renderBoard(false, { currentOnly: true }); playSfx('musica', 3);
        };
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addFn(); } });
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'memo-add-btn'; btn.textContent = '追記';
        btn.addEventListener('click', addFn);
        inp.addEventListener('focus', () => { if (typeof window._meridianOpenImeDock === 'function') window._meridianOpenImeDock(inp); });
        bar.appendChild(inp); bar.appendChild(btn);
        wrap.appendChild(bar);
      }
      leafEl.appendChild(wrap);
      return;
    }

    leafEl.dataset.leafType = node.type || 'article';

    if (node.type === 'dispatch') {
      if (!isMicro) {
        const head = document.createElement('div'); head.className = 'mod-head';
        head.innerHTML = `<span class="mod-kicker is-banner">${escapeHtml(cfg.title || 'DISPATCH · 電信抄録')}</span><span class="mod-folio-tag">${cfg.postalMode ? 'POSTAL' : 'LIVE'}</span>`;
        leafEl.appendChild(head);
      }
      const wrap = document.createElement('div');
      wrap.className = 'disp-wrap';
      wrap.dataset.dispatchNodeId = node.id;
      renderDispatchContentInto(wrap, node, isMicro);
      leafEl.appendChild(wrap);
      return;
    }

    if (node.type === 'chronometer') {
      if (!isMicro) {
        const head = document.createElement('div'); head.className = 'mod-head';
        const chronoKicker = w < 145 ? 'CHR' : (w < 210 ? 'CHRONO' : 'CHRONOMETER');
        const chronoCompact = w < 145 ? 'xs' : (w < 210 ? 'sm' : 'lg');
        const chronoTagTxt = cfg.mode === 'stopwatch'
          ? (chronoCompact === 'lg' ? 'STOPWATCH' : 'SW')
          : (chronoCompact === 'lg' ? 'TIMER' : (chronoCompact === 'sm' ? 'TMR' : 'TM'));
        head.innerHTML = `<span class="mod-kicker is-banner">${chronoKicker}</span><span class="mod-folio-tag" data-chrono-tag="${node.id}" data-chrono-compact="${chronoCompact}">${chronoTagTxt}</span>`;
        leafEl.appendChild(head);
      }
      const wrap = document.createElement('div');
      wrap.className = 'chrono-wrap';
      wrap.dataset.chronoNodeId = node.id;
      const readout = document.createElement('div');
      readout.className = 'chrono-readout';
      readout.dataset.chronoReadout = node.id;
      readout.textContent = formatChronoDisplay(cfg);
      readout.addEventListener('click', (e) => {
        if (state.isEditMode) return;
        e.stopPropagation();
        toggleChronoRun(cfg);
        saveState();
        updateChronoNodesInPlace();
        playSfx('tap');
      });
      wrap.appendChild(readout);
      const bar = document.createElement('div');
      bar.className = 'chrono-bar';
      const fill = document.createElement('div');
      fill.className = 'chrono-fill';
      fill.dataset.chronoFill = node.id;
      fill.style.width = `${computeChronoProgressPct(cfg)}%`;
      bar.appendChild(fill);
      wrap.appendChild(bar);
      if (!isMicro) {
        const btns = document.createElement('div');
        btns.className = 'chrono-btns' + (w < 190 ? ' is-narrow' : '');
        btns.addEventListener('pointerdown', (e) => e.stopPropagation());
        btns.addEventListener('click', (e) => e.stopPropagation());
        const btnSpecs = w < 150
          ? [
              { lbl: '15m', act: () => startChronoTimer(cfg, 15 * 60 * 1000) },
              { lbl: '25m', act: () => startChronoTimer(cfg, 25 * 60 * 1000) },
              { lbl: cfg.mode === 'stopwatch' && cfg.running ? 'STOP' : 'SW', act: () => toggleChronoStopwatch(cfg) }
            ]
          : [
              { lbl: '15m', act: () => startChronoTimer(cfg, 15 * 60 * 1000) },
              { lbl: '25m', act: () => startChronoTimer(cfg, 25 * 60 * 1000) },
              { lbl: '50m', act: () => startChronoTimer(cfg, 50 * 60 * 1000) },
              { lbl: cfg.mode === 'stopwatch' && cfg.running ? 'STOP' : 'SW', act: () => toggleChronoStopwatch(cfg) }
            ];
        btnSpecs.forEach(spec => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'chrono-btn';
          b.textContent = spec.lbl;
          b.addEventListener('click', (ev) => {
            ev.stopPropagation();
            spec.act();
            saveState();
            updateChronoNodesInPlace();
            playSfx('snap');
          });
          btns.appendChild(b);
        });
        wrap.appendChild(btns);
      }
      leafEl.appendChild(wrap);
      return;
    }

    if (node.type === 'gauge') {
      if (!isMicro) {
        const head = document.createElement('div'); head.className = 'mod-head';
        head.innerHTML = `<span class="mod-kicker is-banner">${w < 175 ? 'GAUGE' : 'GAUGE · 検針盤'}</span><span class="mod-folio-tag">${w < 175 ? 'SYS' : 'TELEMETRY'}</span>`;
        leafEl.appendChild(head);
      }
      const wrap = document.createElement('div');
      wrap.className = 'gauge-wrap';
      wrap.dataset.gaugeNodeId = node.id;
      renderGaugeContentInto(wrap);
      leafEl.appendChild(wrap);
      return;
    }

    if (node.type === 'tally') {
      if (!Array.isArray(cfg.habits) || !cfg.habits.length) {
        cfg.habits = [
          { id: nextId(), name: '読書', log: {} },
          { id: nextId(), name: '散歩', log: {} },
          { id: nextId(), name: '単語', log: {} },
          { id: nextId(), name: '水分', log: {} }
        ];
      }
      if (!isMicro) {
        const head = document.createElement('div'); head.className = 'mod-head';
        head.innerHTML = `<span class="mod-kicker is-banner">${escapeHtml(cfg.title || 'TALLY · 日課')}</span><span class="mod-folio-tag">7D RHYTHM</span>`;
        leafEl.appendChild(head);
      }
      const list = document.createElement('div');
      list.className = 'tally-list';
      const todayKey = getTodayDateKey();
      const last7 = getLastNDaysKeys(7);
      const renderTallyRows = () => {
        list.innerHTML = '';
        cfg.habits.forEach(h => {
          if (!h.log || typeof h.log !== 'object') h.log = {};
          const cnt = Number(h.log[todayKey]) || 0;
          const row = document.createElement('div');
          row.className = 'tally-row';
          const dotsHtml = last7.map(k => `<span class="tally-dot${(Number(h.log[k]) || 0) > 0 ? ' is-on' : ''}"></span>`).join('');
          row.innerHTML = `<span class="tally-name">${escapeHtml(h.name || '日課')}</span><span class="tally-marks">${escapeHtml(formatTallyMarks(cnt))}</span><span class="tally-dots">${dotsHtml}</span>`;
          row.addEventListener('click', (e) => {
            if (state.isEditMode) return;
            e.stopPropagation();
            h.log[todayKey] = (Number(h.log[todayKey]) || 0) + 1;
            saveState();
            renderTallyRows();
            playSfx('tap');
          });
          list.appendChild(row);
        });
      };
      renderTallyRows();
      leafEl.appendChild(list);
      return;
    }

    if (node.type === 'epigraph') {
      const entries = parseEpigraphEntries(cfg.entries);
      if (!isMicro) {
        const head = document.createElement('div'); head.className = 'mod-head';
        head.innerHTML = `<span class="mod-kicker is-banner">${escapeHtml(cfg.title || 'EPIGRAPH · 寸言')}</span><span class="mod-folio-tag">${entries.length} LINES</span>`;
        leafEl.appendChild(head);
      }
      const wrap = document.createElement('div');
      wrap.className = 'epi-wrap';
      const dayIdx = Math.floor(Date.now() / 86400000);
      const curIdx = (dayIdx + (Number(cfg.offset) || 0)) % Math.max(1, entries.length);
      const item = entries[curIdx] || { text: 'タップまたは編集から好きな一節・英単語を登録できます。', src: 'MERIDIAN' };
      wrap.innerHTML = `<div class="epi-quote">${escapeHtml(item.text)}</div>${item.src ? `<div class="epi-src">— ${escapeHtml(item.src)}</div>` : ''}`;
      wrap.addEventListener('click', (e) => {
        if (state.isEditMode) return;
        e.stopPropagation();
        cfg.offset = ((Number(cfg.offset) || 0) + 1) % Math.max(1, entries.length);
        saveState();
        const nextIdx = (dayIdx + cfg.offset) % Math.max(1, entries.length);
        const nxt = entries[nextIdx] || item;
        wrap.innerHTML = `<div class="epi-quote">${escapeHtml(nxt.text)}</div>${nxt.src ? `<div class="epi-src">— ${escapeHtml(nxt.src)}</div>` : ''}`;
        playSfx('tap');
      });
      leafEl.appendChild(wrap);
      return;
    }

    if (node.type === 'agent') {
      if (typeof renderAgentPlate === 'function') renderAgentPlate(leafEl, node, isMicro, w);
      return;
    }

    if (node.type === 'timetable') {
      if (!isMicro) {
        const head = document.createElement('div'); head.className = 'mod-head';
        head.innerHTML = `<span class="mod-kicker is-banner">TIMETABLE · 時刻表</span><span class="mod-folio-tag">${HAS_ANDROID_BRIDGE && androidUpcomingEvents.granted ? 'SYNC' : 'PLAN'}</span>`;
        leafEl.appendChild(head);
      }
      const list = document.createElement('div');
      list.className = 'tt-list';
      const nowMs = Date.now();
      const manualEvs = parseManualTimetable(cfg.manualItems);
      const syncEvs = (HAS_ANDROID_BRIDGE && androidUpcomingEvents.granted && Array.isArray(androidUpcomingEvents.events))
        ? androidUpcomingEvents.events
        : [];
      const evs = [...manualEvs, ...syncEvs].slice(0, 6);
      if (!evs.length) {
        list.innerHTML = `<div class="disp-empty">直近の予定はありません</div>`;
      } else {
        evs.forEach((ev, i) => {
          const row = document.createElement('div');
          const isNow = ev.startMs && ev.endMs ? (nowMs >= ev.startMs && nowMs <= ev.endMs) : (i === 0);
          row.className = 'tt-row' + (isNow ? ' is-now' : '');
          let timeStr = ev.timeLabel || '';
          if (!timeStr && ev.startMs) {
            const dt = new Date(ev.startMs);
            timeStr = ev.allDay
              ? `${dt.getMonth() + 1}/${dt.getDate()}`
              : `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
          }
          row.innerHTML = `<span class="tt-time">${escapeHtml(timeStr || '--:--')}</span><span class="tt-rail"></span><span class="tt-title">${escapeHtml(ev.title || '予定')}</span>`;
          list.appendChild(row);
        });
      }
      leafEl.appendChild(list);
      return;
    }

    if (node.type === 'phonograph') {
      const m = (HAS_ANDROID_BRIDGE && androidMediaState.active) ? androidMediaState : (cfg.demoTrack && cfg.demoTrack.active ? cfg.demoTrack : null);
      leafEl.dataset.phonoMode = (HAS_ANDROID_BRIDGE && androidMediaState.active) ? 'live' : (m ? 'demo' : 'idle');
      if (!isMicro) {
        const head = document.createElement('div'); head.className = 'mod-head';
        const phK = w < 165 ? 'PHONO' : 'PHONOGRAPH';
        const phT = (m && m.isPlaying) ? (w < 165 ? 'PLAY' : 'PLAYING') : (w < 165 ? 'IDLE' : 'STANDBY');
        head.innerHTML = `<span class="mod-kicker is-banner">${phK}</span><span class="mod-folio-tag">${phT}</span>`;
        leafEl.appendChild(head);
      }
      const wrap = document.createElement('div'); wrap.className = 'phono-wrap';
      if (!m) {
        const idle = document.createElement('div'); idle.className = 'phono-idle';
        idle.innerHTML = `<svg width="${isMicro ? 20 : 30}" height="${isMicro ? 20 : 30}" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="16" cy="16" r="12"/><circle cx="16" cy="16" r="7" stroke-dasharray="2 2"/><circle cx="16" cy="16" r="2.5" fill="currentColor"/><line x1="25" y1="6" x2="18.5" y2="14.5"/></svg><div class="phono-idle-lbl">${isMicro ? 'IDLE' : 'SILENT TURNTABLE'}</div>`;
        wrap.appendChild(idle);
        leafEl.appendChild(wrap);
        return;
      }
      const main = document.createElement('div'); main.className = 'phono-main';
      if (!isMicro && w >= 125) {
        const artBox = document.createElement('div');
        artBox.className = 'phono-art-box ' + (m.artDataUrl ? 'has-art' : 'is-art-loading');
        const phDisc = document.createElement('div');
        phDisc.className = 'phono-disc-placeholder';
        phDisc.innerHTML = PHONO_DISC_PLACEHOLDER_SVG;
        artBox.appendChild(phDisc);
        const cv = document.createElement('canvas');
        artBox.appendChild(cv);
        cv.dataset.artKey = m.artDataUrl ? `${m.artDataUrl.length}:${m.artDataUrl.slice(-24)}` : 'none';
        if (m.artDataUrl) {
          drawHalftoneImageToCanvas(cv, m.artDataUrl, 56);
        }
        main.appendChild(artBox);
      }
      const meta = document.createElement('div'); meta.className = 'phono-meta';
      const ttl = document.createElement('div'); ttl.className = 'phono-title'; ttl.textContent = m.title || 'UNTITLED';
      const art = document.createElement('div'); art.className = 'phono-artist'; art.textContent = m.artist || '';
      meta.appendChild(ttl); meta.appendChild(art);
      if (m.durationMs > 0) {
        const curPos = getCurrentMediaPositionMs(m);
        const pct = Math.max(0, Math.min(100, (curPos / m.durationMs) * 100));
        const sw = document.createElement('div'); sw.className = 'phono-seek-wrap';
        sw.innerHTML = `<span class="phono-time is-cur">${fmtMediaTime(curPos)}</span><div class="phono-prog"><div class="phono-prog-track"><div class="phono-prog-fill" style="width:${pct.toFixed(2)}%"></div><div class="phono-prog-thumb" style="left:${pct.toFixed(2)}%"></div></div></div><span class="phono-time is-dur">${fmtMediaTime(m.durationMs)}</span>`;
        bindPhonographSeekbar(sw, () => (HAS_ANDROID_BRIDGE && androidMediaState.active ? androidMediaState : cfg.demoTrack), (targetMs) => {
          if (HAS_ANDROID_BRIDGE && window.AndroidBridge.mediaSeekTo) {
            window.AndroidBridge.mediaSeekTo(targetMs);
            androidMediaState.positionMs = targetMs;
            androidMediaState._syncedAt = Date.now();
            setTimeout(() => { syncAndroidMediaAndCalendar(); refreshPhonographWidgetsInPlace(); }, 250);
          } else if (cfg.demoTrack) {
            cfg.demoTrack.positionMs = targetMs;
          }
          playSfx('tap');
        });
        meta.appendChild(sw);
      }
      main.appendChild(meta);
      wrap.appendChild(main);
      if (!isMicro) {
        const ctrls = document.createElement('div'); ctrls.className = 'phono-ctrl-row';
        ctrls.addEventListener('pointerdown', (e) => e.stopPropagation());
        ctrls.addEventListener('click', (e) => e.stopPropagation());
        const mkBtn = (svgHtml, cls, fn) => {
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'phono-btn' + (cls ? ' ' + cls : ''); b.innerHTML = svgHtml;
          b.addEventListener('click', (ev) => { ev.stopPropagation(); fn(); playSfx('tap'); });
          return b;
        };
        const scheduleMediaSync = () => {
          setTimeout(pollAndroidMediaFast, 260);
          setTimeout(pollAndroidMediaFast, 750);
          setTimeout(pollAndroidMediaFast, 1400);
        };
        ctrls.appendChild(mkBtn(PHONO_PREV_SVG, '', () => {
          if (HAS_ANDROID_BRIDGE && window.AndroidBridge.mediaPrev) { window.AndroidBridge.mediaPrev(); scheduleMediaSync(); }
          else if (cfg.demoTrack) { cfg.demoTrack.positionMs = 0; renderBoard(false); }
        }));
        ctrls.appendChild(mkBtn(m.isPlaying ? PHONO_PAUSE_SVG : PHONO_PLAY_SVG, 'is-play', () => {
          if (HAS_ANDROID_BRIDGE && window.AndroidBridge.mediaPlayPause) {
            window.AndroidBridge.mediaPlayPause();
            if (androidMediaState.active) {
              androidMediaState.positionMs = getCurrentMediaPositionMs(androidMediaState);
              androidMediaState.isPlaying = !androidMediaState.isPlaying;
              androidMediaState._syncedAt = Date.now();
              _phonoPlayLockUntil = Date.now() + 380;
              refreshPhonographWidgetsInPlace();
            }
            scheduleMediaSync();
          } else if (cfg.demoTrack) { cfg.demoTrack.isPlaying = !cfg.demoTrack.isPlaying; renderBoard(false); }
        }));
        ctrls.appendChild(mkBtn(PHONO_NEXT_SVG, '', () => {
          if (HAS_ANDROID_BRIDGE && window.AndroidBridge.mediaNext) { window.AndroidBridge.mediaNext(); scheduleMediaSync(); }
          else if (cfg.demoTrack) { cfg.demoTrack.positionMs = Math.min(cfg.demoTrack.durationMs, (cfg.demoTrack.positionMs || 0) + 30000); renderBoard(false); }
        }));
        wrap.appendChild(ctrls);
      }
      leafEl.appendChild(wrap);
      return;
    }

    if (node.type === 'almanac') {
      if (!isMicro) {
        const head = document.createElement('div'); head.className = 'mod-head';
        head.innerHTML = `<span class="mod-kicker is-banner">${w < 160 ? 'ALM.' : 'ALMANAC'}</span><span class="mod-folio-tag">${new Date().toLocaleDateString('ja-JP', w < 160 ? { month: 'numeric', day: 'numeric' } : { month: 'numeric', day: 'numeric', weekday: 'short' })}</span>`;
        leafEl.appendChild(head);
      }
      const astro = computeAlmanacAstro(new Date());
      const wrap = document.createElement('div'); wrap.className = 'almanac-wrap';
      const astroRow = document.createElement('div'); astroRow.className = 'almanac-astro';
      astroRow.innerHTML = `${buildMoonSvg(astro.phase)}<div class="almanac-astro-txt"><strong>${escapeHtml(astro.moonLabel)}</strong> (月齢 ${astro.age.toFixed(1)})<br>日出 ${astro.sunrise} · 日没 ${astro.sunset}</div>`;
      wrap.appendChild(astroRow);
      const nextBox = document.createElement('div'); nextBox.className = 'almanac-next';
      if (HAS_ANDROID_BRIDGE && !androidNextEvent.granted && !cfg.manualEvent) {
        const pBtn = document.createElement('button');
        pBtn.type = 'button'; pBtn.className = 'almanac-perm-btn'; pBtn.textContent = 'カレンダー連携を許可';
        pBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
        pBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (window.AndroidBridge && window.AndroidBridge.requestCalendarPermission) {
            window.AndroidBridge.requestCalendarPermission();
          }
        });
        nextBox.appendChild(pBtn);
      } else {
        const evTitle = (HAS_ANDROID_BRIDGE && androidNextEvent.granted && androidNextEvent.title)
          ? androidNextEvent.title
          : (cfg.manualEvent || '直近の予定なし');
        let evTime = 'NEXT EVENT';
        if (HAS_ANDROID_BRIDGE && androidNextEvent.granted && androidNextEvent.startMs) {
          const dt = new Date(androidNextEvent.startMs);
          evTime = androidNextEvent.allDay
            ? `${dt.getMonth() + 1}/${dt.getDate()} 終日`
            : `${dt.getMonth() + 1}/${dt.getDate()} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        } else if (cfg.manualTime) {
          evTime = cfg.manualTime;
        }
        nextBox.innerHTML = `<div class="almanac-next-time">${ALMANAC_CAL_SVG}<span>${escapeHtml(evTime)}</span></div><div class="almanac-next-title">${escapeHtml(evTitle)}</div>`;
      }
      wrap.appendChild(nextBox);
      leafEl.appendChild(wrap);
      return;
    }

    if (node.type === 'portal') {
      leafEl.style.background = 'var(--core-bg)';
      leafEl.style.color = 'var(--core-ink)';
      const wrap = document.createElement('div');
      wrap.style.cssText = 'flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center;border:1px solid var(--accent-gold);padding:4px;';
      wrap.appendChild(createCoreEmblemSvg(isMicro ? 22 : (isCompact ? 28 : 36)));
      const t = document.createElement('div');
      t.style.cssText = 'font-family:var(--font-wood);font-weight:700;font-size:11.5px;letter-spacing:0.05em;color:var(--core-ink);';
      t.textContent = cfg.title || 'SUB-FOLIO';
      const sub = document.createElement('div');
      sub.style.cssText = 'font-family:var(--font-cond);font-size:8.5px;letter-spacing:0.12em;color:var(--accent-gold);text-transform:uppercase;';
      sub.textContent = cfg.subtitle || 'NESTED FOLIO ↗';
      wrap.appendChild(t);
      if (!isMicro) wrap.appendChild(sub);
      leafEl.appendChild(wrap);
      return;
    }

    if (node.type === 'photo') {
      if (!isMicro) {
        const head = document.createElement('div'); head.className = 'mod-head';
        head.innerHTML = `<span class="mod-kicker is-banner">${w < 148 ? 'PLATE' : 'PHOTOGRAVURE'}</span><span class="mod-folio-tag">${escapeHtml(w < 130 ? '' : (cfg.filter || 'HALFTONE'))}</span>`;
        leafEl.appendChild(head);
      }
      const wrap = document.createElement('div'); wrap.className = 'photo-wrap';
      const fltCls = `flt-${cfg.filter || 'newsprint'}`;
      const fallbackUrl = makeSpecimenDataUrl(cfg.seed || 0);
      const pImg = document.createElement('img');
      pImg.className = `photo-img ${fltCls}`;
      pImg.decoding = 'async';
      pImg.alt = cfg.caption || 'Plate';
      if (!cfg.src) pImg.src = fallbackUrl;
      pImg.addEventListener('error', () => {
        if (pImg.dataset.retriedVault === '1') {
          if (pImg.src !== fallbackUrl) pImg.src = fallbackUrl;
          return;
        }
        pImg.dataset.retriedVault = '1';
        if (cfg.src && cfg.src.startsWith('idb://') && typeof PhotoVault.invalidate === 'function') {
          PhotoVault.invalidate(cfg.src);
          PhotoVault.resolveMedia(cfg.src, fallbackUrl, (m2) => {
            pImg.src = (m2 && m2.url) ? m2.url : fallbackUrl;
          });
        } else if (cfg.src && cfg.src.startsWith('https://appassets.androidplatform.net/photos/')) {
          pImg.src = cfg.src + (cfg.src.includes('?') ? '&r=1' : '?r=1');
        } else {
          pImg.src = fallbackUrl;
        }
      });
      applyPhotoCropStyle(pImg, cfg.crop);
      wrap.appendChild(pImg);

      if (cfg.src) {
        PhotoVault.resolveMedia(cfg.src, fallbackUrl, (meta) => {
          if (!meta || !meta.url) return;
          if (meta.isVideo) {
            const vid = document.createElement('video');
            vid.className = `photo-video ${fltCls}`;
            vid.src = meta.url;
            vid.autoplay = true;
            vid.loop = true;
            vid.muted = true;
            vid.playsInline = true;
            vid.setAttribute('muted', '');
            vid.setAttribute('playsinline', '');
            vid.preload = 'auto';
            applyPhotoCropStyle(vid, cfg.crop);
            wrap.classList.add('is-animated-plate');
            wrap.innerHTML = '';
            wrap.appendChild(vid);
            if (!shouldPauseBoardMedia()) vid.play().catch(() => {});
          } else {
            pImg.src = meta.url;
            if (meta.isGif) {
              pImg.dataset.animated = '1';
              pImg.dataset.animSrc = meta.url;
              pImg.dataset.vaultRef = cfg.src;
              wrap.classList.add('is-animated-plate');
            }
          }
        });
      }
      leafEl.appendChild(wrap);
      if (!isMicro && !isCompact) {
        const cap = document.createElement('div'); cap.className = 'photo-caption-bar';
        cap.innerHTML = `<span>☞ ${escapeHtml(cfg.caption || 'SPECIMEN')}</span><span>OPEN ↗</span>`;
        leafEl.appendChild(cap);
      }
      return;
    }

    if (isMicro) { leafEl.innerHTML = `<div style="font-weight:700;font-size:11px">${escapeHtml((cfg.headline || cfg.headlineJp || '記事').slice(0, 7))}</div>`; return; }
    const head = document.createElement('div'); head.className = 'mod-head';
    const rssItems = Array.isArray(cfg.rssItems) && cfg.rssItems.length > 1 ? cfg.rssItems : null;
      const rssIdx = rssItems ? Math.max(0, Math.min(rssItems.length - 1, cfg.rssIdx || 0)) : 0;
      const curRssItem = rssItems ? rssItems[rssIdx] : null;
      const curAge = (typeof formatRssAge === 'function') ? formatRssAge((curRssItem && curRssItem.pubDateMs) || cfg.pubDateMs || 0) : '';
      const curArtLink = (curRssItem && curRssItem.link) || cfg.link || '';
      const hasFullCached = Boolean(curArtLink && typeof ArticleVault !== 'undefined' && ArticleVault.has(curArtLink));
      const fullBadgeHtml = hasFullCached ? `<span class="art-full-badge" title="全文キャッシュ済">FULL</span>` : '';
      const refreshBtnHtml = cfg.rssUrl ? `<button class="rss-refresh-btn" type="button" title="最新記事へ更新">↻</button>` : '';
      if (rssItems) {
        head.innerHTML = `<span class="mod-kicker is-banner">${escapeHtml(cfg.kicker || 'DISPATCH')}${fullBadgeHtml}</span><span class="rss-pager">${curAge ? `<span class="art-age-tag">${escapeHtml(curAge)}</span>` : ''}<button class="rss-pg-btn" data-d="-1" type="button">‹</button><span>${rssIdx + 1}/${rssItems.length}</span><button class="rss-pg-btn" data-d="1" type="button">›</button>${refreshBtnHtml}</span>`;
        head.querySelectorAll('.rss-pg-btn').forEach(b => {
          b.addEventListener('pointerdown', (e) => e.stopPropagation());
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            const nextI = (rssIdx + Number(b.dataset.d) + rssItems.length) % rssItems.length;
            cfg.rssIdx = nextI;
            cfg.headline = rssItems[nextI].title;
            cfg.body = rssItems[nextI].desc || '';
            cfg.link = rssItems[nextI].link || '';
            cfg.imageUrl = rssItems[nextI].imageUrl || '';
            cfg.siteIconUrl = rssItems[nextI].siteIconUrl || cfg.siteIconUrl || '';
            cfg.pubDateMs = rssItems[nextI].pubDateMs || 0;
            scheduleSaveState(150); renderBoard(false, { currentOnly: true });
            if (typeof scheduleArticlePrefetch === 'function') scheduleArticlePrefetch(rssItems, nextI);
            playSfx('tap');
          });
        });
      } else {
        head.innerHTML = `<span class="mod-kicker is-banner">${escapeHtml(cfg.kicker || 'DISPATCH')}${fullBadgeHtml}</span><span class="rss-pager">${curAge ? `<span class="art-age-tag">${escapeHtml(curAge)}</span>` : `<span class="mod-folio-tag">P.${state.depth + 1}</span>`}${refreshBtnHtml}</span>`;
      }
      const refBtn = head.querySelector('.rss-refresh-btn');
      if (refBtn) {
        refBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
        refBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          refBtn.classList.add('is-spin');
          if (typeof syncRssFeed === 'function') await syncRssFeed(false, node);
          refBtn.classList.remove('is-spin');
        });
      }
      const clipBtn = document.createElement('button');
      clipBtn.type = 'button';
      clipBtn.className = 'mod-head-mini-btn';
      clipBtn.textContent = '切抜';
      clipBtn.title = 'この記事を切り抜き帳に保存';
      clipBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (state.isEditMode) return;
        clipArticleToScrapbook(cfg.headline || '記事', cfg.body || '', cfg.link || cfg.feedUrl || '');
      });
      head.appendChild(clipBtn);
    leafEl.appendChild(head);
    const isLatin = (typeof isLatinDominantText === 'function') && isLatinDominantText(`${cfg.headline || ''} ${cfg.body || ''}`);
    const artWrap = document.createElement('div'); artWrap.className = 'art-wrap';
    if (w >= 230 && h >= 145) { const rail = document.createElement('div'); rail.className = 'art-side-rail'; rail.textContent = cfg.sideTag || 'EXCLUSIVE'; artWrap.appendChild(rail); }
    const main = document.createElement('div'); main.className = 'art-main' + (isLatin ? ' is-latin' : '');
    const hEn = document.createElement('h3'); hEn.className = 'art-headline'; hEn.textContent = cfg.headline || 'SILENT PRESS';
    if (isLatin) hEn.setAttribute('lang', 'en');
    main.appendChild(hEn);
    if (!isCompact) {
      const deckFlow = document.createElement('div');
      deckFlow.className = 'art-flow-body' + (isLatin ? ' is-latin-flow' : '');
      const curImg = (curRssItem && curRssItem.imageUrl) || cfg.imageUrl || '';
      const hasValidThumb = Boolean(curImg) && !isLowValueArticleThumb(curImg);
      const showThumb = (w >= 210 && h >= 145) && hasValidThumb;
      if (showThumb) {
        const thumbW = Math.max(68, Math.min(104, Math.floor(w * 0.30)));
        const thumbH = Math.max(58, Math.min(88, Math.floor(h * 0.38)));
        const wbox = document.createElement('div');
        wbox.className = 'art-woodcut-box is-floated';
        wbox.style.width = `${thumbW}px`;
        wbox.style.height = `${thumbH}px`;
        const promoteToDropCapTextOnly = () => {
          if (wbox.parentElement) wbox.remove();
          deckFlow.classList.add('is-text-only-editorial');
        };
        const im = document.createElement('img');
        im.className = 'art-thumb-img';
        im.src = curImg;
        im.alt = '';
        im.loading = 'lazy';
        im.referrerPolicy = 'no-referrer';
        im.onload = () => {
          if (im.naturalWidth > 0 && (im.naturalWidth < 120 || im.naturalHeight < 90)) {
            promoteToDropCapTextOnly();
          }
        };
        im.onerror = promoteToDropCapTextOnly;
        wbox.appendChild(im);
        deckFlow.appendChild(wbox);
      } else {
        deckFlow.classList.add('is-text-only-editorial');
        if (!curImg && typeof enrichArticleOgpImage === 'function' && ((curRssItem && curRssItem.link) || cfg.link)) {
          setTimeout(() => enrichArticleOgpImage(node), 400);
        }
      }
      const cols = document.createElement('div');
      const useTwoCol = !showThumb && w >= 380;
      const useDropcap = h >= 120;
      cols.className = 'art-columns' + (useTwoCol ? ' is-two-col' : '');
      if (isLatin) cols.setAttribute('lang', 'en');
      const rawBody = String(cfg.body || '').trim();
      const textSpan = document.createElement('span');
      textSpan.className = 'art-body-text';
      if (useDropcap && rawBody.length >= 2) {
        const firstCh = Array.from(rawBody)[0];
        const restStr = Array.from(rawBody).slice(1).join('');
        const dc = document.createElement('span');
        dc.className = 'art-dropcap-box';
        dc.textContent = firstCh;
        cols.appendChild(dc);
        textSpan.textContent = restStr;
        cols.appendChild(textSpan);
      } else {
        textSpan.textContent = rawBody;
        cols.appendChild(textSpan);
      }
      deckFlow.appendChild(cols);
      main.appendChild(deckFlow);
      // Also enrich short RSS snippets from article HTML in background
      if (typeof enrichArticleOgpImage === 'function' && ((curRssItem && curRssItem.link) || cfg.link)) {
        if (rawBody.length < 420 || /…$|\.\.\.$|\[…\]$/.test(rawBody)) {
          setTimeout(() => enrichArticleOgpImage(node), 320);
        }
      }
      // Fit text cleanly to box height without half-cut lines or translucent fade
      requestAnimationFrame(() => {
        if (!deckFlow.isConnected) return;
        const availH = deckFlow.clientHeight;
        if (!availH || availH < 24) return;
        if (deckFlow.scrollHeight > availH + 1) {
          cols.style.fontSize = isLatin ? '10.8px' : '10.6px';
          cols.style.lineHeight = isLatin ? '1.44' : '1.48';
        }
        if (deckFlow.scrollHeight > availH + 1 && textSpan.textContent && textSpan.textContent.length > 16) {
          const full = textSpan.textContent;
          let lo = 12, hi = full.length, best = 12;
          while (lo <= hi) {
            const mid = (lo + hi) >> 1;
            let cand = full.slice(0, mid).trimEnd();
            if (isLatin && mid < full.length) {
              const sp = cand.lastIndexOf(' ');
              if (sp > Math.max(10, mid - 18)) cand = cand.slice(0, sp);
            }
            textSpan.textContent = cand + '…';
            if (deckFlow.scrollHeight <= availH + 1) {
              best = mid;
              lo = mid + 1;
            } else {
              hi = mid - 1;
            }
          }
          let finalStr = full.slice(0, best).trimEnd();
          if (isLatin && best < full.length) {
            const sp = finalStr.lastIndexOf(' ');
            if (sp > Math.max(10, best - 18)) finalStr = finalStr.slice(0, sp);
          }
          textSpan.textContent = finalStr + (best < full.length ? '…' : '');
        }
      });
    }
    artWrap.appendChild(main);
    leafEl.appendChild(artWrap);
  }

  function computeAlmanacAstro(dateObj) {
    const d = dateObj || new Date();
    // Moon age (synodic month = 29.53058867 days, known new moon: 2000-01-06 18:14 UTC)
    const synodic = 29.53058867;
    const knownNew = Date.UTC(2000, 0, 6, 18, 14, 0);
    const diffDays = (d.getTime() - knownNew) / 86400000;
    const age = ((diffDays % synodic) + synodic) % synodic;
    const phase = age / synodic;
    const labels = ['新月', '三日月', '上弦の月', '十三夜', '満月', '居待月', '下弦の月', '有明の月'];
    const moonLabel = labels[Math.round(phase * 8) % 8];

    // Solar sunrise / sunset (NOAA approximation using user's lat/lon or Toyama)
    const lat = (state.liveWeather && typeof state.liveWeather.lat === 'number') ? state.liveWeather.lat : 36.6959;
    const lon = (state.liveWeather && typeof state.liveWeather.lon === 'number') ? state.liveWeather.lon : 137.2137;
    const startOfYear = new Date(d.getFullYear(), 0, 0);
    const doy = Math.floor((d - startOfYear) / 86400000);
    const rad = Math.PI / 180;
    const decl = 23.44 * Math.sin(rad * (360 / 365) * (doy - 81));
    const cosH = (Math.cos(90.833 * rad) - Math.sin(lat * rad) * Math.sin(decl * rad)) / (Math.cos(lat * rad) * Math.cos(decl * rad));
    const clampCos = Math.max(-1, Math.min(1, cosH));
    const Hdeg = Math.acos(clampCos) / rad;
    const B = rad * (360 / 365) * (doy - 81);
    const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
    const tzHours = -d.getTimezoneOffset() / 60;
    const solarNoonMin = 720 - 4 * lon - eot + tzHours * 60;
    const riseMin = Math.round(solarNoonMin - Hdeg * 4);
    const setMin = Math.round(solarNoonMin + Hdeg * 4);
    const fmtM = (m) => {
      const mm = ((m % 1440) + 1440) % 1440;
      return `${String(Math.floor(mm / 60)).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`;
    };
    return { age, phase, moonLabel, sunrise: fmtM(riseMin), sunset: fmtM(setMin) };
  }

  function buildMoonSvg(phase) {
    const p = ((phase % 1) + 1) % 1;
    const r = 9, cx = 11, cy = 11;
    // Crisp 1-bit moon phase glyph
    const sweepRight = p <= 0.5 ? 1 : 0;
    const rx = Math.abs(Math.cos(p * Math.PI * 2)) * r;
    const sweepInner = (p < 0.25 || (p >= 0.5 && p < 0.75)) ? 0 : 1;
    const litPath = (p < 0.03 || p > 0.97)
      ? ''
      : (Math.abs(p - 0.5) < 0.03)
        ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="currentColor" stroke-width="1.4"/>`
        : `<path d="M ${cx} ${cy - r} A ${r} ${r} 0 0 ${sweepRight} ${cx} ${cy + r} A ${rx.toFixed(1)} ${r} 0 0 ${sweepInner} ${cx} ${cy - r} Z" fill="currentColor" opacity="0.88"/>`;
    return `<svg class="almanac-moon-svg" viewBox="0 0 22 22"><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="currentColor" stroke-width="1.3"/>${litPath}</svg>`;
  }

  let _bootReadyAt = 0;
  let _activeLeafPressTimer = null;
  function clearActiveLeafPress() {
    if (_activeLeafPressTimer) {
      clearTimeout(_activeLeafPressTimer);
      _activeLeafPressTimer = null;
    }
  }
  window.addEventListener('pointerup', clearActiveLeafPress, { passive: true, capture: true });
  window.addEventListener('pointercancel', clearActiveLeafPress, { passive: true, capture: true });
  window.addEventListener('blur', clearActiveLeafPress);
  document.addEventListener('visibilitychange', clearActiveLeafPress);

  function renderBspNode(node, container, w, h) {
    if (!node.dir) {
      const leaf = document.createElement('div');
      leaf.className = 'mod-leaf' + (state.selectedLeafId === node.id ? ' is-selected' : '');
      leaf.dataset.leafId = node.id;
      renderLeafContent(leaf, node, w, h);

      let lpX = 0, lpY = 0;
      leaf.addEventListener('pointerdown', (ev) => {
        if (state.isEditMode || state.isAnimating || state.editLongPressOnly || document.documentElement.classList.contains('is-booting')) return;
        if (!_bootReadyAt || (Date.now() - _bootReadyAt) < 1000) return;
        if (ev.button && ev.button !== 0) return;
        if (ev.target && ev.target.closest && ev.target.closest('.sq-tile, button, input, textarea, select, a, .agent-report-row, .phono-seek-wrap, .memo-inp')) return;
        clearActiveLeafPress();
        lpX = ev.clientX || 0;
        lpY = ev.clientY || 0;
        _activeLeafPressTimer = setTimeout(() => {
          _activeLeafPressTimer = null;
          if (!leaf.isConnected || state.isEditMode || state.isAnimating || document.hidden || document.documentElement.classList.contains('is-booting')) return;
          setEditMode(true, node.id);
          playSfx('snap');
          showToast('組版モードON');
        }, 480);
      });
      leaf.addEventListener('pointerup', clearActiveLeafPress);
      leaf.addEventListener('pointercancel', clearActiveLeafPress);
      leaf.addEventListener('pointerleave', clearActiveLeafPress);
      leaf.addEventListener('pointermove', (ev) => {
        if (!_activeLeafPressTimer) return;
        if (Math.hypot((ev.clientX || 0) - lpX, (ev.clientY || 0) - lpY) > 8) clearActiveLeafPress();
      });
      leaf.addEventListener('click', (e) => {
        e.stopPropagation();
        if (state.isEditMode) { state.selectedCore = false; state.selectedLeafId = node.id; updateSelectionUi(); playSfx('tap'); return; }
        if (node.type === 'shelf') return;
        openLeafViewer(leaf, node);
      });
      container.appendChild(leaf);
      return;
    }

    const splitEl = document.createElement('div'); splitEl.className = `bsp-split dir-${node.dir}`;
    const isV = node.dir === 'v', r = Math.max(0.2, Math.min(0.8, node.ratio));
    const sA = isV ? w * r : h * r, sB = isV ? w * (1 - r) : h * (1 - r);
    const bA = document.createElement('div'); bA.className = 'bsp-branch'; bA.style.flex = `${r} 1 0%`;
    const rule = document.createElement('div'); rule.className = 'bsp-rule';
    const bB = document.createElement('div'); bB.className = 'bsp-branch'; bB.style.flex = `${1 - r} 1 0%`;

    rule.addEventListener('pointerdown', (e) => {
      if (!state.isEditMode) return;
      e.stopPropagation(); e.preventDefault(); rule.setPointerCapture(e.pointerId);
      const rect = splitEl.getBoundingClientRect(), total = isV ? rect.width : rect.height, origin = isV ? rect.left : rect.top;
      const startRatio = node.ratio;
      let lastSnap = null, pushed = false;
      const onMove = (ev) => {
        if (!pushed) { pushLayoutUndo(); pushed = true; }
        let nextR = Math.max(0.2, Math.min(0.8, ((isV ? ev.clientX : ev.clientY) - origin) / total));
        for (const sn of [0.333, 0.382, 0.5, 0.618, 0.667]) {
          if (Math.abs(nextR - sn) < 0.022) { nextR = sn; if (lastSnap !== sn) { lastSnap = sn; playSfx('snap'); } break; }
        }
        node.ratio = nextR; bA.style.flex = `${nextR} 1 0%`; bB.style.flex = `${1 - nextR} 1 0%`;
      };
      const onUp = () => {
        rule.removeEventListener('pointermove', onMove); rule.removeEventListener('pointerup', onUp); rule.removeEventListener('pointercancel', onUp);
        invalidateFolioCache(currentBoardKey());
        saveState(); renderBoard(false);
      };
      rule.addEventListener('pointermove', onMove); rule.addEventListener('pointerup', onUp); rule.addEventListener('pointercancel', onUp);
    });

    renderBspNode(node.a, bA, isV ? sA : w, isV ? h : sA);
    renderBspNode(node.b, bB, isV ? sB : w, isV ? h : sB);
    splitEl.appendChild(bA); splitEl.appendChild(rule); splitEl.appendChild(bB);
    container.appendChild(splitEl);
  }

  // v43: Zero-Rebuild Folio DOM Cache (instant 60fps page switches + live neighbor swipe)
  const folioDomCache = new Map();
  const FOLIO_CACHE_MAX = 5;
  let folioCacheRev = 1;
  let activeFolioEntry = null;
  let prewarmTimer = null;
  let deferredSaveTimer = null;

  function scheduleSaveState(delayMs = 240) {
    if (deferredSaveTimer) clearTimeout(deferredSaveTimer);
    deferredSaveTimer = setTimeout(() => {
      deferredSaveTimer = null;
      saveState();
    }, delayMs);
  }

  function invalidateFolioCache(specificKey = null) {
    if (prewarmTimer) { clearTimeout(prewarmTimer); prewarmTimer = null; }
    if (specificKey !== null) {
      folioDomCache.delete(String(specificKey));
    } else {
      folioDomCache.clear();
      folioCacheRev++;
    }
  }

  function shouldPauseBoardMedia() {
    if (document.hidden) return true;
    if (viewer && viewer.classList.contains('is-open')) return true;
    if (document.querySelector('.sheet-backdrop.is-open')) return true;
    return false;
  }

  function setContainerMediaPaused(container, paused) {
    if (!container) return;
    container.querySelectorAll('video.photo-video').forEach(v => {
      if (paused) { try { v.pause(); } catch (_) {} }
      else { v.play().catch(() => {}); }
    });
    container.querySelectorAll('img[data-animated="1"]').forEach(img => {
      const animSrc = img.dataset.animSrc;
      if (!animSrc) return;
      if (paused) {
        if (img.dataset.gifPaused === '1') return;
        const still = PhotoVault.getStillFrame(img.dataset.vaultRef || '', img);
        if (still) {
          img.dataset.gifPaused = '1';
          img.src = still;
        }
      } else if (img.dataset.gifPaused === '1') {
        img.dataset.gifPaused = '0';
        img.src = animSrc;
      }
    });
  }

  function syncBoardMediaPlayback() {
    setContainerMediaPaused(boardEl, shouldPauseBoardMedia());
  }

  document.addEventListener('visibilitychange', syncBoardMediaPlayback);

  function savePageScroll(pageEl) {
    if (!pageEl) return;
    pageEl.querySelectorAll('.shelf-scroll, .art-body, .agent-scroll-body').forEach(el => {
      el._savedScrollTop = el.scrollTop;
    });
    pageEl.querySelectorAll('video.photo-video').forEach(v => { try { v.pause(); } catch (_) {} });
  }

  function restorePageScroll(pageEl) {
    if (!pageEl) return;
    pageEl.querySelectorAll('.shelf-scroll, .art-body, .agent-scroll-body').forEach(el => {
      if (typeof el._savedScrollTop === 'number' && el._savedScrollTop > 0) {
        el.scrollTop = el._savedScrollTop;
      }
    });
  }

  function boardKeyFor(depth, stack) {
    return (stack && stack.length > 0) ? stack[stack.length - 1].id : String(depth);
  }

  function buildFolioEntry(targetDepth, targetStack, W, H, animateGC = false) {
    const prevDepth = state.depth;
    const prevStack = state.boardStack;
    const prevClocks = liveCanvases.clocks;
    const prevWeathers = liveCanvases.weathers;
    const clocks = [];
    const weathers = [];
    const pageEl = document.createElement('div');
    pageEl.className = 'folio-page';
    const key = boardKeyFor(targetDepth, targetStack);
    pageEl.dataset.boardKey = key;

    try {
      state.depth = targetDepth;
      state.boardStack = targetStack;
      liveCanvases.clocks = clocks;
      liveCanvases.weathers = weathers;

      const curCoreMode = getBoardCoreMode();
      const curCoreRatio = getBoardCoreRatio();
      const plates = computeGoldenPlates(W, H, getBoardDensity(), curCoreMode, curCoreRatio);
      if (plates.isSpread) {
        pageEl.classList.add('is-spread-page');
        pageEl.style.setProperty('--spread-fold-x', `${Math.round(plates.gutterX + plates.gutterW / 2)}px`);
      }
      plates.forEach((p, idx) => {
        const el = document.createElement('section');
        el.className = 'macro-plate' + (p.isCore ? ' is-core' : '') + (p.isCore && state.isEditMode && state.selectedCore ? ' is-selected' : '');
        el.style.left = `${p.x}px`; el.style.top = `${p.y}px`; el.style.width = `${p.w}px`; el.style.height = `${p.h}px`;
        if (animateGC) {
          el.classList.add('is-gc-enter');
          el.style.setProperty('--gc-delay', `${idx * 55}ms`);
          el.addEventListener('animationend', () => { el.classList.remove('is-gc-enter'); el.style.transform = 'none'; }, { once: true });
        }
        if (p.isCore) {
          const minS = Math.min(p.w, p.h);
          const isMicro = minS < 66, isCompact = !isMicro && (p.w < 115 || p.h < 105);
          if (isCompact) el.classList.add('core-compact');
          if (isMicro) el.classList.add('core-micro');

          const rule = document.createElement('div');
          rule.className = 'core-resize-rule ' + (p.coreSplitVert ? 'is-v' : 'is-h');
          rule.title = 'ドラッグして黒い核のサイズを変更';
          let cDrag = null;
          let cDragRaf = 0;
          rule.addEventListener('pointerdown', (ev) => {
            if (!state.isEditMode) return;
            ev.stopPropagation();
            rule.setPointerCapture(ev.pointerId);
            pushLayoutUndo();
            const curSz = p.coreSplitVert ? p.w : p.h;
            const span = Math.max(120, p.coreSpan || (p.coreSplitVert ? W : H));
            cDrag = { id: ev.pointerId, startPos: p.coreSplitVert ? ev.clientX : ev.clientY, startSz: curSz, span, vert: Boolean(p.coreSplitVert), pendingRatio: null };
          });
          rule.addEventListener('pointermove', (ev) => {
            if (!cDrag || cDrag.id !== ev.pointerId) return;
            ev.stopPropagation();
            const delta = (cDrag.vert ? ev.clientX : ev.clientY) - cDrag.startPos;
            const newSz = cDrag.startSz - delta;
            cDrag.pendingRatio = Math.max(0.08, Math.min(0.62, newSz / cDrag.span));
            if (!cDragRaf) {
              cDragRaf = requestAnimationFrame(() => {
                cDragRaf = 0;
                if (!cDrag || cDrag.pendingRatio === null) return;
                setBoardCoreRatio(cDrag.pendingRatio);
                renderBoard(false);
              });
            }
          });
          const endCoreDrag = (ev) => {
            if (!cDrag || cDrag.id !== ev.pointerId) return;
            if (cDragRaf) { cancelAnimationFrame(cDragRaf); cDragRaf = 0; }
            if (cDrag.pendingRatio !== null) setBoardCoreRatio(cDrag.pendingRatio);
            cDrag = null;
            invalidateFolioCache(currentBoardKey());
            saveState();
            renderBoard(false);
            playSfx('snap');
          };
          rule.addEventListener('pointerup', endCoreDrag);
          rule.addEventListener('pointercancel', endCoreDrag);
          el.appendChild(rule);

          const inner = document.createElement('div'); inner.className = 'core-inner';
          inner.appendChild(createCoreEmblemSvg(isMicro ? Math.min(24, minS - 14) : (isCompact ? 26 : 36)));
          const lbl = document.createElement('div'); lbl.className = 'core-folio-label'; lbl.textContent = `FOLIO ${String(targetDepth + 1).padStart(2, '0')}`;
          const sub = document.createElement('div'); sub.className = 'core-sub'; sub.textContent = 'ROLL · CASCADE';
          const editAct = document.createElement('div'); editAct.className = 'core-edit-actions';
          const btnMini = document.createElement('button'); btnMini.type = 'button'; btnMini.className = 'core-edit-btn';
          btnMini.textContent = (curCoreMode === 'mini' || curCoreRatio !== null) ? '標準に戻す' : '極小化';
          btnMini.addEventListener('click', (ev) => {
            ev.stopPropagation();
            pushLayoutUndo();
            if (curCoreMode === 'mini' || curCoreRatio !== null) {
              setBoardCoreMode('auto');
              setBoardCoreRatio(null);
              showToast('黒い核を標準サイズに戻しました', true);
            } else {
              setBoardCoreMode('mini');
              showToast('黒い核を極小化しました', true);
            }
            saveState(); playSfx('snap'); renderBoard(false);
          });
          const btnHide = document.createElement('button'); btnHide.type = 'button'; btnHide.className = 'core-edit-btn danger';
          btnHide.textContent = '✕ 隠す(全面)';
          btnHide.addEventListener('click', (ev) => {
            ev.stopPropagation();
            pushLayoutUndo();
            state.selectedCore = false;
            setBoardCoreMode('hidden');
            saveState(); playSfx('snap'); renderBoard(false);
            showToast('黒い核を非表示にしました（下部バー「◯ 核」で復元可）', true);
          });
          editAct.appendChild(btnMini); editAct.appendChild(btnHide);
          inner.appendChild(lbl); inner.appendChild(sub); inner.appendChild(editAct); el.appendChild(inner);
          el.addEventListener('click', (e) => {
            e.stopPropagation();
            if (state.isEditMode) {
              state.selectedCore = true;
              state.selectedLeafId = null;
              updateSelectionUi();
              playSfx('tap');
              showToast('黒い核を選択中：境界線をスライドしてサイズ変更できます');
              return;
            }
            diveToDepth(state.depth + 1, el);
          });
        } else {
          renderBspNode(getPlateTree(targetDepth, idx), el, p.w, p.h);
        }
        pageEl.appendChild(el);
      });
    } finally {
      state.depth = prevDepth;
      state.boardStack = prevStack;
      liveCanvases.clocks = prevClocks;
      liveCanvases.weathers = prevWeathers;
    }

    const entry = {
      key,
      el: pageEl,
      clocks,
      weathers,
      weathersDrawn: false,
      w: Math.round(W),
      h: Math.round(H),
      rev: folioCacheRev,
      badgeVer: badgeVersion,
      editMode: Boolean(state.isEditMode)
    };
    if (!state.isEditMode && !animateGC) {
      if (folioDomCache.has(key)) folioDomCache.delete(key);
      folioDomCache.set(key, entry);
      if (folioDomCache.size > FOLIO_CACHE_MAX) {
        for (const k of Array.from(folioDomCache.keys())) {
          if (folioDomCache.size <= FOLIO_CACHE_MAX) break;
          if (k !== key && (!activeFolioEntry || k !== activeFolioEntry.key)) {
            folioDomCache.delete(k);
          }
        }
      }
    }
    return entry;
  }

  function getOrBuildFolioEntry(targetDepth, targetStack, W, H, forceRebuild = false) {
    const key = boardKeyFor(targetDepth, targetStack);
    const rw = Math.round(W), rh = Math.round(H);
    if (!forceRebuild && !state.isEditMode) {
      const cached = folioDomCache.get(key);
      if (cached && cached.rev === folioCacheRev && cached.w === rw && cached.h === rh && !cached.editMode) {
        // Touch LRU order
        folioDomCache.delete(key);
        folioDomCache.set(key, cached);
        return cached;
      }
    }
    return buildFolioEntry(targetDepth, targetStack, W, H, false);
  }

  function hydrateLazyIconsInContainer(rootEl) {
    if (!rootEl || !HAS_ANDROID_BRIDGE || state.nativeIcons === false) return;
    if (!rootEl.isConnected) return;
    const pending = Array.from(rootEl.querySelectorAll('.sq-tile[data-lazy-icon]'));
    if (!pending.length) return;
    let idx = 0;
    const pump = () => {
      if (!rootEl.isConnected) return;
      const end = Math.min(pending.length, idx + 20);
      for (; idx < end; idx++) {
        const t = pending[idx];
        const pkg = t.dataset.lazyIcon;
        if (!pkg) continue;
        const isHatch = t.dataset.lazyStyle === 'hatching';
        delete t.dataset.lazyIcon;
        delete t.dataset.lazyStyle;
        const iconUrl = isHatch ? getNativeHatchedIcon(pkg) : getNativeCopperplateIcon(pkg);
        if (iconUrl) {
          const gl = t.querySelector('.sq-tile-glyph');
          if (gl) {
            const im = document.createElement('img');
            im.className = 'sq-tile-icon';
            im.decoding = 'async';
            im.src = iconUrl;
            im.alt = '';
            gl.replaceWith(im);
          }
        }
      }
      if (idx < pending.length) requestAnimationFrame(pump);
    };
    requestAnimationFrame(pump);
  }

  function syncEntryBadgesIfNeeded(entry) {
    if (!entry || entry.badgeVer === badgeVersion) return;
    entry.badgeVer = badgeVersion;
    entry.el.querySelectorAll('.sq-tile[data-pkg]').forEach(tile => {
      const pkg = tile.dataset.pkg;
      const cnt = pkg ? (androidBadges[pkg] || 0) : 0;
      let b = tile.querySelector('.sq-tile-badge');
      if (cnt > 0) {
        if (!b) { b = document.createElement('span'); b.className = 'sq-tile-badge'; tile.appendChild(b); }
        b.textContent = cnt > 99 ? '99+' : String(cnt);
      } else if (b) {
        b.remove();
      }
    });
  }

  function scheduleNeighborPrewarm() {
    if (prewarmTimer) clearTimeout(prewarmTimer);
    if (state.isEditMode || state.isAnimating) return;
    const runIdle = (fn) => {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(() => fn(), { timeout: 220 });
      } else {
        fn();
      }
    };
    prewarmTimer = setTimeout(() => {
      prewarmTimer = null;
      runIdle(() => {
        if (document.hidden || state.isEditMode || state.isAnimating || bGesture || mGesture || isSwipeSettling) return;
        const rect = boardWrap.getBoundingClientRect();
        const W = Math.max(240, rect.width), H = Math.max(240, rect.height);
        const targets = [];
        const nextT = getSwipeTarget(1);
        const prevT = getSwipeTarget(-1);
        if (nextT) targets.push(nextT);
        if (prevT) targets.push(prevT);
        const warmOne = (i) => {
          if (i >= targets.length || document.hidden || state.isEditMode || bGesture || mGesture || isSwipeSettling) return;
          const t = targets[i];
          const key = boardKeyFor(t.depth, t.stack);
          const cached = folioDomCache.get(key);
          if (!cached || cached.rev !== folioCacheRev || cached.w !== Math.round(W) || cached.h !== Math.round(H)) {
            buildFolioEntry(t.depth, t.stack, W, H, false);
          }
          if (i + 1 < targets.length) {
            prewarmTimer = setTimeout(() => runIdle(() => warmOne(i + 1)), 90);
          }
        };
        warmOne(0);
      });
    }, 160);
  }

  function activateFolioEntry(entry, fromCache = false) {
    clearActiveLeafPress();
    if (activeFolioEntry && activeFolioEntry.el && activeFolioEntry !== entry) {
      savePageScroll(activeFolioEntry.el);
    }
    if (typeof boardEl.replaceChildren === 'function') {
      boardEl.replaceChildren(entry.el);
    } else {
      boardEl.innerHTML = '';
      boardEl.appendChild(entry.el);
    }
    activeFolioEntry = entry;
    liveCanvases.clocks = entry.clocks;
    liveCanvases.weathers = entry.weathers;
    restorePageScroll(entry.el);

    if (!entry.weathersDrawn && entry.weathers.length) {
      requestAnimationFrame(() => {
        entry.weathers.forEach(item => drawWeatherCurve(item.canvas, item.seed, null, item.hpa));
        entry.weathersDrawn = true;
      });
    }
    if (fromCache) {
      syncEntryBadgesIfNeeded(entry);
      if (entry.el.querySelector('[data-leaf-type="phonograph"]')) refreshPhonographWidgetsInPlace();
      if (entry.el.querySelector('[data-leaf-type="dispatch"]') && typeof refreshDispatchWidgetsInPlace === 'function') refreshDispatchWidgetsInPlace();
      if (entry.el.querySelector('[data-leaf-type="gauge"]') && typeof refreshGaugeWidgetsInPlace === 'function') refreshGaugeWidgetsInPlace();
      if (entry.clocks.length || entry.el.querySelector('[data-live-clock]')) updateLiveClocks();
    }
    const _vd = document.getElementById('valDensity');
    if (_vd) _vd.textContent = `${getBoardDensity()} Plates`;
    updateHeaderUi();
    updateSelectionUi();
    syncBoardMediaPlayback();
    hydrateLazyIconsInContainer(entry.el);
    scheduleNeighborPrewarm();
  }

  function renderBoard(animateGC = false, opts = null) {
    const reuseCache = Boolean(opts && opts.reuseCache && !animateGC && !state.isEditMode);
    const currentOnly = Boolean(opts && opts.currentOnly && !animateGC);
    if (!reuseCache) {
      if (currentOnly) invalidateFolioCache(currentBoardKey());
      else invalidateFolioCache();
    }
    const rect = boardWrap.getBoundingClientRect();
    const W = Math.max(240, rect.width), H = Math.max(240, rect.height);
    const key = currentBoardKey();
    const rw = Math.round(W), rh = Math.round(H);

    if (reuseCache) {
      const cached = folioDomCache.get(key);
      if (cached && cached.rev === folioCacheRev && cached.w === rw && cached.h === rh && !cached.editMode) {
        folioDomCache.delete(key);
        folioDomCache.set(key, cached);
        activateFolioEntry(cached, true);
        return;
      }
    }

    const entry = buildFolioEntry(state.depth, state.boardStack.slice(), W, H, animateGC);
    activateFolioEntry(entry, false);
  }

  function updateHeaderUi() {
    const f2 = String(state.depth).padStart(2, '0');
    document.getElementById('metaFolio').textContent = `FOLIO ${f2}`;
    document.getElementById('stripFolioNum').textContent = f2;
    const baseSec = (state.folioTitles && state.folioTitles[String(state.depth)]) || EDITION_NAMES[state.depth] || `第${state.depth}面：無限新聞`;
    const subTrail = state.boardStack.length ? ' › ' + state.boardStack.map(b => b.title).join(' › ') : '';
    document.getElementById('editionSection').textContent = baseSec + subTrail;
    if (typeof renderBookmarkRibbonBar === 'function') renderBookmarkRibbonBar();
    document.getElementById('editionModeLabel').textContent =
      state.mech === 'instant' ? '0ms' : state.mech === 'fractal' ? 'VORTEX' : state.mech === 'spiral-roll' ? 'SPIRAL' : state.mech === 'clockwork-vortex' ? 'ESCAPE' : state.mech === 'roll-cascade' ? 'CUBE' : state.mech === 'q-cascade' ? 'QUAD' : 'ROLL';
    document.getElementById('btnUp').disabled = false;
  }

  function updateSelectionUi() {
    document.querySelectorAll('.mod-leaf').forEach(el => el.classList.toggle('is-selected', state.isEditMode && !state.selectedCore && el.dataset.leafId === state.selectedLeafId));
    document.querySelectorAll('.macro-plate.is-core').forEach(el => el.classList.toggle('is-selected', Boolean(state.isEditMode && state.selectedCore)));
    document.getElementById('editBar').classList.toggle('is-open', state.isEditMode && Boolean(state.selectedLeafId || state.selectedCore));
    ['ebSplitV', 'ebSplitH', 'ebConfig', 'ebMerge'].forEach(id => {
      const b = document.getElementById(id);
      if (b) b.style.opacity = (state.selectedCore || !state.selectedLeafId) ? '0.42' : '';
    });
    const ebCore = document.getElementById('ebCore');
    if (ebCore) {
      const cm = getBoardCoreMode();
      const cr = getBoardCoreRatio();
      const ebCoreLbl = ebCore.querySelector('.eb-lbl');
      const coreLabelTxt = cm === 'hidden' ? '核:非表示' : (cm === 'mini' ? '核:極小' : (cr !== null ? `核:${Math.round(cr * 100)}%` : '核:標準'));
      if (ebCoreLbl) ebCoreLbl.textContent = coreLabelTxt;
      else ebCore.textContent = coreLabelTxt;
      ebCore.classList.toggle('accent', cm === 'hidden' || Boolean(state.selectedCore));
    }
  }

  function setEditMode(on, selectId = null) {
    if (on) {
      if (document.documentElement.classList.contains('is-booting') || !_bootReadyAt || (Date.now() - _bootReadyAt) < 1000) {
        return;
      }
      clearActiveLeafPress();
    }
    state.isEditMode = on;
    document.body.classList.toggle('is-edit-mode', on);
    document.getElementById('btnEdit').classList.toggle('is-edit-active', on);
    state.selectedCore = false;
    if (!on) state.selectedLeafId = null;
    else if (selectId) state.selectedLeafId = selectId;
    else { const first = document.querySelector('.mod-leaf'); state.selectedLeafId = first ? first.dataset.leafId : null; }
    updateSelectionUi();
  }

  // =========================================================
  // FULLSCREEN VIEWER
  // =========================================================
  const viewer = document.getElementById('viewer');
  const viewerContent = document.getElementById('viewerContent');

  function computeMoonAge(d) {
    const synodic = 29.53058867;
    const knownNew = Date.UTC(2000, 0, 6, 18, 14, 0);
    const age = (((d.getTime() - knownNew) / 86400000) % synodic + synodic) % synodic;
    const names = ['新月', '三日月', '上弦', '十三夜', '満月', '居待月', '下弦', '有明月'];
    return { age: age.toFixed(1), name: names[Math.floor((age / synodic) * 8) % 8] };
  }

  function renderSolariHtml(hms) {
    return `<div class="solari-row">${hms.split('').map(ch => ch === ':' ? `<span class="solari-colon">:</span>` : `<span class="solari-flap">${ch}</span>`).join('')}</div>`;
  }

  function drawVolvelleRing(canvas, angleDeg) {
    // v17: Copperplate Astrolabe Vernier Ring via InkEngine
    const s = 256, dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = s * dpr; canvas.height = s * dpr;
    canvas.style.width = `${s}px`; canvas.style.height = `${s}px`;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, s, s);
    const st = getComputedStyle(document.body);
    const ink = st.getPropertyValue('--ink').trim();
    const gold = st.getPropertyValue('--accent-gold').trim();
    const ox = st.getPropertyValue('--accent-oxblood').trim();
    const cx = s / 2, cy = s / 2, rOut = 123, rMid = 116, rIn = 100;

    InkEngine.circle(ctx, cx, cy, rOut, { width: 1.35, passes: 2, wobble: 0.42, color: ink, steps: 96 });
    InkEngine.circle(ctx, cx, cy, rMid, { width: 0.55, passes: 1, wobble: 0.25, color: ink, steps: 96 });
    InkEngine.circle(ctx, cx, cy, rIn, { width: 0.95, passes: 2, wobble: 0.35, color: gold, steps: 96 });

    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2 - Math.PI / 2;
      const major = i % 6 === 0;
      const midTick = i % 3 === 0;
      const rStart = major ? rIn : (midTick ? rIn + 6 : rIn + 11);
      InkEngine.hairline(ctx, cx + Math.cos(a) * rStart, cy + Math.sin(a) * rStart, cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut, {
        width: major ? 1.25 : 0.55, passes: major ? 2 : 1, jitter: 0.16, segs: 2, color: major ? ox : ink
      });
      if (major) {
        ctx.save();
        ctx.translate(cx + Math.cos(a) * (rIn + 9.5), cy + Math.sin(a) * (rIn + 9.5));
        ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = ink; ctx.font = '700 8px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(i * 5).padStart(2, '0') + '°', 0, 0);
        ctx.restore();
      }
    }
    // 4 cardinal vernier pointer triangles
    for (let q = 0; q < 4; q++) {
      const a = (q / 4) * Math.PI * 2 - Math.PI / 2;
      ctx.fillStyle = ox;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (rIn - 5), cy + Math.sin(a) * (rIn - 5));
      ctx.lineTo(cx + Math.cos(a - 0.04) * (rIn + 2), cy + Math.sin(a - 0.04) * (rIn + 2));
      ctx.lineTo(cx + Math.cos(a + 0.04) * (rIn + 2), cy + Math.sin(a + 0.04) * (rIn + 2));
      ctx.closePath();
      ctx.fill();
    }
    InkEngine.crispAlphaPass(ctx, canvas.width, canvas.height);
    canvas.style.transform = `rotate(${angleDeg}deg)`;
  }

  function drawInteractiveBarograph(canvas, seed, baseTemp, baseHpa, scrubRatio = 1) {
    // v17: Fullscreen 1-Bit Scientific Pen-Plotter Barograph (Arrowed Axes + Cross-Hatch + Live Dashed Projections)
    const parent = canvas.parentElement || canvas;
    const w = Math.max(220, Math.floor(parent.clientWidth - 16));
    const h = Math.max(160, Math.floor(parent.clientHeight - 16));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr; canvas.height = h * dpr;
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const st = getComputedStyle(document.body);
    const ink = st.getPropertyValue('--ink').trim();
    const ox = st.getPropertyValue('--accent-oxblood').trim();
    const gold = st.getPropertyValue('--accent-gold').trim();
    const padL = 42, padR = 18, padT = 18, padB = 26;
    const pw = w - padL - padR, ph = h - padT - padB;

    // Fine broken reference mesh (replaces muddy solid grey grid)
    ctx.save();
    ctx.setLineDash([1.5, 4.5]);
    ctx.strokeStyle = ink; ctx.globalAlpha = 0.62; ctx.lineWidth = 0.52;
    const hpaNum = parseFloat(baseHpa) || 1018.0;
    for (let i = 0; i <= 4; i++) {
      const gy = padT + (ph * i) / 4;
      ctx.beginPath(); ctx.moveTo(padL, gy); ctx.lineTo(w - padR, gy); ctx.stroke();
    }
    for (let idx = 1; idx <= 4; idx++) {
      const gx = padL + (pw * idx) / 4;
      ctx.beginPath(); ctx.moveTo(gx, padT); ctx.lineTo(gx, h - padB); ctx.stroke();
    }
    ctx.restore();

    // Sharp arrowed pen-plotter Y & X coordinate axes + Origin O + axis labels
    InkEngine.arrowAxis(ctx, padL, h - padB + 4, padL, padT - 10, { color: ink, width: 1.0, headLen: 6.5, ticks: 8, tickSize: -3.5 });
    InkEngine.arrowAxis(ctx, padL - 4, h - padB, w - padR + 10, h - padB, { color: ink, width: 1.0, headLen: 6.5, ticks: 8, tickSize: 3.5 });

    const baseLive = (state.liveWeather && Array.isArray(state.liveWeather.series24h) && state.liveWeather.series24h.length >= 6) ? state.liveWeather.series24h : null;
    const liveSeries = baseLive ? baseLive.slice() : null;
    if (liveSeries && Number.isFinite(hpaNum) && hpaNum > 850 && hpaNum < 1100) {
      liveSeries[liveSeries.length - 1] = hpaNum;
    }
    let sMid = hpaNum, span = 8;
    if (liveSeries) {
      const sMax = Math.max(...liveSeries, hpaNum);
      const sMin = Math.min(...liveSeries, hpaNum);
      const padV = Math.max(1.5, (sMax - sMin) * 0.25);
      const yMaxI = Math.ceil(sMax + padV);
      const yMinI = Math.floor(sMin - padV);
      span = Math.max(4, yMaxI - yMinI);
      if (span % 2 !== 0) span += 1;
      sMid = yMinI + span / 2;
    }

    ctx.font = '700 9px Georgia, serif'; ctx.fillStyle = ink; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
      const gy = padT + (ph * i) / 4;
      const axisVal = sMid + span * (0.5 - i / 4);
      ctx.fillText(axisVal.toFixed(1).replace(/\.0$/, ''), padL - 7, gy);
    }
    ctx.font = 'italic 700 9px Georgia, serif';
    ctx.fillText('hPa', padL - 7, padT - 9);
    ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    ctx.fillText('O', padL - 8, h - padB + 6);

    ctx.font = '700 9px Georgia, serif'; ctx.textBaseline = 'top';
    const xTicks = liveSeries ? ['-24h', '-18h', '-12h', '-6h', 'NOW'] : ['00h', '06h', '12h', '18h', '24h'];
    xTicks.forEach((lbl, idx) => {
      const gx = padL + (pw * idx) / 4;
      if (idx === 0) {
        ctx.textAlign = 'left';
        ctx.fillText(lbl, gx + 4, h - padB + 6);
      } else if (idx === xTicks.length - 1) {
        ctx.textAlign = 'right';
        ctx.fillText(lbl, gx, h - padB + 6);
      } else {
        ctx.textAlign = 'center';
        ctx.fillText(lbl, gx, h - padB + 6);
      }
    });

    const pts = [];
    if (liveSeries) {
      const N = liveSeries.length - 1;
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const hpa = liveSeries[i];
        const norm = Math.max(0.04, Math.min(0.96, 0.5 + (hpa - sMid) / span));
        pts.push({ x: padL + t * pw, y: padT + (1 - norm) * ph, hpa, temp: Number(baseTemp) - 1.5 + Math.sin(t * Math.PI) * 3.0, hr: Math.round(t * 24) });
      }
    } else {
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const v = 0.48 + 0.30 * Math.sin(t * 2.7 + seed) + 0.09 * Math.cos(t * 5.6 + seed);
        const clamped = Math.max(0.12, Math.min(0.9, v));
        pts.push({ x: padL + t * pw, y: padT + (1 - clamped) * ph, hpa: hpaNum - 4 + clamped * 8, temp: Number(baseTemp) - 2 + Math.sin(t * Math.PI) * 4.5, hr: i });
      }
    }

    // 1-bit dual-angle cross-hatching + stippling beneath curve
    ctx.save(); ctx.beginPath(); ctx.moveTo(pts[0].x, h - padB);
    pts.forEach(p => ctx.lineTo(p.x, p.y)); ctx.lineTo(pts[pts.length - 1].x, h - padB); ctx.closePath(); ctx.clip();
    ctx.strokeStyle = ink; ctx.globalAlpha = 0.65; ctx.lineWidth = 0.55;
    for (let x = -h; x < w + h; x += 7) { ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x + h, 0); ctx.stroke(); }
    ctx.globalAlpha = 0.52;
    for (let x = -h; x < w + h; x += 14) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + h, h); ctx.stroke(); }
    ctx.globalAlpha = 0.85;
    for (let i = 0; i < pts.length; i += 2) InkEngine.stippleDots(ctx, pts[i].x, pts[i].y + 2, 16, 18, 8, ink, seed * 13 + i);
    ctx.restore();

    // 3-pass overlapping pen-plotter curve
    InkEngine.curve(ctx, pts.map(p => [p.x, p.y]), { width: 0.92, passes: 3, spread: 1.0, color: ink });

    // Scrubbed target reticle + live dashed perpendicular projections to X and Y axes
    const sIdx = Math.max(0, Math.min(pts.length - 1, Math.round(scrubRatio * (pts.length - 1))));
    const sp = pts[sIdx];
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = ox; ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.moveTo(sp.x, sp.y); ctx.lineTo(sp.x, h - padB);
    ctx.moveTo(sp.x, sp.y); ctx.lineTo(padL, sp.y);
    ctx.stroke();
    ctx.restore();

    // Double concentric ink target reticle + crosshair
    InkEngine.circle(ctx, sp.x, sp.y, 7.2, { width: 0.85, passes: 1, wobble: 0.2, color: ox, steps: 28 });
    InkEngine.hairline(ctx, sp.x - 10, sp.y, sp.x + 10, sp.y, { width: 0.65, jitter: 0.1, segs: 2, color: ox });
    InkEngine.hairline(ctx, sp.x, sp.y - 10, sp.x, sp.y + 10, { width: 0.65, jitter: 0.1, segs: 2, color: ox });
    ctx.fillStyle = gold; ctx.strokeStyle = ox; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, 3.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    InkEngine.crispAlphaPass(ctx, canvas.width, canvas.height);
    return sp;
  }

  let volvelleAngle = 0;

  function diveToSubBoard(targetId, title, originEl = null) {
    runPythagoraAndCascade(originEl, () => {
      state.boardStack.push({ id: targetId, title: title || 'SUB-FOLIO' });
      state.selectedLeafId = null;
      renderBoard(state.mech === 'gc-roll', { reuseCache: true });
    });
  }
  function goUpLevel() {
    if (state.boardStack.length > 0) {
      runPythagoraAndCascade(null, () => {
        state.boardStack = [];
        state.selectedLeafId = null;
        renderBoard(state.mech === 'gc-roll', { reuseCache: true });
      });
      return;
    }
    const homeF = getResolvedHomeFolio();
    if (state.depth !== homeF) {
      diveToDepth(homeF, null);
    } else {
      openIndexSheet();
    }
  }

  function openLeafViewer(originEl, node) {
    if (node.type === 'portal') {
      const cfg = node.config || (node.config = {});
      const redir = (state.subFolioRedirects && cfg.targetId && typeof state.subFolioRedirects[cfg.targetId] === 'number')
        ? state.subFolioRedirects[cfg.targetId]
        : (typeof cfg.targetFolio === 'number' ? cfg.targetFolio : null);
      if (redir !== null && getActiveRootFolios(true).includes(redir)) {
        state.depth = redir;
        state.boardStack = [];
        saveState();
        renderBoard(false);
        playSfx('snap');
        return;
      }
      openIndexSheet('folios');
      playSfx('tap');
      return;
    }
    if (viewerCloseTimer) { clearTimeout(viewerCloseTimer); viewerCloseTimer = null; }
    const myViewerSeq = ++viewerOpenSeq;
    runPythagoraAndCascade(originEl, () => {
      if (myViewerSeq !== viewerOpenSeq) return;
      const cfg = node.config || {};
      const isPhoto = node.type === 'photo';
      viewer.classList.toggle('is-photo-mode', isPhoto);
      viewer.classList.remove('is-closing');
      document.getElementById('viewerTag').textContent = `FOLIO ${String(state.depth).padStart(2, '0')}`;
      document.getElementById('viewerPage').textContent = node.type.toUpperCase();

      const oldFlt = document.getElementById('photoFltBar');
      if (oldFlt) oldFlt.remove();

      if (isPhoto) {
        document.getElementById('viewerKicker').textContent = cfg.caption || 'PHOTOGRAVURE';
        document.getElementById('viewerHint').textContent = 'タップでUI非表示 / 下部で印刷モード切替 / ↓で戻る';
        viewerContent.innerHTML = `<img id="viewerPhotoImg" class="viewer-photo-img flt-original" decoding="async" alt="">`;
        PhotoVault.resolveMedia(cfg.src || '', makeSpecimenDataUrl(cfg.seed || 0), (meta) => {
          if (myViewerSeq !== viewerOpenSeq || !meta || !meta.url) return;
          if (meta.isVideo) {
            viewerContent.innerHTML = `<video id="viewerPhotoImg" class="viewer-photo-video flt-original" autoplay loop muted playsinline></video>`;
            const v = document.getElementById('viewerPhotoImg');
            if (v) {
              const replaceWithFallbackImg = (srcUrl) => {
                if (myViewerSeq !== viewerOpenSeq) return;
                viewerContent.innerHTML = `<img id="viewerPhotoImg" class="viewer-photo-img flt-original" decoding="async" alt="">`;
                const fbImg = document.getElementById('viewerPhotoImg');
                if (fbImg) fbImg.src = srcUrl;
              };
              v.onerror = () => {
                const fb = makeSpecimenDataUrl(cfg.seed || 0);
                if (v.dataset.retriedVault === '1') { replaceWithFallbackImg(fb); return; }
                v.dataset.retriedVault = '1';
                if (cfg.src && cfg.src.startsWith('idb://') && typeof PhotoVault.invalidate === 'function') {
                  PhotoVault.invalidate(cfg.src);
                  PhotoVault.resolveMedia(cfg.src, fb, (m2) => {
                    if (m2 && m2.url && m2.isVideo) { v.src = m2.url; }
                    else { replaceWithFallbackImg((m2 && m2.url) ? m2.url : fb); }
                  });
                } else {
                  replaceWithFallbackImg(fb);
                }
              };
              v.src = meta.url; v.muted = true; v.play().catch(() => {});
            }
          } else {
            const img = document.getElementById('viewerPhotoImg');
            if (img) img.src = meta.url;
          }
        });
        const bar = document.createElement('div');
        bar.className = 'photo-filter-bar'; bar.id = 'photoFltBar';
        bar.innerHTML = `<button class="photo-flt-btn is-active" data-f="original" type="button">原画</button><button class="photo-flt-btn" data-f="halftone" type="button">網点</button><button class="photo-flt-btn" data-f="etching" type="button">銅版</button>`;
        bar.querySelectorAll('.photo-flt-btn').forEach(b => b.addEventListener('click', (e) => {
          e.stopPropagation();
          const mediaEl = document.getElementById('viewerPhotoImg');
          if (mediaEl) {
            const baseCls = mediaEl.tagName === 'VIDEO' ? 'viewer-photo-video' : 'viewer-photo-img';
            mediaEl.className = `${baseCls} flt-${b.dataset.f}`;
          }
          bar.querySelectorAll('.photo-flt-btn').forEach(x => x.classList.toggle('is-active', x === b));
          playSfx('snap');
        }));
        viewer.appendChild(bar);
      } else if (node.type === 'app') {
        document.getElementById('viewerKicker').textContent = 'APPLICATION';
        document.getElementById('viewerHint').textContent = '↓フリックで戻る';
        const safeAppHref = (cfg.url && /^(?:https?:|mailto:|tel:)/i.test(String(cfg.url).trim())) ? String(cfg.url).trim() : '';
        viewerContent.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:54vh;gap:14px;text-align:center;"><div class="sq-tile" style="--sq-size:84px"><span class="sq-tile-glyph">${escapeHtml(cfg.glyph || 'A')}</span></div><h2 style="font-family:var(--font-wood);font-size:26px;margin:0">${escapeHtml(cfg.name || 'APP')}</h2>${safeAppHref ? `<a class="action-btn primary" href="${escapeAttr(safeAppHref)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;padding:10px 20px;">リンクを開く ↗</a>` : ''}</div>`;
      } else if (node.type === 'clock') {
        document.getElementById('viewerKicker').textContent = 'CHRONOMETER · VOLVELLE';
        document.getElementById('viewerHint').textContent = '外周リングを指で回せます / ↓フリックで戻る';
        const now = new Date();
        const moon = computeMoonAge(now);
        const hms = now.toTimeString().slice(0, 8);
        viewerContent.innerHTML = `
          <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:58vh;gap:16px;">
            <div class="volvelle-wrap" id="volvelleWrap">
              <canvas id="volvelleRing" class="volvelle-ring"></canvas>
              <canvas id="viewerClockCanvas"></canvas>
            </div>
            <div data-live-clock="solari">${renderSolariHtml(hms)}</div>
            <div class="viewer-meta-grid">
              <div class="viewer-meta-cell"><div class="viewer-meta-lbl">月齢 · MOON</div><div class="viewer-meta-val">${moon.name} (${moon.age})</div></div>
              <div class="viewer-meta-cell"><div class="viewer-meta-lbl">方位盤 · DIAL</div><div class="viewer-meta-val" id="volvelleDegVal">${Math.round(((volvelleAngle % 360) + 360) % 360)}°</div></div>
              <div class="viewer-meta-cell"><div class="viewer-meta-lbl">日出 / 日入</div><div class="viewer-meta-val">07:01 / 16:41</div></div>
            </div>
          </div>`;
        drawVictorianClock(document.getElementById('viewerClockCanvas'), 188, now);
        const vRing = document.getElementById('volvelleRing');
        drawVolvelleRing(vRing, volvelleAngle);
        const vWrap = document.getElementById('volvelleWrap');
        let lastAng = null, lastTick = Math.floor(volvelleAngle / 15);
        vWrap.addEventListener('pointerdown', (e) => {
          e.stopPropagation(); vWrap.setPointerCapture(e.pointerId);
          const r = vWrap.getBoundingClientRect();
          lastAng = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI;
        });
        vWrap.addEventListener('pointermove', (e) => {
          if (lastAng === null) return;
          e.stopPropagation();
          const r = vWrap.getBoundingClientRect();
          const ang = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI;
          let delta = ang - lastAng;
          if (delta > 180) delta -= 360; if (delta < -180) delta += 360;
          volvelleAngle += delta; lastAng = ang;
          vRing.style.transform = `rotate(${volvelleAngle}deg)`;
          const norm = Math.round(((volvelleAngle % 360) + 360) % 360);
          const degEl = document.getElementById('volvelleDegVal');
          if (degEl) degEl.textContent = `${norm}°`;
          const curTick = Math.floor(volvelleAngle / 15);
          if (curTick !== lastTick) { lastTick = curTick; playSfx('snap'); }
        });
        const endVol = () => { lastAng = null; };
        vWrap.addEventListener('pointerup', endVol); vWrap.addEventListener('pointercancel', endVol);
      } else if (node.type === 'weather') {
        document.getElementById('viewerKicker').textContent = `BAROGRAPH · ${cfg.city || 'TOYAMA'}`;
        document.getElementById('viewerHint').textContent = 'グラフを指でなぞって時刻別計測 / ↓フリックで戻る';
        viewerContent.innerHTML = `
          <h2 style="font-family:var(--font-wood);font-size:30px;margin:0 0 6px">${escapeHtml(String(cfg.temp ?? 9))}°C · ${escapeHtml(String(cfg.hpa || '1018.4'))} hPa</h2>
          <p style="font-size:13.5px;margin:0 0 12px;color:var(--ink-soft)">${escapeHtml(cfg.note || '')}</p>
          <div class="baro-readout"><span id="baroHrLbl">24:00 OBSERVATION</span><span id="baroValLbl">${escapeHtml(String(cfg.temp ?? 9))}°C · ${escapeHtml(String(cfg.hpa || '1018.4'))} hPa</span></div>
          <div class="baro-box" id="baroBox"><canvas id="viewerWxCanvas" style="width:100%;height:100%"></canvas></div>`;
        requestAnimationFrame(() => {
          if (myViewerSeq !== viewerOpenSeq) return;
          const cv = document.getElementById('viewerWxCanvas');
          const box = document.getElementById('baroBox');
          if (!cv || !box) return;
          const updateScrub = (ratio) => {
            const sp = drawInteractiveBarograph(cv, cfg.seed || 1, cfg.temp ?? 9, cfg.hpa || '1018.4', ratio);
            const hasLive = !!(state.liveWeather && Array.isArray(state.liveWeather.series24h) && state.liveWeather.series24h.length >= 6);
            const hrText = hasLive
              ? (sp.hr >= 24 ? 'NOW · 実測観測' : `-${24 - sp.hr}h · 実測観測`)
              : `${String(sp.hr).padStart(2, '0')}:00 OBSERVATION`;
            const hrEl = document.getElementById('baroHrLbl');
            const valEl = document.getElementById('baroValLbl');
            if (hrEl) hrEl.textContent = hrText;
            if (valEl) valEl.textContent = `${sp.temp.toFixed(1)}°C · ${sp.hpa.toFixed(1)} hPa`;
          };
          updateScrub(0.75);
          let dragging = false, lastHr = -1;
          const handlePt = (e) => {
            const r = box.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - r.left - 40) / Math.max(40, r.width - 54)));
            const hr = Math.round(ratio * 24);
            if (hr !== lastHr) { lastHr = hr; playSfx('tap'); }
            updateScrub(ratio);
          };
          box.addEventListener('pointerdown', (e) => { e.stopPropagation(); dragging = true; box.setPointerCapture(e.pointerId); handlePt(e); });
          box.addEventListener('pointermove', (e) => { if (dragging) { e.stopPropagation(); handlePt(e); } });
          const endBaro = () => { dragging = false; };
          box.addEventListener('pointerup', endBaro); box.addEventListener('pointercancel', endBaro);
        });
      } else if (node.type === 'memo') {
        document.getElementById('viewerKicker').textContent = cfg.title || 'TELEGRAM · 三行電報';
        document.getElementById('viewerHint').textContent = '↓フリックで戻る';
        if (!Array.isArray(cfg.items)) cfg.items = [];
        cfg.items = cfg.items.filter(it => it && String(it.text || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim().length > 0);
        const renderFullMemo = () => {
          cfg.items = cfg.items.filter(it => it && String(it.text || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim().length > 0);
          viewerContent.innerHTML = `
            <div style="display:flex;flex-direction:column;gap:10px;max-width:560px;margin:0 auto">
              <div style="display:flex;gap:6px">
                <input class="field-input" id="vMemoIn" type="text" placeholder="新しい覚書・タスクを入力…" style="flex:1">
                <button class="action-btn primary" id="vMemoAdd" type="button" style="width:auto;padding:8px 14px">追加</button>
              </div>
              <div id="vMemoList" style="display:flex;flex-direction:column;gap:6px"></div>
              <button class="action-btn" id="vMemoClearDone" type="button">完了済みを一括整理</button>
            </div>`;
          const list = viewerContent.querySelector('#vMemoList');
          cfg.items.forEach(it => {
            const row = document.createElement('div');
            row.className = 'memo-row' + (it.done ? ' is-done' : '');
            row.style.fontSize = '14px'; row.style.padding = '7px 4px';
            row.innerHTML = `<input class="memo-chk" type="checkbox" ${it.done ? 'checked' : ''}><span class="memo-txt">${escapeHtml(it.text || '')}</span><button class="memo-del" type="button">×</button>`;
            row.querySelector('.memo-chk').addEventListener('change', (ev) => { it.done = ev.target.checked; saveState(); renderBoard(false); renderFullMemo(); });
            row.querySelector('.memo-txt').addEventListener('click', () => { it.done = !it.done; saveState(); renderBoard(false); renderFullMemo(); });
            row.querySelector('.memo-del').addEventListener('click', () => { cfg.items = cfg.items.filter(x => x.id !== it.id); saveState(); renderBoard(false); renderFullMemo(); });
            list.appendChild(row);
          });
          const addNow = () => {
            const inp = viewerContent.querySelector('#vMemoIn');
            const v = (inp.value || '').trim();
            if (!v) return;
            cfg.items.unshift({ id: nextId(), text: v, done: false });
            saveState(); renderBoard(false); renderFullMemo(); playSfx('musica', 3);
          };
          viewerContent.querySelector('#vMemoAdd').addEventListener('click', addNow);
          viewerContent.querySelector('#vMemoIn').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') addNow(); });
          viewerContent.querySelector('#vMemoClearDone').addEventListener('click', () => {
            cfg.items = cfg.items.filter(x => !x.done);
            saveState(); renderBoard(false); renderFullMemo(); showToast('完了済みの覚書を整理しました');
          });
        };
        renderFullMemo();
      } else if (node.type === 'phonograph') {
        document.getElementById('viewerKicker').textContent = 'PHONOGRAPH · 蓄音機';
        document.getElementById('viewerHint').textContent = '↓フリックで戻る';
        const renderPhonoView = () => {
          const m = (HAS_ANDROID_BRIDGE && androidMediaState.active) ? androidMediaState : (cfg.demoTrack && cfg.demoTrack.active ? cfg.demoTrack : null);
          if (!m) {
            viewerContent.innerHTML = `
              <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:52vh;gap:14px;text-align:center">
                <svg width="64" height="64" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="16" cy="16" r="12"/><circle cx="16" cy="16" r="7" stroke-dasharray="2 2"/><circle cx="16" cy="16" r="2.5" fill="currentColor"/><line x1="25" y1="6" x2="18.5" y2="14.5"/></svg>
                <div style="font-family:var(--font-wood);font-size:20px;letter-spacing:0.06em">SILENT TURNTABLE</div>
                <div style="font-family:var(--font-jp);font-size:13px;color:var(--ink-muted)">現在再生中のトラックはありません</div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
                  ${HAS_ANDROID_BRIDGE ? `<button class="action-btn primary" id="vPhonoPerm" type="button" style="width:auto;padding:8px 14px">通知・音楽連携を許可</button>` : ''}
                  <button class="action-btn" id="vPhonoEdit" type="button" style="width:auto;padding:8px 14px">この枠を編集</button>
                </div>
              </div>`;
            viewerContent.querySelector('#vPhonoPerm')?.addEventListener('click', () => window.AndroidBridge?.openNotificationSettings?.());
            viewerContent.querySelector('#vPhonoEdit')?.addEventListener('click', () => { closeViewer(); state.selectedLeafId = node.id; updateSelectionUi(); openModInspector(node.id); });
            return;
          }
          const pct = m.durationMs > 0 ? Math.max(0, Math.min(100, Math.round((m.positionMs / m.durationMs) * 100))) : 0;
          viewerContent.innerHTML = `
            <div style="display:flex;flex-direction:column;align-items:center;gap:14px;max-width:440px;margin:0 auto;padding:12px 0;text-align:center">
              <div style="width:180px;height:180px;border:2px solid var(--rule-strong);background:var(--paper-card);display:flex;align-items:center;justify-content:center">
                <canvas id="vPhonoCanvas" style="width:100%;height:100%;display:block;image-rendering:pixelated"></canvas>
              </div>
              <div style="width:100%">
                <div style="font-family:var(--font-jp);font-size:20px;font-weight:700;line-height:1.3">${escapeHtml(m.title || 'UNTITLED')}</div>
                <div style="font-family:var(--font-cond);font-size:13px;color:var(--ink-muted);margin-top:4px">${escapeHtml(m.artist || '')}${m.album ? ' · ' + escapeHtml(m.album) : ''}</div>
                ${m.durationMs > 0 ? `<div class="phono-prog" style="height:6px;margin-top:10px"><div class="phono-prog-fill" style="width:${pct}%"></div></div>` : ''}
              </div>
              <div class="phono-ctrl-row" style="width:100%;gap:8px">
                <button class="phono-btn" id="vPhPrev" type="button" style="min-height:44px;font-size:16px">⏮</button>
                <button class="phono-btn is-play" id="vPhPlay" type="button" style="min-height:44px;font-size:16px">${m.isPlaying ? '❚❚' : '▶'}</button>
                <button class="phono-btn" id="vPhNext" type="button" style="min-height:44px;font-size:16px">⏭</button>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
                ${HAS_ANDROID_BRIDGE ? `<button class="action-btn" id="vPhOpen" type="button" style="width:auto;padding:8px 14px">再生アプリを開く ↗</button>` : ''}
                <button class="action-btn" id="vPhEdit" type="button" style="width:auto;padding:8px 14px">この枠を編集</button>
              </div>
            </div>`;
          const cv = viewerContent.querySelector('#vPhonoCanvas');
          if (cv) {
            if (m.artDataUrl) drawHalftoneImageToCanvas(cv, m.artDataUrl, 160);
            else drawWoodcutSolar(cv, 160, 7);
          }
          viewerContent.querySelector('#vPhPrev')?.addEventListener('click', () => { if (HAS_ANDROID_BRIDGE) window.AndroidBridge?.mediaPrev?.(); playSfx('tap'); });
          viewerContent.querySelector('#vPhPlay')?.addEventListener('click', () => {
            if (HAS_ANDROID_BRIDGE) window.AndroidBridge?.mediaPlayPause?.();
            else if (cfg.demoTrack) { cfg.demoTrack.isPlaying = !cfg.demoTrack.isPlaying; renderBoard(false); renderPhonoView(); }
            playSfx('tap');
          });
          viewerContent.querySelector('#vPhNext')?.addEventListener('click', () => { if (HAS_ANDROID_BRIDGE) window.AndroidBridge?.mediaNext?.(); playSfx('tap'); });
          viewerContent.querySelector('#vPhOpen')?.addEventListener('click', () => window.AndroidBridge?.openMediaApp?.());
          viewerContent.querySelector('#vPhEdit')?.addEventListener('click', () => { closeViewer(); state.selectedLeafId = node.id; updateSelectionUi(); openModInspector(node.id); });
        };
        renderPhonoView();
      } else if (node.type === 'almanac') {
        document.getElementById('viewerKicker').textContent = 'ALMANAC · 暦と予定';
        document.getElementById('viewerHint').textContent = '↓フリックで戻る';
        const astro = computeAlmanacAstro(new Date());
        const evTitle = (HAS_ANDROID_BRIDGE && androidNextEvent.granted && androidNextEvent.title) ? androidNextEvent.title : (cfg.manualEvent || '直近の予定なし');
        let evTime = cfg.manualTime || 'NEXT EVENT';
        if (HAS_ANDROID_BRIDGE && androidNextEvent.granted && androidNextEvent.startMs) {
          const dt = new Date(androidNextEvent.startMs);
          evTime = androidNextEvent.allDay
            ? `${dt.getMonth() + 1}/${dt.getDate()} 終日`
            : `${dt.getMonth() + 1}/${dt.getDate()} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        }
        const loc = (HAS_ANDROID_BRIDGE && androidNextEvent.granted && androidNextEvent.location) ? androidNextEvent.location : '';
        viewerContent.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:14px;max-width:480px;margin:0 auto;padding:10px 0">
            <div style="display:flex;align-items:center;gap:14px;padding-bottom:12px;border-bottom:2px double var(--rule-strong)">
              <div style="transform:scale(2.1);margin:10px 14px">${buildMoonSvg(astro.phase)}</div>
              <div>
                <div style="font-family:var(--font-jp);font-size:20px;font-weight:700">${escapeHtml(astro.moonLabel)}（月齢 ${astro.age.toFixed(1)}）</div>
                <div style="font-family:var(--font-cond);font-size:13px;color:var(--ink-muted);margin-top:4px">日出 ${astro.sunrise} · 日没 ${astro.sunset}</div>
              </div>
            </div>
            <div style="padding:10px 12px;border:1.5px solid var(--rule-strong);background:var(--paper-card)">
              <div class="almanac-next-time" style="font-size:12px">${escapeHtml(evTime)}</div>
              <div style="font-family:var(--font-jp);font-size:18px;font-weight:700;margin-top:4px">${escapeHtml(evTitle)}</div>
              ${loc ? `<div style="font-family:var(--font-jp);font-size:12px;color:var(--ink-muted);margin-top:4px">場所：${escapeHtml(loc)}</div>` : ''}
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              ${HAS_ANDROID_BRIDGE && !androidNextEvent.granted ? `<button class="action-btn primary" id="vAlmPerm" type="button" style="width:auto;padding:8px 14px">Googleカレンダー連携を許可</button>` : ''}
              <button class="action-btn" id="vAlmEdit" type="button" style="width:auto;padding:8px 14px">この枠を編集</button>
            </div>
          </div>`;
        viewerContent.querySelector('#vAlmPerm')?.addEventListener('click', () => window.AndroidBridge?.requestCalendarPermission?.());
        viewerContent.querySelector('#vAlmEdit')?.addEventListener('click', () => { closeViewer(); state.selectedLeafId = node.id; updateSelectionUi(); openModInspector(node.id); });
      } else if (node.type === 'dispatch') {
        document.getElementById('viewerKicker').textContent = 'DISPATCH · 電信抄録';
        document.getElementById('viewerHint').textContent = 'タップでアプリ起動 / ↓フリックで戻る';
        const list = Array.isArray(androidNotifications) ? androidNotifications : [];
        const rowsHtml = list.length
          ? list.map((it, i) => {
              const dt = new Date(it.timeMs || Date.now());
              const tm = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
              return `<div class="disp-row" data-vdisp-idx="${i}" style="padding:8px 4px"><div class="disp-row-top"><span class="disp-app">${escapeHtml(it.appName || 'WIRE')}</span><span class="disp-time">${tm}</span></div><div class="disp-line" style="white-space:normal;font-size:13px">${escapeHtml([it.title, it.text].filter(Boolean).join(' — '))}</div></div>`;
            }).join('')
          : `<div class="disp-empty" style="min-height:36vh">現在届いている通知はありません</div>`;
        viewerContent.innerHTML = `<div style="max-width:520px;margin:0 auto">${rowsHtml}<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">${HAS_ANDROID_BRIDGE ? `<button class="action-btn primary" id="vDispPerm" type="button" style="width:auto;padding:8px 14px">通知アクセス設定</button>` : ''}<button class="action-btn" id="vDispEdit" type="button" style="width:auto;padding:8px 14px">この枠を編集</button></div></div>`;
        viewerContent.querySelectorAll('[data-vdisp-idx]').forEach(r => r.addEventListener('click', () => {
          const it = list[Number(r.dataset.vdispIdx)];
          if (it && it.pkg) { closeViewer(); launchNativeOrUrl('', it.appName || 'APP', it.pkg); }
        }));
        viewerContent.querySelector('#vDispPerm')?.addEventListener('click', () => window.AndroidBridge?.openNotificationSettings?.());
        viewerContent.querySelector('#vDispEdit')?.addEventListener('click', () => { closeViewer(); state.selectedLeafId = node.id; updateSelectionUi(); openModInspector(node.id); });
      } else if (node.type === 'chronometer' || node.type === 'gauge' || node.type === 'tally' || node.type === 'epigraph' || node.type === 'timetable' || node.type === 'agent') {
        document.getElementById('viewerKicker').textContent = MOD_NAMES[node.type] || node.type.toUpperCase();
        document.getElementById('viewerHint').textContent = '↓フリックで戻る';
        const box = document.createElement('div');
        box.style.cssText = 'max-width:480px;margin:0 auto;display:flex;flex-direction:column;gap:14px;padding:10px 0';
        if (node.type === 'gauge') {
          const gw = document.createElement('div'); gw.className = 'gauge-wrap';
          renderGaugeContentInto(gw);
          box.appendChild(gw);
        } else if (node.type === 'epigraph') {
          const entries = parseEpigraphEntries(cfg.entries);
          box.innerHTML = entries.map(e => `<div style="border-left:2.5px solid var(--ink);padding-left:10px"><div style="font-family:var(--font-jp);font-size:15px;font-weight:700;line-height:1.6">${escapeHtml(e.text)}</div>${e.src ? `<div class="epi-src">— ${escapeHtml(e.src)}</div>` : ''}</div>`).join('');
        } else if (node.type === 'tally') {
          const todayKey = getTodayDateKey();
          const habits = Array.isArray(cfg.habits) ? cfg.habits : [];
          box.innerHTML = habits.map((h, i) => `<div style="display:flex;align-items:center;justify-content:space-between;padding:8px 0;border-bottom:1px dashed var(--rule)"><span style="font-family:var(--font-jp);font-size:15px;font-weight:700">${escapeHtml(h.name)}</span><div style="display:flex;align-items:center;gap:8px"><button class="action-btn" data-vtally-dec="${i}" type="button" style="width:36px;padding:4px">−</button><span style="font-family:var(--font-mono);font-size:15px;font-weight:800;min-width:32px;text-align:center">${Number(h.log?.[todayKey]) || 0}</span><button class="action-btn primary" data-vtally-inc="${i}" type="button" style="width:36px;padding:4px">＋</button></div></div>`).join('');
          box.querySelectorAll('[data-vtally-dec]').forEach(b => b.addEventListener('click', () => {
            const h = habits[Number(b.dataset.vtallyDec)];
            if (h) { if (!h.log) h.log = {}; h.log[todayKey] = Math.max(0, (Number(h.log[todayKey]) || 0) - 1); saveState(); renderBoard(false); closeViewer(); }
          }));
          box.querySelectorAll('[data-vtally-inc]').forEach(b => b.addEventListener('click', () => {
            const h = habits[Number(b.dataset.vtallyInc)];
            if (h) { if (!h.log) h.log = {}; h.log[todayKey] = (Number(h.log[todayKey]) || 0) + 1; saveState(); renderBoard(false); closeViewer(); }
          }));
        } else if (node.type === 'agent') {
          if (typeof renderAgentViewerBody === 'function') renderAgentViewerBody(box, node);
        } else if (node.type === 'timetable') {
          const manualEvs = parseManualTimetable(cfg.manualItems);
          const syncEvs = (HAS_ANDROID_BRIDGE && androidUpcomingEvents.granted && Array.isArray(androidUpcomingEvents.events))
            ? androidUpcomingEvents.events
            : [];
          const evs = [...manualEvs, ...syncEvs];
          box.innerHTML = evs.length ? evs.map(ev => {
            let tm = ev.timeLabel || '';
            if (!tm && ev.startMs) {
              const dt = new Date(ev.startMs);
              tm = ev.allDay ? `${dt.getMonth()+1}/${dt.getDate()} 終日` : `${dt.getMonth()+1}/${dt.getDate()} ${String(dt.getHours()).padStart(2,'0')}:${String(dt.getMinutes()).padStart(2,'0')}`;
            }
            return `<div style="padding:8px 10px;border:1.25px solid var(--rule-strong);background:var(--paper-card)"><div class="tt-time">${escapeHtml(tm)}</div><div style="font-family:var(--font-jp);font-size:15px;font-weight:700;margin-top:2px">${escapeHtml(ev.title || '予定')}</div></div>`;
          }).join('') : `<div class="disp-empty">直近の予定はありません</div>`;
        } else {
          box.innerHTML = `<div class="chrono-readout" style="font-size:44px">${escapeHtml(formatChronoDisplay(cfg))}</div><div style="text-align:center;font-family:var(--font-jp);font-size:12px;color:var(--ink-muted)">枠内の 15m / 25m / 50m / SW ボタンから直接操作できます</div>`;
        }
        const editBtn = document.createElement('button');
        editBtn.type = 'button'; editBtn.className = 'action-btn'; editBtn.style.cssText = 'width:auto;align-self:flex-start;padding:8px 14px'; editBtn.textContent = 'この枠を編集';
        editBtn.addEventListener('click', () => { closeViewer(); state.selectedLeafId = node.id; updateSelectionUi(); openModInspector(node.id); });
        box.appendChild(editBtn);
        viewerContent.innerHTML = '';
        viewerContent.appendChild(box);
      } else {
        document.getElementById('viewerKicker').textContent = cfg.kicker || 'BROADSHEET';
        document.getElementById('viewerHint').textContent = '↓最上部からフリックで戻る';
        let readerArtSeq = 0;
        let readerImgHalftone = true;
        const renderArtView = (loadedRec = null, loadState = 'idle') => {
          const myArtSeq = ++readerArtSeq;
          const allRssItems = Array.isArray(cfg.rssItems) && cfg.rssItems.length > 0 ? cfg.rssItems : null;
          const rssItems = allRssItems && allRssItems.length > 1 ? allRssItems : null;
          const idx = allRssItems ? Math.max(0, Math.min(allRssItems.length - 1, cfg.rssIdx || 0)) : 0;
          const curItemV = allRssItems ? allRssItems[idx] : null;
          const rawLink = normalizeWebUrl((curItemV && curItemV.link) || cfg.link || '');
          const curLink = (rawLink && /^https?:/i.test(rawLink)) ? rawLink : '';
          const isEmptyArt = !(cfg.headline || '').trim() && !(cfg.headlineJp || '').trim() && !(cfg.body || '').trim();
          const dispTitle = (curItemV && curItemV.title) || (cfg.headline || '').trim() || (isEmptyArt ? 'SILENT PRESS' : '');
          const dispSub = (cfg.headlineJp || '').trim() || (isEmptyArt ? '未記入の記事枠' : '');
          const dispExcerpt = String((curItemV && curItemV.desc) || cfg.body || '').trim() || (isEmptyArt ? 'この記事枠にはまだ本文やRSSが設定されていません。下の「この枠を編集」から見出し・本文を記入するか、「枠UI → RSS自動見出し」でニュースを購読できます。' : '');

          let fullRec = loadedRec;
          if (!fullRec && curLink && typeof ArticleVault !== 'undefined') {
            fullRec = ArticleVault.getSync(curLink);
          }

          const curImgV = (fullRec && fullRec.leadImage) || (curItemV && curItemV.imageUrl) || cfg.imageUrl || '';
          const curAgeV = (typeof formatRssAge === 'function') ? formatRssAge((curItemV && curItemV.pubDateMs) || cfg.pubDateMs || 0) : '';
          const sampleText = fullRec && fullRec.blocks && fullRec.blocks.length
            ? fullRec.blocks.slice(0, 3).map(b => b.text).join(' ')
            : dispExcerpt;
          const isLatinV = (typeof isLatinDominantText === 'function') && isLatinDominantText(`${dispTitle} ${sampleText}`);
          const translateUrl = curLink ? `https://translate.google.com/translate?sl=auto&tl=ja&u=${encodeURIComponent(curLink)}` : '';
          const fontSizeKey = (state.readerFontSize === 'sm' || state.readerFontSize === 'lg') ? state.readerFontSize : 'md';

          const buildBlocksHtml = (rec) => {
            if (!rec || !Array.isArray(rec.blocks) || !rec.blocks.length) return '';
            let firstParaMarked = false;
            return rec.blocks.map(b => {
              const t = escapeHtml(b.text || '');
              if (b.type === 'h2') return `<h2 class="reader-h2">${t}</h2>`;
              if (b.type === 'h3') return `<h3 class="reader-h3">${t}</h3>`;
              if (b.type === 'quote') return `<blockquote class="reader-quote">${t}</blockquote>`;
              if (b.type === 'li') return `<div class="reader-li">・${t}</div>`;
              const cls = (!firstParaMarked && (b.text || '').length >= 24) ? (firstParaMarked = true, ' class="is-lead-para"') : '';
              return `<p${cls}>${t}</p>`;
            }).join('');
          };

          const hasFullBlocks = Boolean(fullRec && Array.isArray(fullRec.blocks) && fullRec.blocks.length && !fullRec.isPartial && (fullRec.plainLength || 0) >= 220);
          const bodyInnerHtml = hasFullBlocks
            ? buildBlocksHtml(fullRec)
            : (fullRec && fullRec.blocks && fullRec.blocks.length
                ? buildBlocksHtml(fullRec)
                : `<p class="is-lead-para">${escapeHtml(dispExcerpt)}</p>`);

          const statusHtml = (loadState === 'loading')
            ? `<div class="reader-status-banner"><span>電信受信中（全文を取得しています）…</span></div>`
            : '';
          const fallbackHtml = (curLink && loadState !== 'loading' && (!fullRec || fullRec.isPartial || (fullRec.plainLength || 0) < 220))
            ? `<div class="reader-fallback-box"><div class="reader-fallback-note">会員限定記事または動的描画ページのため、抜粋のみ表示しています。</div><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="reader-action-btn is-primary" id="vArtOpenFallback" type="button">元記事をブラウザで開く ↗</button><button class="reader-action-btn" id="vArtRetryFull" type="button">↻ 全文を再取得</button></div></div>`
            : '';

          viewerContent.innerHTML = `
            <div class="reader-toolbar">
              <div class="reader-size-group" role="group" aria-label="文字サイズ">
                <button class="reader-size-btn${fontSizeKey === 'sm' ? ' is-active' : ''}" data-rsize="sm" type="button">小</button>
                <button class="reader-size-btn${fontSizeKey === 'md' ? ' is-active' : ''}" data-rsize="md" type="button">中</button>
                <button class="reader-size-btn${fontSizeKey === 'lg' ? ' is-active' : ''}" data-rsize="lg" type="button">大</button>
              </div>
              <div class="reader-actions-group">
                <button class="reader-action-btn" id="vArtClip" type="button">切り抜き帳へ保存</button>
                ${curLink ? `<button class="reader-action-btn is-primary" id="vArtOpenUrlTop" type="button">元記事を開く ↗</button>` : ''}
              </div>
            </div>
            <h1 ${isLatinV ? 'lang="en"' : ''} style="font-family:${isLatinV ? 'var(--font-cond)' : 'var(--font-wood)'};font-size:${isLatinV ? '24px' : '25px'};line-height:1.22;margin:0 0 6px">${escapeHtml(dispTitle)}</h1>
            ${(dispSub || curAgeV) ? `<h2 style="font-family:var(--font-jp);font-size:14px;margin:0 0 10px;border-bottom:2px double var(--rule-strong);padding-bottom:6px;display:flex;justify-content:space-between;align-items:baseline;gap:8px"><span>${escapeHtml(dispSub)}</span>${curAgeV ? `<span style="font-family:var(--font-cond);font-size:11px;color:var(--ink-muted)">${escapeHtml(curAgeV)}</span>` : ''}</h2>` : ''}
            ${(fullRec && fullRec.byline) ? `<div class="reader-byline">${escapeHtml(fullRec.byline)}</div>` : ''}
            ${curImgV ? `<figure class="reader-lead-figure"><div class="reader-lead-img-wrap"><img id="vReaderLeadImg" class="reader-lead-img${readerImgHalftone ? ' is-halftone' : ''}" src="${escapeAttr(curImgV)}" referrerpolicy="no-referrer" alt="" onerror="this.closest('figure').style.display='none'" /></div><figcaption class="reader-lead-caption"><span>PHOTOGRAVURE PLATE</span><button class="reader-lead-toggle" id="vReaderImgToggle" type="button">${readerImgHalftone ? '原画で表示' : '1bit網点で表示'}</button></figcaption></figure>` : ''}
            <div class="reader-body size-${fontSizeKey}" ${isLatinV ? 'lang="en"' : ''} style="font-family:${isLatinV ? "Georgia, 'Times New Roman', serif" : 'var(--font-jp)'};text-align:${isLatinV ? 'left' : 'justify'};hyphens:${isLatinV ? 'auto' : 'none'}">${bodyInnerHtml}</div>
            ${statusHtml}
            ${fallbackHtml}
            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;padding-top:12px;border-top:1px solid var(--rule)">
              ${curLink ? `<button class="action-btn primary" id="vArtOpenUrl" type="button" style="width:auto;padding:8px 16px">元記事を読む ↗</button>` : ''}
              ${(curLink && isLatinV) ? `<button class="action-btn" id="vArtTranslateUrl" type="button" style="width:auto;padding:8px 14px">日本語訳で開く ↗</button>` : ''}
              ${rssItems ? `<button class="action-btn" id="vRssPrev" type="button" style="width:auto;padding:8px 12px">‹ 前報</button><button class="action-btn" id="vRssNext" type="button" style="width:auto;padding:8px 12px">次報 (${idx + 1}/${rssItems.length}) ›</button>` : ''}
              ${cfg.rssUrl ? `<button class="action-btn" id="vArtRefresh" type="button" style="width:auto;padding:8px 12px">↻ この枠を更新</button>` : ''}
              <button class="action-btn" id="vArtEdit" type="button" style="width:auto;padding:8px 12px">この枠を編集</button>
            </div>`;

          viewerContent.querySelectorAll('.reader-size-btn').forEach(btn => {
            btn.addEventListener('click', () => {
              const sz = btn.dataset.rsize || 'md';
              state.readerFontSize = sz;
              saveState();
              const bodyEl = viewerContent.querySelector('.reader-body');
              if (bodyEl) {
                bodyEl.classList.remove('size-sm', 'size-md', 'size-lg');
                bodyEl.classList.add(`size-${sz}`);
              }
              viewerContent.querySelectorAll('.reader-size-btn').forEach(b => b.classList.toggle('is-active', b === btn));
              playSfx('tap');
            });
          });
          viewerContent.querySelector('#vReaderImgToggle')?.addEventListener('click', (e) => {
            readerImgHalftone = !readerImgHalftone;
            const img = viewerContent.querySelector('#vReaderLeadImg');
            if (img) img.classList.toggle('is-halftone', readerImgHalftone);
            e.currentTarget.textContent = readerImgHalftone ? '原画で表示' : '1bit網点で表示';
            playSfx('snap');
          });
          viewerContent.querySelector('#vArtClip')?.addEventListener('click', () => {
            const clipBody = (fullRec && fullRec.blocks && fullRec.blocks.length)
              ? fullRec.blocks.map(b => b.text).join('\n\n').slice(0, 1200)
              : dispExcerpt;
            if (typeof clipArticleToScrapbook === 'function') {
              clipArticleToScrapbook(dispTitle, clipBody, curLink);
            } else if (typeof addScrapbookItem === 'function') {
              addScrapbookItem(dispTitle, clipBody, curLink);
              showToast('切り抜き帳に保存しました');
            }
            playSfx('snap');
          });
          const openOrigin = () => { if (curLink) launchNativeOrUrl(curLink, dispTitle, ''); };
          viewerContent.querySelector('#vArtOpenUrlTop')?.addEventListener('click', openOrigin);
          viewerContent.querySelector('#vArtOpenUrl')?.addEventListener('click', openOrigin);
          viewerContent.querySelector('#vArtOpenFallback')?.addEventListener('click', openOrigin);
          viewerContent.querySelector('#vArtRetryFull')?.addEventListener('click', async () => {
            if (!curLink || typeof fetchFullArticle !== 'function') return;
            playSfx('tap');
            renderArtView(null, 'loading');
            const fetched = await fetchFullArticle(curLink, { force: true, meta: { title: dispTitle, leadImage: curImgV } });
            if (myViewerSeq !== viewerOpenSeq) return;
            renderArtView(fetched || null, 'done');
          });
          viewerContent.querySelector('#vArtTranslateUrl')?.addEventListener('click', () => launchNativeOrUrl(translateUrl, dispTitle, ''));
          viewerContent.querySelector('#vArtRefresh')?.addEventListener('click', async () => {
            const ok = await syncRssFeed(false, node);
            if (ok && myViewerSeq === viewerOpenSeq) renderArtView(null, 'idle');
          });
          viewerContent.querySelector('#vArtEdit')?.addEventListener('click', () => {
            closeViewer();
            state.selectedLeafId = node.id;
            updateSelectionUi();
            openModInspector(node.id);
          });
          if (rssItems) {
            const step = (d) => {
              const ni = (idx + d + rssItems.length) % rssItems.length;
              cfg.rssIdx = ni;
              cfg.headline = rssItems[ni].title;
              cfg.body = rssItems[ni].desc || '';
              cfg.link = rssItems[ni].link || '';
              cfg.imageUrl = rssItems[ni].imageUrl || '';
              cfg.siteIconUrl = rssItems[ni].siteIconUrl || cfg.siteIconUrl || '';
              cfg.pubDateMs = rssItems[ni].pubDateMs || 0;
              saveState(); renderBoard(false);
              if (typeof scheduleArticlePrefetch === 'function') scheduleArticlePrefetch(rssItems, ni);
              viewerContent.scrollTop = 0;
              renderArtView(null, 'idle');
              playSfx('tap');
            };
            viewerContent.querySelector('#vRssPrev')?.addEventListener('click', () => step(-1));
            viewerContent.querySelector('#vRssNext')?.addEventListener('click', () => step(1));
          }

          // Async lookup in IndexedDB -> network full-text fetch if not yet cached
          if (curLink && loadState === 'idle' && !hasFullBlocks && typeof ArticleVault !== 'undefined' && typeof fetchFullArticle === 'function') {
            (async () => {
              const idbHit = await ArticleVault.get(curLink);
              if (myViewerSeq !== viewerOpenSeq || myArtSeq !== readerArtSeq) return;
              if (idbHit && !idbHit.isPartial && (idbHit.plainLength || 0) >= 260) {
                renderArtView(idbHit, 'done');
                return;
              }
              renderArtView(idbHit || null, 'loading');
              const fetched = await fetchFullArticle(curLink, { meta: { title: dispTitle, leadImage: curImgV } });
              if (myViewerSeq !== viewerOpenSeq || myArtSeq !== readerArtSeq - 1) return;
              renderArtView(fetched || idbHit || null, 'done');
            })();
          }
        };
        renderArtView(null, 'idle');
      }
      viewer.classList.add('is-open');
      viewer.classList.remove('is-clean');
      syncBoardMediaPlayback();
    });
  }

  let viewerOpenSeq = 0;
  let viewerCloseTimer = null;
  viewerContent.addEventListener('click', () => { if (viewer.classList.contains('is-photo-mode')) viewer.classList.toggle('is-clean'); });
  function closeViewer() {
    if (!viewer.classList.contains('is-open') || viewer.classList.contains('is-closing')) return;
    viewerOpenSeq++;
    if (viewerCloseTimer) { clearTimeout(viewerCloseTimer); viewerCloseTimer = null; }
    viewerContent.querySelectorAll('video').forEach(v => { try { v.pause(); } catch (_) {} });
    if (state.mech === 'instant') {
      playSfx('tap');
      viewer.classList.remove('is-open', 'is-clean', 'is-closing');
      const flt = document.getElementById('photoFltBar');
      if (flt) flt.remove();
      syncBoardMediaPlayback();
      return;
    }
    playSfx('q-crack');
    viewer.classList.add('is-closing');
    viewerCloseTimer = setTimeout(() => {
      viewerCloseTimer = null;
      viewer.classList.remove('is-open', 'is-clean', 'is-closing');
      const flt = document.getElementById('photoFltBar');
      if (flt) flt.remove();
      syncBoardMediaPlayback();
    }, 175);
  }

  // =========================================================
  // LIVE BLOCK INSPECTOR
  // =========================================================
  let editingNode = null;
  const MOD_NAMES = { shelf: '罫線シェルフ', article: '一面記事', clock: '天文時計', weather: '気象・気圧', photo: '写真版', portal: '階層入口（子面）', memo: '三行電報', almanac: '暦・予定', phonograph: '蓄音機', dispatch: '電信抄録（通知）', chronometer: '航海計（タイマー）', gauge: '検針盤（計器）', tally: '日課の刻み目', epigraph: '寸言・抜粋欄', timetable: '鉄道時刻表（予定）', agent: 'AIエージェント日課' };
  const RULE_NAMES = { none: 'なし', horiz: '横罫線', vert: '縦罫線', grid: '方眼罫' };

  function openModInspector(leafId) {
    const hit = findLeafGlobally(leafId);
    if (!hit) return;
    editingNode = hit.node;
    syncModInspector();
    openSheet('modSheet');
  }
  let _refreshTimer = null;
  function applyAndRefresh(debounced = false) {
    folioCacheRev++;
    saveState();
    if (!debounced) { renderBoard(false); return; }
    if (_refreshTimer) clearTimeout(_refreshTimer);
    _refreshTimer = setTimeout(() => { _refreshTimer = null; renderBoard(false); }, 90);
  }

  // =========================================================
  // v29: INTERACTIVE PHOTO CROPPER MODAL (ORIGINAL-RES PRESERVING)
  // =========================================================
  let _cropResolve = null;
  let _cropState = { x: 50, y: 50, zoom: 1, aspect: 1 };

  function syncCropPreviewUi() {
    const img = document.getElementById('cropPreviewImg');
    const vid = document.getElementById('cropPreviewVideo');
    const zVal = document.getElementById('cropZoomVal');
    const zRng = document.getElementById('cropZoomRange');
    if (vid && vid.style.display !== 'none') applyPhotoCropStyle(vid, _cropState);
    else applyPhotoCropStyle(img, _cropState);
    if (zVal) zVal.textContent = `${_cropState.zoom.toFixed(2)}x`;
    if (zRng) zRng.value = String(Math.round(_cropState.zoom * 100));
  }

  function closeCropModal(result) {
    const sheet = document.getElementById('cropSheet');
    const vid = document.getElementById('cropPreviewVideo');
    if (vid) { try { vid.pause(); } catch (_) {} vid.remove(); }
    const img = document.getElementById('cropPreviewImg');
    if (img) img.style.display = '';
    if (sheet) { sheet.classList.remove('is-open'); sheet.setAttribute('aria-hidden', 'true'); }
    syncBoardMediaPlayback();
    const res = _cropResolve;
    _cropResolve = null;
    if (res) res(result);
  }

  function openPhotoCropper(imgRef, aspectRatio = 1, initialCrop = null, titleText = 'PLATE CROP · 写真の切り抜き') {
    return new Promise((resolve) => {
      const sheet = document.getElementById('cropSheet');
      const stage = document.getElementById('cropStage');
      const img = document.getElementById('cropPreviewImg');
      const titleEl = document.getElementById('cropTitle');
      if (!sheet || !stage || !img) { resolve(initialCrop || { x: 50, y: 50, zoom: 1 }); return; }
      _cropResolve = resolve;
      const oldVid = document.getElementById('cropPreviewVideo');
      if (oldVid) oldVid.remove();
      img.style.display = '';
      const ar = Math.max(0.42, Math.min(2.4, Number(aspectRatio) || 1));
      const maxW = Math.min(300, Math.floor(window.innerWidth - 76));
      const maxH = 260;
      let sw = maxW, sh = Math.round(maxW / ar);
      if (sh > maxH) { sh = maxH; sw = Math.round(maxH * ar); }
      stage.style.width = `${Math.max(120, sw)}px`;
      stage.style.height = `${Math.max(120, sh)}px`;
      _cropState = {
        x: initialCrop && typeof initialCrop.x === 'number' ? initialCrop.x : 50,
        y: initialCrop && typeof initialCrop.y === 'number' ? initialCrop.y : 50,
        zoom: initialCrop && typeof initialCrop.zoom === 'number' ? initialCrop.zoom : 1,
        aspect: ar
      };
      if (titleEl) titleEl.textContent = titleText;
      PhotoVault.resolveMedia(imgRef, '', (meta) => {
        if (meta && meta.isVideo && meta.url) {
          img.style.display = 'none';
          const v = document.createElement('video');
          v.id = 'cropPreviewVideo';
          v.className = img.className || 'crop-preview-img';
          v.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;pointer-events:none;';
          v.src = meta.url;
          v.autoplay = true; v.loop = true; v.muted = true; v.playsInline = true;
          stage.insertBefore(v, img);
          v.play().catch(() => {});
          syncCropPreviewUi();
        } else if (meta && meta.url) {
          img.src = meta.url;
          syncCropPreviewUi();
        }
      });
      syncCropPreviewUi();
      sheet.classList.add('is-open');
      sheet.setAttribute('aria-hidden', 'false');
      syncBoardMediaPlayback();
    });
  }

  (() => {
    const stage = document.getElementById('cropStage');
    const zRng = document.getElementById('cropZoomRange');
    const btnCancel = document.getElementById('closeCrop');
    const btnReset = document.getElementById('btnCropReset');
    const btnApply = document.getElementById('btnCropApply');
    const sheet = document.getElementById('cropSheet');
    if (btnCancel) btnCancel.addEventListener('click', () => closeCropModal(null));
    if (sheet) sheet.addEventListener('click', (e) => { if (e.target === sheet) closeCropModal(null); });
    if (btnReset) btnReset.addEventListener('click', () => { _cropState.x = 50; _cropState.y = 50; _cropState.zoom = 1; syncCropPreviewUi(); playSfx('tap'); });
    if (btnApply) btnApply.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); playSfx('snap'); closeCropModal({ x: Number(_cropState.x.toFixed(1)), y: Number(_cropState.y.toFixed(1)), zoom: Number(_cropState.zoom.toFixed(2)) }); });
    if (zRng) zRng.addEventListener('input', (e) => { _cropState.zoom = Math.max(1, Math.min(4, Number(e.target.value) / 100)); syncCropPreviewUi(); });
    if (stage) {
      let drag = null;
      let pinch = null;
      stage.addEventListener('pointerdown', (e) => {
        if (pinch) return;
        stage.setPointerCapture(e.pointerId);
        drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, cx0: _cropState.x, cy0: _cropState.y };
      });
      stage.addEventListener('pointermove', (e) => {
        if (!drag || drag.id !== e.pointerId || pinch) return;
        const rect = stage.getBoundingClientRect();
        const sens = 115 / Math.max(1, _cropState.zoom * 0.72);
        const dxPct = ((e.clientX - drag.x0) / Math.max(80, rect.width)) * sens;
        const dyPct = ((e.clientY - drag.y0) / Math.max(80, rect.height)) * sens;
        _cropState.x = Math.max(0, Math.min(100, drag.cx0 - dxPct));
        _cropState.y = Math.max(0, Math.min(100, drag.cy0 - dyPct));
        syncCropPreviewUi();
      });
      const endDrag = (e) => { if (drag && drag.id === e.pointerId) drag = null; };
      stage.addEventListener('pointerup', endDrag);
      stage.addEventListener('pointercancel', endDrag);
      stage.addEventListener('touchstart', (e) => {
        if (e.touches.length === 2) {
          drag = null;
          const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
          pinch = { d0: Math.max(10, d), z0: _cropState.zoom };
        }
      }, { passive: true });
      stage.addEventListener('touchmove', (e) => {
        if (pinch && e.touches.length === 2) {
          e.preventDefault();
          const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
          _cropState.zoom = Math.max(1, Math.min(4, pinch.z0 * (d / pinch.d0)));
          syncCropPreviewUi();
        }
      }, { passive: false });
      stage.addEventListener('touchend', (e) => { if (e.touches.length < 2) pinch = null; }, { passive: true });
    }
  })();

  function syncModInspector() {
    if (!editingNode) return;
    const type = editingNode.type;
    document.getElementById('modTypeLabel').textContent = MOD_NAMES[type] || type;
    document.querySelectorAll('#segModType1 .seg-btn, #segModType2 .seg-btn, #segModType3 .seg-btn, #segModType4 .seg-btn, #segModType5 .seg-btn').forEach(b => b.classList.toggle('is-active', b.dataset.type === type));
    const r = editingNode.rules || 'none';
    document.getElementById('modRuleVal').textContent = RULE_NAMES[r] || r;
    document.querySelectorAll('#segLeafRules .seg-btn').forEach(b => b.classList.toggle('is-active', b.dataset.rule === r));
    const aPct = Math.round((editingNode.alpha ?? 1) * 100);
    document.getElementById('modAlphaVal').textContent = `${aPct}%`;
    document.getElementById('rngLeafAlpha').value = aPct;

    const box = document.getElementById('modDynamicFields'); box.innerHTML = '';
    const cfg = editingNode.config || (editingNode.config = {});

    if (type === 'shelf') {
      if (!Array.isArray(cfg.items)) cfg.items = APP_CATALOG.slice(0, 6).map(a => ({ ...a, imgSrc: '' }));
      box.innerHTML = `
        <div class="ctrl-label-row"><span class="ctrl-label">この棚の表現スタイル</span><span class="ctrl-val">${(cfg.shelfStyle || 'inherit').toUpperCase()}</span></div>
        <div class="seg-row" id="mfShelfStyle1">
          <button class="seg-btn ${(!cfg.shelfStyle || cfg.shelfStyle === 'inherit') ? 'is-active' : ''}" data-v="inherit" type="button">全体既定</button>
          <button class="seg-btn ${cfg.shelfStyle === 'medallion' ? 'is-active' : ''}" data-v="medallion" type="button">印章</button>
          <button class="seg-btn ${cfg.shelfStyle === 'hatching' ? 'is-active' : ''}" data-v="hatching" type="button">45°斜線</button>
        </div>
        <div class="seg-row" id="mfShelfStyle2" style="border-top:none">
          <button class="seg-btn ${cfg.shelfStyle === 'dropcap' ? 'is-active' : ''}" data-v="dropcap" type="button">装飾活字</button>
          <button class="seg-btn ${cfg.shelfStyle === 'classifieds' ? 'is-active' : ''}" data-v="classifieds" type="button">案内広告</button>
          <button class="seg-btn ${cfg.shelfStyle === 'classic' ? 'is-active' : ''}" data-v="classic" type="button">標準四角</button>
        </div>
        <div class="ctrl-label-row"><span class="ctrl-label">横揃え</span><span class="ctrl-val">${(cfg.hAlign || 'right').toUpperCase()}</span></div>
        <div class="seg-row" id="mfHAlign">
          <button class="seg-btn ${(cfg.hAlign || 'right') === 'left' ? 'is-active' : ''}" data-v="left" type="button">左揃え</button>
          <button class="seg-btn ${cfg.hAlign === 'center' ? 'is-active' : ''}" data-v="center" type="button">中央</button>
          <button class="seg-btn ${(cfg.hAlign || 'right') === 'right' ? 'is-active' : ''}" data-v="right" type="button">右揃え</button>
        </div>
        <div class="ctrl-label-row"><span class="ctrl-label">縦揃え</span><span class="ctrl-val">${(cfg.vAlign || 'bottom').toUpperCase()}</span></div>
        <div class="seg-row" id="mfVAlign">
          <button class="seg-btn ${cfg.vAlign === 'top' ? 'is-active' : ''}" data-v="top" type="button">上揃え</button>
          <button class="seg-btn ${cfg.vAlign === 'center' ? 'is-active' : ''}" data-v="center" type="button">中央</button>
          <button class="seg-btn ${(cfg.vAlign || 'bottom') === 'bottom' ? 'is-active' : ''}" data-v="bottom" type="button">下揃え</button>
        </div>
        <div class="ctrl-label-row"><span class="ctrl-label">列密度（誤タップ防止）</span><span class="ctrl-val">${cfg.colDensity === '4' ? '4列' : (cfg.colDensity === '5' ? '5列' : '自動')}</span></div>
        <div class="seg-row" id="mfColDensity">
          <button class="seg-btn ${(!cfg.colDensity || cfg.colDensity === 'auto') ? 'is-active' : ''}" data-v="auto" type="button">自動(現行)</button>
          <button class="seg-btn ${cfg.colDensity === '4' ? 'is-active' : ''}" data-v="4" type="button">4列(ゆとり)</button>
          <button class="seg-btn ${cfg.colDensity === '5' ? 'is-active' : ''}" data-v="5" type="button">5列(高密度)</button>
        </div>
        <div class="ctrl-label-row"><span class="ctrl-label">四角サイズ</span><span class="ctrl-val" id="mfSqVal">${cfg.sqSize || 44}px</span></div>
        <input class="custom-range" id="mfSqSize" type="range" min="40" max="62" step="2" value="${Math.max(40, Number(cfg.sqSize) || 44)}">
        <div class="ctrl-label-row"><span class="ctrl-label">配置済み（×で削除・✂で切抜）</span><button class="ctrl-clear-btn" id="mfClearAll" type="button">すべてクリア</button></div>
        <div class="placed-chip-list" id="mfPlacedList"></div>
        <div class="ctrl-label-row"><span class="ctrl-label">サイト・URLをこの棚に直接配置</span><span class="ctrl-val">WEB LINK</span></div>
        <div class="site-quick-box">
          <div class="site-quick-row">
            <input class="field-input" id="mfSiteName" type="text" autocomplete="off" placeholder="サイト名（省略可）">
            <input class="field-input" id="mfSiteUrl" type="url" autocomplete="off" autocapitalize="off" placeholder="https://example.com">
          </div>
          <button class="batch-btn primary" id="mfAddSiteBtn" type="button">＋ このサイトを棚に配置</button>
        </div>
        <div class="ctrl-label-row"><span class="ctrl-label">アプリ選択・一括配置</span><span class="ctrl-val" id="mfItemCount">${cfg.items.length}個</span></div>
        <input class="field-input" id="mfAppFilter" type="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="アプリ名・パッケージで絞り込み...">
        <div class="batch-bar" id="mfBatchBar">
          <button class="batch-btn" id="mfBatchModeBtn" type="button">☑ 一括選択モード</button>
          <button class="batch-btn" id="mfAddVisibleBtn" type="button">＋ 表示中を全追加</button>
          <button class="batch-btn" id="mfRemVisibleBtn" type="button">− 表示中を全解除</button>
        </div>
        <div class="batch-bar" id="mfBatchCommitBar" style="display:none">
          <button class="batch-btn primary" id="mfBatchApplyBtn" type="button">選択した 0 件を一括配置</button>
          <button class="batch-btn" id="mfBatchCancelBtn" type="button">選択解除</button>
        </div>
        <div class="quick-app-grid" id="mfAppGrid"></div>
        <label class="ctrl-label">画像を四角タイルとして追加（切り抜き調整可）</label>
        <input class="field-input" id="mfShelfImg" type="file" accept="image/*" multiple>
      `;
      box.querySelectorAll('#mfShelfStyle1 .seg-btn, #mfShelfStyle2 .seg-btn').forEach(b => b.addEventListener('click', () => { cfg.shelfStyle = b.dataset.v; applyAndRefresh(); syncModInspector(); playSfx('snap'); }));
      box.querySelectorAll('#mfHAlign .seg-btn').forEach(b => b.addEventListener('click', () => { cfg.hAlign = b.dataset.v; applyAndRefresh(); syncModInspector(); playSfx('snap'); }));
      box.querySelectorAll('#mfVAlign .seg-btn').forEach(b => b.addEventListener('click', () => { cfg.vAlign = b.dataset.v; applyAndRefresh(); syncModInspector(); playSfx('snap'); }));
      box.querySelectorAll('#mfColDensity .seg-btn').forEach(b => b.addEventListener('click', () => { cfg.colDensity = b.dataset.v; applyAndRefresh(); syncModInspector(); playSfx('snap'); }));
      const sqRng = box.querySelector('#mfSqSize');
      sqRng.addEventListener('input', (e) => { cfg.sqSize = Number(e.target.value); box.querySelector('#mfSqVal').textContent = `${cfg.sqSize}px`; applyAndRefresh(true); });
      bindSliderPeek(sqRng);
      const placedList = box.querySelector('#mfPlacedList');
      const clearAllBtn = box.querySelector('#mfClearAll');
      const grid = box.querySelector('#mfAppGrid');
      const cntEl = box.querySelector('#mfItemCount');
      const filterEl = box.querySelector('#mfAppFilter');
      const batchModeBtn = box.querySelector('#mfBatchModeBtn');
      const addVisibleBtn = box.querySelector('#mfAddVisibleBtn');
      const remVisibleBtn = box.querySelector('#mfRemVisibleBtn');
      const batchCommitBar = box.querySelector('#mfBatchCommitBar');
      const batchApplyBtn = box.querySelector('#mfBatchApplyBtn');
      const batchCancelBtn = box.querySelector('#mfBatchCancelBtn');
      let batchMode = false;
      const batchPickedIds = new Set();
      let lastFilteredApps = [];

      const syncBatchCommitUi = () => {
        if (batchModeBtn) batchModeBtn.classList.toggle('is-active', batchMode);
        if (batchCommitBar) batchCommitBar.style.display = batchMode ? 'flex' : 'none';
        if (batchApplyBtn) {
          batchApplyBtn.textContent = `選択した ${batchPickedIds.size} 件を一括配置`;
          batchApplyBtn.disabled = batchPickedIds.size === 0;
        }
      };
      const syncPickerActiveStates = () => {
        const activeIds = new Set(cfg.items.map(it => it.id));
        grid.querySelectorAll('.quick-app-chip').forEach(ch => {
          const aid = ch.dataset.appId;
          ch.classList.toggle('is-added', activeIds.has(aid));
          ch.classList.toggle('is-batch-picked', batchMode && batchPickedIds.has(aid));
        });
      };
      const renderPlacedChips = () => {
        placedList.innerHTML = '';
        if (cntEl) cntEl.textContent = `${cfg.items.length}個`;
        if (clearAllBtn) clearAllBtn.disabled = cfg.items.length === 0;
        if (!cfg.items.length) {
          const emp = document.createElement('div');
          emp.className = 'placed-empty';
          emp.textContent = '配置済みアイテムはありません';
          placedList.appendChild(emp);
          return;
        }
        cfg.items.forEach((it, idx) => {
          const chip = document.createElement('span');
          chip.className = 'placed-chip';
          const lbl = it.imgSrc ? `[画像] ${it.name || 'PHOTO'}` : (it.name || it.glyph || 'ITEM');
          const txtSpan = document.createElement('span');
          txtSpan.textContent = lbl;
          chip.appendChild(txtSpan);
          if (it.imgSrc) {
            const cropBtn = document.createElement('button');
            cropBtn.type = 'button';
            cropBtn.className = 'placed-chip-crop';
            cropBtn.textContent = '✂';
            cropBtn.title = '切り抜き位置を調整';
            cropBtn.addEventListener('click', async (ev) => {
              ev.stopPropagation();
              const res = await openPhotoCropper(it.imgSrc, 1, it.crop || null, `四角タイル切抜 · ${it.name || 'PHOTO'}`);
              if (res) {
                it.crop = res;
                applyAndRefresh();
                showToast('タイルの切り抜きを更新しました');
              }
            });
            chip.appendChild(cropBtn);
          }
          const xSpan = document.createElement('span');
          xSpan.className = 'placed-chip-x';
          xSpan.textContent = '×';
          chip.appendChild(xSpan);
          chip.addEventListener('click', () => {
            cfg.items.splice(idx, 1);
            renderPlacedChips();
            syncPickerActiveStates();
            applyAndRefresh();
            playSfx('tap');
          });
          placedList.appendChild(chip);
        });
      };
      if (clearAllBtn) {
        clearAllBtn.addEventListener('click', () => {
          if (!cfg.items.length) return;
          cfg.items = [];
          renderPlacedChips();
          syncPickerActiveStates();
          applyAndRefresh();
          playSfx('snap');
          showToast('シェルフのアイテムをすべてクリアしました');
        });
      }
      const addSiteBtn = box.querySelector('#mfAddSiteBtn');
      if (addSiteBtn) {
        addSiteBtn.addEventListener('click', () => {
          const nameIn = box.querySelector('#mfSiteName');
          const urlIn = box.querySelector('#mfSiteUrl');
          const rawUrl = (urlIn?.value || '').trim();
          const normUrl = normalizeWebUrl(rawUrl);
          if (!normUrl || !/^https?:|^mailto:|^tel:/i.test(normUrl)) {
            showToast('有効なURL（例: youtube.com や https://...）を入力してください');
            return;
          }
          let siteName = (nameIn?.value || '').trim();
          if (!siteName) {
            try { siteName = new URL(normUrl).hostname.replace(/^www\./i, ''); } catch (_) { siteName = normUrl.slice(0, 14); }
          }
          const glyph = siteName.slice(0, 2).toUpperCase();
          const newSite = { id: 'site_' + Date.now().toString(36), glyph, name: siteName, cat: 'Web', url: normUrl, imgSrc: '' };
          cfg.items.push({ ...newSite });
          APP_CATALOG.unshift({ id: newSite.id, glyph: newSite.glyph, name: newSite.name, cat: 'Web', url: newSite.url });
          if (nameIn) nameIn.value = '';
          if (urlIn) urlIn.value = '';
          renderPlacedChips();
          renderPickerChips(filterEl?.value || '');
          applyAndRefresh();
          playSfx('snap');
          showToast(`サイト「${siteName}」を棚に配置しました`);
        });
      }
      const renderPickerChips = (qStr = '') => {
        const ql = qStr.trim().toLowerCase();
        grid.innerHTML = '';
        lastFilteredApps = [];
        APP_CATALOG.forEach(app => {
          if (ql && !(app.name || '').toLowerCase().includes(ql) && !(app.cat || '').toLowerCase().includes(ql)) return;
          lastFilteredApps.push(app);
          const isAdded = cfg.items.some(it => it.id === app.id);
          const btn = document.createElement('button'); btn.type = 'button';
          btn.dataset.appId = app.id;
          btn.className = 'quick-app-chip' + (isAdded ? ' is-added' : '') + (batchMode && batchPickedIds.has(app.id) ? ' is-batch-picked' : '');
          btn.textContent = formatAppChipLabel(app);
          btn.addEventListener('click', () => {
            if (batchMode) {
              if (batchPickedIds.has(app.id)) batchPickedIds.delete(app.id);
              else batchPickedIds.add(app.id);
              btn.classList.toggle('is-batch-picked', batchPickedIds.has(app.id));
              syncBatchCommitUi();
              playSfx('tap');
              return;
            }
            const cur = cfg.items.some(it => it.id === app.id);
            if (cur) cfg.items = cfg.items.filter(it => it.id !== app.id);
            else cfg.items.push({ ...app, imgSrc: '' });
            btn.classList.toggle('is-added', !cur);
            renderPlacedChips();
            applyAndRefresh(true);
            playSfx('tap');
          });
          grid.appendChild(btn);
        });
      };
      if (batchModeBtn) {
        batchModeBtn.addEventListener('click', () => {
          batchMode = !batchMode;
          if (!batchMode) batchPickedIds.clear();
          syncBatchCommitUi();
          syncPickerActiveStates();
          playSfx('snap');
        });
      }
      if (batchCancelBtn) {
        batchCancelBtn.addEventListener('click', () => {
          batchPickedIds.clear();
          syncBatchCommitUi();
          syncPickerActiveStates();
          playSfx('tap');
        });
      }
      if (batchApplyBtn) {
        batchApplyBtn.addEventListener('click', () => {
          let added = 0;
          const existingIds = new Set(cfg.items.map(it => it.id));
          APP_CATALOG.forEach(app => {
            if (batchPickedIds.has(app.id) && !existingIds.has(app.id)) {
              cfg.items.push({ ...app, imgSrc: '' });
              existingIds.add(app.id);
              added++;
            }
          });
          batchPickedIds.clear();
          batchMode = false;
          syncBatchCommitUi();
          renderPlacedChips();
          syncPickerActiveStates();
          applyAndRefresh();
          playSfx('snap');
          showToast(added ? `${added} 件のアプリを一括配置しました` : '選択したアプリはすべて配置済みです');
        });
      }
      if (addVisibleBtn) {
        addVisibleBtn.addEventListener('click', () => {
          const existingIds = new Set(cfg.items.map(it => it.id));
          const candidates = lastFilteredApps.filter(a => !existingIds.has(a.id));
          const toAdd = (filterEl && filterEl.value.trim()) ? candidates : candidates.slice(0, 24);
          if (!toAdd.length) { showToast('追加できる未配置アプリはありません'); return; }
          toAdd.forEach(app => cfg.items.push({ ...app, imgSrc: '' }));
          renderPlacedChips();
          syncPickerActiveStates();
          applyAndRefresh();
          playSfx('snap');
          showToast(`${toAdd.length} 件を一括追加しました`);
        });
      }
      if (remVisibleBtn) {
        remVisibleBtn.addEventListener('click', () => {
          const visibleIds = new Set(lastFilteredApps.map(a => a.id));
          const before = cfg.items.length;
          cfg.items = cfg.items.filter(it => !visibleIds.has(it.id));
          const removed = before - cfg.items.length;
          if (!removed) { showToast('表示中の配置済みアプリはありません'); return; }
          renderPlacedChips();
          syncPickerActiveStates();
          applyAndRefresh();
          playSfx('snap');
          showToast(`${removed} 件を一括解除しました`);
        });
      }
      renderPlacedChips();
      renderPickerChips('');
      if (filterEl) filterEl.addEventListener('input', (e) => renderPickerChips(e.target.value));
      box.querySelector('#mfShelfImg').addEventListener('change', async (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';
        let added = 0;
        for (let fi = 0; fi < files.length; fi++) {
          const f = files[fi];
          const ref = await PhotoVault.saveFile(f);
          if (!ref) continue;
          const cropRes = await openPhotoCropper(ref, 1, { x: 50, y: 50, zoom: 1 }, `四角タイル切抜 (${fi + 1}/${files.length})`);
          if (cropRes === null) continue;
          cfg.items.push({ id: nextId(), glyph: 'P', name: f.name.slice(0, 8), imgSrc: ref, crop: cropRes, url: '' });
          added++;
        }
        if (added) {
          renderPlacedChips();
          applyAndRefresh();
          showToast(`画像を切り抜いて ${added} 件追加しました`);
        }
      });
      return;
    }
    if (type === 'article') {
      box.innerHTML = `
        <label class="ctrl-label">枠専用 RSS / サイト URL</label>
        <div style="display:flex;gap:5px">
          <input class="field-input" id="mfArtUrl" type="url" autocomplete="off" autocapitalize="off" placeholder="https://gigazine.net/news/rss_2.0/" value="${escapeAttr(cfg.rssUrl || cfg.link || '')}" style="flex:1">
          <button class="batch-btn primary" id="mfArtFetchRss" type="button" style="white-space:nowrap">取込</button>
        </div>
        <label class="ctrl-label">大見出し</label>
        <input class="field-input" id="mfEnHead" autocomplete="off" value="${escapeAttr(cfg.headline || '')}">
        <label class="ctrl-label">本文</label>
        <textarea class="field-textarea" id="mfArtBody">${escapeHtml(cfg.body || '')}</textarea>
      `;
      box.querySelector('#mfEnHead').addEventListener('input', (e) => { cfg.headline = e.target.value; applyAndRefresh(true); });
      box.querySelector('#mfArtBody').addEventListener('input', (e) => { cfg.body = e.target.value; applyAndRefresh(true); });
      const urlIn = box.querySelector('#mfArtUrl');
      urlIn.addEventListener('input', (e) => {
        const raw = (e.target.value || '').trim();
        const norm = raw ? normalizeWebUrl(raw) : '';
        cfg.link = norm;
        cfg.rssUrl = norm;
        if (!norm) { delete cfg.rssItems; cfg.rssIdx = 0; }
        applyAndRefresh(true);
      });
      box.querySelector('#mfArtFetchRss').addEventListener('click', async () => {
        const u = normalizeWebUrl(urlIn.value);
        if (!u) { showToast('サイトまたはRSSのURLを入力してください'); return; }
        cfg.rssUrl = u;
        cfg.link = u;
        const ok = await syncRssFeed(false, editingNode);
        if (ok) syncModInspector();
      });
      return;
    }
    if (type === 'photo') {
      const getPlateAspect = () => {
        const leafDom = document.querySelector(`.mod-leaf[data-leaf-id="${editingNode.id}"] .photo-wrap`) || document.querySelector(`.mod-leaf[data-leaf-id="${editingNode.id}"]`);
        if (leafDom) {
          const r = leafDom.getBoundingClientRect();
          if (r.width > 30 && r.height > 30) return r.width / r.height;
        }
        return 1.33;
      };
      box.innerHTML = `<label class="ctrl-label">写真・GIF・ループ動画</label><input class="field-input" id="mfPhotoIn" type="file" accept="image/*,video/mp4,video/webm">${cfg.src ? `<button class="action-btn" id="mfPhotoRecrop" type="button" style="width:100%;margin-top:2px">✂ 切り抜き範囲・位置を調整</button>` : ''}<label class="ctrl-label">フィルター</label><div class="seg-row" id="mfPFlt"><button class="seg-btn ${cfg.filter === 'original' ? 'is-active' : ''}" data-v="original" type="button">原色</button><button class="seg-btn ${(cfg.filter || 'halftone') === 'halftone' ? 'is-active' : ''}" data-v="halftone" type="button">網点</button><button class="seg-btn ${cfg.filter === 'etching' ? 'is-active' : ''}" data-v="etching" type="button">銅版</button></div>`;
      box.querySelector('#mfPhotoIn').addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        const ref = await PhotoVault.saveFile(f);
        if (!ref) { showToast('写真の読み込みに失敗しました'); return; }
        const cropRes = await openPhotoCropper(ref, getPlateAspect(), { x: 50, y: 50, zoom: 1 }, '写真版の切り抜き・位置調整');
        if (cropRes === null) return;
        const liveCfg = (editingNode && editingNode.config) ? editingNode.config : cfg;
        liveCfg.src = ref;
        liveCfg.crop = cropRes;
        applyAndRefresh();
        syncModInspector();
        const mb = (f.size / (1024 * 1024)).toFixed(1);
        showToast(`写真を原寸で保存・切り抜きしました (${mb}MB)`);
      });
      const recropBtn = box.querySelector('#mfPhotoRecrop');
      if (recropBtn) {
        recropBtn.addEventListener('click', async () => {
          const cropRes = await openPhotoCropper(cfg.src, getPlateAspect(), cfg.crop || { x: 50, y: 50, zoom: 1 }, '写真版の切り抜き・位置調整');
          if (cropRes) {
            const liveCfg = (editingNode && editingNode.config) ? editingNode.config : cfg;
            liveCfg.crop = cropRes;
            applyAndRefresh();
            showToast('写真の切り抜き範囲を更新しました');
          }
        });
      }
      box.querySelectorAll('#mfPFlt .seg-btn').forEach(b => b.addEventListener('click', () => { cfg.filter = b.dataset.v; applyAndRefresh(); syncModInspector(); }));
      return;
    }
    if (type === 'weather') {
      box.innerHTML = `<div class="action-grid"><div><label class="ctrl-label">観測地</label><input class="field-input" id="mfWCity" value="${escapeAttr(cfg.city || 'TOYAMA')}"></div><div><label class="ctrl-label">気温</label><input class="field-input" id="mfWTemp" value="${escapeAttr(String(cfg.temp ?? 9))}"></div></div>`;
      box.querySelector('#mfWCity').addEventListener('input', (e) => { cfg.city = e.target.value; applyAndRefresh(); });
      box.querySelector('#mfWTemp').addEventListener('input', (e) => { cfg.temp = e.target.value; applyAndRefresh(); });
      return;
    }
    if (type === 'clock') {
      box.innerHTML = `<label class="ctrl-label">地域表記</label><input class="field-input" id="mfClkLbl" value="${escapeAttr(cfg.label || 'TOYAMA · JST')}">`;
      box.querySelector('#mfClkLbl').addEventListener('input', (e) => { cfg.label = e.target.value; applyAndRefresh(); });
      return;
    }
    if (type === 'memo') {
      if (!Array.isArray(cfg.items)) cfg.items = [{ id: nextId(), text: '牛乳を買う', done: false }];
      box.innerHTML = `<label class="ctrl-label">電報メモの見出し</label><input class="field-input" id="mfMemoTitle" autocomplete="off" value="${escapeAttr(cfg.title || 'TELEGRAM · 三行電報')}"><button class="action-btn" id="mfMemoClear" type="button" style="margin-top:6px">完了済みを一括整理</button>`;
      box.querySelector('#mfMemoTitle').addEventListener('input', (e) => { cfg.title = e.target.value; applyAndRefresh(); });
      box.querySelector('#mfMemoClear').addEventListener('click', () => { cfg.items = cfg.items.filter(x => !x.done); applyAndRefresh(); showToast('完了済みを整理しました'); });
      return;
    }
    if (type === 'phonograph') {
      const demoOn = Boolean(cfg.demoTrack && cfg.demoTrack.active);
      box.innerHTML = `
        <div class="ctrl-label" style="margin-bottom:4px">Androidの音楽アプリ（Spotify等）と自動連携します（通知権限ON時）</div>
        <div class="action-grid">
          ${HAS_ANDROID_BRIDGE ? `<button class="action-btn primary" id="mfPhonoPerm" type="button">通知・音楽連携を許可</button>` : `<button class="action-btn primary" id="mfPhonoDemo" type="button">${demoOn ? 'デモ再生を停止（待機表示）' : 'デモ再生をプレビュー'}</button>`}
          ${HAS_ANDROID_BRIDGE ? `<button class="action-btn" id="mfPhonoOpen" type="button">再生アプリを開く</button>` : ''}
        </div>
      `;
      box.querySelector('#mfPhonoPerm')?.addEventListener('click', () => { window.AndroidBridge?.openNotificationSettings?.(); });
      box.querySelector('#mfPhonoOpen')?.addEventListener('click', () => { window.AndroidBridge?.openMediaApp?.(); });
      box.querySelector('#mfPhonoDemo')?.addEventListener('click', () => {
        cfg.demoTrack = demoOn ? { active: false } : { active: true, isPlaying: true, title: 'Nocturne in E-flat Major', artist: 'Meridian Chamber Ensemble', positionMs: 84000, durationMs: 245000, artDataUrl: '' };
        applyAndRefresh(); syncModInspector();
      });
      return;
    }
    if (type === 'almanac') {
      box.innerHTML = `
        ${HAS_ANDROID_BRIDGE ? `<button class="action-btn primary" id="mfAlmPerm" type="button" style="width:100%;margin-bottom:6px">Googleカレンダー連携を許可（直近1件）</button>` : ''}
        <label class="ctrl-label">手動メモ予定（未連携・Web表示時）</label>
        <input class="field-input" id="mfAlmTime" autocomplete="off" placeholder="例：15:00" value="${escapeAttr(cfg.manualTime || '')}" style="margin-bottom:4px">
        <input class="field-input" id="mfAlmEv" autocomplete="off" placeholder="例：歯医者 / 打ち合わせ" value="${escapeAttr(cfg.manualEvent || '')}">
      `;
      box.querySelector('#mfAlmPerm')?.addEventListener('click', () => { window.AndroidBridge?.requestCalendarPermission?.(); });
      box.querySelector('#mfAlmTime').addEventListener('input', (e) => { cfg.manualTime = e.target.value; applyAndRefresh(true); });
      box.querySelector('#mfAlmEv').addEventListener('input', (e) => { cfg.manualEvent = e.target.value; applyAndRefresh(true); });
      return;
    }
    if (type === 'dispatch') {
      box.innerHTML = `
        <label class="ctrl-label">見出し</label>
        <input class="field-input" id="mfDispTitle" value="${escapeAttr(cfg.title || 'DISPATCH · 電信抄録')}">
        <div class="ctrl-label-row" style="margin-top:4px"><span class="ctrl-label">配達モード（POSTAL DISPATCH）</span><span class="ctrl-val">${cfg.postalMode ? 'まとめ配達' : '即時表示'}</span></div>
        <div class="seg-row" id="mfDispPostal">
          <button class="seg-btn ${!cfg.postalMode ? 'is-active' : ''}" data-v="0" type="button">即時表示</button>
          <button class="seg-btn ${cfg.postalMode ? 'is-active' : ''}" data-v="1" type="button">朝刊・夕刊まとめ配達</button>
        </div>
        <label class="ctrl-label">まとめ配達時刻（カンマ区切り・時）</label>
        <input class="field-input" id="mfDispHours" placeholder="12,18,22" value="${escapeAttr(cfg.postalHours || '12,18,22')}">
        <label class="ctrl-label">即時通過させる緊急アプリ名（カンマ区切り）</label>
        <input class="field-input" id="mfDispUrgent" placeholder="例: 電話, LINE, メッセージ" value="${escapeAttr(cfg.urgentFilter || '')}">
        <label class="ctrl-label">表示許可アプリ絞り込み（空欄で全アプリ）</label>
        <input class="field-input" id="mfDispAllow" placeholder="例: LINE, Gmail, Calendar" value="${escapeAttr(cfg.allowFilter || '')}">
        ${HAS_ANDROID_BRIDGE ? `<button class="action-btn primary" id="mfDispPerm" type="button" style="margin-top:4px">通知アクセスを許可</button>` : ''}
      `;
      box.querySelector('#mfDispTitle').addEventListener('input', (e) => { cfg.title = e.target.value; applyAndRefresh(true); });
      box.querySelectorAll('#mfDispPostal .seg-btn').forEach(b => b.addEventListener('click', () => { cfg.postalMode = b.dataset.v === '1'; applyAndRefresh(); syncModInspector(); playSfx('snap'); }));
      box.querySelector('#mfDispHours').addEventListener('input', (e) => { cfg.postalHours = e.target.value; applyAndRefresh(true); });
      box.querySelector('#mfDispUrgent').addEventListener('input', (e) => { cfg.urgentFilter = e.target.value; applyAndRefresh(true); });
      box.querySelector('#mfDispAllow').addEventListener('input', (e) => { cfg.allowFilter = e.target.value; applyAndRefresh(true); });
      box.querySelector('#mfDispPerm')?.addEventListener('click', () => window.AndroidBridge?.openNotificationSettings?.());
      return;
    }
    if (type === 'chronometer') {
      box.innerHTML = `<div class="ctrl-label">枠内の 15m / 25m / 50m / SW ボタンで即時計測。数字タップで一時停止・再開できます。</div><button class="action-btn" id="mfChronoReset" type="button">タイマーをリセット</button>`;
      box.querySelector('#mfChronoReset').addEventListener('click', () => { cfg.running = false; cfg.endAt = 0; cfg.remainMs = 25 * 60 * 1000; cfg.durationMs = 25 * 60 * 1000; cfg.swElapsed = 0; cfg.swStartAt = 0; applyAndRefresh(); playSfx('tap'); });
      return;
    }
    if (type === 'gauge') {
      box.innerHTML = `<div class="ctrl-label">バッテリー残量・充電状態・通信種別・空き容量を19世紀アナログ計器として自動表示します。</div>`;
      return;
    }
    if (type === 'tally') {
      const names = (Array.isArray(cfg.habits) ? cfg.habits : []).map(h => h.name).join('\n');
      box.innerHTML = `
        <label class="ctrl-label">見出し</label>
        <input class="field-input" id="mfTallyTitle" value="${escapeAttr(cfg.title || 'TALLY · 日課')}">
        <label class="ctrl-label">日課項目（1行1項目・3〜5件推奨）</label>
        <textarea class="field-input" id="mfTallyItems" rows="4" style="resize:vertical">${escapeHtml(names || '読書\n散歩\n単語\n水分')}</textarea>
      `;
      box.querySelector('#mfTallyTitle').addEventListener('input', (e) => { cfg.title = e.target.value; applyAndRefresh(true); });
      box.querySelector('#mfTallyItems').addEventListener('change', (e) => {
        const lines = e.target.value.split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 6);
        const oldMap = new Map((cfg.habits || []).map(h => [h.name, h]));
        cfg.habits = lines.map(nm => oldMap.get(nm) || { id: nextId(), name: nm, log: {} });
        applyAndRefresh();
      });
      return;
    }
    if (type === 'epigraph') {
      box.innerHTML = `
        <label class="ctrl-label">見出し</label>
        <input class="field-input" id="mfEpiTitle" value="${escapeAttr(cfg.title || 'EPIGRAPH · 寸言')}">
        <label class="ctrl-label">登録リスト（1行1件・「本文 | 出典」形式可）</label>
        <textarea class="field-input" id="mfEpiEntries" rows="5" style="resize:vertical">${escapeHtml(cfg.entries || '')}</textarea>
      `;
      box.querySelector('#mfEpiTitle').addEventListener('input', (e) => { cfg.title = e.target.value; applyAndRefresh(true); });
      box.querySelector('#mfEpiEntries').addEventListener('input', (e) => { cfg.entries = e.target.value; applyAndRefresh(true); });
      return;
    }
    if (type === 'agent') {
      if (typeof renderAgentInspector === 'function') renderAgentInspector(box, cfg);
      return;
    }
    if (type === 'timetable') {
      box.innerHTML = `
        ${HAS_ANDROID_BRIDGE ? `<button class="action-btn primary" id="mfTtPerm" type="button" style="width:100%;margin-bottom:6px">Googleカレンダー連携を許可（直近5件）</button>` : ''}
        <label class="ctrl-label">手動時刻表（未連携時・1行「09:30 会議」形式）</label>
        <textarea class="field-input" id="mfTtManual" rows="4" style="resize:vertical" placeholder="09:00 朝の読書&#10;13:30 演習&#10;18:00 散歩">${escapeHtml(cfg.manualItems || '')}</textarea>
      `;
      box.querySelector('#mfTtPerm')?.addEventListener('click', () => window.AndroidBridge?.requestCalendarPermission?.());
      box.querySelector('#mfTtManual').addEventListener('input', (e) => { cfg.manualItems = e.target.value; applyAndRefresh(true); });
      return;
    }
    if (type === 'portal') {
      if (!cfg.targetId) cfg.targetId = 'sub_' + nextId();
      box.innerHTML = `<label class="ctrl-label">子階層の名称</label><input class="field-input" id="mfPortTitle" value="${escapeAttr(cfg.title || '書庫面')}"><label class="ctrl-label">副題（英語等）</label><input class="field-input" id="mfPortSub" value="${escapeAttr(cfg.subtitle || 'NESTED FOLIO ↗')}">`;
      box.querySelector('#mfPortTitle').addEventListener('input', (e) => { cfg.title = e.target.value; applyAndRefresh(); });
      box.querySelector('#mfPortSub').addEventListener('input', (e) => { cfg.subtitle = e.target.value; applyAndRefresh(); });
    }
  }

  document.querySelectorAll('#segModType1 .seg-btn, #segModType2 .seg-btn, #segModType3 .seg-btn, #segModType4 .seg-btn, #segModType5 .seg-btn').forEach(b => b.addEventListener('click', () => {
    if (!editingNode) return;
    const prevType = editingNode.type;
    const nextType = b.dataset.type;
    editingNode.type = nextType;
    if (nextType !== prevType) {
      const defaults = (typeof makeDefaultConfigForType === 'function') ? makeDefaultConfigForType(nextType) : {};
      if (nextType === 'shelf') {
        editingNode.rules = 'horiz';
        if (!Array.isArray(editingNode.config?.items)) editingNode.config = defaults;
      } else {
        editingNode.config = { ...defaults, ...(editingNode.config || {}) };
        if (['article', 'chronometer', 'tally', 'timetable', 'dispatch', 'gauge', 'epigraph', 'agent'].includes(nextType)) {
          editingNode.rules = 'none';
        }
      }
    }
    applyAndRefresh(); syncModInspector(); playSfx('snap');
  }));
  document.querySelectorAll('#segLeafRules .seg-btn').forEach(b => b.addEventListener('click', () => { if (!editingNode) return; editingNode.rules = b.dataset.rule; applyAndRefresh(); syncModInspector(); playSfx('tap'); }));
  const _rngLeafAlpha = document.getElementById('rngLeafAlpha');
  _rngLeafAlpha.addEventListener('input', (e) => { if (!editingNode) return; const p = Number(e.target.value); editingNode.alpha = p / 100; document.getElementById('modAlphaVal').textContent = `${p}%`; applyAndRefresh(true); });
  bindSliderPeek(_rngLeafAlpha);

  // =========================================================
  // 4-DIRECTION FLICKS + DISMISSIBLE TOAST + TUNER WIRING
  // =========================================================
  // v43: Native-Feel 1:1 Live Neighbor Page Swipe Engine (Pure 2D GPU translate3d + Zero-Rebuild Cache)
  let suppressBoardClickUntil = 0;
  let bGesture = null;
  let mGesture = null;
  let isSwipeSettling = false;
  let swipeSettleTimer = null;
  let dragRafId = 0;
  let pendingDragDx = 0;
  let activeSwipeNeighbor = null; // { dir: 1|-1, depth, stack, isNewExtra, entry }

  function getSwipeTarget(dir) {
    if (dir > 0) {
      const list = getActiveRootFolios();
      const curIdx = list.indexOf(state.depth);
      if (curIdx >= 0 && curIdx < list.length - 1) {
        return { dir: 1, depth: list[curIdx + 1], stack: [], isNewExtra: false };
      }
      const nextNum = (list.length ? list[list.length - 1] : 0) + 1;
      return { dir: 1, depth: nextNum, stack: [], isNewExtra: true };
    }
    if (dir < 0) {
      if (state.boardStack.length > 0) {
        return { dir: -1, depth: state.depth, stack: state.boardStack.slice(0, -1), isNewExtra: false };
      }
      const list = getActiveRootFolios();
      const curIdx = list.indexOf(state.depth);
      if (curIdx > 0) {
        return { dir: -1, depth: list[curIdx - 1], stack: [], isNewExtra: false };
      }
      return null;
    }
    return null;
  }

  function clearSwipeNeighbor() {
    if (boardNeighborEl) {
      boardNeighborEl.classList.remove('is-visible', 'is-scrubbing');
      boardNeighborEl.style.transition = 'none';
      boardNeighborEl.style.transform = '';
      boardNeighborEl.innerHTML = '';
    }
    activeSwipeNeighbor = null;
  }

  function ensureSwipeNeighbor(dir) {
    if (!boardNeighborEl) return null;
    if (activeSwipeNeighbor && activeSwipeNeighbor.dir === dir) return activeSwipeNeighbor;
    clearSwipeNeighbor();
    const target = getSwipeTarget(dir);
    if (!target) return null;
    const rect = boardWrap.getBoundingClientRect();
    const W = Math.max(240, rect.width), H = Math.max(240, rect.height);
    const entry = getOrBuildFolioEntry(target.depth, target.stack, W, H, false);
    syncEntryBadgesIfNeeded(entry);
    if (!entry.weathersDrawn && entry.weathers.length) {
      entry.weathers.forEach(item => drawWeatherCurve(item.canvas, item.seed, null, item.hpa));
      entry.weathersDrawn = true;
    }
    boardNeighborEl.innerHTML = '';
    boardNeighborEl.appendChild(entry.el);
    restorePageScroll(entry.el);
    boardNeighborEl.classList.add('is-visible', 'is-scrubbing');
    hydrateLazyIconsInContainer(entry.el);
    activeSwipeNeighbor = { ...target, entry };
    return activeSwipeNeighbor;
  }

  const canSwipeTarget = (target) => {
    if (state.isEditMode || state.isAnimating || isSwipeSettling) return false;
    if (viewer && viewer.classList.contains('is-open')) return false;
    if (document.querySelector('.sheet-backdrop.is-open, .concordance-overlay.is-open')) return false;
    if (target && target.closest && target.closest('.bsp-rule, input, textarea, select')) return false;
    return true;
  };

  const renderBoardDragFrame = () => {
    dragRafId = 0;
    const dx = pendingDragDx;
    const bw = Math.max(240, boardWrap.clientWidth || window.innerWidth);
    const dir = dx < 0 ? 1 : (dx > 0 ? -1 : 0);
    const neighbor = dir !== 0 ? ensureSwipeNeighbor(dir) : null;
    const atWall = (dir !== 0 && !neighbor);
    const moveX = atWall ? (dx * 0.24) : Math.max(-bw, Math.min(bw, dx));
    boardEl.classList.add('is-scrubbing');
    boardEl.style.transform = `translate3d(${moveX.toFixed(1)}px, 0, 0)`;
    if (neighbor && boardNeighborEl) {
      const offset = dir > 0 ? (moveX + bw) : (moveX - bw);
      boardNeighborEl.classList.add('is-scrubbing');
      boardNeighborEl.style.transform = `translate3d(${offset.toFixed(1)}px, 0, 0)`;
    }
  };

  const applyBoardDragVisual = (dx) => {
    pendingDragDx = dx;
    if (!dragRafId) dragRafId = requestAnimationFrame(renderBoardDragFrame);
  };

  let pendingSwipeFinalize = null;
  const finalizePendingSwipeSettle = () => {
    if (swipeSettleTimer) { clearTimeout(swipeSettleTimer); swipeSettleTimer = null; }
    if (typeof pendingSwipeFinalize === 'function') {
      const fn = pendingSwipeFinalize;
      pendingSwipeFinalize = null;
      fn();
    }
  };

  const commitSwipeNeighbor = (neighbor) => {
    if (!neighbor) return;
    if (neighbor.isNewExtra) {
      state.deletedFolios = (state.deletedFolios || []).filter(n => n !== neighbor.depth);
      if (!state.extraFolios.includes(neighbor.depth)) state.extraFolios.push(neighbor.depth);
    }
    state.depth = neighbor.depth;
    state.boardStack = neighbor.stack.slice();
    state.selectedLeafId = null;

    const committedEntry = neighbor.entry;
    boardEl.classList.remove('is-scrubbing', 'is-settling');
    if (boardNeighborEl) boardNeighborEl.classList.remove('is-scrubbing', 'is-settling');
    boardEl.style.transition = 'none';
    boardEl.style.transform = 'none';
    boardEl.style.opacity = '1';
    void boardEl.offsetWidth;
    activateFolioEntry(committedEntry, true);
    clearSwipeNeighbor();
    isSwipeSettling = false;
    pendingSwipeFinalize = null;
    requestAnimationFrame(() => { boardEl.style.transition = ''; });
    scheduleSaveState(250);
  };

  const resetBoardDragVisual = (animated = true) => {
    if (dragRafId) { cancelAnimationFrame(dragRafId); dragRafId = 0; }
    if (swipeSettleTimer) { clearTimeout(swipeSettleTimer); swipeSettleTimer = null; }
    pendingSwipeFinalize = null;
    const bw = Math.max(240, boardWrap.clientWidth || window.innerWidth);
    boardEl.classList.remove('is-scrubbing');
    if (boardNeighborEl) boardNeighborEl.classList.remove('is-scrubbing');

    const doInstantReset = !animated || state.mech === 'instant';
    if (!doInstantReset) {
      isSwipeSettling = true;
      const ease = 'transform 165ms cubic-bezier(0.22, 1, 0.36, 1)';
      boardEl.classList.add('is-settling');
      boardEl.style.transition = ease;
      boardEl.style.transform = 'translate3d(0, 0, 0)';
      if (activeSwipeNeighbor && boardNeighborEl) {
        const restX = activeSwipeNeighbor.dir > 0 ? bw : -bw;
        boardNeighborEl.classList.add('is-settling');
        boardNeighborEl.style.transition = ease;
        boardNeighborEl.style.transform = `translate3d(${restX}px, 0, 0)`;
      }
      const finishReset = () => {
        swipeSettleTimer = null;
        pendingSwipeFinalize = null;
        isSwipeSettling = false;
        boardEl.classList.remove('is-settling');
        if (boardNeighborEl) boardNeighborEl.classList.remove('is-settling');
        boardEl.style.transition = 'none';
        boardEl.style.transform = 'none';
        clearSwipeNeighbor();
        requestAnimationFrame(() => { boardEl.style.transition = ''; });
      };
      pendingSwipeFinalize = finishReset;
      swipeSettleTimer = setTimeout(finishReset, 175);
    } else {
      isSwipeSettling = false;
      boardEl.classList.remove('is-settling');
      if (boardNeighborEl) boardNeighborEl.classList.remove('is-settling');
      boardEl.style.transition = 'none';
      boardEl.style.transform = 'none';
      clearSwipeNeighbor();
      requestAnimationFrame(() => { boardEl.style.transition = ''; });
    }
  };

  const finishBoardGesture = (dx, dy, dt, vx, startTarget, lockedAxis = null) => {
    if (dragRafId) { cancelAnimationFrame(dragRafId); dragRafId = 0; }
    const bw = Math.max(240, boardWrap.clientWidth || window.innerWidth);
    const ax = Math.abs(dx), ay = Math.abs(dy);
    if (ax > 12 || ay > 12) suppressBoardClickUntil = Date.now() + 340;

    // v51: Combine smoothed instantaneous velocity + average flick velocity so 1-frame finger pause on lift never pulls back!
    const avgVx = dx / Math.max(1, dt);
    const sameDirFast = (Math.abs(vx) > 0.20 && (vx * dx > 0)) || Math.abs(avgVx) > 0.20;
    const passesDist = ax > Math.min(52, bw * 0.14);
    const passesFlick = ax > 18 && dt < 480 && sameDirFast;

    // v52: Once touchmove already locked axis === 'x', never re-reject curved thumb swipes on ax vs ay!
    const isHorizCommit = lockedAxis === 'x' ? (ax > 10) : (ax >= ay * 1.02);
    if (isHorizCommit && (passesDist || passesFlick)) {
      const goingNext = dx < 0;
      const dir = goingNext ? 1 : -1;
      const hadNeighbor = Boolean(activeSwipeNeighbor && activeSwipeNeighbor.dir === dir);
      const neighbor = ensureSwipeNeighbor(dir);
      if (neighbor && boardNeighborEl) {
        // v51: In instant (no-motion) mode, commit synchronously in 0ms with zero pull-back or settle lock!
        if (state.mech === 'instant') {
          playSfx('tap', 0);
          commitSwipeNeighbor(neighbor);
          return;
        }
        // If neighbor was just mounted (fast flick before rAF ran), place it offscreen first and reflow so it slides in cleanly
        if (!hadNeighbor) {
          const curMoveX = Math.max(-bw, Math.min(bw, dx));
          boardEl.classList.add('is-scrubbing');
          boardNeighborEl.classList.add('is-scrubbing');
          boardEl.style.transform = `translate3d(${curMoveX.toFixed(1)}px, 0, 0)`;
          boardNeighborEl.style.transform = `translate3d(${(dir > 0 ? curMoveX + bw : curMoveX - bw).toFixed(1)}px, 0, 0)`;
          void boardNeighborEl.offsetWidth;
        }
        isSwipeSettling = true;
        const remaining = Math.max(0, bw - Math.min(bw, ax));
        const effSpeed = Math.max(Math.abs(vx), Math.abs(avgVx));
        const speedBoost = Math.min(0.45, effSpeed * 0.18);
        const dur = Math.max(115, Math.min(200, Math.round((remaining / bw) * 225 * (1 - speedBoost))));
        const ease = `transform ${dur}ms cubic-bezier(0.22, 1, 0.36, 1)`;

        boardEl.classList.remove('is-scrubbing');
        boardNeighborEl.classList.remove('is-scrubbing');
        boardEl.classList.add('is-settling');
        boardNeighborEl.classList.add('is-settling');
        boardEl.style.transition = ease;
        boardNeighborEl.style.transition = ease;
        boardEl.style.transform = `translate3d(${goingNext ? -bw : bw}px, 0, 0)`;
        boardNeighborEl.style.transform = 'translate3d(0, 0, 0)';
        playSfx('tap', 0);

        const doCommit = () => commitSwipeNeighbor(neighbor);
        pendingSwipeFinalize = doCommit;
        swipeSettleTimer = setTimeout(doCommit, dur + 10);
        return;
      }
    }
    resetBoardDragVisual(true);
    const insideScroll = startTarget && startTarget.closest && startTarget.closest('.shelf-scroll, .art-body, .disp-wrap, .tally-list, .tt-list, .agent-scroll-body');
    if (!insideScroll && ay > ax * 1.25 && ay > 54 && dt < 520) {
      if (dy < 0) openIndexSheet();
      else if (typeof openConcordance === 'function') openConcordance();
      else openIndexSheet();
    }
  };

  boardWrap.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { bGesture = null; return; }
    if (isSwipeSettling) finalizePendingSwipeSettle();
    if (!canSwipeTarget(e.target)) { bGesture = null; return; }
    const t = e.touches[0];
    bGesture = { x0: t.clientX, y0: t.clientY, lastX: t.clientX, lastT: Date.now(), t0: Date.now(), vx: 0, dx: 0, dy: 0, axis: null, target: e.target };
  }, { passive: true });

  boardWrap.addEventListener('touchmove', (e) => {
    if (!bGesture || e.touches.length !== 1) return;
    const t = e.touches[0];
    const now = Date.now();
    const dx = t.clientX - bGesture.x0;
    const dy = t.clientY - bGesture.y0;
    const dtStep = Math.max(1, now - bGesture.lastT);
    const stepDx = t.clientX - bGesture.lastX;
    if (Math.abs(stepDx) >= 1) {
      const instV = stepDx / dtStep;
      bGesture.vx = bGesture.vx ? (bGesture.vx * 0.45 + instV * 0.55) : instV;
    }
    bGesture.lastX = t.clientX;
    bGesture.lastT = now;
    bGesture.dx = dx;
    bGesture.dy = dy;

    if (!bGesture.axis && Math.hypot(dx, dy) > 8) {
      if (Math.abs(dx) >= Math.abs(dy) * 1.02) bGesture.axis = 'x';
      else bGesture.axis = 'y';
    }
    if (bGesture.axis === 'x') {
      e.preventDefault();
      applyBoardDragVisual(dx);
    }
  }, { passive: false });

  boardWrap.addEventListener('touchend', () => {
    if (!bGesture) return;
    const g = bGesture;
    bGesture = null;
    finishBoardGesture(g.dx, g.dy, Date.now() - g.t0, g.vx, g.target, g.axis);
  }, { passive: true });

  boardWrap.addEventListener('touchcancel', () => {
    if (!bGesture) return;
    bGesture = null;
    resetBoardDragVisual(true);
  }, { passive: true });

  // Desktop mouse pointer fallback (works on Canvas preview & desktop browsers)
  boardWrap.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || e.button !== 0 || !canSwipeTarget(e.target)) return;
    mGesture = { x0: e.clientX, y0: e.clientY, lastX: e.clientX, lastT: Date.now(), t0: Date.now(), vx: 0, axis: null, target: e.target };
  });
  boardWrap.addEventListener('pointermove', (e) => {
    if (!mGesture || e.pointerType === 'touch') return;
    const now = Date.now();
    const dx = e.clientX - mGesture.x0, dy = e.clientY - mGesture.y0;
    mGesture.vx = (e.clientX - mGesture.lastX) / Math.max(1, now - mGesture.lastT);
    mGesture.lastX = e.clientX; mGesture.lastT = now;
    if (!mGesture.axis && Math.hypot(dx, dy) > 10) mGesture.axis = Math.abs(dx) >= Math.abs(dy) * 1.05 ? 'x' : 'y';
    if (mGesture.axis === 'x') applyBoardDragVisual(dx);
  });
  const endMouseGesture = (e) => {
    if (!mGesture || e.pointerType === 'touch') return;
    const g = mGesture; mGesture = null;
    finishBoardGesture(e.clientX - g.x0, e.clientY - g.y0, Date.now() - g.t0, g.vx, g.target, g.axis);
  };
  boardWrap.addEventListener('pointerup', endMouseGesture);
  boardWrap.addEventListener('pointercancel', () => { if (mGesture) { mGesture = null; resetBoardDragVisual(true); } });
  // Prevent accidental click on plates/tiles right after a horizontal drag
  boardWrap.addEventListener('click', (e) => {
    if (Date.now() < suppressBoardClickUntil) { e.stopPropagation(); e.preventDefault(); }
  }, true);

  let vSwipe = null;
  const isViewerInteractiveTarget = (t) => Boolean(t && t.closest && t.closest('canvas, input, textarea, select, button, .volvelle-wrap, .baro-interactive-box'));
  viewer.addEventListener('touchstart', (e) => {
    if (!viewer.classList.contains('is-open') || e.touches.length !== 1) { vSwipe = null; return; }
    if (isViewerInteractiveTarget(e.target)) { vSwipe = null; return; }
    const t = e.touches[0];
    vSwipe = {
      x: t.clientX,
      y: t.clientY,
      dy: 0,
      dx: 0,
      t0: Date.now(),
      atTop: (viewerContent ? viewerContent.scrollTop <= 2 : true),
      dragging: false
    };
  }, { passive: true });
  viewer.addEventListener('touchmove', (e) => {
    if (!vSwipe || e.touches.length !== 1) return;
    const t = e.touches[0];
    vSwipe.dx = t.clientX - vSwipe.x;
    vSwipe.dy = t.clientY - vSwipe.y;
    if (!vSwipe.atTop) return;
    if (vSwipe.dy > 14 && vSwipe.dy > Math.abs(vSwipe.dx) * 1.15) {
      vSwipe.dragging = true;
      e.preventDefault();
      viewer.style.transition = 'none';
      const dragY = Math.min(220, vSwipe.dy * 0.72);
      viewer.style.transform = `translateY(${dragY.toFixed(1)}px)`;
    }
  }, { passive: false });
  const endViewerTouch = () => {
    if (!vSwipe) return;
    const s = vSwipe;
    vSwipe = null;
    viewer.style.transition = '';
    const dt = Date.now() - s.t0;
    const isFlickDown = s.atTop && s.dy > Math.abs(s.dx) * 1.15 && (s.dy > 58 || (s.dy > 32 && dt < 260));
    viewer.style.transform = '';
    if (isFlickDown) closeViewer();
  };
  viewer.addEventListener('touchend', endViewerTouch, { passive: true });
  viewer.addEventListener('touchcancel', () => {
    vSwipe = null;
    viewer.style.transition = '';
    viewer.style.transform = '';
  }, { passive: true });
  // Mouse pointer fallback for desktop browsers
  let vMouseY = null;
  viewer.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || isViewerInteractiveTarget(e.target)) return;
    vMouseY = e.clientY;
  });
  viewer.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'touch') return;
    if (vMouseY !== null && e.clientY - vMouseY > 68 && (!viewerContent || viewerContent.scrollTop <= 2)) closeViewer();
    vMouseY = null;
  });

  const toastEl = document.getElementById('toast');
  const toastUndoBtn = document.getElementById('toastUndoBtn');
  let toastTimer = null, toastStartX = null;
  function hideToast() { toastEl.classList.remove('is-shown'); if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; } }
  function showToast(msg, undoable = false) {
    document.getElementById('toastMsg').textContent = msg;
    toastUndoBtn.classList.toggle('is-shown', Boolean(undoable && undoStack.length > 0));
    toastEl.classList.add('is-shown');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, undoable ? 5200 : 1800);
  }

  let _armedConfirmEl = null;
  let _armedConfirmTimer = null;
  function clearArmedConfirm() {
    if (_armedConfirmTimer) { clearTimeout(_armedConfirmTimer); _armedConfirmTimer = null; }
    if (_armedConfirmEl) {
      if (_armedConfirmEl.dataset.origLabel != null) {
        _armedConfirmEl.textContent = _armedConfirmEl.dataset.origLabel;
        delete _armedConfirmEl.dataset.origLabel;
      }
      _armedConfirmEl.classList.remove('is-confirm-armed');
      _armedConfirmEl = null;
    }
  }
  function requireSecondTap(btn, armedText, warnToast) {
    if (!btn) return true;
    if (_armedConfirmEl === btn) {
      clearArmedConfirm();
      return true;
    }
    clearArmedConfirm();
    btn.dataset.origLabel = btn.textContent;
    btn.textContent = armedText || 'もう一度タップで実行';
    btn.classList.add('is-confirm-armed');
    _armedConfirmEl = btn;
    _armedConfirmTimer = setTimeout(clearArmedConfirm, 4200);
    playSfx('tap');
    if (warnToast) showToast(warnToast);
    return false;
  }
  toastUndoBtn.addEventListener('click', (e) => { e.stopPropagation(); hideToast(); performUndo(); });
  toastEl.addEventListener('click', hideToast);
  toastEl.addEventListener('pointerdown', (e) => { toastStartX = e.clientX; });
  toastEl.addEventListener('pointerup', (e) => { if (toastStartX !== null && Math.abs(e.clientX - toastStartX) > 20) hideToast(); toastStartX = null; });

  function openSheet(id) { closeAllSheets(); document.getElementById(id).classList.add('is-open'); syncBoardMediaPlayback(); playSfx('tap'); }
  function closeAllSheets() {
    clearArmedConfirm();
    document.querySelectorAll('.sheet-backdrop').forEach(s => {
      s.classList.remove('is-open', 'is-peek', 'is-slider-peek', 'is-kb-open');
      const pnl = s.querySelector('.sheet-panel');
      if (pnl) { pnl.style.transition = ''; pnl.style.transform = ''; }
    });
    const pk = document.getElementById('btnPeekMod');
    if (pk) pk.classList.remove('is-active');
    document.querySelectorAll('.sheet-body.is-kb-open').forEach(b => b.classList.remove('is-kb-open'));
    if (typeof window.closeImeDock === 'function') window.closeImeDock(true);
    if (typeof stopUnsealCountdown === 'function') stopUnsealCountdown();
    syncBoardMediaPlayback();
  }
  function bindSliderPeek(el) {
    if (!el || el.dataset.peekBound) return;
    el.dataset.peekBound = '1';
    const onDown = () => { const m = document.getElementById('modSheet'); if (m && m.classList.contains('is-open')) m.classList.add('is-slider-peek'); };
    const onUp = () => { const m = document.getElementById('modSheet'); if (m) m.classList.remove('is-slider-peek'); };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('touchstart', onDown, { passive: true });
    el.addEventListener('touchend', onUp, { passive: true });
    el.addEventListener('touchcancel', onUp, { passive: true });
  }
  (() => {
    const btnPeek = document.getElementById('btnPeekMod');
    const modSheetEl = document.getElementById('modSheet');
    if (btnPeek && modSheetEl) {
      btnPeek.addEventListener('click', (e) => {
        e.stopPropagation();
        const active = modSheetEl.classList.toggle('is-peek');
        btnPeek.classList.toggle('is-active', active);
        playSfx('tap');
      });
    }
    // v57/v77: Keyboard-Top Virtual Input Dock (#imeInputDock) with Android Tablet IME Inset Sync
    const imeDock = document.getElementById('imeInputDock');
    const imeLabel = document.getElementById('imeDockLabel');
    const imeInput = document.getElementById('imeDockInput');
    const imeTextarea = document.getElementById('imeDockTextarea');
    const imeCancel = document.getElementById('imeDockCancel');
    const imeConfirm = document.getElementById('imeDockConfirm');
    let _imeTarget = null;
    let _imeOrigVal = '';
    let _imeActiveBackdrop = null;
    let _imeSwitching = false;
    let _nativeImeBottomDp = 0;
    let _nativeImeVisible = false;
    let _imeKbWasOpen = false;

    const getEffectiveImeHeight = () => {
      let vvGap = 0;
      if (window.visualViewport) {
        const vv = window.visualViewport;
        vvGap = Math.max(0, Math.round(window.innerHeight - (vv.height + vv.offsetTop)));
      }
      return Math.max(_nativeImeBottomDp, vvGap);
    };

    const syncImeDockPosition = () => {
      if (!imeDock || !imeDock.classList.contains('is-open')) return;
      const bottomGap = getEffectiveImeHeight();
      if (bottomGap > 40) {
        imeDock.classList.remove('is-top-fallback');
        imeDock.style.bottom = `${Math.round(bottomGap)}px`;
      } else {
        imeDock.classList.add('is-top-fallback');
        imeDock.style.bottom = 'auto';
      }
    };

    window.meridianOnImeInsetsChanged = (dp, visible) => {
      const nextDp = Math.max(0, Math.round(Number(dp) || 0));
      const nextVis = Boolean(visible) && nextDp > 0;
      const wasVis = _nativeImeVisible;
      _nativeImeBottomDp = nextVis ? nextDp : 0;
      _nativeImeVisible = nextVis;
      if (nextVis) _imeKbWasOpen = true;
      syncImeDockPosition();
      if (wasVis && !nextVis && imeDock && imeDock.classList.contains('is-open') && !_imeSwitching) {
        _imeKbWasOpen = false;
        window.closeImeDock(true);
      }
    };

    const resolveImeFieldLabel = (el) => {
      if (!el) return 'INPUT';
      if (el.getAttribute && el.getAttribute('aria-label')) return el.getAttribute('aria-label');
      const prev = el.previousElementSibling;
      if (prev && prev.classList && prev.classList.contains('ctrl-label-row')) {
        const lbl = prev.querySelector('.ctrl-label');
        if (lbl && lbl.textContent.trim()) return lbl.textContent.trim();
      }
      if (el.placeholder) return el.placeholder.slice(0, 32);
      return el.tagName === 'TEXTAREA' ? 'TEXT ENTRY' : 'INPUT';
    };

    window.closeImeDock = (commit = true) => {
      if (!imeDock) return;
      const target = _imeTarget;
      const orig = _imeOrigVal;
      const backdrop = _imeActiveBackdrop;
      _imeTarget = null;
      _imeActiveBackdrop = null;
      _imeKbWasOpen = false;
      imeDock.classList.remove('is-open', 'is-top-fallback');
      imeDock.setAttribute('aria-hidden', 'true');
      imeDock.style.bottom = '0px';
      if (backdrop) backdrop.classList.remove('is-ime-docked');
      if (target) {
        const activeField = (imeTextarea && imeTextarea.style.display !== 'none') ? imeTextarea : imeInput;
        if (!commit) {
          target.value = orig;
          try { target.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
        } else if (activeField) {
          target.value = activeField.value;
          try { target.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
        }
        try { target.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
        const shouldDispatchEnter = commit && (
          (target.dataset && target.dataset.imeSubmit === '1') ||
          target.id === 'concordanceInput' ||
          target.id === 'telegraphInput' ||
          target.id === 'unsealKeyInput'
        );
        if (shouldDispatchEnter && String(target.value || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim()) {
          try { target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); } catch (_) {}
          if (target.dataset && target.dataset.imeSubmit === '1') target.value = '';
        }
        try { target.blur(); } catch (_) {}
      }
      if (imeInput) { imeInput.value = ''; imeInput.blur(); }
      if (imeTextarea) { imeTextarea.value = ''; imeTextarea.blur(); }
    };

    const openImeDockFor = (el) => {
      if (!imeDock || !el || _imeSwitching) return;
      if (imeDock.classList.contains('is-open') && _imeTarget === el) return;
      if (el.id === 'imeDockInput' || el.id === 'imeDockTextarea') return;
      if (el.readOnly || el.disabled) return;
      const isTextArea = el.tagName === 'TEXTAREA';
      const isTextInput = el.tagName === 'INPUT' && /^(text|url|search|email|tel|number|password|)$/i.test(el.type || 'text');
      if (!isTextArea && !isTextInput) return;

      const sheetBody = el.closest && el.closest('.sheet-body');

      // Commit previous input before switching to a new target
      if (imeDock.classList.contains('is-open') && _imeTarget && _imeTarget !== el) {
        const prev = _imeTarget;
        const prevField = (imeTextarea && imeTextarea.style.display !== 'none') ? imeTextarea : imeInput;
        if (prevField) {
          prev.value = prevField.value;
          try { prev.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
          try { prev.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
        }
      }

      _imeSwitching = true;
      _imeTarget = el;
      _imeOrigVal = el.value || '';
      _imeActiveBackdrop = sheetBody ? sheetBody.closest('.sheet-backdrop') : null;
      if (imeLabel) imeLabel.textContent = resolveImeFieldLabel(el);

      const activeField = isTextArea ? imeTextarea : imeInput;
      const hiddenField = isTextArea ? imeInput : imeTextarea;
      if (hiddenField) hiddenField.style.display = 'none';
      if (activeField) {
        activeField.style.display = 'block';
        activeField.value = _imeOrigVal;
        activeField.placeholder = el.placeholder || '';
        if (!isTextArea) activeField.type = (el.type === 'url' || el.type === 'email' || el.type === 'number' || el.type === 'password') ? el.type : 'text';
      }
      if (_imeActiveBackdrop) _imeActiveBackdrop.classList.add('is-ime-docked');
      imeDock.classList.add('is-open');
      imeDock.setAttribute('aria-hidden', 'false');
      syncImeDockPosition();
      setTimeout(() => {
        if (activeField) {
          activeField.focus();
          try { const len = activeField.value.length; activeField.setSelectionRange(len, len); } catch (_) {}
        }
        syncImeDockPosition();
        _imeSwitching = false;
      }, 20);
    };

    const bindDockMirror = (fieldEl, isMulti) => {
      if (!fieldEl) return;
      fieldEl.addEventListener('input', () => {
        if (!_imeTarget) return;
        _imeTarget.value = fieldEl.value;
        try { _imeTarget.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
      });
      if (!isMulti) {
        fieldEl.addEventListener('keydown', (e) => {
          if (e.isComposing || e.keyCode === 229) return;
          if (e.key === 'Enter') { e.preventDefault(); window.closeImeDock(true); }
          if (e.key === 'Escape') { e.preventDefault(); window.closeImeDock(false); }
        });
      }
    };
    bindDockMirror(imeInput, false);
    bindDockMirror(imeTextarea, true);
    if (imeConfirm) imeConfirm.addEventListener('click', () => { window.closeImeDock(true); playSfx('tap'); });
    if (imeCancel) imeCancel.addEventListener('click', () => { window.closeImeDock(false); playSfx('tap'); });

    window._meridianOpenImeDock = openImeDockFor;
    document.addEventListener('focusin', (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) {
        openImeDockFor(t);
      }
    });
    const onImeViewportChange = () => {
      syncImeDockPosition();
      if (!imeDock || !imeDock.classList.contains('is-open') || _imeSwitching) { _imeKbWasOpen = false; return; }
      const kbH = getEffectiveImeHeight();
      if (kbH > 100) _imeKbWasOpen = true;
      else if (_imeKbWasOpen && kbH < 50 && !_nativeImeVisible) {
        _imeKbWasOpen = false;
        window.closeImeDock(true);
      }
    };
    document.addEventListener('pointerdown', (e) => {
      if (!imeDock || !imeDock.classList.contains('is-open') || _imeSwitching) return;
      if (imeDock.contains(e.target)) return;
      if (_imeTarget && _imeTarget === e.target) return;
      window.closeImeDock(true);
    }, true);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', onImeViewportChange);
      window.visualViewport.addEventListener('scroll', onImeViewportChange);
    }
  })();
  function safeEvalMath(expr) {
    const clean = expr.replace(/\s+/g, '');
    if (!/^[0-9+\-*/().]+$/.test(clean) || !/[+\-*/]/.test(clean)) return null;
    try {
      const val = Function(`"use strict"; return (${clean});`)();
      if (typeof val === 'number' && Number.isFinite(val)) return val;
    } catch (_) {}
    return null;
  }

  function renderClassifiedDirectory(query = '') {
    const q = query.trim().toLowerCase();
    const calcBox = document.getElementById('telegraphCalc');
    const ans = safeEvalMath(q);
    if (ans !== null) {
      document.getElementById('telegraphExpr').textContent = q;
      document.getElementById('telegraphAns').textContent = `= ${Number(ans.toFixed(4)).toLocaleString()}`;
      calcBox.classList.add('is-shown');
    } else {
      calcBox.classList.remove('is-shown');
    }

    const bindIndexLongPress = (el, app) => {
      let lpTimer = null, lpX = 0, lpY = 0, lpFired = false;
      const cancel = () => { if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; } };
      const trigger = () => {
        lpFired = true;
        playSfx('snap');
        try { if (navigator.vibrate) navigator.vibrate(16); } catch (_) {}
        if (typeof openAppContextMenu === 'function') openAppContextMenu(null, -1, app, app.pkg || '');
      };
      el.addEventListener('touchstart', (ev) => {
        lpFired = false;
        if (ev.touches.length !== 1) return;
        lpX = ev.touches[0].clientX; lpY = ev.touches[0].clientY;
        cancel();
        lpTimer = setTimeout(() => { lpTimer = null; if (el.isConnected) trigger(); }, 440);
      }, { passive: true });
      el.addEventListener('touchmove', (ev) => {
        if (!lpTimer || !ev.touches.length) return;
        if (Math.hypot(ev.touches[0].clientX - lpX, ev.touches[0].clientY - lpY) > 10) cancel();
      }, { passive: true });
      el.addEventListener('touchend', cancel, { passive: true });
      el.addEventListener('touchcancel', cancel, { passive: true });
      el.addEventListener('contextmenu', (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        cancel();
        if (!lpFired) trigger();
      });
      return () => {
        if (lpFired) { lpFired = false; return true; }
        return false;
      };
    };

    // Render MRU strip (Recent Type) when enabled & query is empty, excluding hidden/sealed/uninstalled apps
    const mruSec = document.getElementById('mruSection');
    const mruStrip = document.getElementById('mruStrip');
    if (mruSec && mruStrip) {
      const showMru = state.showRecentApps !== false;
      const validMru = (showMru && !q && Array.isArray(state.recentApps))
        ? state.recentApps
            .map(r => APP_CATALOG.find(a => (r.pkg && a.pkg === r.pkg) || (r.id && a.id === r.id) || (r.url && a.url === r.url)))
            .filter(a => a && !isAppHidden(a))
            .slice(0, 6)
        : [];
      mruSec.style.display = validMru.length ? '' : 'none';
      mruStrip.innerHTML = '';
      validMru.forEach((app, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mru-chip';
        const iconUrl = getNativeCopperplateIcon(app.pkg || '');
        btn.innerHTML = iconUrl
          ? `<img class="mru-chip-icon" src="${iconUrl}" alt=""><span class="mru-chip-name">${escapeHtml(app.name)}</span>`
          : `<span class="mru-chip-glyph">${escapeHtml((app.glyph || 'A').slice(0, 2))}</span><span class="mru-chip-name">${escapeHtml(app.name)}</span>`;
        const mImg = btn.querySelector('img.mru-chip-icon');
        if (mImg) mImg.addEventListener('error', () => { const sp = document.createElement('span'); sp.className = 'mru-chip-glyph'; sp.textContent = (app.glyph || 'A').slice(0, 2); mImg.replaceWith(sp); }, { once: true });
        const wasLongPress = bindIndexLongPress(btn, app);
        btn.addEventListener('click', () => {
          if (wasLongPress()) return;
          closeAllSheets(); playSfx('musica', idx);
          recordRecentApp(app);
          if (launchNativeOrUrl(app.url, app.name, app.pkg)) return;
          openLeafViewer(null, { type: 'app', config: { glyph: app.glyph, name: app.name, url: app.url || '' } });
        });
        mruStrip.appendChild(btn);
      });
    }

    const grid = document.getElementById('classifiedGrid');
    grid.innerHTML = '';
    const filtered = APP_CATALOG.filter(a => !isAppHidden(a) && (!q || (a.name || '').toLowerCase().includes(q) || (a.cat || '').toLowerCase().includes(q) || (a.glyph || '').toLowerCase().includes(q) || (a.pkg || '').toLowerCase().includes(q) || (a.url || '').toLowerCase().includes(q)));
    document.getElementById('classifiedCount').textContent = `${filtered.length} APPS`;
    filtered.forEach((app, idx) => {
      const card = document.createElement('button');
      card.type = 'button'; card.className = 'classified-card';
      const bCnt = app.pkg && androidBadges[app.pkg] ? androidBadges[app.pkg] : 0;
      const bTag = bCnt > 0 ? ` [${bCnt}]` : '';
      const iconUrl = app.pkg ? getNativeCopperplateIcon(app.pkg) : '';
      const glyphHtml = iconUrl
        ? `<img class="mru-chip-icon" src="${iconUrl}" alt="" loading="lazy">`
        : `<span class="classified-glyph">${escapeHtml(app.glyph)}</span>`;
      card.innerHTML = `${glyphHtml}<span class="classified-meta"><span class="classified-name">${escapeHtml(app.name)}${bTag}</span><span class="classified-cat">${escapeHtml(app.cat || 'APP')}</span></span>`;
      const cImg = card.querySelector('img.mru-chip-icon');
      if (cImg) cImg.addEventListener('error', () => { const sp = document.createElement('span'); sp.className = 'classified-glyph'; sp.textContent = (app.glyph || 'A').slice(0, 2); cImg.replaceWith(sp); }, { once: true });
      const wasLongPress = bindIndexLongPress(card, app);
      card.addEventListener('click', () => {
        if (wasLongPress()) return;
        closeAllSheets(); playSfx('musica', idx);
        recordRecentApp(app);
        if (launchNativeOrUrl(app.url, app.name, app.pkg)) return;
        openLeafViewer(null, { type: 'app', config: { glyph: app.glyph, name: app.name, url: app.url || '' } });
      });
      grid.appendChild(card);
    });
    renderHiddenAppsRestoreList();
  }

  document.querySelectorAll('[data-idx-tab]').forEach(tab => tab.addEventListener('click', () => {
    const t = tab.dataset.idxTab;
    document.querySelectorAll('[data-idx-tab]').forEach(x => x.classList.toggle('is-active', x === tab));
    document.getElementById('idxTabApps').style.display = t === 'apps' ? 'flex' : 'none';
    document.getElementById('idxTabFolios').style.display = t === 'folios' ? 'flex' : 'none';
    playSfx('tap');
  }));

  document.getElementById('telegraphInput').addEventListener('input', (e) => {
    renderClassifiedDirectory(e.target.value);
    playSfx('tap');
  });

  function switchMasterEditionOnly(ed, labelText = '') {
    const m = EDITION_META[ed];
    if (!m) return;
    let pausedAuto = false;
    if (state.shell && state.shell.autoEdition) {
      state.shell.autoEdition = false;
      pausedAuto = true;
    }
    state.edition = ed;
    state.font = m.font;
    state.substrate = m.sub;
    state.bleed = m.bleed;
    if (ed !== 'night' && ed !== 'blueprint' && ed !== 'obsidian' && state.shell) state.shell.dayEdition = ed;
    saveState();
    syncVisualTheme();
    syncAutoEditionUi();
    renderBackingSubstrate();
    renderBoard(false);
    if (pausedAuto) {
      showToast(`${labelText || ed.toUpperCase()}へ切替（自動切替をOFFにしました）`);
    } else if (labelText) {
      showToast(`意匠切替：${labelText}（組版は維持）`);
    }
  }

  document.querySelectorAll('#segFocusShift .seg-btn').forEach(b => b.addEventListener('click', () => {
    switchMasterEditionOnly(b.dataset.ed, b.textContent);
    closeAllSheets();
    playSfx('musica', 4);
  }));

  function collectTreeLeaves(node, out = []) {
    if (!node) return out;
    if (node.dir && node.a && node.b) {
      collectTreeLeaves(node.a, out);
      collectTreeLeaves(node.b, out);
      return out;
    }
    out.push(node);
    return out;
  }

  function collectAllLeavesForBoard(boardKey, fallbackDepth = null) {
    const leaves = [];
    const plateCount = Math.max(1, getBoardDensity(boardKey) - 1);
    const isCurrent = String(boardKey) === String(currentBoardKey());
    if (isCurrent) {
      for (let i = 0; i < plateCount; i++) {
        collectTreeLeaves(getPlateTree(state.depth, i), leaves);
      }
      return leaves;
    }
    const prefix = `${boardKey}_`;
    const matchedIdx = [];
    Object.keys(state.layouts).forEach(k => {
      if (k.startsWith(prefix)) {
        const idx = Number(k.slice(prefix.length));
        if (!Number.isNaN(idx)) matchedIdx.push(idx);
      }
    });
    if (matchedIdx.length > 0) {
      matchedIdx.sort((a, b) => a - b).forEach(i => {
        collectTreeLeaves(state.layouts[`${boardKey}_${i}`], leaves);
      });
    } else if (fallbackDepth !== null) {
      for (let i = 0; i < plateCount; i++) {
        collectTreeLeaves(createDefaultTreeForPlate(fallbackDepth, i), leaves);
      }
    }
    return leaves;
  }

  function describeLeafForLedger(node) {
    const cfg = node.config || {};
    const typeMap = {
      article: { badge: '記事', title: cfg.headline || '記事見出し', detail: (cfg.body || '').slice(0, 26) || '活版記事欄' },
      clock:   { badge: '時計', title: cfg.label || 'CHRONOMETER', detail: '懐中時計・ヴォルヴェル' },
      weather: { badge: '気象', title: cfg.city || 'TOYAMA BAY', detail: `${cfg.temp ?? 9}°C · ${cfg.hpa ?? 1018.4} hPa` },
      shelf:   { badge: '棚',   title: cfg.kicker || cfg.title || 'APP SHELF', detail: `${(cfg.items || []).length} 件の活字スタンプ` },
      photo:   { badge: '図版', title: cfg.caption || 'PHOTOGRAVURE', detail: '1-bit 銅版画標本' },
      portal:     { badge: '階層', title: cfg.title || 'SUB-FOLIO', detail: cfg.subtitle || '内部階層入口' },
      memo:       { badge: '電報', title: cfg.title || 'TELEGRAM', detail: `${(cfg.items || []).filter(x => !x.done).length} 件の未完了メモ` },
      almanac:    { badge: '暦',   title: 'ALMANAC · 暦と予定', detail: '月齢・日没・直近予定1件' },
      phonograph: { badge: '音楽', title: 'PHONOGRAPH · 蓄音機', detail: '再生中ジャケット1bit表示' },
      dispatch:   { badge: '通知', title: cfg.title || 'DISPATCH · 電信抄録', detail: '新着通知・郵便配達モード' },
      chronometer:{ badge: '計時', title: 'CHRONOMETER · 航海計', detail: 'タイマー・ストップウォッチ' },
      gauge:      { badge: '計器', title: 'GAUGE · 検針盤', detail: '電池・通信・空き容量' },
      tally:      { badge: '日課', title: cfg.title || 'TALLY · 日課', detail: `${(cfg.habits || []).length} 件の習慣` },
      epigraph:   { badge: '寸言', title: cfg.title || 'EPIGRAPH · 寸言', detail: '抜粋・名言欄' },
      timetable:  { badge: '予定', title: 'TIMETABLE · 時刻表', detail: 'カレンダー・予定リスト' },
      agent:      { badge: 'AI',   title: `AGENT · ${cfg.agentName || 'MUSE'}`, detail: 'AIエージェント報告盤' }
    };
    return typeMap[node.type] || { badge: '区画', title: node.type || 'MODULE', detail: '' };
  }

  function makeDefaultConfigForType(type) {
    const d = FOLIO_DISPATCHES[state.depth % FOLIO_DISPATCHES.length];
    if (type === 'article') return { kicker: 'ARTICLE', sideTag: 'EDITION', headline: 'NEW COLUMN', headlineJp: '', body: '組版モードまたは「この枠を編集」からサイトURL・RSSを設定できます。', seed: state.depth + 1 };
    if (type === 'clock') return { label: 'TOYAMA · JST' };
    if (type === 'weather') return { city: d.city || 'TOYAMA', temp: d.temp ?? 9, hpa: d.hpa ?? 1018.4, note: d.note || '視程良好', seed: state.depth + 1 };
    if (type === 'shelf') return { kicker: 'APP SHELF', hAlign: 'left', vAlign: 'bottom', sqSize: 40, items: APP_CATALOG.slice(0, 6).map(a => ({ ...a, imgSrc: '' })) };
    if (type === 'photo') return { caption: 'PLATE', filter: 'halftone', seed: Math.floor(Math.random() * 3) };
    if (type === 'memo') return { title: 'TELEGRAM · 三行電報', items: [{ id: nextId(), text: '今日のタスクを1行入力', done: false }] };
    if (type === 'almanac') return { manualTime: '', manualEvent: '' };
    if (type === 'phonograph') return { demoTrack: { active: false } };
    if (type === 'dispatch') return { title: 'DISPATCH · 電信抄録', postalMode: false, postalHours: '12,18,22', urgentFilter: '電話,LINE,メッセージ', allowFilter: '', lastDeliveredAt: 0 };
    if (type === 'chronometer') return { mode: 'timer', running: false, durationMs: 25 * 60 * 1000, remainMs: 25 * 60 * 1000, endAt: 0, swStartAt: 0, swElapsed: 0 };
    if (type === 'gauge') return {};
    if (type === 'tally') return { title: 'TALLY · 日課', habits: [{ id: nextId(), name: '読書', log: {} }, { id: nextId(), name: '散歩', log: {} }, { id: nextId(), name: '単語', log: {} }, { id: nextId(), name: '水分', log: {} }] };
    if (type === 'epigraph') return { title: 'EPIGRAPH · 寸言', offset: 0, entries: '簡潔は知恵の魂である | Shakespeare\n千里の道も一歩から | 老子\nStillness is where clarity begins | Meridian' };
    if (type === 'timetable') return { manualItems: '09:00 朝刊・読書\n13:00 集中作業\n18:00 散歩・振り返り' };
    if (type === 'agent') return { agentName: 'MUSE' };
    if (type === 'portal') {
      return { targetId: 'sub_' + nextId(), title: '新設小面', subtitle: 'タップして開く ↗' };
    }
    return {};
  }

  function addModuleToCurrentBoard(type) {
    const key = currentBoardKey();
    const leaves = collectAllLeavesForBoard(key, state.depth);
    if (!leaves.length) return;
    pushLayoutUndo();
    const targetLeaf = leaves[leaves.length - 1];
    const dir = leaves.length % 2 === 0 ? 'h' : 'v';
    const found = findLeafGlobally(targetLeaf.id);
    if (!found) return;
    const newLeaf = {
      id: nextId(),
      type,
      rules: type === 'shelf' ? 'horiz' : 'none',
      alpha: 1,
      config: makeDefaultConfigForType(type)
    };
    const splitNode = { id: nextId(), dir, ratio: 0.5, a: found.node, b: newLeaf };
    if (!found.parent) state.layouts[found.key] = splitNode;
    else found.parent[found.branch] = splitNode;
    state.selectedLeafId = newLeaf.id;
    saveState();
    renderBoard(false);
    if (document.getElementById('ledgerSheet').classList.contains('is-open')) renderLedgerList();
    if (document.getElementById('indexSheet').classList.contains('is-open')) renderFolioTree();
    const info = describeLeafForLedger(newLeaf);
    showToast(`「${info.badge}：${info.title}」を現在の面に追加しました`, true);
    playSfx('musica', 5);
  }

  function renderLedgerList() {
    const key = currentBoardKey();
    const leaves = collectAllLeavesForBoard(key, state.depth);
    const labelEl = document.getElementById('ledgerBoardLabel');
    const countEl = document.getElementById('ledgerCount');
    const listEl = document.getElementById('ledgerList');
    if (!listEl) return;
    const boardTitle = state.boardStack.length
      ? state.boardStack.map(s => s.title).join(' › ')
      : (EDITION_NAMES[state.depth] || `第${state.depth}面`);
    if (labelEl) labelEl.textContent = boardTitle;
    if (countEl) countEl.textContent = `${leaves.length} PLATES`;
    listEl.innerHTML = '';
    leaves.forEach((leaf, idx) => {
      const info = describeLeafForLedger(leaf);
      const row = document.createElement('div');
      row.className = 'ledger-row';
      row.innerHTML = `
        <div class="ledger-meta">
          <div class="ledger-head">
            <span class="ledger-badge">${String(idx + 1).padStart(2, '0')} ${escapeHtml(info.badge)}</span>
            <span class="ledger-title">${escapeHtml(info.title)}</span>
          </div>
          <span class="ledger-sub">${escapeHtml(info.detail)}</span>
        </div>
        <div class="ledger-actions">
          <button class="ledger-mini-btn" data-act="edit" type="button">編集</button>
          <button class="ledger-mini-btn danger" data-act="del" type="button">削除</button>
        </div>
      `;
      row.querySelector('[data-act="edit"]').addEventListener('click', () => {
        closeAllSheets();
        setEditMode(true, leaf.id);
        openModInspector(leaf.id);
      });
      row.querySelector('[data-act="del"]').addEventListener('click', () => {
        state.selectedLeafId = leaf.id;
        mergeLeaf(leaf.id);
        renderLedgerList();
      });
      listEl.appendChild(row);
    });
  }

  function openLedgerSheet() {
    renderLedgerList();
    openSheet('ledgerSheet');
  }

  function jumpToFolioPath(depth, stackPath) {
    runPythagoraAndCascade(null, () => {
      state.depth = depth;
      state.boardStack = stackPath.map(s => ({ id: s.id, title: s.title }));
      state.selectedLeafId = null;
      renderBoard(state.mech === 'gc-roll', { reuseCache: true });
    });
  }


  function migrateSubFoliosToFlat() {
    if (state.flatMigratedV63) return;
    try {
      const subKeys = new Set();
      Object.keys(state.layouts || {}).forEach(k => {
        const m = /^(sub_[^_]+)_\d+$/.exec(k);
        if (m) subKeys.add(m[1]);
      });
      if (subKeys.size > 0) {
        let maxRoot = 4;
        (state.extraFolios || []).forEach(n => { if (n > maxRoot) maxRoot = n; });
        Object.keys(state.layouts || {}).forEach(k => {
          const m = /^(\d+)_\d+$/.exec(k);
          if (m && Number(m[1]) > maxRoot) maxRoot = Number(m[1]);
        });
        if (!state.folioTitles || typeof state.folioTitles !== 'object') state.folioTitles = {};
        if (!Array.isArray(state.extraFolios)) state.extraFolios = [];
        subKeys.forEach(sk => {
          maxRoot++;
          const newNum = maxRoot;
          Object.keys(state.layouts || {}).forEach(k => {
            if (k.startsWith(sk + '_')) {
              const suffix = k.slice(sk.length + 1);
              state.layouts[`${newNum}_${suffix}`] = state.layouts[k];
              delete state.layouts[k];
            }
          });
          if (!state.extraFolios.includes(newNum)) state.extraFolios.push(newNum);
          if (!state.subFolioRedirects || typeof state.subFolioRedirects !== 'object') state.subFolioRedirects = {};
          state.subFolioRedirects[sk] = newNum;
          state.folioTitles[String(newNum)] = `第${newNum}面：昇格別刷り`;
        });
      }
      state.boardStack = [];
      state.flatMigratedV63 = true;
      saveState();
    } catch (_) {
      state.flatMigratedV63 = true;
    }
  }

  function getActiveRootFolios(includeHidden = false) {
    const del = new Set(Array.isArray(state.deletedFolios) ? state.deletedFolios : []);
    const hid = new Set(includeHidden ? [] : (Array.isArray(state.hiddenFolios) ? state.hiddenFolios : []));
    const set = new Set([0, 1, 2, 3, 4]);
    (Array.isArray(state.extraFolios) ? state.extraFolios : []).forEach(n => { if (n > 0) set.add(n); });
    Object.keys(state.layouts || {}).forEach(k => {
      const m = /^(\d+)_\d+$/.exec(k);
      if (m) set.add(Number(m[1]));
    });
    if (state.depth > 0 && !del.has(state.depth)) set.add(state.depth);
    del.forEach(n => { if (n > 0) set.delete(n); });
    const allArr = Array.from(set);
    const order = Array.isArray(state.folioOrder) ? state.folioOrder : [];
    const ordered = [];
    order.forEach(n => { if (set.has(n) && !ordered.includes(n)) ordered.push(n); });
    allArr.sort((a, b) => a - b).forEach(n => { if (!ordered.includes(n)) ordered.push(n); });
    if (includeHidden) return ordered;
    const vis = ordered.filter(n => !hid.has(n));
    return vis.length ? vis : ordered.slice(0, 1);
  }

  function getResolvedHomeFolio() {
    const vis = getActiveRootFolios(false);
    if (state.autoFolioSchedule) {
      const hr = new Date().getHours();
      const cand = hr >= 5 && hr < 12 ? (state.homeFolioMorning ?? 0) : (hr >= 12 && hr < 19 ? (state.homeFolioDay ?? 0) : (state.homeFolioNight ?? 0));
      if (vis.includes(cand)) return cand;
    }
    const pinned = typeof state.homeFolio === 'number' ? state.homeFolio : 0;
    return vis.includes(pinned) ? pinned : (vis[0] ?? 0);
  }

  function moveFolioInOrder(folioNum, delta) {
    const all = getActiveRootFolios(true);
    const idx = all.indexOf(folioNum);
    const nextIdx = idx + delta;
    if (idx < 0 || nextIdx < 0 || nextIdx >= all.length) return;
    const copy = all.slice();
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    state.folioOrder = copy;
    folioCacheRev++;
    saveState();
    renderBoard(false);
    renderFolioTree();
    playSfx('snap');
  }

  function duplicateRootFolio(srcNum) {
    const all = getActiveRootFolios(true);
    const maxNum = all.reduce((m, n) => Math.max(m, n), 4);
    const newNum = maxNum + 1;
    const reIdTree = (n) => {
      if (!n || typeof n !== 'object') return n;
      n.id = nextId();
      if (n.dir) { reIdTree(n.a); reIdTree(n.b); }
      return n;
    };
    const srcDensity = Number((state.boardDensities && state.boardDensities[String(srcNum)]) || state.density || 6);
    const plateCount = Math.max(1, srcDensity - 1);
    for (let i = 0; i < plateCount; i++) {
      const srcKey = `${srcNum}_${i}`;
      const srcTree = state.layouts[srcKey] || createDefaultTreeForPlate(srcNum, i);
      try {
        state.layouts[`${newNum}_${i}`] = reIdTree(JSON.parse(JSON.stringify(srcTree)));
      } catch (_) {}
    }
    if (state.boardDensities && state.boardDensities[String(srcNum)] != null) state.boardDensities[String(newNum)] = state.boardDensities[String(srcNum)];
    if (state.boardCoreModes && state.boardCoreModes[String(srcNum)] != null) state.boardCoreModes[String(newNum)] = state.boardCoreModes[String(srcNum)];
    if (state.boardCoreRatios && state.boardCoreRatios[String(srcNum)] != null) state.boardCoreRatios[String(newNum)] = state.boardCoreRatios[String(srcNum)];
    if (!Array.isArray(state.extraFolios)) state.extraFolios = [];
    state.extraFolios.push(newNum);
    if (!state.folioTitles || typeof state.folioTitles !== 'object') state.folioTitles = {};
    const baseTitle = (state.folioTitles && state.folioTitles[String(srcNum)]) || EDITION_NAMES[srcNum] || `第${srcNum}面`;
    state.folioTitles[String(newNum)] = `${baseTitle}（複製）`;
    const curOrder = getActiveRootFolios(true);
    const pos = curOrder.indexOf(srcNum);
    curOrder.splice(pos >= 0 ? pos + 1 : curOrder.length, 0, newNum);
    state.folioOrder = curOrder.filter((v, i, a) => a.indexOf(v) === i);
    folioCacheRev++;
    saveState();
    renderFolioTree();
    playSfx('musica', 2);
    showToast(`FOLIO ${String(srcNum).padStart(2, '0')} を複製しました（FOLIO ${String(newNum).padStart(2, '0')}）`);
  }

  function stepRootFolio(delta, originEl = null) {
    const list = getActiveRootFolios();
    const curIdx = list.indexOf(state.depth);
    if (delta > 0) {
      if (curIdx >= 0 && curIdx < list.length - 1) {
        diveToDepth(list[curIdx + 1], originEl);
      } else {
        const all = getActiveRootFolios(true);
        const nextNum = all.reduce((m, n) => Math.max(m, n), 0) + 1;
        state.deletedFolios = (state.deletedFolios || []).filter(n => n !== nextNum);
        if (!state.extraFolios.includes(nextNum)) state.extraFolios.push(nextNum);
        diveToDepth(nextNum, originEl);
      }
    } else if (delta < 0) {
      if (curIdx > 0) diveToDepth(list[curIdx - 1], originEl);
    }
  }

  const MINI_TYPE_LABELS = {
    article: '記事', shelf: '棚', clock: '時計', weather: '気象', photo: '写真', portal: '入口',
    memo: '電報', almanac: '暦', phonograph: '音楽', app: 'APP',
    dispatch: '通知', chronometer: '計時', gauge: '計器', tally: '刻み', epigraph: '寸言', timetable: '予定', agent: 'AI'
  };

  function buildFolioMiniSvg(boardKey, fallbackDepth) {
    const W = 100, H = 128;
    const density = getBoardDensity(boardKey);
    const plates = computeGoldenPlates(W - 4, H - 14, density, getBoardCoreMode(boardKey), getBoardCoreRatio(boardKey));
    const rects = [];

    function walkNode(node, x, y, w, h) {
      if (!node) return;
      if (node.dir && node.a && node.b) {
        const r = Math.max(0.18, Math.min(0.82, node.ratio || 0.5));
        if (node.dir === 'v') {
          walkNode(node.a, x, y, w * r, h);
          walkNode(node.b, x + w * r, y, w * (1 - r), h);
        } else {
          walkNode(node.a, x, y, w, h * r);
          walkNode(node.b, x, y + h * r, w, h * (1 - r));
        }
      } else {
        rects.push({ x, y, w, h, type: node.type || 'article' });
      }
    }

    plates.forEach((p, idx) => {
      if (p.isCore) {
        rects.push({ x: p.x + 2, y: p.y + 12, w: p.w, h: p.h, type: 'portal', isCore: true });
      } else {
        const key = `${boardKey}_${idx}`;
        const tree = state.layouts[key] || createDefaultTreeForPlate(fallbackDepth != null ? fallbackDepth : 1, idx);
        walkNode(tree, p.x + 2, p.y + 12, p.w, p.h);
      }
    });

    const cellsSvg = rects.map(rc => {
      const fill = rc.isCore ? 'var(--ink)' : (rc.type === 'photo' || rc.type === 'weather' ? 'var(--paper)' : 'var(--paper-card)');
      const txtCol = rc.isCore ? 'var(--paper-card)' : 'var(--ink)';
      const lbl = rc.isCore ? '次面' : (MINI_TYPE_LABELS[rc.type] || '枠');
      const showLbl = rc.w >= 14 && rc.h >= 12;
      return `<rect x="${rc.x.toFixed(1)}" y="${rc.y.toFixed(1)}" width="${Math.max(1, rc.w).toFixed(1)}" height="${Math.max(1, rc.h).toFixed(1)}" fill="${fill}" stroke="var(--ink)" stroke-width="0.9"/>`
        + (showLbl ? `<text x="${(rc.x + rc.w / 2).toFixed(1)}" y="${(rc.y + rc.h / 2 + 2.3).toFixed(1)}" text-anchor="middle" font-size="6.4" font-weight="700" fill="${txtCol}">${lbl}</text>` : '');
    }).join('');

    return `<svg class="folio-mini-svg" viewBox="0 0 ${W} ${H}" aria-hidden="true">
      <rect x="2" y="2" width="${W - 4}" height="8" fill="var(--ink)"/>
      <line x1="2" y1="11" x2="${W - 2}" y2="11" stroke="var(--ink)" stroke-width="0.8"/>
      ${cellsSvg}
    </svg>`;
  }

  let selectedFolioKeys = new Set();

  function updateFolioBulkBar() {
    const delBtn = document.getElementById('btnFolioBulkDel');
    if (delBtn) {
      delBtn.disabled = selectedFolioKeys.size === 0;
      delBtn.textContent = `一括削除 (${selectedFolioKeys.size})`;
    }
  }

  function removePortalReferences(targetId) {
    Object.keys(state.layouts || {}).forEach(k => {
      const leaves = [];
      collectTreeLeaves(state.layouts[k], leaves);
      leaves.forEach(lf => {
        if (lf.type === 'portal' && lf.config && lf.config.targetId === targetId) {
          lf.type = 'article';
          lf.config = { kicker: 'DISPATCH', headline: 'SILENT PRESS', body: '' };
        }
      });
    });
  }

  function bulkDeleteSelectedFolios() {
    if (selectedFolioKeys.size === 0) return;
    pushLayoutUndo();
    let deletedCount = 0;
    let needResetToZero = false;

    selectedFolioKeys.forEach(token => {
      if (token.startsWith('root:')) {
        const d = Number(token.slice(5));
        if (Number.isNaN(d) || d <= 0) return;
        const prefix = `${d}_`;
        Object.keys(state.layouts).forEach(k => { if (k.startsWith(prefix)) delete state.layouts[k]; });
        if (state.boardDensities) delete state.boardDensities[String(d)];
        if (state.boardCoreModes) delete state.boardCoreModes[String(d)];
        if (state.boardCoreRatios) delete state.boardCoreRatios[String(d)];
        state.extraFolios = (state.extraFolios || []).filter(n => n !== d);
        if (Array.isArray(state.folioOrder)) state.folioOrder = state.folioOrder.filter(n => n !== d);
        if (Array.isArray(state.hiddenFolios)) state.hiddenFolios = state.hiddenFolios.filter(n => n !== d);
        if (state.folioTitles) delete state.folioTitles[String(d)];
        if (!state.deletedFolios.includes(d)) state.deletedFolios.push(d);
        if (state.depth === d) needResetToZero = true;
        deletedCount++;
      } else if (token.startsWith('sub:')) {
        const tid = token.slice(4);
        const prefix = `${tid}_`;
        Object.keys(state.layouts).forEach(k => { if (k.startsWith(prefix)) delete state.layouts[k]; });
        if (state.boardDensities) delete state.boardDensities[tid];
        if (state.boardCoreRatios) delete state.boardCoreRatios[tid];
        if (state.boardCoreModes) delete state.boardCoreModes[tid];
        removePortalReferences(tid);
        if (state.boardStack.some(b => b.id === tid)) needResetToZero = true;
        deletedCount++;
      }
    });

    if (typeof purgeOrphanSubLayouts === 'function') purgeOrphanSubLayouts();
    selectedFolioKeys.clear();
    if (needResetToZero) {
      state.depth = 0;
      state.boardStack = [];
      state.selectedLeafId = null;
    }
    saveState();
    renderBoard(false);
    renderFolioTree();
    playSfx('snap');
    showToast(`${deletedCount} 面を一括削除しました`, true);
  }

  function renderFolioTree() {
    const list = document.getElementById('dirList');
    if (!list) return;
    list.innerHTML = '';
    const activeRoots = getActiveRootFolios();
    let totalNodes = 0;
    const validKeys = new Set();

    function isSameStack(d, stack) {
      if (d !== state.depth || stack.length !== state.boardStack.length) return false;
      for (let i = 0; i < stack.length; i++) {
        if (stack[i].id !== state.boardStack[i].id) return false;
      }
      return true;
    }

    function createFolioCard({ token, deletable, badge, title, leafCount, boardKey, fallbackDepth, rootDepth, stack }) {
      totalNodes++;
      if (deletable) validKeys.add(token);
      const isCur = isSameStack(rootDepth, stack);
      const isSel = deletable && selectedFolioKeys.has(token);
      const card = document.createElement('div');
      card.className = 'folio-card' + (isCur ? ' is-current' : '') + (isSel ? ' is-selected' : '');
      card.innerHTML = `
        <div class="folio-card-top">
          ${deletable ? `<input class="folio-card-chk" type="checkbox" ${isSel ? 'checked' : ''} aria-label="選択">` : `<span class="folio-base-pill">基準面</span>`}
          <span>${escapeHtml(badge)} · ${leafCount}枠</span>
        </div>
        <div class="folio-preview-wrap">${buildFolioMiniSvg(boardKey, fallbackDepth)}</div>
        <div class="folio-card-name" title="${escapeAttr(title)}">${escapeHtml(title)}</div>
        <div class="folio-card-actions">
          <button class="folio-act-btn" data-act="open" type="button">開く</button>
          <button class="folio-act-btn" data-act="edit" type="button">✂ 組版</button>
        </div>
      `;
      const chk = card.querySelector('.folio-card-chk');
      if (chk) {
        chk.addEventListener('change', (e) => {
          e.stopPropagation();
          if (chk.checked) selectedFolioKeys.add(token);
          else selectedFolioKeys.delete(token);
          card.classList.toggle('is-selected', chk.checked);
          updateFolioBulkBar();
          playSfx('tap');
        });
      }
      const goFolio = (enterEdit) => {
        closeAllSheets();
        jumpToFolioPath(rootDepth, stack);
        if (enterEdit) setTimeout(() => setEditMode(true), state.mech === 'instant' ? 10 : 220);
      };
      card.querySelector('.folio-preview-wrap').addEventListener('click', () => goFolio(false));
      card.querySelector('[data-act="open"]').addEventListener('click', () => goFolio(false));
      card.querySelector('[data-act="edit"]').addEventListener('click', () => goFolio(true));
      list.appendChild(card);
    }

    function appendSubPortals(rootDepth, parentKey, stackSoFar, visited, indentLevel) {
      const leaves = collectAllLeavesForBoard(parentKey, indentLevel === 1 ? rootDepth : null);
      const portals = leaves.filter(l => l.type === 'portal');
      portals.forEach((p) => {
        const cfg = p.config || (p.config = {});
        if (!cfg.targetId) cfg.targetId = 'sub_' + p.id;
        const tid = cfg.targetId;
        if (visited.has(tid)) return;
        const nextVisited = new Set(visited);
        nextVisited.add(tid);
        const nextStack = stackSoFar.concat([{ id: tid, title: cfg.title || 'SUB-FOLIO' }]);
        const childLeaves = collectAllLeavesForBoard(tid, null);
        createFolioCard({
          token: `sub:${tid}`,
          deletable: true,
          badge: `L${indentLevel} 子面`,
          title: `└ ${cfg.title || 'SUB-FOLIO'}`,
          leafCount: childLeaves.length || (getBoardDensity(tid) - 1),
          boardKey: tid,
          fallbackDepth: null,
          rootDepth,
          stack: nextStack,
        });
        if (indentLevel < 5) {
          appendSubPortals(rootDepth, tid, nextStack, nextVisited, indentLevel + 1);
        }
      });
    }

    const allRoots = getActiveRootFolios(true);
    const hidSet = new Set(Array.isArray(state.hiddenFolios) ? state.hiddenFolios : []);
    const homeNum = typeof state.homeFolio === 'number' ? state.homeFolio : 0;
    allRoots.forEach((i, posIdx) => {
      const rootLeaves = collectAllLeavesForBoard(String(i), i);
      const isHome = i === homeNum;
      const isHid = hidSet.has(i);
      const title = (state.folioTitles && state.folioTitles[String(i)]) || EDITION_NAMES[i] || `第${i}面：自由紙面`;
      createFolioCard({
        token: `root:${i}`,
        deletable: i > 0 && !isHome,
        badge: `FOLIO ${String(i).padStart(2, '0')}${isHid ? ' · 下書き' : ''}`,
        title,
        leafCount: rootLeaves.length,
        boardKey: String(i),
        fallbackDepth: i,
        rootDepth: i,
        stack: [],
      });
      const card = list.lastElementChild;
      if (card) {
        if (isHome) card.classList.add('is-home-folio');
        if (isHid) card.classList.add('is-hidden-folio');
        if (isHome) {
          const topBar = card.querySelector('.folio-card-top');
          if (topBar) topBar.insertAdjacentHTML('beforeend', '<span class="folio-home-pill">★ 表紙</span>');
        }
        const ctrlRow = document.createElement('div');
        ctrlRow.className = 'folio-reorder-row';
        ctrlRow.innerHTML = `
          <button class="folio-act-btn" data-fmove="-1" type="button" ${posIdx === 0 ? 'disabled' : ''} title="前へ">◀</button>
          <button class="folio-act-btn" data-fmove="1" type="button" ${posIdx === allRoots.length - 1 ? 'disabled' : ''} title="後ろへ">▶</button>
          <button class="folio-act-btn ${isHome ? 'is-pinned' : ''}" data-fpin="1" type="button" title="表紙に設定">★</button>
          <button class="folio-act-btn" data-fdup="1" type="button" title="複製">複製</button>
          <button class="folio-act-btn" data-fhide="1" type="button" ${isHome ? 'disabled' : ''} title="スワイプ列から隠す/戻す">${isHid ? '復帰' : '隠す'}</button>
        `;
        ctrlRow.querySelector('[data-fmove="-1"]')?.addEventListener('click', (e) => { e.stopPropagation(); moveFolioInOrder(i, -1); });
        ctrlRow.querySelector('[data-fmove="1"]')?.addEventListener('click', (e) => { e.stopPropagation(); moveFolioInOrder(i, 1); });
        ctrlRow.querySelector('[data-fpin="1"]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          state.homeFolio = i;
          state.hiddenFolios = (state.hiddenFolios || []).filter(x => x !== i);
          saveState(); renderFolioTree(); playSfx('musica', 3);
          showToast(`FOLIO ${String(i).padStart(2, '0')} を表紙（ホーム着地面）に設定しました`);
        });
        ctrlRow.querySelector('[data-fdup="1"]')?.addEventListener('click', (e) => { e.stopPropagation(); duplicateRootFolio(i); });
        ctrlRow.querySelector('[data-fhide="1"]')?.addEventListener('click', (e) => {
          e.stopPropagation();
          const curHid = new Set(Array.isArray(state.hiddenFolios) ? state.hiddenFolios : []);
          if (curHid.has(i)) { curHid.delete(i); showToast(`FOLIO ${String(i).padStart(2, '0')} をスワイプ列に戻しました`); }
          else { curHid.add(i); showToast(`FOLIO ${String(i).padStart(2, '0')} を下書き退避（非表示）にしました`); }
          state.hiddenFolios = Array.from(curHid);
          folioCacheRev++;
          if (state.depth === i && curHid.has(i)) state.depth = getResolvedHomeFolio();
          saveState(); renderBoard(false); renderFolioTree(); playSfx('tap');
        });
        card.appendChild(ctrlRow);
      }
    });

    // Drop stale selections
    Array.from(selectedFolioKeys).forEach(k => { if (!validKeys.has(k)) selectedFolioKeys.delete(k); });
    updateFolioBulkBar();

    const cnt = document.getElementById('valTreeCount');
    if (cnt) cnt.textContent = `${totalNodes} FOLIOS`;
  }

  function activateIndexTab(tabName = 'apps') {
    const t = tabName === 'folios' ? 'folios' : 'apps';
    document.querySelectorAll('[data-idx-tab]').forEach(x => x.classList.toggle('is-active', x.dataset.idxTab === t));
    const appsEl = document.getElementById('idxTabApps');
    const foliosEl = document.getElementById('idxTabFolios');
    if (appsEl) appsEl.style.display = t === 'apps' ? 'flex' : 'none';
    if (foliosEl) foliosEl.style.display = t === 'folios' ? 'flex' : 'none';
  }

  function openIndexSheet(initialTab = 'apps', skipAutoFocus = false) {
    if (HAS_ANDROID_BRIDGE && (!_androidAppsLoaded || !APP_CATALOG.some(a => a && a.pkg))) {
      syncAndroidInstalledApps(true);
    }
    const inp = document.getElementById('telegraphInput');
    if (inp) inp.value = '';
    renderClassifiedDirectory('');
    document.querySelectorAll('#segFocusShift .seg-btn').forEach(b => b.classList.toggle('is-active', b.dataset.ed === state.edition));
    renderFolioTree();
    activateIndexTab(initialTab);
    openSheet('indexSheet');
    if (!skipAutoFocus && initialTab !== 'folios' && state.indexAutoFocus && inp) setTimeout(() => inp.focus(), 120);
  }

  // v13: EXTRA WIRE Live Activity Mechanical Timer (5:00 default)
  let wireSec = 300, wireRunning = false, wirePressTimer = null;
  const wireBtn = document.getElementById('wireTimerBtn');
  const wireTxt = document.getElementById('wireTimerTxt');
  function syncWireUi() {
    const m = String(Math.floor(wireSec / 60)).padStart(2, '0');
    const s = String(wireSec % 60).padStart(2, '0');
    if (wireTxt) wireTxt.textContent = `${m}:${s}`;
    if (wireBtn) wireBtn.classList.toggle('is-running', wireRunning);
  }
  if (wireBtn) {
    wireBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (wireSec === 0) wireSec = 300;
      wireRunning = !wireRunning;
      syncWireUi(); playSfx('musica', wireRunning ? 4 : 1);
    });
    wireBtn.addEventListener('pointerdown', () => {
      wirePressTimer = setTimeout(() => { wireRunning = false; wireSec = 300; syncWireUi(); playSfx('snap'); showToast('電信タイマーを 05:00 にリセット'); }, 550);
    });
    const clrW = () => { if (wirePressTimer) { clearTimeout(wirePressTimer); wirePressTimer = null; } };
    wireBtn.addEventListener('pointerup', clrW); wireBtn.addEventListener('pointercancel', clrW); wireBtn.addEventListener('pointerleave', clrW);
  }



  document.getElementById('btnUp').addEventListener('click', () => goUpLevel());
  document.getElementById('btnIndex').addEventListener('click', () => openIndexSheet('apps'));
  (() => {
    const bEdit = document.getElementById('btnEdit');
    if (!bEdit) return;
    let editLpTimer = null;
    let editLpFired = false;
    bEdit.addEventListener('pointerdown', () => {
      editLpFired = false;
      if (document.documentElement.classList.contains('is-booting') || !_bootReadyAt || (Date.now() - _bootReadyAt) < 550) return;
      if (!state.editLongPressOnly || state.isEditMode) return;
      editLpTimer = setTimeout(() => {
        editLpTimer = null;
        editLpFired = true;
        setEditMode(true);
        playSfx('snap');
        showToast('組版ON（長押し解除）：区画タップで編集・罫線ドラッグ可');
      }, 450);
    });
    const clrEditLp = () => { if (editLpTimer) { clearTimeout(editLpTimer); editLpTimer = null; } };
    bEdit.addEventListener('pointerup', clrEditLp);
    bEdit.addEventListener('pointercancel', clrEditLp);
    bEdit.addEventListener('pointerleave', clrEditLp);
    bEdit.addEventListener('click', () => {
      if (document.documentElement.classList.contains('is-booting') || !_bootReadyAt || (Date.now() - _bootReadyAt) < 550) return;
      if (editLpFired) { editLpFired = false; return; }
      if (state.editLongPressOnly && !state.isEditMode) {
        playSfx('tap');
        showToast('誤爆ロック中：組版 を長押しで編集開始');
        return;
      }
      setEditMode(!state.isEditMode);
      playSfx('snap');
      if (state.isEditMode) showToast('組版ON：区画タップで編集・罫線ドラッグ可');
    });
  })();
  document.getElementById('btnSfx').addEventListener('click', (e) => { state.sfx = !state.sfx; e.currentTarget.classList.toggle('is-active', state.sfx); saveState(); if (state.sfx) playSfx('tap'); });
  document.getElementById('btnTuner').addEventListener('click', () => openSheet('tunerSheet'));
  document.getElementById('ebUndo').addEventListener('click', performUndo);
  document.getElementById('ebRedo').addEventListener('click', performRedo);
  const requireLeafSelection = (fn) => {
    if (state.selectedCore || !state.selectedLeafId) {
      showToast('黒い核は境界線ドラッグ、または「◉ 核」ボタンで調整できます');
      return;
    }
    fn(state.selectedLeafId);
  };
  document.getElementById('ebSplitV').addEventListener('click', () => requireLeafSelection(id => splitLeaf(id, 'v')));
  document.getElementById('ebSplitH').addEventListener('click', () => requireLeafSelection(id => splitLeaf(id, 'h')));
  document.getElementById('ebConfig').addEventListener('click', () => requireLeafSelection(id => openModInspector(id)));
  document.getElementById('ebMerge').addEventListener('click', () => requireLeafSelection(id => mergeLeaf(id)));
  const ebCoreBtn = document.getElementById('ebCore');
  if (ebCoreBtn) ebCoreBtn.addEventListener('click', () => {
    pushLayoutUndo();
    const cur = getBoardCoreMode();
    const nxt = cur === 'auto' ? 'mini' : (cur === 'mini' ? 'hidden' : 'auto');
    setBoardCoreMode(nxt);
    saveState(); playSfx('snap'); renderBoard(false);
    showToast(nxt === 'hidden' ? '黒い核を非表示（100%全面編集）' : (nxt === 'mini' ? '黒い核を極小サイズにしました' : '黒い核を標準表示に戻しました'), true);
  });
  document.getElementById('closeTuner').addEventListener('click', closeAllSheets);
  document.getElementById('closeIndex').addEventListener('click', closeAllSheets);
  document.getElementById('closeMod').addEventListener('click', closeAllSheets);
  document.getElementById('closeViewer').addEventListener('click', closeViewer);
  document.querySelectorAll('.sheet-backdrop').forEach(bd => {
    bd.addEventListener('click', (e) => { if (e.target === bd) closeAllSheets(); });
    if (bd.id === 'cropSheet') return;
    const panel = bd.querySelector('.sheet-panel');
    if (!panel) return;
    let sSwipe = null;
    const isSheetInput = (t) => Boolean(t && t.closest && t.closest('input, textarea, select'));
    bd.addEventListener('touchstart', (e) => {
      if (!bd.classList.contains('is-open') || e.touches.length !== 1) { sSwipe = null; return; }
      if (isSheetInput(e.target)) { sSwipe = null; return; }
      const t = e.touches[0];
      const bodyEl = bd.querySelector('.sheet-body');
      const inHeader = Boolean(e.target && e.target.closest && e.target.closest('.sheet-header, .sheet-tabs')) || e.target === bd;
      const atTop = inHeader || !bodyEl || bodyEl.scrollTop <= 2;
      sSwipe = { x: t.clientX, y: t.clientY, dx: 0, dy: 0, t0: Date.now(), atTop, dragging: false };
    }, { passive: true });
    bd.addEventListener('touchmove', (e) => {
      if (!sSwipe || e.touches.length !== 1) return;
      const t = e.touches[0];
      sSwipe.dx = t.clientX - sSwipe.x;
      sSwipe.dy = t.clientY - sSwipe.y;
      if (!sSwipe.atTop) return;
      if (sSwipe.dy > 12 && sSwipe.dy > Math.abs(sSwipe.dx) * 1.15) {
        sSwipe.dragging = true;
        e.preventDefault();
        panel.style.transition = 'none';
        const dragY = Math.min(260, sSwipe.dy * 0.78);
        panel.style.transform = `translate3d(0, ${dragY.toFixed(1)}px, 0)`;
      }
    }, { passive: false });
    const finishSheetSwipe = () => {
      if (!sSwipe) return;
      const s = sSwipe;
      sSwipe = null;
      panel.style.transition = '';
      const dt = Date.now() - s.t0;
      const isFlickDown = s.atTop && s.dy > Math.abs(s.dx) * 1.15 && (s.dy > 58 || (s.dy > 32 && dt < 280));
      panel.style.transform = '';
      if (isFlickDown) closeAllSheets();
    };
    bd.addEventListener('touchend', finishSheetSwipe, { passive: true });
    bd.addEventListener('touchcancel', () => {
      sSwipe = null;
      panel.style.transition = '';
      panel.style.transform = '';
    }, { passive: true });
    let sMouseY = null;
    bd.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || e.button !== 0 || isSheetInput(e.target)) return;
      const inHeader = Boolean(e.target && e.target.closest && e.target.closest('.sheet-header, .sheet-tabs')) || e.target === bd;
      if (inHeader) sMouseY = e.clientY;
    });
    bd.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch') return;
      if (sMouseY !== null && e.clientY - sMouseY > 56) closeAllSheets();
      sMouseY = null;
    });
  });

  document.querySelectorAll('[data-tuner-tab]').forEach(tab => tab.addEventListener('click', () => {
    const t = tab.dataset.tunerTab;
    document.querySelectorAll('[data-tuner-tab]').forEach(x => x.classList.toggle('is-active', x === tab));
    document.getElementById('tunerTabMotion').style.display = t === 'motion' ? 'flex' : 'none';
    document.getElementById('tunerTabPaper').style.display = t === 'paper' ? 'flex' : 'none';
  }));

  function syncVisualTheme() {
    const meta = EDITION_META[state.edition] || EDITION_META.prophet;
    document.documentElement.dataset.edition = state.edition;
    document.documentElement.dataset.font = state.font;
    document.documentElement.dataset.substrate = state.substrate;
    document.documentElement.style.backgroundColor = '';
    const dimFlag = state.darkDimMedia === false ? '0' : '1';
    document.documentElement.dataset.darkDim = dimFlag;
    document.body.dataset.darkDim = dimFlag;
    document.body.dataset.edition = state.edition;
    document.body.dataset.font = state.font;
    document.body.dataset.substrate = state.substrate;
    document.getElementById('mastheadTitle').innerHTML = (state.shell.customTitle && state.shell.customTitle.trim()) ? escapeHtml(state.shell.customTitle.trim()) : meta.titleHtml;
    document.getElementById('metaEditionTag').textContent = meta.tag;
    document.getElementById('stripBadge').textContent = meta.badge;

    document.documentElement.style.setProperty('--tile-opacity', (state.tileOpacity / 100).toFixed(2));
    if (HAS_ANDROID_BRIDGE && typeof window.AndroidBridge.setThemeBackground === 'function') {
      const paperCol = getComputedStyle(document.body).getPropertyValue('--paper').trim();
      if (paperCol) { try { window.AndroidBridge.setThemeBackground(paperCol); } catch (_) {} }
    }
    const btnIdxF = document.getElementById('btnToggleIndexFocus');
    if (btnIdxF) {
      btnIdxF.classList.toggle('is-active', Boolean(state.indexAutoFocus));
      btnIdxF.textContent = `§INDEX自動キーボード: ${state.indexAutoFocus ? 'ON' : 'OFF'}`;
    }
    const btnHomeR = document.getElementById('btnToggleHomeReset');
    if (btnHomeR) {
      const on = state.homeResetToFirst !== false;
      btnHomeR.classList.toggle('is-active', on);
      btnHomeR.textContent = on ? 'ホーム押下: 第1面へ' : 'ホーム押下: 現在の面を維持';
    }
    const btnDarkDim = document.getElementById('btnToggleDarkDim');
    if (btnDarkDim) {
      const on = state.darkDimMedia !== false;
      btnDarkDim.classList.toggle('is-active', on);
      btnDarkDim.textContent = `暗色時の写真・ジャケット自動減光: ${on ? 'ON' : 'OFF'}`;
    }
    const btnEditLock = document.getElementById('btnToggleEditLock');
    if (btnEditLock) {
      const on = Boolean(state.editLongPressOnly);
      btnEditLock.classList.toggle('is-active', on);
      btnEditLock.textContent = `組版ロック（長押し）: ${on ? 'ON' : 'OFF'}`;
    }
    const btnAutoHome = document.getElementById('btnToggleAutoHomeFolio');
    if (btnAutoHome) {
      const on = Boolean(state.autoFolioSchedule);
      btnAutoHome.classList.toggle('is-active', on);
      btnAutoHome.textContent = `表紙の時間帯自動切替: ${on ? 'ON' : 'OFF'}`;
    }
    const btnImmNav = document.getElementById('btnToggleImmersiveNav');
    if (btnImmNav) {
      const on = Boolean(state.immersiveNav);
      btnImmNav.classList.toggle('is-active', on);
      btnImmNav.textContent = `ナビバー自動収納: ${on ? 'ON' : 'OFF'}`;
    }
    if (HAS_ANDROID_BRIDGE && typeof window.AndroidBridge.setImmersiveNav === 'function') {
      try { window.AndroidBridge.setImmersiveNav(Boolean(state.immersiveNav)); } catch (_) {}
    }
    const dockPos = state.dockPosition || 'auto';
    document.body.classList.toggle('dock-side', dockPos === 'side');
    document.body.classList.toggle('dock-auto-side', dockPos === 'auto');
    const btnDockPos = document.getElementById('btnCycleDockPos');
    if (btnDockPos) {
      const dockLabels = { auto: '操作ドック: 自動', side: '操作ドック: 右端縦', bottom: '操作ドック: 下端' };
      btnDockPos.classList.toggle('is-active', dockPos !== 'bottom');
      btnDockPos.textContent = dockLabels[dockPos] || '操作ドック: 自動';
    }
    const btnRecent = document.getElementById('btnToggleRecentApps');
    if (btnRecent) {
      const on = state.showRecentApps !== false;
      btnRecent.classList.toggle('is-active', on);
      btnRecent.textContent = `最近使用したアプリ欄: ${on ? 'ON' : 'OFF'}`;
    }
    const btnHid = document.getElementById('btnOpenHiddenApps');
    if (btnHid) {
      const hCnt = Array.isArray(state.hiddenApps) ? state.hiddenApps.length : 0;
      btnHid.textContent = `非表示アプリ管理 (${hCnt})`;
      btnHid.classList.toggle('is-active', hCnt > 0);
    }
    document.documentElement.style.setProperty('--bleed-opacity', (state.bleed / 100).toFixed(3));

    document.body.classList.toggle('is-instant', state.mech === 'instant');
    const shStyleNames = { medallion: '印章メダリオン', hatching: '45°斜線版画', dropcap: '装飾活字', classifieds: '案内広告リスト', classic: '標準四角タイル' };
    const vSh = document.getElementById('valShelfStyle'); if (vSh) vSh.textContent = shStyleNames[state.shelfStyle || 'medallion'] || '印章メダリオン';
    document.querySelectorAll('#segShelfStyle1 .seg-btn, #segShelfStyle2 .seg-btn').forEach(b => b.classList.toggle('is-active', b.dataset.val === (state.shelfStyle || 'medallion')));
    document.getElementById('valMech').textContent = state.mech === 'instant' ? 'INSTANT CUT (0ms)' : state.mech === 'fractal' ? 'VORTEX FOLD' : state.mech === 'spiral-roll' ? 'SPIRAL CASCADE' : state.mech === 'clockwork-vortex' ? 'ESCAPEMENT FOLD' : state.mech === 'roll-cascade' ? 'CUBE CASCADE' : state.mech === 'q-cascade' ? 'QUAD CASCADE' : 'SINGLE ROLL';
    document.getElementById('valSteps').textContent = `${state.rollSteps} Steps`;
    document.getElementById('valWave').textContent = `${state.waveMs}ms`;
    document.getElementById('valDensity').textContent = `${getBoardDensity()} Plates`;
    document.getElementById('valEdition').textContent = state.edition.toUpperCase();
    const FONT_LABELS = { prophet: 'WOODBLOCK', classic: 'CLASSIC', surveyor: 'SURVEYOR', cryo: 'CRYO' };
    document.getElementById('valFont').textContent = FONT_LABELS[state.font] || state.font.toUpperCase();
    document.getElementById('valSub').textContent = state.substrate.toUpperCase();
    document.getElementById('valOpacity').textContent = `${state.tileOpacity}%`;
    document.getElementById('valBleed').textContent = `${state.bleed}%`;

    document.getElementById('rngWave').value = state.waveMs;
    document.getElementById('rngOpacity').value = state.tileOpacity;
    document.getElementById('rngBleed').value = state.bleed;

    document.querySelectorAll('#segMech .seg-btn, #segMech2 .seg-btn, #segMech3 .seg-btn').forEach(b => b.classList.toggle('is-active', b.dataset.val === state.mech));
    document.querySelectorAll('#segSteps .seg-btn').forEach(b => b.classList.toggle('is-active', Number(b.dataset.val) === state.rollSteps));
    document.querySelectorAll('#segDensity .seg-btn').forEach(b => b.classList.toggle('is-active', Number(b.dataset.val) === getBoardDensity()));
    document.querySelectorAll('#segEdition .seg-btn').forEach(b => b.classList.toggle('is-active', b.dataset.val === state.edition));
    document.querySelectorAll('#segFont .seg-btn').forEach(b => b.classList.toggle('is-active', b.dataset.val === state.font));
    document.querySelectorAll('#segSub .seg-btn').forEach(b => b.classList.toggle('is-active', b.dataset.val === state.substrate));
    document.getElementById('btnSfx').classList.toggle('is-active', state.sfx);
  }

  const TPL_LABELS = { morning: '朝刊一面', observatory: '計器観測盤', study: '書斎アプリ棚', specimen: '図版標本室', quad: '四分割均等', nested: '多階層ポータル' };
  function applyBoardTemplate(tplId) {
    pushLayoutUndo();
    const bk = currentBoardKey();
    const d = FOLIO_DISPATCHES[state.depth % FOLIO_DISPATCHES.length];
    const mkShelf = (kicker, start, cnt, sz = 42) => ({ id: nextId(), type: 'shelf', rules: 'horiz', alpha: 1, config: { kicker, hAlign: 'left', vAlign: 'bottom', sqSize: sz, items: APP_CATALOG.slice(start, start + cnt).map(a => ({ ...a, imgSrc: '' })) } });
    const mkArt = () => ({ id: nextId(), type: 'article', rules: 'none', alpha: 1, config: { kicker: d.kicker, sideTag: d.sideTag, headline: d.headline, headlineJp: d.headlineJp, body: d.body, seed: state.depth + 1 } });
    const mkClk = () => ({ id: nextId(), type: 'clock', rules: 'none', alpha: 1, config: { label: 'TOYAMA · JST' } });
    const mkWx = () => ({ id: nextId(), type: 'weather', rules: 'none', alpha: 1, config: { city: d.city, temp: d.temp, hpa: d.hpa, note: d.note, seed: state.depth + 1 } });
    const mkPhoto = (sd) => ({ id: nextId(), type: 'photo', rules: 'none', alpha: 1, config: { caption: d.caption, filter: 'halftone', seed: sd } });
    const mkPortal = (title, sub) => ({ id: nextId(), type: 'portal', rules: 'none', alpha: 1, config: { targetId: 'sub_' + nextId(), title, subtitle: sub } });

    for (let i = 0; i < 6; i++) delete state.layouts[`${bk}_${i}`];
    if (tplId === 'morning') {
      setBoardDensity(5, bk);
    } else if (tplId === 'observatory') {
      setBoardDensity(5, bk);
      state.layouts[`${bk}_0`] = { id: nextId(), dir: 'v', ratio: 0.48, a: mkClk(), b: mkWx() };
      state.layouts[`${bk}_1`] = mkPhoto(0);
      state.layouts[`${bk}_2`] = mkPhoto(2);
      state.layouts[`${bk}_3`] = mkShelf('INSTRUMENTS', 0, 6, 40);
    } else if (tplId === 'study') {
      setBoardDensity(4, bk);
      state.layouts[`${bk}_0`] = mkShelf('MAIN PRESS SHELF', 0, 12, 44);
      state.layouts[`${bk}_1`] = { id: nextId(), dir: 'v', ratio: 0.45, a: mkClk(), b: mkArt() };
      state.layouts[`${bk}_2`] = mkWx();
    } else if (tplId === 'specimen') {
      setBoardDensity(5, bk);
      state.layouts[`${bk}_0`] = { id: nextId(), dir: 'v', ratio: 0.52, a: mkPhoto(0), b: mkPhoto(1) };
      state.layouts[`${bk}_1`] = mkPhoto(2);
      state.layouts[`${bk}_2`] = mkArt();
      state.layouts[`${bk}_3`] = mkClk();
    } else if (tplId === 'quad') {
      setBoardDensity(4, bk);
      state.layouts[`${bk}_0`] = { id: nextId(), dir: 'v', ratio: 0.5, a: mkArt(), b: mkClk() };
      state.layouts[`${bk}_1`] = { id: nextId(), dir: 'v', ratio: 0.5, a: mkWx(), b: mkShelf('APP SHELF', 0, 8, 40) };
      state.layouts[`${bk}_2`] = mkPhoto(1);
    } else if (tplId === 'nested') {
      setBoardDensity(5, bk);
      state.layouts[`${bk}_0`] = { id: nextId(), dir: 'v', ratio: 0.5, a: mkPortal('書庫面 · ARCHIVE', 'SUB-FOLIO I ↗'), b: mkPortal('仕事面 · DESK', 'SUB-FOLIO II ↗') };
      state.layouts[`${bk}_1`] = { id: nextId(), dir: 'v', ratio: 0.5, a: mkPortal('観測室 · LAB', 'SUB-FOLIO III ↗'), b: mkPortal('標本室 · PLATES', 'SUB-FOLIO IV ↗') };
      state.layouts[`${bk}_2`] = mkClk();
      state.layouts[`${bk}_3`] = mkShelf('QUICK DOCK', 0, 6, 38);
    }
    const lbl = document.getElementById('valTpl');
    if (lbl) lbl.textContent = TPL_LABELS[tplId] || tplId;
    document.querySelectorAll('#segTpl1 .seg-btn, #segTpl2 .seg-btn').forEach(b => b.classList.toggle('is-active', b.dataset.tpl === tplId));
    purgeOrphanSubLayouts(); saveState(); syncVisualTheme(); renderBoard(false); playSfx('musica', 4);
    showToast(`組版テンプレート「${TPL_LABELS[tplId]}」を適用しました`, true);
  }
  document.querySelectorAll('#segTpl1 .seg-btn, #segTpl2 .seg-btn').forEach(b => b.addEventListener('click', () => {
    const lbl = TPL_LABELS[b.dataset.tpl] || b.textContent;
    if (!requireSecondTap(b, 'もう一度で上書き', `注意：現在面の組版を「${lbl}」で上書きします（もう一度タップで実行）`)) return;
    applyBoardTemplate(b.dataset.tpl);
  }));

  document.querySelectorAll('#segMech .seg-btn, #segMech2 .seg-btn, #segMech3 .seg-btn').forEach(b => b.addEventListener('click', () => { state.mech = b.dataset.val; saveState(); syncVisualTheme(); updateHeaderUi(); playSfx(state.mech === 'instant' ? 'tap' : 'musica', 3); }));
  document.querySelectorAll('#segSteps .seg-btn').forEach(b => b.addEventListener('click', () => { state.rollSteps = Number(b.dataset.val); saveState(); syncVisualTheme(); playSfx('snap'); }));
  document.getElementById('rngWave').addEventListener('input', (e) => { state.waveMs = Number(e.target.value); syncVisualTheme(); saveState(); });
  document.querySelectorAll('#segDensity .seg-btn').forEach(b => b.addEventListener('click', () => { setBoardDensity(Number(b.dataset.val)); saveState(); syncVisualTheme(); renderBoard(false); playSfx('snap'); }));

  document.querySelectorAll('#segEdition .seg-btn').forEach(b => b.addEventListener('click', () => {
    switchMasterEditionOnly(b.dataset.val, b.textContent);
    playSfx('snap');
  }));

  // =========================================================
  // v35: MORNING / NIGHT EDITION AUTO-SWITCH & EDITION PRESETS
  // =========================================================
  let _lastAutoEditionPhase = null;
  function evaluateAutoEdition(allowFolioSwitch = false) {
    if (!state.shell || !state.shell.autoEdition) return;
    const hr = new Date().getHours();
    const nightStart = Number(state.shell.nightStartHour ?? 22);
    const morningStart = Number(state.shell.morningStartHour ?? 6);
    const isNight = (hr >= nightStart || hr < morningStart);
    const targetEd = isNight ? 'night' : (state.shell.dayEdition || 'prophet');
    let changed = false;
    if (state.edition !== targetEd && EDITION_META[targetEd]) {
      const meta = EDITION_META[targetEd];
      state.edition = targetEd;
      state.font = meta.font;
      state.substrate = meta.sub;
      state.bleed = meta.bleed;
      changed = true;
    }
    if (allowFolioSwitch && isNight && _lastAutoEditionPhase !== 'night') {
      const nf = Number(state.shell.nightFolio ?? -1);
      if (nf >= 0 && state.depth !== nf) {
        state.boardStack = [];
        state.depth = nf;
        changed = true;
      }
    }
    _lastAutoEditionPhase = isNight ? 'night' : 'day';
    if (changed) {
      saveState(); syncVisualTheme(); renderBackingSubstrate(); renderBoard(false);
    }
  }

  function syncAutoEditionUi() {
    const on = Boolean(state.shell && state.shell.autoEdition);
    const btn = document.getElementById('btnToggleAutoEdition');
    const val = document.getElementById('valAutoEdition');
    const selH = document.getElementById('selNightHour');
    const selF = document.getElementById('selNightFolio');
    if (btn) { btn.classList.toggle('is-active', on); btn.textContent = `時間帯自動切替: ${on ? 'ON' : 'OFF'}`; }
    if (val) val.textContent = on ? 'AUTO' : 'OFF';
    if (selH) selH.value = String(state.shell.nightStartHour ?? 22);
    if (selF) selF.value = String(state.shell.nightFolio ?? -1);
  }

  document.getElementById('btnToggleAutoEdition')?.addEventListener('click', () => {
    state.shell.autoEdition = !state.shell.autoEdition;
    if (state.shell.autoEdition && state.edition !== 'night') state.shell.dayEdition = state.edition;
    saveState(); syncAutoEditionUi();
    if (state.shell.autoEdition) evaluateAutoEdition(true);
    playSfx('tap');
    showToast(state.shell.autoEdition ? '朝刊 / 深夜版の自動切替をONにしました' : '時間帯自動切替をOFFにしました');
  });
  document.getElementById('selNightHour')?.addEventListener('change', (e) => {
    state.shell.nightStartHour = Number(e.target.value) || 22;
    saveState(); evaluateAutoEdition(false);
  });
  document.getElementById('selNightFolio')?.addEventListener('change', (e) => {
    state.shell.nightFolio = Number(e.target.value);
    saveState();
  });

  function applyBuiltInEditionPreset(kind) {
    pushLayoutUndo();
    const bk = currentBoardKey();
    const pfx = `${bk}_`;
    Object.keys(state.layouts).forEach(k => { if (k.startsWith(pfx)) delete state.layouts[k]; });
    if (kind === 'weekday') {
      setBoardDensity(4, bk);
      setBoardCoreMode('mini', bk);
      state.layouts[`${bk}_0`] = {
        id: nextId(), dir: 'h', ratio: 0.42,
        a: { id: nextId(), dir: 'v', ratio: 0.5,
          a: { id: nextId(), type: 'clock', rules: 'none', alpha: 1, config: { label: 'TOYAMA · JST' } },
          b: { id: nextId(), type: 'almanac', rules: 'none', alpha: 1, config: makeDefaultConfigForType('almanac') }
        },
        b: { id: nextId(), type: 'shelf', rules: 'horiz', alpha: 1, config: { kicker: 'WORKDAY SHELF', hAlign: 'left', vAlign: 'bottom', sqSize: 44, colDensity: '4', items: APP_CATALOG.slice(0, 12).map(a => ({ ...a, imgSrc: '' })) } }
      };
      state.layouts[`${bk}_1`] = { id: nextId(), type: 'memo', rules: 'horiz', alpha: 1, config: makeDefaultConfigForType('memo') };
      state.layouts[`${bk}_2`] = { id: nextId(), type: 'weather', rules: 'none', alpha: 1, config: makeDefaultConfigForType('weather') };
      showToast('「平日・実用版」へ組版を上書きしました', true);
    } else if (kind === 'holiday') {
      setBoardDensity(4, bk);
      setBoardCoreMode('mini', bk);
      state.layouts[`${bk}_0`] = { id: nextId(), type: 'photo', rules: 'none', alpha: 1, config: { caption: 'HOLIDAY PLATE', filter: 'halftone', seed: 0 } };
      state.layouts[`${bk}_1`] = { id: nextId(), type: 'weather', rules: 'none', alpha: 1, config: makeDefaultConfigForType('weather') };
      state.layouts[`${bk}_2`] = {
        id: nextId(), dir: 'h', ratio: 0.5,
        a: { id: nextId(), type: 'phonograph', rules: 'none', alpha: 1, config: makeDefaultConfigForType('phonograph') },
        b: { id: nextId(), type: 'article', rules: 'none', alpha: 1, config: makeDefaultConfigForType('article') }
      };
      showToast('「休日・画報版」へ組版を上書きしました', true);
    } else if (kind === 'focus') {
      setBoardDensity(4, bk);
      setBoardCoreMode('hidden', bk);
      state.layouts[`${bk}_0`] = {
        id: nextId(), dir: 'h', ratio: 0.48,
        a: { id: nextId(), type: 'clock', rules: 'none', alpha: 1, config: { label: 'SILENT FOCUS' } },
        b: { id: nextId(), type: 'almanac', rules: 'none', alpha: 1, config: makeDefaultConfigForType('almanac') }
      };
      state.layouts[`${bk}_1`] = { id: nextId(), type: 'phonograph', rules: 'none', alpha: 1, config: makeDefaultConfigForType('phonograph') };
      state.layouts[`${bk}_2`] = { id: nextId(), type: 'memo', rules: 'horiz', alpha: 1, config: makeDefaultConfigForType('memo') };
      showToast('「集中・無音版」へ組版を上書きしました', true);
    }
    saveState(); renderBoard(false); closeAllSheets(); playSfx('snap');
  }

  function renderCustomPresetList() {
    const box = document.getElementById('customPresetList');
    if (!box) return;
    const list = Array.isArray(state.editionPresets) ? state.editionPresets : [];
    if (!list.length) { box.innerHTML = ''; return; }
    box.innerHTML = '';
    list.forEach((pr) => {
      const row = document.createElement('div'); row.className = 'preset-chip-row';
      const applyBtn = document.createElement('button');
      applyBtn.type = 'button'; applyBtn.className = 'action-btn';
      applyBtn.textContent = `▣ ${pr.name}`;
      applyBtn.addEventListener('click', () => {
        if (!requireSecondTap(applyBtn, 'もう一度で全面上書き', `注意：全面の組版を「${pr.name}」で上書きします（もう一度タップで実行）`)) return;
        pushLayoutUndo();
        state.layouts = JSON.parse(JSON.stringify(pr.layouts || {}));
        if (pr.boardDensities) state.boardDensities = JSON.parse(JSON.stringify(pr.boardDensities));
        if (pr.boardCoreModes) state.boardCoreModes = JSON.parse(JSON.stringify(pr.boardCoreModes));
        if (pr.boardCoreRatios) state.boardCoreRatios = JSON.parse(JSON.stringify(pr.boardCoreRatios));
        if (pr.edition && EDITION_META[pr.edition]) {
          const m = EDITION_META[pr.edition];
          state.edition = pr.edition;
          state.font = m.font;
          state.substrate = m.sub;
          state.bleed = m.bleed;
        }
        saveState(); syncVisualTheme(); renderBackingSubstrate(); renderBoard(false); closeAllSheets(); playSfx('snap');
        showToast(`組版セット「${pr.name}」を適用しました`, true);
      });
      const delBtn = document.createElement('button');
      delBtn.type = 'button'; delBtn.className = 'preset-del-btn'; delBtn.textContent = '×';
      delBtn.addEventListener('click', () => {
        state.editionPresets = state.editionPresets.filter(x => x.id !== pr.id);
        saveState(); renderCustomPresetList(); playSfx('tap');
      });
      row.appendChild(applyBtn); row.appendChild(delBtn);
      box.appendChild(row);
    });
  }

  document.querySelectorAll('#segEditionPreset .seg-btn').forEach(b => b.addEventListener('click', () => {
    if (!requireSecondTap(b, 'もう一度で上書き', `注意：現在面の組版を「${b.textContent}」で上書きします（もう一度タップで実行）`)) return;
    applyBuiltInEditionPreset(b.dataset.edp);
  }));
  document.getElementById('btnSaveEditionPreset')?.addEventListener('click', () => {
    const inp = document.getElementById('inpNewPresetName');
    const name = (inp?.value || '').trim() || `マイ組版 ${(state.editionPresets?.length || 0) + 1}`;
    if (!Array.isArray(state.editionPresets)) state.editionPresets = [];
    // Ensure current board plates are materialized into state.layouts before snapshot
    for (let i = 0; i < Math.max(1, getBoardDensity() - 1); i++) getPlateTree(state.depth, i);
    state.editionPresets.unshift({
      id: nextId(),
      name: name.slice(0, 24),
      savedAt: Date.now(),
      edition: state.edition,
      layouts: JSON.parse(JSON.stringify(state.layouts || {})),
      boardDensities: JSON.parse(JSON.stringify(state.boardDensities || {})),
      boardCoreModes: JSON.parse(JSON.stringify(state.boardCoreModes || {})),
      boardCoreRatios: JSON.parse(JSON.stringify(state.boardCoreRatios || {}))
    });
    if (state.editionPresets.length > 10) state.editionPresets = state.editionPresets.slice(0, 10);
    if (inp) inp.value = '';
    saveState(); renderCustomPresetList(); playSfx('snap');
    showToast(`現在の紙面を「${name}」として保存しました`);
  });
  document.querySelectorAll('#segFont .seg-btn').forEach(b => b.addEventListener('click', () => {
    state.font = b.dataset.val; saveState(); syncVisualTheme(); renderBoard(false); playSfx('tap');
  }));
  document.querySelectorAll('#segSub .seg-btn').forEach(b => b.addEventListener('click', () => {
    state.substrate = b.dataset.val; saveState(); syncVisualTheme(); renderBackingSubstrate(); playSfx('tap');
  }));
  document.getElementById('rngOpacity').addEventListener('input', (e) => { state.tileOpacity = Number(e.target.value); syncVisualTheme(); saveState(); });
  document.getElementById('rngBleed').addEventListener('input', (e) => { state.bleed = Number(e.target.value); syncVisualTheme(); saveState(); });

  document.getElementById('btnTestCascade').addEventListener('click', () => {
    closeAllSheets();
    runPythagoraAndCascade(document.querySelector('.macro-plate.is-core'), () => renderBoard(false));
  });
  document.getElementById('btnTestGC').addEventListener('click', () => { closeAllSheets(); playSfx('roll', 0); renderBoard(true); });
  document.getElementById('btnResetLayout').addEventListener('click', (e) => {
    if (!requireSecondTap(e.currentTarget, 'もう一度タップで現在面をリセット', '注意：この面の組版を初期紙面に戻します（もう一度タップで実行）')) return;
    pushLayoutUndo();
    for (let i = 0; i < 6; i++) delete state.layouts[`${currentBoardKey()}_${i}`];
    purgeOrphanSubLayouts();
    saveState(); closeAllSheets(); renderBoard(false);
    showToast('初期紙面に戻しました', true);
  });

  function updateLiveClocks() {
    if (document.hidden || isSwipeSettling || (bGesture && bGesture.axis === 'x') || (mGesture && mGesture.axis === 'x')) return;
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0'), mm = String(now.getMinutes()).padStart(2, '0'), ss = String(now.getSeconds()).padStart(2, '0');
    const strip = document.getElementById('stripClock');
    if (strip) strip.textContent = strip.dataset.bat ? `${strip.dataset.bat} · ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
    const md = document.getElementById('metaDate');
    if (md) {
      const days = ['SUNDAY','MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY'];
      const mons = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
      const dStr = `${days[now.getDay()]}, ${mons[now.getMonth()]} ${now.getDate()}, ${now.getFullYear()}`;
      if (md.textContent !== dStr) md.textContent = dStr;
    }
    document.querySelectorAll('[data-live-clock="hm"]').forEach(el => {
      const s = el.querySelector('[data-live-clock="s"]');
      if (s) { el.firstChild.textContent = `${hh}:${mm}`; s.textContent = `:${ss}`; } else el.textContent = `${hh}:${mm}`;
    });
    document.querySelectorAll('[data-live-clock="hms"]').forEach(el => el.textContent = `${hh}:${mm}:${ss}`);
    document.querySelectorAll('[data-live-clock="solari"]').forEach(el => el.innerHTML = renderSolariHtml(`${hh}:${mm}:${ss}`));
    liveCanvases.clocks.forEach(it => drawVictorianClock(it.canvas, it.size, now));
    if (typeof updateChronoNodesInPlace === 'function') updateChronoNodesInPlace();
    const vcv = document.getElementById('viewerClockCanvas'); if (vcv && viewer.classList.contains('is-open')) drawVictorianClock(vcv, 188, now);
    // v13: Monstro 1Hz Idling Breath (Escapement Gear Tick + Core Emblem Counter-Rotation)
    const secAngle = now.getSeconds() * 3;
    document.querySelectorAll('.art-woodcut-box canvas').forEach(c => { c.style.transform = `rotate(${secAngle}deg)`; });
    document.querySelectorAll('.macro-plate.is-core svg').forEach(s => { s.style.transform = `rotate(${-secAngle * 2}deg)`; });
    // v13: EXTRA WIRE Live Timer Tick
    if (wireRunning && wireSec > 0) {
      wireSec--;
      syncWireUi();
      if (wireSec === 0) { wireRunning = false; syncWireUi(); playSfx('musica', 5); showToast('電信タイマー完了！'); }
    }
    pollAndroidMediaFast();
    syncPhonographProgressBars();
  }

  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])); }
  function escapeAttr(s) { return escapeHtml(s); }

  // v11: Thumb-Index Riffle (Click or Vertical Drag across Right-Edge Tabs)
  const thumbIndexEl = document.getElementById('thumbIndex');
  function syncThumbIndex() {
    if (!thumbIndexEl) return;
    thumbIndexEl.querySelectorAll('.thumb-tab').forEach(tb => {
      tb.classList.toggle('is-active', Number(tb.dataset.depth) === state.depth);
    });
  }
  function syncShellChrome() {
    const sh = state.shell;
    document.body.classList.toggle('hide-masthead', !sh.showMast);
    document.body.classList.toggle('hide-strip', !sh.showStrip);
    document.body.classList.toggle('hide-pstrip', !sh.showPStrip);
    document.body.classList.toggle('compact-dock', Boolean(sh.compactDock));
    if (thumbIndexEl) {
      thumbIndexEl.classList.toggle('is-hidden', sh.thumbPos === 'hidden');
      thumbIndexEl.classList.toggle('is-left', sh.thumbPos === 'left');
      thumbIndexEl.style.setProperty('--thumb-y', `${sh.thumbY}%`);
    }
    const posMap = { hidden: '非表示', right: '右端', left: '左端' };
    const setTxt = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
    setTxt('valThumbPos', posMap[sh.thumbPos] || '非表示');
    setTxt('valThumbY', `${sh.thumbY}%`);
    setTxt('valShowMast', sh.showMast ? '表示' : '非表示');
    setTxt('valShowStrip', sh.showStrip ? '表示' : '非表示');
    setTxt('valShowPStrip', sh.showPStrip ? '表示' : '非表示');
    setTxt('valDockSize', sh.compactDock ? 'スリム' : '標準');
    const rngY = document.getElementById('rngThumbY'); if (rngY) rngY.value = sh.thumbY;
    const ct = document.getElementById('inpCustomTitle'); if (ct && ct.value !== (sh.customTitle || '')) ct.value = sh.customTitle || '';
    syncRssTargetSelect();
    syncAutoEditionUi();
    renderCustomPresetList();
    document.querySelectorAll('#segThumbPos .seg-btn').forEach(b => b.classList.toggle('is-active', b.dataset.val === sh.thumbPos));
    document.querySelectorAll('#segShowMast .seg-btn').forEach(b => b.classList.toggle('is-active', (b.dataset.val === '1') === Boolean(sh.showMast)));
    document.querySelectorAll('#segShowStrip .seg-btn').forEach(b => b.classList.toggle('is-active', (b.dataset.val === '1') === Boolean(sh.showStrip)));
    document.querySelectorAll('#segShowPStrip .seg-btn').forEach(b => b.classList.toggle('is-active', (b.dataset.val === '1') === Boolean(sh.showPStrip)));
    document.querySelectorAll('#segDockSize .seg-btn').forEach(b => b.classList.toggle('is-active', (b.dataset.val === '1') === Boolean(sh.compactDock)));
    document.querySelectorAll('#segShowBulletin .seg-btn').forEach(b => b.classList.toggle('is-active', (b.dataset.val === '1') === Boolean(sh.showBulletin)));
    document.querySelectorAll('#segBulletinMode .seg-btn').forEach(b => b.classList.toggle('is-active', b.dataset.val === (sh.bulletinMode || 'auto')));
    const vBul = document.getElementById('valShowBulletin'); if (vBul) vBul.textContent = sh.showBulletin ? '表示' : '非表示';
    const iBTag = document.getElementById('inpBulletinTag'); if (iBTag && document.activeElement !== iBTag) iBTag.value = sh.bulletinTag || 'BULLETIN';
    const iBTxt = document.getElementById('inpBulletinText'); if (iBTxt && document.activeElement !== iBTxt) iBTxt.value = sh.bulletinText || '';
    const iBDate = document.getElementById('inpBulletinDate'); if (iBDate && document.activeElement !== iBDate) iBDate.value = sh.bulletinDate || '';
    if (typeof updateBulletinStrip === 'function') updateBulletinStrip();
  }

  document.getElementById('ebShell').addEventListener('click', () => { syncShellChrome(); openSheet('shellSheet'); });
  document.getElementById('closeShell').addEventListener('click', closeAllSheets);
  ['.masthead', '.edition-strip', '.prophet-strip'].forEach(sel => {
    const el = document.querySelector(sel);
    if (el) el.addEventListener('click', (e) => {
      if (!state.isEditMode) return;
      e.stopPropagation(); syncShellChrome(); openSheet('shellSheet');
    });
  });

  document.querySelectorAll('#segThumbPos .seg-btn').forEach(b => b.addEventListener('click', () => {
    pushLayoutUndo(); state.shell.thumbPos = b.dataset.val; saveState(); syncShellChrome(); playSfx('snap');
  }));
  document.getElementById('rngThumbY').addEventListener('input', (e) => {
    state.shell.thumbY = Number(e.target.value); syncShellChrome(); saveState();
  });
  document.querySelectorAll('#segShowMast .seg-btn').forEach(b => b.addEventListener('click', () => {
    pushLayoutUndo(); state.shell.showMast = b.dataset.val === '1'; saveState(); syncShellChrome(); renderBoard(false); playSfx('tap');
  }));
  document.querySelectorAll('#segShowStrip .seg-btn').forEach(b => b.addEventListener('click', () => {
    pushLayoutUndo(); state.shell.showStrip = b.dataset.val === '1'; saveState(); syncShellChrome(); renderBoard(false); playSfx('tap');
  }));
  document.querySelectorAll('#segShowPStrip .seg-btn').forEach(b => b.addEventListener('click', () => {
    pushLayoutUndo(); state.shell.showPStrip = b.dataset.val === '1'; saveState(); syncShellChrome(); renderBoard(false); playSfx('tap');
  }));
  document.querySelectorAll('#segDockSize .seg-btn').forEach(b => b.addEventListener('click', () => {
    pushLayoutUndo(); state.shell.compactDock = b.dataset.val === '1'; saveState(); syncShellChrome(); renderBoard(false); playSfx('tap');
  }));

  const inpCustomTitle = document.getElementById('inpCustomTitle');
  const selRssTarget = document.getElementById('selRssTarget');
  const inpRssUrl = document.getElementById('inpRssUrl');
  function collectArticleNodes(currentBoardOnly = true) {
    const out = [];
    const seen = new Set();
    const visit = (n, depthLabel, plateIdx) => {
      if (!n) return;
      if (n.dir) { visit(n.a, depthLabel, plateIdx); visit(n.b, depthLabel, plateIdx); return; }
      if (n.type === 'article' && !seen.has(n.id)) {
        seen.add(n.id);
        out.push({ node: n, depthLabel, plateIdx });
      }
    };
    if (currentBoardOnly) {
      const cnt = Math.max(1, getBoardDensity() - 1);
      for (let i = 0; i < cnt; i++) visit(getPlateTree(state.depth, i), `第${state.depth}面`, i);
    } else {
      Object.keys(state.layouts).forEach(k => visit(state.layouts[k], k, 0));
    }
    return out;
  }
  function getSelectedRssTargetNode() {
    if (!selRssTarget) return null;
    const val = selRssTarget.value;
    if (!val || val === '__ALL__') return null;
    const found = collectArticleNodes(true).find(x => x.node.id === val) || collectArticleNodes(false).find(x => x.node.id === val);
    return found ? found.node : null;
  }
  function syncRssTargetSelect() {
    if (!selRssTarget) return;
    const prevVal = selRssTarget.value;
    const list = collectArticleNodes(true);
    let html = '';
    list.forEach((item, idx) => {
      const c = item.node.config || {};
      const tag = (c.kicker || c.headline || '未設定').replace(/\s+/g, ' ').slice(0, 18);
      const hasUrl = c.rssUrl || c.link ? ' [URL済]' : '';
      html += `<option value="${escapeAttr(item.node.id)}">記事枠 #${idx + 1}（${escapeHtml(tag)}）${hasUrl}</option>`;
    });
    html += `<option value="__ALL__">全記事枠へ一括適用（旧動作）</option>`;
    selRssTarget.innerHTML = html;
    if (prevVal && Array.from(selRssTarget.options).some(o => o.value === prevVal)) {
      selRssTarget.value = prevVal;
    } else if (state.selectedLeafId && list.some(x => x.node.id === state.selectedLeafId)) {
      selRssTarget.value = state.selectedLeafId;
    } else if (list.length) {
      selRssTarget.value = list[0].node.id;
    } else {
      selRssTarget.value = '__ALL__';
    }
    if (inpRssUrl) {
      const tn = getSelectedRssTargetNode();
      inpRssUrl.value = tn ? ((tn.config && (tn.config.rssUrl || tn.config.link)) || '') : (state.shell.rssUrl || '');
    }
  }
  if (selRssTarget) {
    selRssTarget.addEventListener('change', () => {
      if (!inpRssUrl) return;
      const tn = getSelectedRssTargetNode();
      inpRssUrl.value = tn ? ((tn.config && (tn.config.rssUrl || tn.config.link)) || '') : (state.shell.rssUrl || '');
    });
  }
  if (inpCustomTitle) {
    inpCustomTitle.addEventListener('input', (e) => {
      state.shell.customTitle = e.target.value;
      saveState(); syncVisualTheme();
    });
  }
  if (inpRssUrl) {
    inpRssUrl.addEventListener('input', (e) => {
      const tn = getSelectedRssTargetNode();
      if (tn) {
        if (!tn.config) tn.config = {};
        const raw = (e.target.value || '').trim();
        const norm = raw ? normalizeWebUrl(raw) : '';
        tn.config.rssUrl = norm;
        tn.config.link = norm;
      } else {
        state.shell.rssUrl = e.target.value;
      }
      saveState();
    });
  }

  async function syncLiveLocalWeather(useGeo = false, silent = false) {
    const lbl = document.getElementById('valLiveSync');
    if (lbl && !silent) lbl.textContent = '取得中…';
    let lat = 36.6959, lon = 137.2137, cityLabel = 'TOYAMA';
    if (useGeo && navigator.geolocation) {
      try {
        const pos = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { timeout: 4500 }));
        lat = pos.coords.latitude; lon = pos.coords.longitude;
        cityLabel = `${lat.toFixed(2)}N · ${lon.toFixed(2)}E`;
      } catch (_) {}
    }
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,surface_pressure,wind_speed_10m,weather_code&hourly=surface_pressure&past_days=1&forecast_days=1&timezone=auto`;
      const resp = await fetch(url);
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const data = await resp.json();
      const cur = data.current || {};
      const temp = cur.temperature_2m !== undefined ? Math.round(cur.temperature_2m) : 9;
      const hpa = cur.surface_pressure !== undefined ? Number(cur.surface_pressure).toFixed(1) : '1018.4';
      const wind = cur.wind_speed_10m !== undefined ? Number(cur.wind_speed_10m).toFixed(1) : '2.1';
      let series24h = null;
      if (data.hourly && Array.isArray(data.hourly.surface_pressure) && Array.isArray(data.hourly.time)) {
        const nowIso = (cur.time || new Date().toISOString().slice(0, 13));
        let endIdx = data.hourly.time.findIndex(t => t >= nowIso);
        if (endIdx < 23) endIdx = Math.min(data.hourly.surface_pressure.length - 1, 24);
        const startIdx = Math.max(0, endIdx - 23);
        const slice = data.hourly.surface_pressure.slice(startIdx, endIdx + 1).map(Number).filter(v => !Number.isNaN(v));
        if (slice.length >= 6) {
          slice[slice.length - 1] = Number(hpa);
          series24h = slice;
        }
      }
      const note = `実測24h · 風速 ${wind}m/s · ${hpa} hPa（Open-Meteo）`;
      state.liveWeather = { city: cityLabel, lat, lon, temp, hpa, wind, note, series24h, updatedAt: Date.now(), offline: false };
      FOLIO_DISPATCHES.forEach(fd => { fd.city = cityLabel; fd.temp = temp; fd.hpa = hpa; fd.note = note; });
      const visit = (n) => {
        if (!n) return;
        if (n.dir) { visit(n.a); visit(n.b); return; }
        if (n.type === 'weather') { n.config.city = cityLabel; n.config.temp = temp; n.config.hpa = hpa; n.config.note = note; }
      };
      Object.keys(state.layouts).forEach(k => visit(state.layouts[k]));
      saveState(); renderBoard(false);
      if (lbl) lbl.textContent = `実測 ${temp}°C · ${hpa}hPa`;
      if (!silent) showToast(`現在地の24時間気圧・気象（${temp}°C / ${hpa}hPa）を全階層へ反映しました`);
    } catch (err) {
      if (state.liveWeather && state.liveWeather.updatedAt) {
        state.liveWeather.offline = true;
        saveState();
        renderBoard(false);
        const cd = new Date(state.liveWeather.updatedAt);
        const hhmm = `${String(cd.getHours()).padStart(2, '0')}:${String(cd.getMinutes()).padStart(2, '0')}`;
        if (lbl) lbl.textContent = `CACHED ${hhmm}`;
        if (!silent) showToast(`オフラインのためキャッシュ (${hhmm}) を表示中です`);
      } else {
        if (lbl && !silent) lbl.textContent = 'オフライン';
        if (!silent) showToast('気象取得に失敗しました（オフラインまたは接続制限）');
      }
    }
  }

  // RSS engine moved to meridian-rss.js (v57)

  document.getElementById('btnFetchLocalWx').addEventListener('click', () => syncLiveLocalWeather(true));
  document.getElementById('btnFetchRss').addEventListener('click', async () => {
    const tn = getSelectedRssTargetNode();
    if (tn) {
      if (!tn.config) tn.config = {};
      if (inpRssUrl && inpRssUrl.value.trim()) {
        const norm = normalizeWebUrl(inpRssUrl.value);
        tn.config.rssUrl = norm;
        tn.config.link = norm;
      }
      const ok = await syncRssFeed(false, tn);
      if (ok) syncRssTargetSelect();
    } else {
      const ok = await syncRssFeed(false, null);
      if (ok) syncRssTargetSelect();
    }
  });

  if (thumbIndexEl) {
    let riffleActive = false, draggingPos = false;
    const pickTabAtY = (clientY) => {
      const tabs = Array.from(thumbIndexEl.querySelectorAll('.thumb-tab'));
      for (const tb of tabs) {
        const r = tb.getBoundingClientRect();
        if (clientY >= r.top && clientY <= r.bottom) {
          const d = Number(tb.dataset.depth);
          if (d !== state.depth && !state.isAnimating) { diveToDepth(d, tb); }
          break;
        }
      }
    };
    thumbIndexEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (state.isEditMode) {
        draggingPos = true; pushLayoutUndo(); thumbIndexEl.setPointerCapture(e.pointerId);
        return;
      }
      riffleActive = true; pickTabAtY(e.clientY);
    });
    thumbIndexEl.addEventListener('pointermove', (e) => {
      if (draggingPos) {
        e.stopPropagation();
        const r = boardWrap.getBoundingClientRect();
        const pct = Math.max(18, Math.min(82, Math.round(((e.clientY - r.top) / Math.max(1, r.height)) * 100)));
        state.shell.thumbY = pct; syncShellChrome();
        return;
      }
      if (riffleActive) { e.stopPropagation(); pickTabAtY(e.clientY); }
    });
    const endRiffle = () => {
      if (draggingPos) { draggingPos = false; saveState(); showToast('小口インデックスを移動しました', true); }
      riffleActive = false;
    };
    thumbIndexEl.addEventListener('pointerup', endRiffle);
    thumbIndexEl.addEventListener('pointercancel', endRiffle);
  }

  const origUpdateHeader = updateHeaderUi;
  updateHeaderUi = function() { origUpdateHeader(); syncThumbIndex(); };

  // Also push undo when inspector changes module type or rules
  ['segModType1', 'segModType2', 'segModType3', 'segModType4', 'segModType5', 'segLeafRules'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('pointerdown', () => pushLayoutUndo(), true);
  });

  function bootMeridianApp() {
    loadState();
    migrateSubFoliosToFlat();
    hydrateCachedAndroidAppsEarly();
    try {
      const cleanMemoWalk = (n) => {
        if (!n) return;
        if (n.dir) { cleanMemoWalk(n.a); cleanMemoWalk(n.b); return; }
        if (n.type === 'memo' && n.config && Array.isArray(n.config.items)) {
          n.config.items = n.config.items.filter(it => it && String(it.text || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim().length > 0);
        }
      };
      Object.keys(state.layouts || {}).forEach(k => cleanMemoWalk(state.layouts[k]));
    } catch (_) {}
    syncVisualTheme();
    syncShellChrome();
    syncUndoUi();
    renderBoard(false);
    document.documentElement.classList.remove('is-booting');
    _bootReadyAt = Date.now();
    if (typeof updateBulletinStrip === 'function') updateBulletinStrip();
    if (typeof updateScrapbookButtonLabel === 'function') updateScrapbookButtonLabel();
    if (typeof renderSealedAppsVaultList === 'function') renderSealedAppsVaultList();
    if (typeof syncMorningBriefToggleBtn === 'function') syncMorningBriefToggleBtn();
    updateLiveClocks();
    requestAnimationFrame(() => {
      renderBackingSubstrate();
      if (HAS_ANDROID_BRIDGE) {
        syncAndroidStatusOnly();
        syncAndroidMediaAndCalendar();
        refreshPhonographWidgetsInPlace();
        badgeVersion++;
        if (activeFolioEntry) syncEntryBadgesIfNeeded(activeFolioEntry);
      }
    });
    setInterval(updateLiveClocks, 1000);
    setTimeout(() => { if (typeof maybeAutoRefreshDailyRss === 'function') maybeAutoRefreshDailyRss(false); }, 2500);
    setInterval(() => { if (androidMediaState.active && androidMediaState.isPlaying) syncPhonographProgressBars(); }, 250);
    if (HAS_ANDROID_BRIDGE) {
      // Defer 149-app PackageManager scan until after first paint for snappy launch
      setTimeout(() => syncAndroidInstalledApps(false), 180);
      setInterval(() => {
        if (!document.hidden) { syncAndroidStatusOnly(); syncAndroidMediaAndCalendar(); }
      }, 30000);
      const bHome = document.getElementById('btnAndroidHome');
      if (bHome) bHome.addEventListener('click', () => window.AndroidBridge.openHomeSettings());
      const bNotif = document.getElementById('btnAndroidNotif');
      if (bNotif) bNotif.addEventListener('click', () => window.AndroidBridge.openNotificationSettings());
      const bIcon = document.getElementById('btnAndroidIconMode');
      if (bIcon) bIcon.addEventListener('click', () => {
        state.nativeIcons = (state.nativeIcons === false);
        saveState();
        syncAndroidStatusOnly();
        renderBoard(false);
        playSfx('tap');
        showToast(state.nativeIcons ? 'シェルフを銅版画アイコンにしました' : 'シェルフを活字グリフにしました');
      });
    }
  }

  let resizeTimer = null;
  let lastViewportW = window.innerWidth;
  let lastViewportH = window.innerHeight;
  window.addEventListener('resize', () => {
    const ae = document.activeElement;
    const isTyping = !!(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable));
    const curW = window.innerWidth;
    const curH = window.innerHeight;
    // Ignore soft-keyboard vertical resize while typing (prevents TELEGRAM keyboard collapse)
    if (isTyping && Math.abs(curW - lastViewportW) < 4) return;
    if (Math.abs(curW - lastViewportW) < 4 && Math.abs(curH - lastViewportH) < 48) return;
    lastViewportW = curW;
    lastViewportH = curH;
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { renderBackingSubstrate(); renderBoard(false); }, 140);
  });

  // =========================================================
  // v20: PLATE LEDGER & FOLIO TREE WIRING
  // =========================================================
  const ebLedgerBtn = document.getElementById('ebLedger');
  if (ebLedgerBtn) ebLedgerBtn.addEventListener('click', openLedgerSheet);
  document.getElementById('ebFolios')?.addEventListener('click', () => {
    openIndexSheet('folios');
  });
  document.getElementById('btnFolioSelAll')?.addEventListener('click', () => {
    document.querySelectorAll('#dirList .folio-card-chk').forEach(chk => {
      if (!chk.checked) { chk.checked = true; chk.dispatchEvent(new Event('change')); }
    });
  });
  document.getElementById('btnFolioSelClear')?.addEventListener('click', () => {
    selectedFolioKeys.clear();
    document.querySelectorAll('#dirList .folio-card-chk').forEach(chk => { chk.checked = false; });
    document.querySelectorAll('#dirList .folio-card.is-selected').forEach(c => c.classList.remove('is-selected'));
    updateFolioBulkBar();
    playSfx('tap');
  });
  document.getElementById('btnFolioBulkDel')?.addEventListener('click', (e) => {
    if (selectedFolioKeys.size === 0) return;
    if (!requireSecondTap(e.currentTarget, `もう一度で ${selectedFolioKeys.size}面を削除`, `注意：選択中の ${selectedFolioKeys.size} 面を削除します（もう一度タップで実行）`)) return;
    bulkDeleteSelectedFolios();
  });
  document.getElementById('btnAddNewFolio')?.addEventListener('click', () => {
    const active = getActiveRootFolios(true);
    const nextNum = active.reduce((m, n) => Math.max(m, n), 0) + 1;
    state.deletedFolios = (state.deletedFolios || []).filter(n => n !== nextNum);
    if (!state.extraFolios.includes(nextNum)) state.extraFolios.push(nextNum);
    saveState();
    renderFolioTree();
    playSfx('musica', 3);
    showToast(`FOLIO ${String(nextNum).padStart(2, '0')} を追加しました`);
  });
  const closeLedgerBtn = document.getElementById('closeLedger');
  if (closeLedgerBtn) closeLedgerBtn.addEventListener('click', closeAllSheets);
  document.querySelectorAll('#ledgerAddGrid .ledger-add-btn').forEach(btn => {
    btn.addEventListener('click', () => addModuleToCurrentBoard(btn.dataset.addType));
  });


  // =========================================================
  // v21: MY-APP DIRECTORY EDITOR, JSON BACKUP/RESTORE & AUTO-SYNC
  // =========================================================
  let editingAppId = null;
  function syncAppToShelves(appObj, removedId = null) {
    const visit = (n) => {
      if (!n) return;
      if (n.dir) { visit(n.a); visit(n.b); return; }
      if (n.type === 'shelf' && n.config && Array.isArray(n.config.items)) {
        if (removedId) {
          n.config.items = n.config.items.filter(it => it.id !== removedId);
        } else if (appObj) {
          n.config.items.forEach(it => {
            if (it.id === appObj.id) { it.glyph = appObj.glyph; it.name = appObj.name; it.cat = appObj.cat; it.url = appObj.url; }
          });
        }
      }
    };
    Object.keys(state.layouts).forEach(k => visit(state.layouts[k]));
  }

  function openAppEditor(appId = null) {
    editingAppId = appId;
    const panel = document.getElementById('appEditorPanel');
    const title = document.getElementById('appEditorTitle');
    const delBtn = document.getElementById('btnDeleteAppItem');
    const existing = appId ? APP_CATALOG.find(a => a.id === appId) : null;
    document.getElementById('aeGlyph').value = existing ? existing.glyph : '★';
    document.getElementById('aeName').value = existing ? existing.name : '';
    document.getElementById('aeCat').value = existing ? (existing.cat || '') : 'Web';
    document.getElementById('aeUrl').value = existing ? (existing.url || '') : 'https://';
    if (title) title.textContent = existing ? `「${existing.name}」の編集` : '新規マイアプリを追加';
    if (delBtn) delBtn.style.display = (existing && !existing.pkg) ? '' : 'none';
    if (panel) panel.classList.add('is-open');
  }

  const btnToggleAppAdd = document.getElementById('btnToggleAppAdd');
  if (btnToggleAppAdd) btnToggleAppAdd.addEventListener('click', () => openAppEditor(null));
  const btnCloseAppEditor = document.getElementById('btnCloseAppEditor');
  if (btnCloseAppEditor) btnCloseAppEditor.addEventListener('click', () => {
    const p = document.getElementById('appEditorPanel');
    if (p) p.classList.remove('is-open');
  });
  const btnSaveAppItem = document.getElementById('btnSaveAppItem');
  if (btnSaveAppItem) btnSaveAppItem.addEventListener('click', () => {
    const glyph = (document.getElementById('aeGlyph').value || 'A').trim().slice(0, 2);
    const name = (document.getElementById('aeName').value || '').trim();
    const cat = (document.getElementById('aeCat').value || 'Web').trim();
    const url = normalizeWebUrl(document.getElementById('aeUrl').value || '');
    if (!name) { showToast('アプリ名を入力してください'); return; }
    if (editingAppId) {
      const target = APP_CATALOG.find(a => a.id === editingAppId);
      if (target) {
        target.glyph = glyph; target.name = name; target.cat = cat; target.url = url;
        if (target.pkg) {
          if (!state.appOverrides || typeof state.appOverrides !== 'object') state.appOverrides = {};
          state.appOverrides[target.pkg] = { glyph, name, cat };
        }
        syncAppToShelves(target);
      }
    } else {
      const newApp = { id: 'app_' + Date.now().toString(36), glyph, name, cat, url };
      APP_CATALOG.unshift(newApp);
    }
    saveState(); renderClassifiedDirectory(document.getElementById('telegraphInput')?.value || '');
    renderBoard(false);
    document.getElementById('appEditorPanel')?.classList.remove('is-open');
    showToast(`「${name}」を保存しました`);
  });
  const btnDeleteAppItem = document.getElementById('btnDeleteAppItem');
  if (btnDeleteAppItem) btnDeleteAppItem.addEventListener('click', () => {
    if (!editingAppId) return;
    APP_CATALOG = APP_CATALOG.filter(a => a.id !== editingAppId);
    syncAppToShelves(null, editingAppId);
    saveState(); renderClassifiedDirectory(document.getElementById('telegraphInput')?.value || '');
    renderBoard(false);
    document.getElementById('appEditorPanel')?.classList.remove('is-open');
    showToast('目録から削除しました');
  });
  const btnResetApps = document.getElementById('btnResetApps');
  if (btnResetApps) btnResetApps.addEventListener('click', (e) => {
    if (HAS_ANDROID_BRIDGE) {
      _lastNativePkgSig = '';
      _androidAppsLoaded = false;
      syncAndroidInstalledApps(true);
      renderClassifiedDirectory(document.getElementById('telegraphInput')?.value || '');
      playSfx('snap');
      showToast(`端末の全アプリを再読込しました（${APP_CATALOG.length}件）`);
      return;
    }
    if (!requireSecondTap(e.currentTarget, 'もう一度タップで目録を初期化', '注意：アプリ目録を標準へ戻します（もう一度タップで実行）')) return;
    APP_CATALOG = DEFAULT_APP_CATALOG.map(a => ({ ...a }));
    saveState(); renderClassifiedDirectory(document.getElementById('telegraphInput')?.value || '');
    showToast('アプリ目録を標準へ戻しました');
  });
  const btnRecentToggle = document.getElementById('btnToggleRecentApps');
  if (btnRecentToggle) btnRecentToggle.addEventListener('click', () => {
    state.showRecentApps = (state.showRecentApps === false);
    saveState();
    syncVisualTheme();
    renderClassifiedDirectory(document.getElementById('telegraphInput')?.value || '');
    playSfx('tap');
    showToast(state.showRecentApps ? '最近使用したアプリ欄を表示にしました' : '最近使用したアプリ欄を非表示にしました');
  });
  const btnOpenHidden = document.getElementById('btnOpenHiddenApps');
  if (btnOpenHidden) btnOpenHidden.addEventListener('click', () => {
    if (typeof renderHiddenAppsRestoreList === 'function') renderHiddenAppsRestoreList();
    playSfx('tap');
    openSheet('hiddenAppsSheet');
  });

  const btnIdxFocusToggle = document.getElementById('btnToggleIndexFocus');
  if (btnIdxFocusToggle) btnIdxFocusToggle.addEventListener('click', () => {
    state.indexAutoFocus = !state.indexAutoFocus;
    saveState(); syncVisualTheme(); playSfx('snap');
    showToast(`§ INDEX 自動キーボードを ${state.indexAutoFocus ? 'ON' : 'OFF'} にしました`);
  });
  const btnHomeResetToggle = document.getElementById('btnToggleHomeReset');
  if (btnHomeResetToggle) btnHomeResetToggle.addEventListener('click', () => {
    state.homeResetToFirst = !(state.homeResetToFirst !== false);
    saveState(); syncVisualTheme(); playSfx('snap');
    showToast(state.homeResetToFirst ? 'ホーム押下時に第1面へ戻る設定にしました' : 'ホーム押下時に現在の面を維持する設定にしました');
  });
  const btnDarkDimToggle = document.getElementById('btnToggleDarkDim');
  if (btnDarkDimToggle) btnDarkDimToggle.addEventListener('click', () => {
    state.darkDimMedia = !(state.darkDimMedia !== false);
    saveState(); syncVisualTheme(); playSfx('snap');
    showToast(state.darkDimMedia ? '暗色テーマ時の写真・ジャケット自動減光をONにしました' : '暗色テーマ時の写真・ジャケット自動減光をOFFにしました');
  });
  const btnEditLockToggle = document.getElementById('btnToggleEditLock');
  if (btnEditLockToggle) btnEditLockToggle.addEventListener('click', () => {
    state.editLongPressOnly = !state.editLongPressOnly;
    saveState(); syncVisualTheme(); playSfx('snap');
    showToast(state.editLongPressOnly ? '組版誤爆ロックをONにしました（長押しで編集開始）' : '組版誤爆ロックをOFFにしました');
  });
  const btnImmNavToggle = document.getElementById('btnToggleImmersiveNav');
  if (btnImmNavToggle) btnImmNavToggle.addEventListener('click', () => {
    state.immersiveNav = !state.immersiveNav;
    saveState();
    syncVisualTheme();
    playSfx('tap');
    showToast(state.immersiveNav ? '下部ナビバー自動収納をONにしました（下端スワイプで一時表示）' : '下部ナビバーを常時表示に戻しました');
  });
  const btnDockPosToggle = document.getElementById('btnCycleDockPos');
  if (btnDockPosToggle) btnDockPosToggle.addEventListener('click', () => {
    const order = ['auto', 'side', 'bottom'];
    const cur = state.dockPosition || 'auto';
    state.dockPosition = order[(order.indexOf(cur) + 1) % order.length];
    saveState();
    syncVisualTheme();
    renderBoard(false);
    playSfx('tap');
    const msg = { auto: '操作ドック: 自動（タブレット幅で右端へ退避）', side: '操作ドック: 右端縦バーに固定', bottom: '操作ドック: 下端に固定' };
    showToast(msg[state.dockPosition]);
  });
  const btnAutoHomeToggle = document.getElementById('btnToggleAutoHomeFolio');
  if (btnAutoHomeToggle) btnAutoHomeToggle.addEventListener('click', () => {
    state.autoFolioSchedule = !state.autoFolioSchedule;
    if (state.autoFolioSchedule) {
      const vis = getActiveRootFolios(false);
      state.homeFolioMorning = vis[0] ?? 0;
      state.homeFolioDay = vis[1] ?? vis[0] ?? 0;
      state.homeFolioNight = vis[2] ?? vis[0] ?? 0;
    }
    saveState(); syncVisualTheme(); playSfx('snap');
    showToast(state.autoFolioSchedule ? '表紙の時間帯自動切替をONにしました（朝/昼/夜で着地面を自動切替）' : '表紙の時間帯自動切替をOFFにしました');
  });

  // JSON Backup & Restore (v76: Full round-trip + Pre-write schema validation)
  function buildMeridianBackupPayload() {
    return {
      app: 'THE_MERIDIAN_GAZETTE',
      version: 'v76',
      exportedAt: new Date().toISOString(),
      data: {
        depth: state.depth, density: state.density, boardDensities: state.boardDensities, boardCoreModes: state.boardCoreModes, boardCoreRatios: state.boardCoreRatios, editionPresets: state.editionPresets,
        recentApps: state.recentApps || [], showRecentApps: state.showRecentApps !== false, immersiveNav: Boolean(state.immersiveNav), dockPosition: state.dockPosition || 'auto',
        indexAutoFocus: Boolean(state.indexAutoFocus), homeResetToFirst: state.homeResetToFirst !== false,
        mech: state.mech, rollSteps: state.rollSteps, waveMs: state.waveMs, edition: state.edition, font: state.font, substrate: state.substrate, tileOpacity: state.tileOpacity, bleed: state.bleed, sfx: state.sfx,
        nativeIcons: state.nativeIcons, shelfStyle: state.shelfStyle, deletedFolios: state.deletedFolios, extraFolios: state.extraFolios,
        folioOrder: state.folioOrder, hiddenFolios: state.hiddenFolios, homeFolio: state.homeFolio, folioTitles: state.folioTitles,
        autoFolioSchedule: Boolean(state.autoFolioSchedule), homeFolioMorning: state.homeFolioMorning, homeFolioDay: state.homeFolioDay, homeFolioNight: state.homeFolioNight,
        darkDimMedia: state.darkDimMedia !== false, editLongPressOnly: Boolean(state.editLongPressOnly),
        agentWire: state.agentWire || null, appUsage: state.appUsage || {}, appOverrides: state.appOverrides || {}, subFolioRedirects: state.subFolioRedirects || {},
        hiddenApps: state.hiddenApps || [], bookmarks: state.bookmarks || [], lastBriefDate: state.lastBriefDate || '', morningBriefEnabled: state.morningBriefEnabled !== false,
        scrapbook: (state.scrapbook || []).slice(0, 80), sealedApps: (state.sealedApps || []).filter(x => x && typeof x.until === 'number' && x.until > Date.now()),
        rssLastDailyDate: state.rssLastDailyDate || '', liveWeather: state.liveWeather || null,
        shell: state.shell, layouts: state.layouts, apps: APP_CATALOG
      }
    };
  }

  const btnShareBackupJson = document.getElementById('btnShareBackupJson');
  if (btnShareBackupJson) btnShareBackupJson.addEventListener('click', async () => {
    const jsonText = JSON.stringify(buildMeridianBackupPayload(), null, 2);
    const stamp = new Date().toISOString().slice(0, 10);
    if (HAS_ANDROID_BRIDGE && window.AndroidBridge && typeof window.AndroidBridge.shareText === 'function') {
      const ok = window.AndroidBridge.shareText(`THE MERIDIAN GAZETTE Backup (${stamp})`, jsonText);
      if (ok) { playSfx('snap'); showToast('共有シートでバックアップを送出しました'); return; }
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: `THE MERIDIAN GAZETTE Backup (${stamp})`, text: jsonText });
        playSfx('snap');
        return;
      } catch (_) {}
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(jsonText);
        playSfx('snap');
        showToast('バックアップJSONをクリップボードにコピーしました');
        return;
      }
    } catch (_) {}
    showToast('バックアップJSONの送出に失敗しました');
  });

  const btnBackupJson = document.getElementById('btnBackupJson');
  if (btnBackupJson) btnBackupJson.addEventListener('click', () => {
    const payload = buildMeridianBackupPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    a.href = url; a.download = `meridian-gazette-backup-${stamp}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
    showToast('紙面・アプリ設定のJSONバックアップを保存しました');
  });

  const btnRestoreJson = document.getElementById('btnRestoreJson');
  const inpRestoreJson = document.getElementById('inpRestoreJson');
  if (btnRestoreJson && inpRestoreJson) {
    btnRestoreJson.addEventListener('click', () => inpRestoreJson.click());
    inpRestoreJson.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const parsed = JSON.parse(r.result);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error('JSONルートがオブジェクトではありません');
          }
          if (parsed.app && parsed.app !== 'THE_MERIDIAN_GAZETTE') {
            throw new Error('別アプリのJSONファイルです');
          }
          const d = (parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)) ? parsed.data : parsed;
          if (!d.layouts || typeof d.layouts !== 'object' || Array.isArray(d.layouts)) {
            throw new Error('紙面レイアウト(layouts)が見つかりません');
          }
          const layoutVals = Object.values(d.layouts);
          for (const lv of layoutVals) {
            if (!lv || typeof lv !== 'object' || Array.isArray(lv)) {
              throw new Error('layouts 内に破損した区画データがあります');
            }
          }
          if (d.apps !== undefined && (!Array.isArray(d.apps) || d.apps.some(a => !a || typeof a !== 'object'))) {
            throw new Error('アプリ一覧(apps)の形式が不正です');
          }
          // Pre-validation passed: safe to apply without risking partial corruption
          if (typeof d.depth === 'number' && Number.isFinite(d.depth)) state.depth = Math.max(0, Math.floor(d.depth));
          if (typeof d.density === 'number' && Number.isFinite(d.density)) state.density = Math.max(2, Math.min(6, Math.floor(d.density)));
          if (d.boardDensities && typeof d.boardDensities === 'object' && !Array.isArray(d.boardDensities)) state.boardDensities = d.boardDensities;
          if (d.boardCoreModes && typeof d.boardCoreModes === 'object' && !Array.isArray(d.boardCoreModes)) state.boardCoreModes = d.boardCoreModes;
          if (d.boardCoreRatios && typeof d.boardCoreRatios === 'object' && !Array.isArray(d.boardCoreRatios)) state.boardCoreRatios = d.boardCoreRatios;
          if (Array.isArray(d.editionPresets)) state.editionPresets = d.editionPresets.slice(0, 12);
          if (Array.isArray(d.recentApps)) state.recentApps = d.recentApps.filter(x => x && typeof x === 'object').slice(0, 6);
          if (typeof d.indexAutoFocus === 'boolean') state.indexAutoFocus = d.indexAutoFocus;
          if (typeof d.homeResetToFirst === 'boolean') state.homeResetToFirst = d.homeResetToFirst;
          if (typeof d.mech === 'string') state.mech = d.mech;
          if (typeof d.rollSteps === 'number' && Number.isFinite(d.rollSteps)) state.rollSteps = d.rollSteps;
          if (typeof d.waveMs === 'number' && Number.isFinite(d.waveMs)) state.waveMs = d.waveMs;
          if (d.edition && EDITION_META[d.edition]) state.edition = d.edition;
          if (typeof d.font === 'string') state.font = d.font;
          if (typeof d.substrate === 'string') state.substrate = d.substrate;
          if (typeof d.tileOpacity === 'number' && Number.isFinite(d.tileOpacity)) state.tileOpacity = d.tileOpacity;
          if (typeof d.bleed === 'number' && Number.isFinite(d.bleed)) state.bleed = d.bleed;
          if (typeof d.sfx === 'boolean') state.sfx = d.sfx;
          if (typeof d.nativeIcons === 'boolean') state.nativeIcons = d.nativeIcons;
          if (typeof d.shelfStyle === 'string' && ['medallion','hatching','dropcap','classifieds','classic'].includes(d.shelfStyle)) state.shelfStyle = d.shelfStyle;
          if (Array.isArray(d.deletedFolios)) state.deletedFolios = d.deletedFolios.filter(n => typeof n === 'number' && n > 0);
          if (Array.isArray(d.extraFolios)) state.extraFolios = d.extraFolios.filter(n => typeof n === 'number' && n > 0);
          if (Array.isArray(d.folioOrder)) state.folioOrder = d.folioOrder.filter(n => typeof n === 'number' && n >= 0);
          if (Array.isArray(d.hiddenFolios)) state.hiddenFolios = d.hiddenFolios.filter(n => typeof n === 'number' && n >= 0);
          if (typeof d.homeFolio === 'number' && d.homeFolio >= 0) state.homeFolio = Math.floor(d.homeFolio);
          if (d.folioTitles && typeof d.folioTitles === 'object' && !Array.isArray(d.folioTitles)) state.folioTitles = d.folioTitles;
          if (typeof d.autoFolioSchedule === 'boolean') state.autoFolioSchedule = d.autoFolioSchedule;
          if (typeof d.homeFolioMorning === 'number' && d.homeFolioMorning >= 0) state.homeFolioMorning = Math.floor(d.homeFolioMorning);
          if (typeof d.homeFolioDay === 'number' && d.homeFolioDay >= 0) state.homeFolioDay = Math.floor(d.homeFolioDay);
          if (typeof d.homeFolioNight === 'number' && d.homeFolioNight >= 0) state.homeFolioNight = Math.floor(d.homeFolioNight);
          if (typeof d.darkDimMedia === 'boolean') state.darkDimMedia = d.darkDimMedia;
          if (typeof d.editLongPressOnly === 'boolean') state.editLongPressOnly = d.editLongPressOnly;
          if (typeof d.showRecentApps === 'boolean') state.showRecentApps = d.showRecentApps;
          if (typeof d.immersiveNav === 'boolean') state.immersiveNav = d.immersiveNav;
          if (typeof d.dockPosition === 'string' && ['auto', 'side', 'bottom'].includes(d.dockPosition)) state.dockPosition = d.dockPosition;
          if (d.agentWire && typeof d.agentWire === 'object' && !Array.isArray(d.agentWire)) state.agentWire = d.agentWire;
          if (d.appUsage && typeof d.appUsage === 'object' && !Array.isArray(d.appUsage)) state.appUsage = d.appUsage;
          if (d.appOverrides && typeof d.appOverrides === 'object' && !Array.isArray(d.appOverrides)) state.appOverrides = d.appOverrides;
          if (d.subFolioRedirects && typeof d.subFolioRedirects === 'object' && !Array.isArray(d.subFolioRedirects)) state.subFolioRedirects = d.subFolioRedirects;
          if (Array.isArray(d.hiddenApps)) state.hiddenApps = d.hiddenApps.filter(x => typeof x === 'string' && x.trim());
          if (Array.isArray(d.bookmarks)) state.bookmarks = d.bookmarks.filter(b => b && typeof b.depth === 'number' && Array.isArray(b.stack)).slice(0, 3);
          if (typeof d.lastBriefDate === 'string') state.lastBriefDate = d.lastBriefDate;
          if (typeof d.morningBriefEnabled === 'boolean') state.morningBriefEnabled = d.morningBriefEnabled;
          if (Array.isArray(d.scrapbook)) state.scrapbook = d.scrapbook.filter(x => x && (x.text || x.url)).slice(0, 80);
          if (Array.isArray(d.sealedApps)) state.sealedApps = d.sealedApps.filter(x => x && x.key && typeof x.until === 'number' && x.until > Date.now());
          if (typeof d.rssLastDailyDate === 'string') state.rssLastDailyDate = d.rssLastDailyDate;
          if (d.shell && typeof d.shell === 'object' && !Array.isArray(d.shell)) state.shell = { ...state.shell, ...d.shell };
          state.layouts = d.layouts;
          if (Array.isArray(d.apps) && d.apps.length) APP_CATALOG = d.apps.map(a => ({ ...a }));
          if (d.liveWeather && typeof d.liveWeather === 'object') state.liveWeather = d.liveWeather;
          state.boardStack = [];
          folioCacheRev++;
          migrateShelfUrls();
          saveState(); syncVisualTheme(); syncShellChrome(); renderBackingSubstrate(); renderBoard(false);
          if (typeof renderHiddenAppsRestoreList === 'function') renderHiddenAppsRestoreList();
          closeAllSheets();
          showToast('JSONバックアップから紙面・設定を安全に復元しました');
        } catch (err) {
          showToast(`復元中止：${(err && err.message) ? err.message : 'JSON形式が不正です'}`);
        }
        inpRestoreJson.value = '';
      };
      r.readAsText(f);
    });
  }

  evaluateAutoEdition(true);
  setInterval(() => evaluateAutoEdition(true), 60000);

  // Non-blocking startup auto-sync (20-min TTL) for Live Weather & saved RSS
  setTimeout(() => {
    const TTL = 20 * 60 * 1000;
    const now = Date.now();
    if (!state.liveWeather || !state.liveWeather.updatedAt || (now - state.liveWeather.updatedAt) > TTL) {
      syncLiveLocalWeather(false, true);
    }
    if (!state.rssUpdatedAt || (now - state.rssUpdatedAt) > TTL) {
      const perFrameNodes = collectArticleNodes(false).filter(x => x.node.config && x.node.config.rssUrl);
      if (perFrameNodes.length) {
        state.rssUpdatedAt = now;
        (async () => {
          const urlCache = new Map();
          let changed = false;
          for (const item of perFrameNodes) {
            const u = normalizeWebUrl(item.node.config.rssUrl);
            if (!u) continue;
            try {
              if (!urlCache.has(u)) urlCache.set(u, await fetchRssFeedMulti(u));
              const parsed = urlCache.get(u);
              if (parsed && parsed.items && parsed.items.length) {
                const first = parsed.items[0];
                let rawSite = (parsed.feedTitle || '').trim();
                if (!rawSite || rawSite === 'EXTERNAL WIRE') {
                  try { rawSite = new URL(u).hostname.replace(/^www\./, ''); } catch (_) { rawSite = 'SITE'; }
                }
                const cleanSite = rawSite.slice(0, 32);
                item.node.config.kicker = cleanSite;
                item.node.config.headline = first.title;
                item.node.config.headlineJp = cleanSite;
                if (first.desc) item.node.config.body = first.desc;
                item.node.config.link = first.link || u;
                item.node.config.rssItems = parsed.items;
                item.node.config.rssIdx = 0;
                changed = true;
              }
            } catch (_) {}
          }
          if (changed) { saveState(); renderBoard(false); }
        })();
      }
    }
  }, 600);


  // =========================================================
  // v23: TELEGRAPH UNIVERSAL WEB SEARCH & DIRECT URL LAUNCH
  // =========================================================
  function executeTelegraphLookup() {
    const inp = document.getElementById('telegraphInput');
    const q = (inp ? inp.value : '').trim();
    if (!q) return;
    const calcAns = safeEvalMath(q);
    if (calcAns !== null) {
      const ansStr = String(Number(calcAns.toFixed(6)));
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ansStr).catch(() => {});
      showToast(`計算結果 ${ansStr} をコピーしました`);
      return;
    }
    if (/^https?:\/\//i.test(q) || (/^[a-z0-9-]+\.[a-z]{2,}/i.test(q) && !q.includes(' '))) {
      const targetUrl = /^https?:\/\//i.test(q) ? q : 'https://' + q;
      closeAllSheets();
      launchNativeOrUrl(targetUrl, targetUrl, '');
      return;
    }
    const ql = q.toLowerCase();
    const matched = APP_CATALOG.filter(a => (a.name || '').toLowerCase().includes(ql) || (a.cat || '').toLowerCase().includes(ql) || (a.pkg || '').toLowerCase().includes(ql) || (a.url || '').toLowerCase().includes(ql));
    if (matched.length === 1 && (matched[0].pkg || matched[0].url)) {
      closeAllSheets(); playSfx('musica', 3);
      recordRecentApp(matched[0]);
      if (launchNativeOrUrl(matched[0].url, matched[0].name, matched[0].pkg)) return;
    }
    closeAllSheets();
    launchNativeOrUrl(`https://www.google.com/search?q=${encodeURIComponent(q)}`, `「${q}」Web検索`, '');
  }
  const tInpEl = document.getElementById('telegraphInput');
  if (tInpEl) tInpEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); executeTelegraphLookup(); } });
  const tGoBtn = document.getElementById('btnTelegraphGo');
  if (tGoBtn) tGoBtn.addEventListener('click', executeTelegraphLookup);


  // =========================================================
  // v51: 6 NEW MODULES + BULLETIN STRIP + CONCORDANCE HELPERS
  // =========================================================
  function getTodayDateKey(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function getLastNDaysKeys(n = 7) {
    const out = [];
    const now = new Date();
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      out.push(getTodayDateKey(d));
    }
    return out;
  }
  function formatTallyMarks(cnt) {
    const c = Math.max(0, Number(cnt) || 0);
    if (c === 0) return '·';
    if (c <= 4) return '|'.repeat(c);
    const fives = Math.floor(c / 5);
    const rem = c % 5;
    if (fives <= 2) return '卌'.repeat(fives) + (rem ? ' ' + '|'.repeat(rem) : '');
    return `×${c}`;
  }
  function parseEpigraphEntries(raw) {
    const lines = String(raw || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    return lines.map(line => {
      const idx = line.lastIndexOf('|');
      if (idx > 0) return { text: line.slice(0, idx).trim(), src: line.slice(idx + 1).trim() };
      return { text: line, src: '' };
    });
  }
  function parseManualTimetable(raw) {
    return String(raw || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 5).map(line => {
      const m = line.match(/^(\d{1,2}:\d{2})\s+(.+)$/);
      if (m) return { timeLabel: m[1], title: m[2] };
      return { timeLabel: 'PLAN', title: line };
    });
  }

  // --- Chronometer helpers ---
  function computeChronoRemainingMs(cfg) {
    if (!cfg) return 0;
    if (cfg.mode === 'stopwatch') {
      const base = Number(cfg.swElapsed) || 0;
      return cfg.running && cfg.swStartAt ? base + Math.max(0, Date.now() - cfg.swStartAt) : base;
    }
    if (cfg.running && cfg.endAt) {
      return Math.max(0, cfg.endAt - Date.now());
    }
    return Math.max(0, Number(cfg.remainMs ?? cfg.durationMs ?? (25 * 60 * 1000)));
  }
  function formatChronoDisplay(cfg) {
    const ms = computeChronoRemainingMs(cfg);
    const totalSec = (cfg && cfg.mode === 'stopwatch') ? Math.floor(ms / 1000) : Math.ceil(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  function computeChronoProgressPct(cfg) {
    if (!cfg) return 0;
    if (cfg.mode === 'stopwatch') {
      const ms = computeChronoRemainingMs(cfg);
      return ((ms % 60000) / 60000) * 100;
    }
    const dur = Math.max(1000, Number(cfg.durationMs) || (25 * 60 * 1000));
    const rem = computeChronoRemainingMs(cfg);
    return Math.max(0, Math.min(100, (rem / dur) * 100));
  }
  function startChronoTimer(cfg, ms) {
    cfg.mode = 'timer';
    cfg.durationMs = ms;
    cfg.remainMs = ms;
    cfg.endAt = Date.now() + ms;
    cfg.running = true;
    cfg._notifiedDone = false;
  }
  function toggleChronoRun(cfg) {
    if (cfg.mode === 'stopwatch') {
      if (cfg.running) {
        cfg.swElapsed = (Number(cfg.swElapsed) || 0) + Math.max(0, Date.now() - (cfg.swStartAt || Date.now()));
        cfg.running = false;
        cfg.swStartAt = 0;
      } else {
        cfg.swStartAt = Date.now();
        cfg.running = true;
      }
      return;
    }
    if (cfg.running) {
      cfg.remainMs = computeChronoRemainingMs(cfg);
      cfg.running = false;
      cfg.endAt = 0;
    } else {
      const rem = Number(cfg.remainMs) > 0 ? Number(cfg.remainMs) : (Number(cfg.durationMs) || 25 * 60 * 1000);
      cfg.endAt = Date.now() + rem;
      cfg.running = true;
      cfg._notifiedDone = false;
    }
  }
  function toggleChronoStopwatch(cfg) {
    if (cfg.mode !== 'stopwatch') {
      cfg.mode = 'stopwatch';
      cfg.swElapsed = 0;
      cfg.swStartAt = Date.now();
      cfg.running = true;
    } else {
      toggleChronoRun(cfg);
    }
  }
  function updateChronoNodesInPlace() {
    const readouts = document.querySelectorAll('[data-chrono-readout]');
    if (!readouts.length) return;
    readouts.forEach(el => {
      const nid = el.dataset.chronoReadout;
      const node = findLeafByIdAllBoards(nid);
      if (!node || !node.config) return;
      const cfg = node.config;
      if (cfg.mode !== 'stopwatch' && cfg.running && cfg.endAt && Date.now() >= cfg.endAt) {
        cfg.running = false;
        cfg.remainMs = 0;
        cfg.endAt = 0;
        if (!cfg._notifiedDone) {
          cfg._notifiedDone = true;
          playSfx('musica', 4);
          if (navigator.vibrate) { try { navigator.vibrate([35, 60, 35]); } catch (_) {} }
          showToast('航海計：計測が完了しました');
          saveState();
        }
      }
      el.textContent = formatChronoDisplay(cfg);
      const fill = document.querySelector(`[data-chrono-fill="${nid}"]`);
      if (fill) fill.style.width = `${computeChronoProgressPct(cfg).toFixed(1)}%`;
      const tag = document.querySelector(`[data-chrono-tag="${nid}"]`);
      if (tag) {
        const cm = tag.dataset.chronoCompact || 'lg';
        tag.textContent = cfg.mode === 'stopwatch'
          ? (cm === 'lg' ? 'STOPWATCH' : 'SW')
          : (cm === 'lg' ? 'TIMER' : (cm === 'sm' ? 'TMR' : 'TM'));
      }
    });
  }
  function findLeafByIdAllBoards(leafId) {
    if (!leafId) return null;
    const walk = (n) => {
      if (!n) return null;
      if (!n.dir) return n.id === leafId ? n : null;
      return walk(n.a) || walk(n.b);
    };
    const keys = Object.keys(state.layouts || {});
    for (let i = 0; i < keys.length; i++) {
      const hit = walk(state.layouts[keys[i]]);
      if (hit) return hit;
    }
    return null;
  }

  // --- Dispatch & Postal Dispatch helpers ---
  function getFilteredDispatchItems(cfg) {
    const list = Array.isArray(androidNotifications) ? androidNotifications : [];
    const allow = String(cfg.allowFilter || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
    const urgent = String(cfg.urgentFilter || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
    const matchTerms = (it, terms) => terms.some(t => (it.appName || '').toLowerCase().includes(t) || (it.pkg || '').toLowerCase().includes(t));

    let filtered = allow.length ? list.filter(it => matchTerms(it, allow)) : list.slice();
    if (!cfg.postalMode) return { visible: filtered.slice(0, 4), heldCount: 0 };

    const hours = String(cfg.postalHours || '12,18,22').split(',').map(x => Number(x.trim())).filter(h => !Number.isNaN(h) && h >= 0 && h <= 23).sort((a, b) => a - b);
    const now = new Date();
    let lastSlotMs = Number(cfg.lastDeliveredAt) || 0;
    hours.forEach(h => {
      const slot = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, 0, 0, 0).getTime();
      if (slot <= now.getTime() && slot > lastSlotMs) lastSlotMs = slot;
    });
    const visible = [];
    let heldCount = 0;
    filtered.forEach(it => {
      const isUrgent = urgent.length && matchTerms(it, urgent);
      if (isUrgent || (Number(it.timeMs) || 0) <= lastSlotMs) visible.push(it);
      else heldCount++;
    });
    return { visible: visible.slice(0, 4), heldCount };
  }
  function renderDispatchContentInto(wrap, node, isMicro) {
    const cfg = node.config || {};
    wrap.innerHTML = '';
    const { visible, heldCount } = getFilteredDispatchItems(cfg);
    if (cfg.postalMode && !isMicro) {
      const bar = document.createElement('div');
      bar.className = 'disp-postal-bar';
      bar.innerHTML = `<span>保留 ${heldCount}件 (${escapeHtml(cfg.postalHours || '12,18,22')}時配達)</span>`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'disp-postal-btn';
      btn.textContent = '今すぐ配達';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        cfg.lastDeliveredAt = Date.now();
        saveState();
        renderDispatchContentInto(wrap, node, isMicro);
        playSfx('snap');
      });
      bar.appendChild(btn);
      wrap.appendChild(bar);
    }
    if (!visible.length) {
      const empty = document.createElement('div');
      empty.className = 'disp-empty';
      empty.innerHTML = HAS_ANDROID_BRIDGE
        ? `<span>${heldCount > 0 ? `通常通知 ${heldCount}件は次回配達まで保留中` : '新着電信なし（静穏）'}</span>`
        : `<span>Android通知連携時に最新電信を表示</span>`;
      wrap.appendChild(empty);
      return;
    }
    visible.forEach(it => {
      const row = document.createElement('div');
      row.className = 'disp-row';
      const dt = new Date(it.timeMs || Date.now());
      const tm = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
      const body = [it.title, it.text].filter(Boolean).join(' — ');
      row.innerHTML = `<div class="disp-row-top"><span class="disp-app">${escapeHtml(it.appName || 'WIRE')}</span><span class="disp-time">${tm}</span></div><div class="disp-line">${escapeHtml(body || '通知あり')}</div>`;
      row.addEventListener('click', (e) => {
        if (state.isEditMode) return;
        e.stopPropagation();
        if (it.pkg) launchNativeOrUrl('', it.appName || 'APP', it.pkg);
        playSfx('tap');
      });
      wrap.appendChild(row);
    });
  }
  function refreshDispatchWidgetsInPlace() {
    document.querySelectorAll('[data-dispatch-node-id]').forEach(wrap => {
      const node = findLeafByIdAllBoards(wrap.dataset.dispatchNodeId);
      const isMicro = Boolean(wrap.closest && wrap.closest('.mod-leaf')?.classList.contains('sz-micro'));
      if (node) renderDispatchContentInto(wrap, node, isMicro);
    });
  }

  // --- Gauge / Telemetry helpers ---
  function renderGaugeContentInto(wrap) {
    const t = androidTelemetry || { battery: -1, charging: false, network: navigator.onLine ? 'ONLINE' : 'OFFLINE', storageFreeGb: 0, storageTotalGb: 0, storagePct: 0 };
    const batPct = t.battery >= 0 ? t.battery : 100;
    const batLbl = t.battery >= 0 ? `${t.battery}%${t.charging ? ' CHG' : ''}` : 'N/A';
    const stPct = Math.max(0, Math.min(100, Number(t.storagePct) || 0));
    const stLbl = t.storageTotalGb > 0 ? `${t.storageFreeGb}GB FREE (${stPct}%)` : 'LOCAL';
    const netPct = t.network === 'WI-FI' ? 100 : (t.network === 'CELLULAR' ? 72 : (t.network === 'ONLINE' ? 85 : 0));
    wrap.innerHTML = `
      <div class="gauge-row">
        <div class="gauge-head"><span>BATTERY</span><span class="gauge-val">${escapeHtml(batLbl)}</span></div>
        <div class="gauge-track"><div class="gauge-fill" style="width:${batPct}%"></div><span class="gauge-needle" style="left:${batPct}%"></span></div>
      </div>
      <div class="gauge-row">
        <div class="gauge-head"><span>SIGNAL</span><span class="gauge-val">${escapeHtml(t.network || 'OFFLINE')}</span></div>
        <div class="gauge-track"><div class="gauge-fill" style="width:${netPct}%"></div><span class="gauge-needle" style="left:${netPct}%"></span></div>
      </div>
      <div class="gauge-row">
        <div class="gauge-head"><span>STORAGE</span><span class="gauge-val">${escapeHtml(stLbl)}</span></div>
        <div class="gauge-track"><div class="gauge-fill" style="width:${stPct}%"></div><span class="gauge-needle" style="left:${stPct}%"></span></div>
      </div>
    `;
  }
  function refreshGaugeWidgetsInPlace() {
    document.querySelectorAll('[data-gauge-node-id]').forEach(wrap => renderGaugeContentInto(wrap));
  }

  // v69: Delegated '?' help toggle inside Tuner / Shell sheets
  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('.tuner-help-btn') : null;
    if (!btn) return;
    e.stopPropagation();
    const row = btn.closest('.ctrl-label-row') || btn.parentElement;
    if (!row || !row.parentElement) return;
    const next = row.nextElementSibling;
    if (next && next.classList.contains('tuner-help-note')) {
      next.remove();
      btn.classList.remove('is-open');
      return;
    }
    const note = document.createElement('div');
    note.className = 'tuner-help-note';
    note.textContent = btn.dataset.help || '';
    row.insertAdjacentElement('afterend', note);
    btn.classList.add('is-open');
    if (typeof playSfx === 'function') playSfx('tap');
  });
