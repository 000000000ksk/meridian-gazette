'use strict';
// THE MERIDIAN GAZETTE v20 — State, Catalog, Persistence & BSP Tree

  const PHI = 1.61803398875;
  const STORAGE_KEY = 'shizuka_prophet_v11_state';

  const DEFAULT_APP_CATALOG = [
    { id: 'ath',  glyph: 'A', name: 'Athenaeum', cat: '書庫', url: 'https://www.google.com/search?q=Athenaeum' },
    { id: 'book', glyph: 'B', name: 'Books',     cat: '読書', url: 'https://ja.wikipedia.org' },
    { id: 'cal',  glyph: 'C', name: 'Calendar',  cat: '予定', url: 'https://calendar.google.com' },
    { id: 'cam',  glyph: 'K', name: 'Camera',    cat: '撮影', url: 'https://photos.google.com' },
    { id: 'calc', glyph: '∑', name: 'Calc',      cat: '計算', url: 'https://www.desmos.com/scientific' },
    { id: 'msg',  glyph: 'T', name: 'Chat',      cat: '通信', url: 'https://messages.google.com/web' },
    { id: 'clk',  glyph: '◷', name: 'Clock',     cat: '計器', url: 'https://time.is/Toyama' },
    { id: 'file', glyph: 'F', name: 'Files',     cat: '記録', url: 'https://drive.google.com' },
    { id: 'mail', glyph: 'M', name: 'Mail',      cat: '通信', url: 'https://mail.google.com' },
    { id: 'map',  glyph: 'G', name: 'Maps',      cat: '地図', url: 'https://maps.google.com' },
    { id: 'mus',  glyph: '♫', name: 'Music',     cat: '音楽', url: 'https://music.youtube.com' },
    { id: 'note', glyph: 'N', name: 'Notes',     cat: '手帖', url: 'https://keep.google.com' },
    { id: 'pho',  glyph: 'P', name: 'Photos',    cat: '乾板', url: 'https://photos.google.com' },
    { id: 'rel',  glyph: 'R', name: 'Relict-0',  cat: '保管', url: 'https://keep.google.com' },
    { id: 'set',  glyph: '⚙', name: 'Settings',  cat: '設定', url: 'https://myaccount.google.com' },
    { id: 'web',  glyph: 'W', name: 'Web',       cat: '閲覧', url: 'https://www.google.com' }
  ];
  let APP_CATALOG = DEFAULT_APP_CATALOG.map(a => ({ ...a }));

  const EDITION_META = {
    prophet:    { titleHtml: 'THE MERIDIAN <span class="gold-cap">G</span>AZETTE', tag: 'MERIDIAN EDITION', badge: 'DISPATCH', font: 'prophet', sub: 'newsprint', bleed: 8 },
    broadsheet: { titleHtml: 'The Morning Chronicle', tag: 'CHRONICLE EDITION', badge: 'MORNING', font: 'classic', sub: 'newsprint', bleed: 6 },
    athenaeum:  { titleHtml: 'ATHENAEUM · PARNASSUS', tag: 'SURVEY FOLIO', badge: 'TOPO 1:5000', font: 'surveyor', sub: 'topo', bleed: 15 },
    relict:     { titleHtml: 'RELICT-0 // ARCHIVE', tag: 'CRYO ARCHIVE', badge: 'BAY 78°N', font: 'cryo', sub: 'cryo-hex', bleed: 16 },
    katsuji:    { titleHtml: '経線活版新報', tag: 'KATSUJI LETTERPRESS', badge: '活版印行', font: 'classic', sub: 'newsprint', bleed: 7 },
    botanical:  { titleHtml: 'HERBARIUM · MERIDIAN', tag: 'SPECIMEN FOLIO', badge: 'PLATE IV', font: 'classic', sub: 'topo', bleed: 11 },
    night:      { titleHtml: 'THE MERIDIAN <span class="gold-cap">N</span>IGHT', tag: 'NIGHT EDITION', badge: 'NIGHT', font: 'classic', sub: 'newsprint', bleed: 6 },
    blueprint:  { titleHtml: 'CYANOTYPE // PLAN 01', tag: 'PRUSSIAN DRAFT', badge: 'SCALE 1:1', font: 'surveyor', sub: 'blueprint', bleed: 14 },
    obsidian:   { titleHtml: 'RELICT-0 // DARKROOM', tag: 'UV INSPECTION', badge: 'UV-365nm', font: 'cryo', sub: 'cryo-hex', bleed: 14 },
    charcoal:   { titleHtml: 'THE MERIDIAN <span class="gold-cap">C</span>HARCOAL', tag: 'CHARCOAL EDITION', badge: 'SUMI', font: 'classic', sub: 'newsprint', bleed: 5 },
    darkroom:   { titleHtml: 'DARKROOM // SAFELIGHT', tag: 'SAFELIGHT EDITION', badge: 'DARKROOM', font: 'classic', sub: 'newsprint', bleed: 5 },
    slate:      { titleHtml: 'NIGHT CHART // MERIDIAN', tag: 'NAUTICAL NIGHT', badge: 'CHART', font: 'surveyor', sub: 'topo', bleed: 8 },
    celestial:  { titleHtml: 'CELESTIAL // PLANISPHERE', tag: 'STAR ATLAS', badge: 'ASTRO', font: 'surveyor', sub: 'blueprint', bleed: 9 }
  };

  const EDITION_NAMES = [
    '第0面：朝刊一面・罫線シェルフ',
    '第1面：天文時計・気象観測',
    '第2面：銅版写真・標本室',
    '第3面：案内広告・道具箱',
    '第4面：深層アーカイブ'
  ];

  let uidCounter = 1;
  const nextId = () => `b_${Date.now().toString(36)}_${uidCounter++}`;

  function decodeHtmlEntities(str) {
    if (!str || typeof str !== 'string') return '';
    if (str.indexOf('&') === -1) return str;
    return str
      .replace(/&#(\d+);/g, (_, dec) => {
        const code = Number(dec);
        return (code === 160) ? ' ' : (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : _);
      })
      .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
        const code = parseInt(hex, 16);
        return (code === 0xa0) ? ' ' : (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : _);
      })
      .replace(/&nbsp;/gi, ' ')
      .replace(/&hellip;/gi, '…')
      .replace(/&mdash;/gi, '—')
      .replace(/&ndash;/gi, '–')
      .replace(/&quot;/gi, '"')
      .replace(/&apos;|&#39;/gi, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&amp;/gi, '&')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function createDefaultTreeForPlate(depth, plateIdx) {
    const d = FOLIO_DISPATCHES[depth % FOLIO_DISPATCHES.length];
    if (plateIdx === 0) {
      return {
        id: nextId(), dir: 'h', ratio: 0.54,
        a: {
          id: nextId(), type: 'article', rules: 'none', alpha: 1,
          config: {
            kicker: d.kicker, sideTag: d.sideTag, headline: d.headline,
            headlineJp: d.headlineJp, body: d.body, figSeed: depth + 1
          }
        },
        b: {
          id: nextId(), dir: 'v', ratio: 0.44,
          a: { id: nextId(), type: 'clock', rules: 'none', alpha: 1, config: { label: 'TOYAMA · JST' } },
          b: {
            id: nextId(), type: 'shelf', rules: 'horiz', alpha: 1,
            config: {
              kicker: 'APP SHELF', hAlign: 'right', vAlign: 'bottom', sqSize: 44,
              items: APP_CATALOG.slice(0, 8).map(a => ({ ...a, imgSrc: '' }))
            }
          }
        }
      };
    }
    if (plateIdx === 1) {
      return {
        id: nextId(), type: 'weather', rules: 'none', alpha: 1,
        config: { city: d.city, temp: d.temp, hpa: d.hpa, note: d.note, seed: depth + 2 }
      };
    }
    if (plateIdx === 2) {
      return {
        id: nextId(), type: 'photo', rules: 'none', alpha: 1,
        config: { caption: d.caption, src: '', filter: 'halftone', seed: depth }
      };
    }
    return {
      id: nextId(), type: 'shelf', rules: 'grid', alpha: 1,
      config: { kicker: 'TOOLS', hAlign: 'center', vAlign: 'center', sqSize: 40, items: APP_CATALOG.slice(4, 10).map(a => ({ ...a, imgSrc: '' })) }
    };
  }

  // =========================================================
  // STATE
  // =========================================================
  const state = {
    depth: 0,
    boardStack: [],
    density: 5,
    boardDensities: {},
    boardCoreModes: {},
    boardCoreRatios: {},
    editionPresets: [],
    recentApps: [],
    showRecentApps: true,
    immersiveNav: false,
    dockPosition: 'auto',
    rssLastDailyDate: '',
    indexAutoFocus: false,
    homeResetToFirst: true,
    mech: 'fractal', // fractal, roll-cascade, q-cascade, gc-roll
    rollSteps: 2,
    waveMs: 56,
    edition: 'prophet', // prophet, broadsheet, athenaeum, relict
    font: 'prophet',    // prophet, classic, surveyor, cryo
    substrate: 'newsprint', // newsprint, parchment, topo, cryo-hex
    tileOpacity: 94,
    bleed: 8,
    sfx: true,
    isEditMode: false,
    selectedLeafId: null,
    isAnimating: false,
    nativeIcons: true,
    shelfStyle: 'medallion', // medallion, hatching, dropcap, classifieds, classic
    deletedFolios: [],
    extraFolios: [],
    folioOrder: [],
    hiddenFolios: [],
    homeFolio: 0,
    folioTitles: {},
    flatMigratedV63: false,
    agentWire: null,
    appUsage: {},
    appOverrides: {},
    subFolioRedirects: {},
    indexFocusMigratedV67: false,
    autoFolioSchedule: false,
    homeFolioMorning: 0,
    homeFolioDay: 0,
    homeFolioNight: 0,
    hiddenApps: [],
    bookmarks: [],
    lastBriefDate: '',
    morningBriefEnabled: true,
    scrapbook: [],
    sealedApps: [],
    shell: { thumbPos: 'hidden', thumbY: 50, showMast: true, showStrip: true, showPStrip: true, showBulletin: true, bulletinMode: 'auto', bulletinTag: 'BULLETIN', bulletinText: '', bulletinDate: '', compactDock: false, customTitle: '', rssUrl: '', autoEdition: false, nightStartHour: 22, morningStartHour: 6, dayEdition: 'prophet', nightFolio: -1 },
    layouts: {}
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (typeof p.depth === 'number' && p.depth >= 0) state.depth = p.depth;
      if (typeof p.nativeIcons === 'boolean') state.nativeIcons = p.nativeIcons;
      if (typeof p.shelfStyle === 'string' && ['medallion','hatching','dropcap','classifieds','classic'].includes(p.shelfStyle)) state.shelfStyle = p.shelfStyle;
      if (Array.isArray(p.deletedFolios)) state.deletedFolios = p.deletedFolios.filter(n => typeof n === 'number' && n > 0);
      if (Array.isArray(p.extraFolios)) state.extraFolios = p.extraFolios.filter(n => typeof n === 'number' && n > 0);
      if (Array.isArray(p.folioOrder)) state.folioOrder = p.folioOrder.filter(n => typeof n === 'number' && n >= 0);
      if (Array.isArray(p.hiddenFolios)) state.hiddenFolios = p.hiddenFolios.filter(n => typeof n === 'number' && n >= 0);
      if (typeof p.homeFolio === 'number' && p.homeFolio >= 0) state.homeFolio = p.homeFolio;
      if (p.folioTitles && typeof p.folioTitles === 'object') state.folioTitles = p.folioTitles;
      if (typeof p.flatMigratedV63 === 'boolean') state.flatMigratedV63 = p.flatMigratedV63;
      if (p.agentWire && typeof p.agentWire === 'object') state.agentWire = p.agentWire;
      if (p.appUsage && typeof p.appUsage === 'object') state.appUsage = p.appUsage;
      if (p.appOverrides && typeof p.appOverrides === 'object' && !Array.isArray(p.appOverrides)) state.appOverrides = p.appOverrides;
      if (p.subFolioRedirects && typeof p.subFolioRedirects === 'object') state.subFolioRedirects = p.subFolioRedirects;
      if (typeof p.indexFocusMigratedV67 === 'boolean') state.indexFocusMigratedV67 = p.indexFocusMigratedV67;

      if (typeof p.autoFolioSchedule === 'boolean') state.autoFolioSchedule = p.autoFolioSchedule;
      if (typeof p.homeFolioMorning === 'number' && p.homeFolioMorning >= 0) state.homeFolioMorning = p.homeFolioMorning;
      if (typeof p.homeFolioDay === 'number' && p.homeFolioDay >= 0) state.homeFolioDay = p.homeFolioDay;
      if (typeof p.homeFolioNight === 'number' && p.homeFolioNight >= 0) state.homeFolioNight = p.homeFolioNight;
      if (typeof p.darkDimMedia === 'boolean') state.darkDimMedia = p.darkDimMedia;
      if (typeof p.editLongPressOnly === 'boolean') state.editLongPressOnly = p.editLongPressOnly;
      if (typeof p.showRecentApps === 'boolean') state.showRecentApps = p.showRecentApps;
      if (typeof p.immersiveNav === 'boolean') state.immersiveNav = p.immersiveNav;
      if (typeof p.dockPosition === 'string' && ['auto', 'side', 'bottom'].includes(p.dockPosition)) state.dockPosition = p.dockPosition;
      if (typeof p.rssLastDailyDate === 'string') state.rssLastDailyDate = p.rssLastDailyDate;
      if (Array.isArray(p.hiddenApps)) state.hiddenApps = p.hiddenApps.filter(x => typeof x === 'string' && x.trim());
      if (Array.isArray(p.bookmarks)) state.bookmarks = p.bookmarks.filter(b => b && typeof b.depth === 'number' && Array.isArray(b.stack)).slice(0, 3);
      if (typeof p.lastBriefDate === 'string') state.lastBriefDate = p.lastBriefDate;
      if (typeof p.morningBriefEnabled === 'boolean') state.morningBriefEnabled = p.morningBriefEnabled;
      if (Array.isArray(p.scrapbook)) state.scrapbook = p.scrapbook.filter(x => x && (x.text || x.url)).slice(0, 80);
      if (Array.isArray(p.sealedApps)) state.sealedApps = p.sealedApps.filter(x => x && x.key && typeof x.until === 'number' && x.until > Date.now());
      if (typeof p.density === 'number') state.density = Math.max(2, Math.min(6, p.density));
      if (p.mech) state.mech = p.mech;
      if (typeof p.rollSteps === 'number') state.rollSteps = p.rollSteps;
      if (typeof p.waveMs === 'number') state.waveMs = p.waveMs;
      if (p.edition && EDITION_META[p.edition]) state.edition = p.edition;
      if (p.font) state.font = p.font;
      if (p.substrate) state.substrate = p.substrate;
      if (typeof p.tileOpacity === 'number') state.tileOpacity = p.tileOpacity;
      if (typeof p.bleed === 'number') state.bleed = p.bleed;
      if (typeof p.sfx === 'boolean') state.sfx = p.sfx;
      if (p.shell && typeof p.shell === 'object') state.shell = { ...state.shell, ...p.shell };
      if (p.layouts && typeof p.layouts === 'object') state.layouts = p.layouts;
      if (Array.isArray(p.apps) && p.apps.length) APP_CATALOG = p.apps.map(a => ({ ...a }));
      if (p.liveWeather && typeof p.liveWeather === 'object') state.liveWeather = p.liveWeather;
      if (p.boardDensities && typeof p.boardDensities === 'object') state.boardDensities = p.boardDensities;
      if (p.boardCoreModes && typeof p.boardCoreModes === 'object') state.boardCoreModes = p.boardCoreModes;
      if (p.boardCoreRatios && typeof p.boardCoreRatios === 'object') state.boardCoreRatios = p.boardCoreRatios;
      if (Array.isArray(p.editionPresets)) state.editionPresets = p.editionPresets.slice(0, 12);
      if (Array.isArray(p.recentApps)) state.recentApps = p.recentApps.slice(0, 6);
      // Clean legacy lore subtitles & " · WIRE" suffix on existing article frames
      const cleanArtNode = (n) => {
        if (!n) return;
        if (n.dir) { cleanArtNode(n.a); cleanArtNode(n.b); return; }
        if (n.type === 'article' && n.config) {
          if (typeof n.config.kicker === 'string' && n.config.kicker.endsWith(' · WIRE')) {
            n.config.kicker = n.config.kicker.replace(/\s*·\s*WIRE$/, '').trim();
          }
          if (typeof LEGACY_LORE_SUBTITLES !== 'undefined' && LEGACY_LORE_SUBTITLES.has(n.config.headlineJp || '')) {
            if (n.config.rssUrl || n.config.link) {
              let site = (n.config.kicker || '').trim();
              if (!site) {
                try { site = new URL(n.config.rssUrl || n.config.link).hostname.replace(/^www\./, ''); } catch (_) {}
              }
              n.config.headlineJp = site;
            } else {
              n.config.headlineJp = '';
            }
          }
          if (n.config.sideTag === 'HYPERBOREA') n.config.sideTag = 'EDITION';
          if (typeof n.config.headline === 'string' && n.config.headline.includes('&')) n.config.headline = decodeHtmlEntities(n.config.headline);
          if (typeof n.config.body === 'string' && n.config.body.includes('&')) n.config.body = decodeHtmlEntities(n.config.body);
          if (typeof n.config.kicker === 'string' && n.config.kicker.includes('&')) n.config.kicker = decodeHtmlEntities(n.config.kicker);
          if (Array.isArray(n.config.rssItems)) {
            n.config.rssItems.forEach(it => {
              if (it && typeof it.title === 'string' && it.title.includes('&')) it.title = decodeHtmlEntities(it.title);
              if (it && typeof it.desc === 'string' && it.desc.includes('&')) it.desc = decodeHtmlEntities(it.desc);
            });
          }
        }
      };
      Object.keys(state.layouts).forEach(k => cleanArtNode(state.layouts[k]));
      if (typeof p.indexAutoFocus === 'boolean') state.indexAutoFocus = p.indexAutoFocus;
      if (!state.indexFocusMigratedV67) {
        state.indexAutoFocus = false;
        state.indexFocusMigratedV67 = true;
      }
      if (typeof p.homeResetToFirst === 'boolean') state.homeResetToFirst = p.homeResetToFirst;
      if (typeof p.rssUpdatedAt === 'number') state.rssUpdatedAt = p.rssUpdatedAt;
      migrateShelfUrls();
    } catch (_) {}
  }
  
  // =========================================================
  // v68: PERMANENT ORIGINAL-RESOLUTION PHOTO VAULT
  // - Android: Native filesDir/meridian_photos/ via chunked AndroidBridge
  //   served at https://appassets.androidplatform.net/photos/<id>.<ext>
  // - Web/PWA: IndexedDB storing detached ArrayBuffer + mime (reconstructed to Blob)
  // =========================================================
  const PhotoVault = (() => {
    const DB_NAME = 'meridian_photo_vault_v1';
    const STORE = 'photos';
    const CHUNK_BYTES = 196608; // 192KB raw -> ~262KB Base64 (safely under 1MB Android Binder limit)
    const metaCache = new Map(); // ref -> { url, mime, isGif, isVideo, stillUrl }
    let dbPromise = null;

    function hasAndroidPhotoVault() {
      return typeof window !== 'undefined'
        && typeof window.AndroidBridge !== 'undefined'
        && window.AndroidBridge !== null
        && typeof window.AndroidBridge.beginPhotoUpload === 'function'
        && typeof window.AndroidBridge.appendPhotoChunk === 'function'
        && typeof window.AndroidBridge.finishPhotoUpload === 'function';
    }

    function inferMimeFromSrc(src) {
      if (!src || typeof src !== 'string') return '';
      const m = /^data:([^;,]+)/i.exec(src);
      if (m) return m[1].toLowerCase();
      if (/\.png(\?|#|$)/i.test(src)) return 'image/png';
      if (/\.gif(\?|#|$)/i.test(src)) return 'image/gif';
      if (/\.webp(\?|#|$)/i.test(src)) return 'image/webp';
      if (/\.avif(\?|#|$)/i.test(src)) return 'image/avif';
      if (/\.svg(\?|#|$)/i.test(src)) return 'image/svg+xml';
      if (/\.mp4(\?|#|$)/i.test(src)) return 'video/mp4';
      if (/\.webm(\?|#|$)/i.test(src)) return 'video/webm';
      if (/\.m4v(\?|#|$)/i.test(src)) return 'video/mp4';
      if (/\.jpe?g(\?|#|$)/i.test(src)) return 'image/jpeg';
      return '';
    }

    function extFromMimeOrName(mime, name) {
      const mt = String(mime || '').toLowerCase();
      if (mt === 'image/png') return 'png';
      if (mt === 'image/gif') return 'gif';
      if (mt === 'image/webp') return 'webp';
      if (mt === 'image/avif') return 'avif';
      if (mt === 'image/bmp') return 'bmp';
      if (mt === 'image/svg+xml') return 'svg';
      if (mt === 'video/mp4') return 'mp4';
      if (mt === 'video/webm') return 'webm';
      if (mt === 'image/jpeg' || mt === 'image/jpg') return 'jpg';
      const nm = String(name || '').toLowerCase();
      const m = /\.([a-z0-9]{2,5})$/.exec(nm);
      if (m) return m[1];
      return 'jpg';
    }

    function makeMeta(url, mime) {
      const mt = String(mime || '').toLowerCase();
      return {
        url,
        mime: mt,
        isGif: mt === 'image/gif',
        isVideo: mt.startsWith('video/'),
        stillUrl: ''
      };
    }

    function uint8ToBase64(bytes) {
      let binary = '';
      const sliceSize = 16384;
      for (let i = 0; i < bytes.length; i += sliceSize) {
        const sub = bytes.subarray(i, Math.min(i + sliceSize, bytes.length));
        binary += String.fromCharCode.apply(null, sub);
      }
      return btoa(binary);
    }

    function saveBytesToAndroidVault(bytes, mime, name) {
      if (!hasAndroidPhotoVault() || !bytes || !bytes.length) return '';
      const ext = extFromMimeOrName(mime, name);
      let fileName = '';
      try {
        fileName = String(window.AndroidBridge.beginPhotoUpload(ext) || '').trim();
        if (!fileName) return '';
        for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES) {
          const slice = bytes.subarray(offset, Math.min(offset + CHUNK_BYTES, bytes.length));
          const b64 = uint8ToBase64(slice);
          const ok = window.AndroidBridge.appendPhotoChunk(fileName, b64);
          if (!ok) {
            try { if (typeof window.AndroidBridge.abortPhotoUpload === 'function') window.AndroidBridge.abortPhotoUpload(fileName); } catch (_) {}
            return '';
          }
        }
        const finalUrl = String(window.AndroidBridge.finishPhotoUpload(fileName) || '').trim();
        return finalUrl;
      } catch (_) {
        if (fileName) {
          try { if (typeof window.AndroidBridge.abortPhotoUpload === 'function') window.AndroidBridge.abortPhotoUpload(fileName); } catch (_) {}
        }
        return '';
      }
    }

    function readFileAsArrayBuffer(file) {
      if (file && typeof file.arrayBuffer === 'function') {
        return file.arrayBuffer().catch(() => new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error || new Error('read-failed'));
          reader.readAsArrayBuffer(file);
        }));
      }
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error('read-failed'));
        reader.readAsArrayBuffer(file);
      });
    }

    function openDb() {
      if (dbPromise) return dbPromise;
      dbPromise = new Promise((resolve, reject) => {
        try {
          if (typeof indexedDB === 'undefined') { dbPromise = null; reject(new Error('no-idb')); return; }
          const req = indexedDB.open(DB_NAME, 1);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => { dbPromise = null; reject(req.error); };
        } catch (err) {
          dbPromise = null;
          reject(err);
        }
      });
      return dbPromise;
    }

    function recordToBlobAndMime(rec) {
      if (!rec) return null;
      if (typeof Blob !== 'undefined' && rec instanceof Blob) {
        const mime = (rec.type || inferMimeFromSrc(rec.name || '') || 'image/jpeg').toLowerCase();
        return { blob: rec, mime };
      }
      if (rec.buf) {
        const mime = (rec.mime || 'image/jpeg').toLowerCase();
        const blob = new Blob([rec.buf], { type: mime });
        return { blob, mime };
      }
      return null;
    }

    function fileToDataUrl(file) {
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
      });
    }

    async function saveFile(file) {
      if (!file) return '';
      const mime = (file.type || inferMimeFromSrc(file.name || '') || 'image/jpeg').toLowerCase();
      let buf = null;
      try {
        buf = await readFileAsArrayBuffer(file);
      } catch (_) {
        buf = null;
      }

      // Path A (Android native): Save permanently to filesDir/meridian_photos/
      if (buf && buf.byteLength > 0 && hasAndroidPhotoVault()) {
        const nativeUrl = saveBytesToAndroidVault(new Uint8Array(buf), mime, file.name || '');
        if (nativeUrl) {
          metaCache.set(nativeUrl, makeMeta(nativeUrl, mime));
          return nativeUrl;
        }
      }

      // Path B (Web/PWA or fallback): Save detached ArrayBuffer to IndexedDB
      if (buf && buf.byteLength > 0) {
        const id = 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
        const ref = 'idb://' + id;
        try {
          const db = await openDb();
          await new Promise((resolve, reject) => {
            const tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).put({ buf, mime, size: buf.byteLength, savedAt: Date.now() }, id);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
          });
          const detachedBlob = new Blob([buf], { type: mime });
          const objUrl = URL.createObjectURL(detachedBlob);
          metaCache.set(ref, makeMeta(objUrl, mime));
          return ref;
        } catch (_) {}
      }

      // Path C (Last resort): DataURL only if small enough not to overflow localStorage
      if (file.size && file.size > 1200000) return '';
      return await fileToDataUrl(file);
    }

    function invalidate(src) {
      if (!src) return;
      const old = metaCache.get(src);
      if (old && old.url && old.url.startsWith('blob:')) {
        try { URL.revokeObjectURL(old.url); } catch (_) {}
      }
      metaCache.delete(src);
    }

    function resolveMedia(src, fallbackUrl, onReady) {
      if (typeof onReady !== 'function') return;
      if (!src) {
        onReady(makeMeta(fallbackUrl || '', ''));
        return;
      }
      if (!src.startsWith('idb://')) {
        if (!metaCache.has(src)) metaCache.set(src, makeMeta(src, inferMimeFromSrc(src)));
        onReady(metaCache.get(src));
        return;
      }
      if (metaCache.has(src)) {
        onReady(metaCache.get(src));
        return;
      }
      const id = src.slice(6);
      openDb().then(db => new Promise((resolveDb, rejectDb) => {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).get(id);
        req.onsuccess = () => resolveDb(req.result || null);
        req.onerror = () => rejectDb(req.error);
      })).then(rec => {
        const parsed = recordToBlobAndMime(rec);
        if (!parsed || !parsed.blob) {
          onReady(makeMeta(fallbackUrl || '', ''));
          return;
        }
        const objUrl = URL.createObjectURL(parsed.blob);
        const meta = makeMeta(objUrl, parsed.mime);
        metaCache.set(src, meta);
        onReady(meta);
      }).catch(() => {
        onReady(makeMeta(fallbackUrl || '', ''));
      });
    }

    async function readIdbBytes(src) {
      const id = src.slice(6);
      try {
        const db = await openDb();
        const rec = await new Promise((resolveDb, rejectDb) => {
          const tx = db.transaction(STORE, 'readonly');
          const req = tx.objectStore(STORE).get(id);
          req.onsuccess = () => resolveDb(req.result || null);
          req.onerror = () => rejectDb(req.error);
        });
        if (!rec) return null;
        if (rec.buf) {
          const u8 = rec.buf instanceof Uint8Array ? rec.buf : new Uint8Array(rec.buf);
          return { bytes: u8, mime: (rec.mime || 'image/jpeg').toLowerCase() };
        }
        if (typeof Blob !== 'undefined' && rec instanceof Blob) {
          const ab = await readFileAsArrayBuffer(rec);
          return { bytes: new Uint8Array(ab), mime: (rec.type || 'image/jpeg').toLowerCase() };
        }
        return null;
      } catch (_) {
        return null;
      }
    }

    function decodeDataUrlBytes(dataUrl) {
      try {
        const m = /^data:([^;,]+);base64,(.+)$/i.exec(dataUrl);
        if (!m) return null;
        const mime = m[1].toLowerCase();
        const bin = atob(m[2]);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return { bytes, mime };
      } catch (_) {
        return null;
      }
    }

    async function migrateLegacyPhotosToAndroid(stateObj, onMigrated) {
      if (!hasAndroidPhotoVault() || !stateObj || !stateObj.layouts) return 0;
      const targets = [];
      const walk = (n) => {
        if (!n) return;
        if (n.dir) { walk(n.a); walk(n.b); return; }
        if (n.type === 'photo' && n.config && typeof n.config.src === 'string') {
          const s = n.config.src;
          if (s.startsWith('idb://') || (s.startsWith('data:') && s.length > 2000)) {
            targets.push({ obj: n.config, key: 'src' });
          }
        }
        if (n.type === 'shelf' && n.config && Array.isArray(n.config.items)) {
          n.config.items.forEach(it => {
            if (it && typeof it.imgSrc === 'string') {
              const s = it.imgSrc;
              if (s.startsWith('idb://') || (s.startsWith('data:') && s.length > 2000)) {
                targets.push({ obj: it, key: 'imgSrc' });
              }
            }
          });
        }
      };
      Object.keys(stateObj.layouts).forEach(k => walk(stateObj.layouts[k]));
      if (!targets.length) return 0;

      const migratedMap = new Map();
      let count = 0;
      for (let i = 0; i < targets.length; i++) {
        const { obj, key } = targets[i];
        const oldSrc = obj[key];
        if (!oldSrc) continue;
        if (migratedMap.has(oldSrc)) {
          obj[key] = migratedMap.get(oldSrc);
          count++;
          continue;
        }
        let payload = null;
        if (oldSrc.startsWith('idb://')) {
          payload = await readIdbBytes(oldSrc);
        } else if (oldSrc.startsWith('data:')) {
          payload = decodeDataUrlBytes(oldSrc);
        }
        if (!payload || !payload.bytes || !payload.bytes.length) continue;
        const nativeUrl = saveBytesToAndroidVault(payload.bytes, payload.mime, '');
        if (nativeUrl) {
          migratedMap.set(oldSrc, nativeUrl);
          metaCache.set(nativeUrl, makeMeta(nativeUrl, payload.mime));
          obj[key] = nativeUrl;
          count++;
        }
      }
      if (count > 0 && typeof onMigrated === 'function') {
        try { onMigrated(count); } catch (_) {}
      }
      return count;
    }

    function getStillFrame(src, imgEl) {
      const meta = src ? metaCache.get(src) : null;
      if (meta && meta.stillUrl) return meta.stillUrl;
      if (!imgEl || !imgEl.complete || !imgEl.naturalWidth || !imgEl.naturalHeight) return '';
      try {
        const maxW = 420;
        const scale = Math.min(1, maxW / imgEl.naturalWidth);
        const cw = Math.max(1, Math.round(imgEl.naturalWidth * scale));
        const ch = Math.max(1, Math.round(imgEl.naturalHeight * scale));
        const c = document.createElement('canvas');
        c.width = cw; c.height = ch;
        const ctx = c.getContext('2d');
        ctx.drawImage(imgEl, 0, 0, cw, ch);
        const still = c.toDataURL('image/jpeg', 0.82);
        if (meta) meta.stillUrl = still;
        return still;
      } catch (_) {
        return '';
      }
    }

    function resolve(src, imgEl, fallbackUrl) {
      if (!imgEl) return;
      if (!src) {
        if (fallbackUrl) imgEl.src = fallbackUrl;
        return;
      }
      if (fallbackUrl && src.startsWith('idb://') && !metaCache.has(src)) {
        imgEl.src = fallbackUrl;
      }
      resolveMedia(src, fallbackUrl, (meta) => {
        if (!meta || !meta.url) return;
        imgEl.src = meta.url;
        if (meta.isGif) {
          imgEl.dataset.animated = '1';
          imgEl.dataset.animSrc = meta.url;
          imgEl.dataset.vaultRef = src;
          if (imgEl.parentElement) imgEl.parentElement.classList.add('is-animated-plate');
        }
      });
    }

    return { saveFile, invalidate, resolve, resolveMedia, getStillFrame, migrateLegacyPhotosToAndroid };
  })();

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        depth: state.depth,
        nativeIcons: state.nativeIcons,
        shelfStyle: state.shelfStyle,
        deletedFolios: state.deletedFolios,
        extraFolios: state.extraFolios,
        folioOrder: state.folioOrder || [],
        hiddenFolios: state.hiddenFolios || [],
        homeFolio: state.homeFolio || 0,
        folioTitles: state.folioTitles || {},
        flatMigratedV63: Boolean(state.flatMigratedV63),
        autoFolioSchedule: Boolean(state.autoFolioSchedule),
        homeFolioMorning: state.homeFolioMorning ?? 0,
        homeFolioDay: state.homeFolioDay ?? 0,
        homeFolioNight: state.homeFolioNight ?? 0,
        darkDimMedia: state.darkDimMedia !== false,
        editLongPressOnly: Boolean(state.editLongPressOnly),
        showRecentApps: state.showRecentApps !== false,
        immersiveNav: Boolean(state.immersiveNav),
        dockPosition: state.dockPosition || 'auto',
        rssLastDailyDate: state.rssLastDailyDate || '',
        agentWire: state.agentWire || null,
        appUsage: state.appUsage || {},
        appOverrides: state.appOverrides || {},
        subFolioRedirects: state.subFolioRedirects || {},
        indexFocusMigratedV67: Boolean(state.indexFocusMigratedV67),
        hiddenApps: state.hiddenApps || [],
        bookmarks: state.bookmarks || [],
        lastBriefDate: state.lastBriefDate || '',
        morningBriefEnabled: state.morningBriefEnabled !== false,
        scrapbook: (state.scrapbook || []).slice(0, 80),
        sealedApps: (state.sealedApps || []).filter(x => x && typeof x.until === 'number' && x.until > Date.now()), density: state.density, boardDensities: state.boardDensities, boardCoreModes: state.boardCoreModes, boardCoreRatios: state.boardCoreRatios, editionPresets: state.editionPresets, recentApps: state.recentApps, indexAutoFocus: state.indexAutoFocus, homeResetToFirst: state.homeResetToFirst, mech: state.mech, rollSteps: state.rollSteps, waveMs: state.waveMs,
        edition: state.edition, font: state.font, substrate: state.substrate,
        tileOpacity: state.tileOpacity, bleed: state.bleed, sfx: state.sfx,
        shell: state.shell, layouts: state.layouts, apps: APP_CATALOG,
        liveWeather: state.liveWeather || null, rssUpdatedAt: state.rssUpdatedAt || 0
      }));
      return true;
    } catch (err) {
      if (typeof showToast === 'function') {
        showToast('保存容量が上限に達しました：写真を減らすかJSONバックアップしてください');
      }
      return false;
    }
  }

  function getBoardDensity(boardKey = null) {
    const bk = boardKey !== null ? String(boardKey) : currentBoardKey();
    const v = state.boardDensities && typeof state.boardDensities[bk] === 'number' ? state.boardDensities[bk] : state.density;
    return Math.max(2, Math.min(6, v || 5));
  }
  function setBoardDensity(val, boardKey = null) {
    const bk = boardKey !== null ? String(boardKey) : currentBoardKey();
    const clamped = Math.max(2, Math.min(6, Number(val) || 5));
    if (!state.boardDensities) state.boardDensities = {};
    state.boardDensities[bk] = clamped;
    state.density = clamped;
  }
  function getBoardCoreMode(boardKey = null) {
    const bk = boardKey !== null ? String(boardKey) : currentBoardKey();
    const m = state.boardCoreModes && state.boardCoreModes[bk];
    return (m === 'mini' || m === 'hidden') ? m : 'auto';
  }
  function setBoardCoreMode(mode, boardKey = null) {
    const bk = boardKey !== null ? String(boardKey) : currentBoardKey();
    if (!state.boardCoreModes) state.boardCoreModes = {};
    if (mode === 'mini' || mode === 'hidden') state.boardCoreModes[bk] = mode;
    else delete state.boardCoreModes[bk];
    if (mode !== 'auto' && state.boardCoreRatios) delete state.boardCoreRatios[bk];
  }
  function getBoardCoreRatio(boardKey = null) {
    const bk = boardKey !== null ? String(boardKey) : currentBoardKey();
    const v = state.boardCoreRatios && state.boardCoreRatios[bk];
    return (typeof v === 'number' && Number.isFinite(v)) ? Math.max(0.08, Math.min(0.62, v)) : null;
  }
  function setBoardCoreRatio(ratio, boardKey = null) {
    const bk = boardKey !== null ? String(boardKey) : currentBoardKey();
    if (!state.boardCoreRatios) state.boardCoreRatios = {};
    if (typeof ratio === 'number' && Number.isFinite(ratio)) {
      state.boardCoreRatios[bk] = Math.max(0.08, Math.min(0.62, ratio));
      if (state.boardCoreModes && state.boardCoreModes[bk] === 'mini') delete state.boardCoreModes[bk];
    } else {
      delete state.boardCoreRatios[bk];
    }
  }
  function migrateShelfUrls() {
    const byId = new Map();
    const byName = new Map();
    DEFAULT_APP_CATALOG.forEach(a => { byId.set(a.id, a.url); byName.set(a.name.toLowerCase(), a.url); });
    APP_CATALOG.forEach(a => {
      if (!a.url) {
        a.url = byId.get(a.id) || byName.get((a.name || '').toLowerCase()) || '';
      }
      if (a.url) { byId.set(a.id, a.url); byName.set((a.name || '').toLowerCase(), a.url); }
    });
    const visit = (n) => {
      if (!n) return;
      if (n.dir) { visit(n.a); visit(n.b); return; }
      if (n.type === 'shelf' && n.config && Array.isArray(n.config.items)) {
        n.config.items.forEach(it => {
          if (!it.url) {
            const match = byId.get(it.id) || byName.get((it.name || '').toLowerCase());
            if (match) it.url = match;
          }
        });
      }
    };
    Object.keys(state.layouts || {}).forEach(k => visit(state.layouts[k]));
  }
  function currentBoardKey() {
    return state.boardStack.length ? state.boardStack[state.boardStack.length - 1].id : String(state.depth);
  }
  function getPlateTree(depth, plateIdx) {
    const bk = currentBoardKey();
    const key = `${bk}_${plateIdx}`;
    if (!state.layouts[key]) state.layouts[key] = createDefaultTreeForPlate(depth, plateIdx);
    return state.layouts[key];
  }

  // =========================================================
  // GOLDEN RATIO MACRO PLATES + BSP TREE
  // =========================================================
  function computeGoldenPlates(W, H, totalCount, coreMode = 'auto', coreRatio = null) {
    const Wi = Math.max(1, Math.round(W));
    const Hi = Math.max(1, Math.round(H));
    const cuts = Math.max(1, totalCount - 1);

    // v69/v77: Landscape 2-page broadsheet spread with integer pixel boundaries (0px gap)
    if (Wi >= 600 && Wi > Hi * 1.18 && cuts >= 2) {
      const gutter = 10;
      const leftW = Math.floor((Wi - gutter) / 2);
      const rightX = leftW + gutter;
      const rightW = Wi - rightX;
      const leftCount = Math.ceil(cuts / 2);
      const rightPlatesCount = cuts - leftCount;
      const rects = [];

      const subdivideRegion = (rx, ry, rw, rh, count, startIdx, withCore) => {
        const endX = rx + rw;
        const endY = ry + rh;
        let cx = rx, cy = ry, cw = rw, ch = rh;
        let lastVert = false;
        let lastSpan = cw;
        for (let i = 0; i < count; i++) {
          const isLastPlate = (i === count - 1);
          if (isLastPlate && !withCore) {
            rects.push({ x: cx, y: cy, w: Math.max(1, endX - cx), h: Math.max(1, endY - cy), isCore: false, idx: startIdx + i });
            return;
          }
          const splitVert = cw >= ch * 1.08;
          const minRem = isLastPlate ? (coreMode === 'mini' ? 46 : 54) : 96;
          if (splitVert) {
            lastVert = true; lastSpan = cw;
            let takeW = cw / PHI;
            if (isLastPlate && withCore) {
              if (typeof coreRatio === 'number' && Number.isFinite(coreRatio)) {
                const coreW = Math.max(46, Math.min(cw * 0.58, cw * coreRatio));
                takeW = Math.max(64, cw - coreW);
              } else if (coreMode === 'mini') {
                const coreW = Math.max(46, Math.min(72, cw * 0.24));
                takeW = Math.max(cw * 0.55, cw - coreW);
              } else {
                const maxCoreW = Math.max(72, Math.min(112, cw * 0.30));
                if (cw - takeW > maxCoreW) takeW = cw - maxCoreW;
              }
            }
            if (cw - takeW < minRem) takeW = Math.max(cw * 0.40, cw - minRem);
            takeW = Math.max(1, Math.min(Math.max(1, cw - 1), Math.round(takeW)));
            rects.push({ x: cx, y: cy, w: takeW, h: Math.max(1, endY - cy), isCore: false, idx: startIdx + i });
            cx += takeW; cw = Math.max(1, endX - cx);
          } else {
            lastVert = false; lastSpan = ch;
            let takeH = ch / PHI;
            if (isLastPlate && withCore) {
              if (typeof coreRatio === 'number' && Number.isFinite(coreRatio)) {
                const coreH = Math.max(44, Math.min(ch * 0.58, ch * coreRatio));
                takeH = Math.max(60, ch - coreH);
              } else if (coreMode === 'mini') {
                const coreH = Math.max(44, Math.min(64, ch * 0.22));
                takeH = Math.max(ch * 0.55, ch - coreH);
              } else {
                const maxCoreH = Math.max(68, Math.min(104, ch * 0.28));
                if (ch - takeH > maxCoreH) takeH = ch - maxCoreH;
              }
            }
            if (ch - takeH < minRem) takeH = Math.max(ch * 0.40, ch - minRem);
            takeH = Math.max(1, Math.min(Math.max(1, ch - 1), Math.round(takeH)));
            rects.push({ x: cx, y: cy, w: Math.max(1, endX - cx), h: takeH, isCore: false, idx: startIdx + i });
            cy += takeH; ch = Math.max(1, endY - cy);
          }
        }
        if (withCore) {
          rects.push({ x: cx, y: cy, w: Math.max(1, endX - cx), h: Math.max(1, endY - cy), isCore: true, idx: cuts, coreSplitVert: lastVert, coreSpan: lastSpan });
        }
      };

      subdivideRegion(0, 0, leftW, Hi, leftCount, 0, false);
      if (rightPlatesCount > 0) {
        subdivideRegion(rightX, 0, rightW, Hi, rightPlatesCount, leftCount, coreMode !== 'hidden');
      } else if (coreMode !== 'hidden') {
        rects.push({ x: rightX, y: 0, w: rightW, h: Hi, isCore: true, idx: cuts, coreSplitVert: true, coreSpan: rightW });
      }
      rects.isSpread = true;
      rects.gutterX = leftW;
      rects.gutterW = gutter;
      return rects;
    }

    const rects = [];
    let x = 0, y = 0, w = Wi, h = Hi;
    let lastSplitVert = false;
    let lastSpan = Wi;
    for (let i = 0; i < cuts; i++) {
      const isLast = (i === cuts - 1);
      if (isLast && coreMode === 'hidden') {
        rects.push({ x, y, w: Math.max(1, Wi - x), h: Math.max(1, Hi - y), isCore: false, idx: i });
        return rects;
      }
      const splitVert = w >= h;
      const minRem = isLast ? (coreMode === 'mini' ? 48 : 54) : 114;
      if (splitVert) {
        lastSplitVert = true;
        lastSpan = w;
        let takeW = w / PHI;
        if (isLast) {
          if (typeof coreRatio === 'number' && Number.isFinite(coreRatio)) {
            const coreW = Math.max(48, Math.min(w * 0.62, w * coreRatio));
            takeW = Math.max(64, w - coreW);
          } else if (coreMode === 'mini') {
            const coreW = Math.max(48, Math.min(76, Wi * 0.14, w * 0.24));
            takeW = Math.max(w * 0.55, w - coreW);
          } else if (cuts <= 2) {
            const maxCoreW = Math.max(76, Math.min(130, Wi * 0.22));
            if (w - takeW > maxCoreW) takeW = w - maxCoreW;
          }
        }
        if (w - takeW < minRem) takeW = Math.max(w * 0.38, w - minRem);
        takeW = Math.max(1, Math.min(Math.max(1, w - 1), Math.round(takeW)));
        rects.push({ x, y, w: takeW, h: Math.max(1, Hi - y), isCore: false, idx: i });
        x += takeW; w = Math.max(1, Wi - x);
      } else {
        lastSplitVert = false;
        lastSpan = h;
        let takeH = h / PHI;
        if (isLast) {
          if (typeof coreRatio === 'number' && Number.isFinite(coreRatio)) {
            const coreH = Math.max(46, Math.min(h * 0.62, h * coreRatio));
            takeH = Math.max(64, h - coreH);
          } else if (coreMode === 'mini') {
            const coreH = Math.max(46, Math.min(68, Hi * 0.10, h * 0.22));
            takeH = Math.max(h * 0.55, h - coreH);
          } else if (cuts <= 2) {
            const maxCoreH = Math.max(74, Math.min(118, Hi * 0.16));
            if (h - takeH > maxCoreH) takeH = h - maxCoreH;
          }
        }
        if (h - takeH < minRem) takeH = Math.max(h * 0.38, h - minRem);
        takeH = Math.max(1, Math.min(Math.max(1, h - 1), Math.round(takeH)));
        rects.push({ x, y, w: Math.max(1, Wi - x), h: takeH, isCore: false, idx: i });
        y += takeH; h = Math.max(1, Hi - y);
      }
    }
    rects.push({ x, y, w: Math.max(1, Wi - x), h: Math.max(1, Hi - y), isCore: true, idx: cuts, coreSplitVert: lastSplitVert, coreSpan: lastSpan });
    return rects;
  }

  function findNodeAndParent(root, targetId, parent = null, branch = null) {
    if (!root) return null;
    if (root.id === targetId) return { node: root, parent, branch };
    if (root.dir) return findNodeAndParent(root.a, targetId, root, 'a') || findNodeAndParent(root.b, targetId, root, 'b');
    return null;
  }
  function findLeafGlobally(leafId) {
    for (let i = 0; i < getBoardDensity() - 1; i++) {
      const key = `${currentBoardKey()}_${i}`;
      const found = findNodeAndParent(getPlateTree(state.depth, i), leafId);
      if (found) return { ...found, key, plateIdx: i };
    }
    return null;
  }
  const undoStack = [];
  const redoStack = [];
  const MAX_HISTORY = 30;

  function syncUndoUi() {
    const u = document.getElementById('ebUndo');
    const r = document.getElementById('ebRedo');
    if (u) { u.disabled = undoStack.length === 0; u.textContent = undoStack.length ? `↩ 戻す(${undoStack.length})` : '↩ 戻す'; }
    if (r) { r.disabled = redoStack.length === 0; }
  }
  function captureUndoSnapshot() {
    return JSON.stringify({
      layouts: state.layouts,
      density: state.density,
      boardDensities: state.boardDensities,
      boardCoreModes: state.boardCoreModes,
      boardCoreRatios: state.boardCoreRatios,
      deletedFolios: state.deletedFolios,
      extraFolios: state.extraFolios,
      folioOrder: Array.isArray(state.folioOrder) ? state.folioOrder.slice() : [],
      hiddenFolios: Array.isArray(state.hiddenFolios) ? state.hiddenFolios.slice() : [],
      folioTitles: state.folioTitles ? { ...state.folioTitles } : {},
      homeFolio: state.homeFolio,
      edition: state.edition,
      font: state.font,
      substrate: state.substrate,
      bleed: state.bleed,
      shell: state.shell,
      hiddenApps: Array.isArray(state.hiddenApps) ? state.hiddenApps.slice() : [],
      selectedLeafId: state.selectedLeafId
    });
  }
  function restoreUndoSnapshot(snap) {
    state.layouts = snap.layouts || {};
    if (snap.density) state.density = snap.density;
    if (snap.boardDensities) state.boardDensities = snap.boardDensities;
    if (snap.boardCoreModes) state.boardCoreModes = snap.boardCoreModes;
    if (snap.boardCoreRatios) state.boardCoreRatios = snap.boardCoreRatios;
    if (Array.isArray(snap.deletedFolios)) state.deletedFolios = snap.deletedFolios;
    if (Array.isArray(snap.extraFolios)) state.extraFolios = snap.extraFolios;
    if (Array.isArray(snap.folioOrder)) state.folioOrder = snap.folioOrder.slice();
    if (Array.isArray(snap.hiddenFolios)) state.hiddenFolios = snap.hiddenFolios.slice();
    if (snap.folioTitles && typeof snap.folioTitles === 'object') state.folioTitles = { ...snap.folioTitles };
    if (typeof snap.homeFolio === 'number') state.homeFolio = snap.homeFolio;
    if (snap.edition && EDITION_META[snap.edition]) state.edition = snap.edition;
    if (snap.font) state.font = snap.font;
    if (snap.substrate) state.substrate = snap.substrate;
    if (typeof snap.bleed === 'number') state.bleed = snap.bleed;
    if (snap.shell) state.shell = { ...state.shell, ...snap.shell };
    if (Array.isArray(snap.hiddenApps)) state.hiddenApps = snap.hiddenApps.slice();
    state.selectedLeafId = snap.selectedLeafId || null;
  }
  function pushLayoutUndo() {
    try {
      undoStack.push(captureUndoSnapshot());
      if (undoStack.length > MAX_HISTORY) undoStack.shift();
      redoStack.length = 0;
      syncUndoUi();
    } catch (_) {}
  }
  function performUndo() {
    if (!undoStack.length) { showToast('これ以上戻せません'); return; }
    try {
      redoStack.push(captureUndoSnapshot());
      const snap = JSON.parse(undoStack.pop());
      restoreUndoSnapshot(snap);
      saveState(); syncVisualTheme(); syncShellChrome(); renderBackingSubstrate(); renderBoard(false); syncUndoUi(); playSfx('snap');
      showToast('ひとつ前の組版に戻しました');
    } catch (_) {}
  }
  function performRedo() {
    if (!redoStack.length) return;
    try {
      undoStack.push(captureUndoSnapshot());
      const snap = JSON.parse(redoStack.pop());
      restoreUndoSnapshot(snap);
      saveState(); syncVisualTheme(); syncShellChrome(); renderBackingSubstrate(); renderBoard(false); syncUndoUi(); playSfx('tap');
      showToast('組版をやり直しました');
    } catch (_) {}
  }

  function splitLeaf(leafId, dir) {
    const hit = findLeafGlobally(leafId);
    if (!hit || hit.node.dir) return;
    pushLayoutUndo();
    const sib = { id: nextId(), type: 'shelf', rules: 'horiz', alpha: 1, config: { kicker: 'APP SHELF', hAlign: 'right', vAlign: 'bottom', sqSize: 42, items: APP_CATALOG.slice(0, 4).map(a => ({ ...a, imgSrc: '' })) } };
    const sp = { id: nextId(), dir, ratio: 0.5, a: hit.node, b: sib };
    if (!hit.parent) state.layouts[hit.key] = sp; else hit.parent[hit.branch] = sp;
    state.selectedLeafId = sib.id; saveState(); playSfx('snap'); renderBoard(false);
    showToast(dir === 'v' ? '縦の区画を追加' : '横の区画を追加', true);
  }
  function purgeOrphanSubLayouts() {
    const reachable = new Set();
    const queue = [];
    Object.keys(state.layouts).forEach(k => {
      const m = k.match(/^(\d+)_\d+$/);
      if (m) queue.push(k);
    });
    const collectPortals = (node) => {
      if (!node) return;
      if (node.dir && node.a && node.b) { collectPortals(node.a); collectPortals(node.b); return; }
      if (node.type === 'portal' && node.config && node.config.targetId) {
        const tid = node.config.targetId;
        if (!reachable.has(tid)) {
          reachable.add(tid);
          Object.keys(state.layouts).forEach(k => {
            if (k.startsWith(tid + '_')) queue.push(k);
          });
        }
      }
    };
    while (queue.length) {
      const k = queue.shift();
      collectPortals(state.layouts[k]);
    }
    Object.keys(state.layouts).forEach(k => {
      if (k.startsWith('sub_')) {
        const idxSep = k.lastIndexOf('_');
        const subId = idxSep > 0 ? k.slice(0, idxSep) : k;
        if (!reachable.has(subId)) delete state.layouts[k];
      }
    });
  }

  function mergeLeaf(leafId) {
    const hit = findLeafGlobally(leafId);
    if (!hit) return;
    if (!hit.parent) {
      // Top-level macro plate deletion: shift remaining plates down & decrement density
      const plateCount = Math.max(1, getBoardDensity() - 1);
      if (plateCount <= 1) {
        showToast('最後の1区画は削除できません');
        return;
      }
      pushLayoutUndo();
      const bk = currentBoardKey();
      for (let i = hit.plateIdx; i < plateCount - 1; i++) {
        const nextKey = `${bk}_${i + 1}`;
        state.layouts[`${bk}_${i}`] = state.layouts[nextKey] || createDefaultTreeForPlate(state.depth, i + 1);
      }
      delete state.layouts[`${bk}_${plateCount - 1}`];
      setBoardDensity(Math.max(2, getBoardDensity() - 1));
      const pickFirstLeaf = (n) => (!n ? null : (n.dir ? pickFirstLeaf(n.a) : n.id));
      const nextPlateIdx = Math.min(hit.plateIdx, Math.max(0, plateCount - 2));
      state.selectedLeafId = pickFirstLeaf(state.layouts[`${bk}_${nextPlateIdx}`]);
      purgeOrphanSubLayouts();
      saveState(); syncVisualTheme(); playSfx('tap'); renderBoard(false);
      showToast('大区画を削除して紙面を詰めました', true);
      return;
    }
    pushLayoutUndo();
    const sib = hit.branch === 'a' ? hit.parent.b : hit.parent.a;
    const grand = findNodeAndParent(state.layouts[hit.key], hit.parent.id);
    if (!grand || !grand.parent) state.layouts[hit.key] = sib; else grand.parent[grand.branch] = sib;
    const pickFirstLeafSub = (n) => (!n ? null : (n.dir ? pickFirstLeafSub(n.a) : n.id));
    state.selectedLeafId = pickFirstLeafSub(sib);
    purgeOrphanSubLayouts();
    saveState(); playSfx('tap'); renderBoard(false);
    showToast('区画を削除・統合しました', true);
  }

