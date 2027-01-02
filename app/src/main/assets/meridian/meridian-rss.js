'use strict';
// =========================================================
// THE MERIDIAN GAZETTE — v77 Modular RSS & Full-Text Vault Engine
// Real Image / Site Icon / Structured Full-Text IndexedDB Vault / Idle Prefetch
// =========================================================

  function isLatinDominantText(text) {
    const s = String(text || '').replace(/https?:\/\/\S+/g, '').replace(/[^A-Za-z\u3040-\u30ff\u3400-\u9fff]/g, '');
    if (s.length < 8) return false;
    let latin = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) latin++;
    }
    return (latin / s.length) >= 0.55;
  }

  function formatRssAge(ms) {
    const n = Number(ms);
    if (!n || !Number.isFinite(n) || n <= 0) return '';
    const diff = Date.now() - n;
    if (diff < 0) return '';
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return `${Math.max(1, mins)}m前`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h前`;
    const d = new Date(n);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  function sanitizeHttpUrl(raw, baseUrl) {
    const s = String(raw || '').trim();
    if (!s || /^(?:javascript|data|vbscript|file|blob):/i.test(s)) return '';
    try {
      const u = new URL(s, baseUrl || undefined);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      const h = (u.hostname || '').toLowerCase();
      if (!h) return '';
      if (
        h === 'localhost' ||
        h === '0.0.0.0' ||
        h === '::1' ||
        h === '[::1]' ||
        h.endsWith('.local') ||
        h.endsWith('.internal') ||
        /^127\./.test(h) ||
        /^10\./.test(h) ||
        /^192\.168\./.test(h) ||
        /^169\.254\./.test(h) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(h)
      ) {
        return '';
      }
      return u.href;
    } catch (_) {
      return '';
    }
  }

  function fetchWithTimeout(url, timeoutMs = 9000, init = {}) {
    if (typeof AbortController === 'undefined') return fetch(url, init);
    const ctrl = new AbortController();
    const timer = setTimeout(() => { try { ctrl.abort(); } catch (_) {} }, timeoutMs);
    return fetch(url, { ...init, signal: ctrl.signal }).finally(() => clearTimeout(timer));
  }

  function getFaviconUrlForLink(urlStr) {
    try {
      const safe = sanitizeHttpUrl(normalizeWebUrl(urlStr));
      if (!safe) return '';
      const u = new URL(safe);
      if (!u.hostname) return '';
      return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(u.hostname)}&sz=128`;
    } catch (_) {
      return '';
    }
  }

  function resolveMediaUrl(raw, baseUrl) {
    return sanitizeHttpUrl(raw, baseUrl);
  }

  function stripHtmlClean(s) {
    const raw = String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '');
    const dec1 = decodeHtmlEntities(raw);
    const noTags = dec1
      .replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ');
    return decodeHtmlEntities(noTags).replace(/\s+/g, ' ').trim();
  }

  function extractFirstImgFromHtml(htmlStr, baseUrl) {
    if (!htmlStr) return '';
    const re = /<img[^>]+src\s*=\s*["']([^"']+)["'][^>]*>/gi;
    let m;
    while ((m = re.exec(htmlStr)) !== null) {
      const tag = m[0];
      const url = resolveMediaUrl(decodeHtmlEntities(m[1]), baseUrl);
      if (!url) continue;
      if (/feedburner|pixel|beacon|spacer|1x1|gravatar\.com\/avatar/i.test(url)) continue;
      if (/width\s*=\s*["']?1["']?\b/i.test(tag) || /height\s*=\s*["']?1["']?\b/i.test(tag)) continue;
      return url;
    }
    return '';
  }

  function extractItemImage(el, rawHtml, baseUrl) {
    try {
      const allEls = el.getElementsByTagName('*');
      for (let i = 0; i < allEls.length; i++) {
        const tag = allEls[i];
        const ln = (tag.localName || tag.nodeName || '').toLowerCase();
        if (ln === 'thumbnail' || ln === 'content' || ln === 'media:thumbnail' || ln === 'media:content') {
          const url = resolveMediaUrl(tag.getAttribute('url') || tag.getAttribute('href'), baseUrl);
          const type = (tag.getAttribute('type') || '').toLowerCase();
          const medium = (tag.getAttribute('medium') || '').toLowerCase();
          if (url && (!type || type.startsWith('image/') || medium === 'image' || /\.(jpe?g|png|webp|gif)(\?|$)/i.test(url))) {
            return url;
          }
        }
        if (ln === 'enclosure') {
          const url = resolveMediaUrl(tag.getAttribute('url'), baseUrl);
          const type = (tag.getAttribute('type') || '').toLowerCase();
          if (url && (type.startsWith('image/') || /\.(jpe?g|png|webp|gif)(\?|$)/i.test(url))) {
            return url;
          }
        }
      }
    } catch (_) {}
    return extractFirstImgFromHtml(rawHtml, baseUrl);
  }

  // =========================================================
  // v77: FULL-TEXT ARTICLE VAULT (IndexedDB + 40-item Memory LRU)
  // =========================================================
  const ArticleVault = (() => {
    const DB_NAME = 'meridian_article_vault_v1';
    const STORE = 'articles';
    const MAX_MEM = 40;
    const MAX_DB = 120;
    const TTL_MS = 14 * 24 * 60 * 60 * 1000;
    let dbPromise = null;
    const mem = new Map();
    const knownKeys = new Set();

    function normalizeKey(rawUrl) {
      const safe = sanitizeHttpUrl(normalizeWebUrl(rawUrl));
      if (!safe) return '';
      try {
        const u = new URL(safe);
        u.hash = '';
        ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid'].forEach(p => u.searchParams.delete(p));
        let href = u.href;
        if (u.pathname.length > 1 && href.endsWith('/')) href = href.slice(0, -1);
        return href;
      } catch (_) {
        return safe;
      }
    }

    function openDb() {
      if (dbPromise) return dbPromise;
      dbPromise = new Promise((resolve, reject) => {
        try {
          if (typeof indexedDB === 'undefined') { dbPromise = null; reject(new Error('no-idb')); return; }
          const req = indexedDB.open(DB_NAME, 1);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE)) {
              db.createObjectStore(STORE, { keyPath: 'url' });
            }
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

    function touchMem(key, rec) {
      if (!key || !rec) return;
      if (mem.has(key)) mem.delete(key);
      mem.set(key, rec);
      while (mem.size > MAX_MEM) {
        const oldest = mem.keys().next().value;
        if (oldest === undefined) break;
        mem.delete(oldest);
      }
      if (!rec.isPartial && rec.plainLength >= 260) knownKeys.add(key);
    }

    function has(rawUrl) {
      const key = normalizeKey(rawUrl);
      if (!key) return false;
      const m = mem.get(key);
      if (m) return !m.isPartial && (m.plainLength || 0) >= 260;
      return knownKeys.has(key);
    }

    function getSync(rawUrl) {
      const key = normalizeKey(rawUrl);
      if (!key) return null;
      const m = mem.get(key);
      if (!m) return null;
      if (Date.now() - (m.fetchedAt || 0) > TTL_MS) {
        mem.delete(key);
        knownKeys.delete(key);
        return null;
      }
      touchMem(key, m);
      return m;
    }

    async function get(rawUrl) {
      const key = normalizeKey(rawUrl);
      if (!key) return null;
      const hit = getSync(key);
      if (hit) return hit;
      try {
        const db = await openDb();
        const rec = await new Promise((resolve) => {
          const tx = db.transaction(STORE, 'readonly');
          const req = tx.objectStore(STORE).get(key);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        });
        if (!rec) return null;
        if (Date.now() - (rec.fetchedAt || 0) > TTL_MS) {
          del(key).catch(() => {});
          return null;
        }
        touchMem(key, rec);
        return rec;
      } catch (_) {
        return null;
      }
    }

    async function del(rawUrl) {
      const key = normalizeKey(rawUrl);
      if (!key) return;
      mem.delete(key);
      knownKeys.delete(key);
      try {
        const db = await openDb();
        await new Promise((resolve) => {
          const tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).delete(key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
      } catch (_) {}
    }

    let _gcTimer = null;
    function scheduleGc() {
      if (_gcTimer) return;
      _gcTimer = setTimeout(() => {
        _gcTimer = null;
        pruneOld().catch(() => {});
      }, 3000);
    }

    async function pruneOld() {
      try {
        const db = await openDb();
        const rows = await new Promise((resolve) => {
          const out = [];
          const tx = db.transaction(STORE, 'readonly');
          const req = tx.objectStore(STORE).openCursor();
          req.onsuccess = () => {
            const cur = req.result;
            if (!cur) { resolve(out); return; }
            const v = cur.value || {};
            out.push({ url: cur.key, fetchedAt: Number(v.fetchedAt) || 0, isFull: !v.isPartial && (v.plainLength || 0) >= 260 });
            cur.continue();
          };
          req.onerror = () => resolve(out);
        });
        const now = Date.now();
        const expired = [];
        const alive = [];
        rows.forEach(r => {
          if (now - r.fetchedAt > TTL_MS) expired.push(r.url);
          else alive.push(r);
        });
        alive.sort((a, b) => b.fetchedAt - a.fetchedAt);
        const overflow = alive.slice(MAX_DB).map(r => r.url);
        const toRemove = expired.concat(overflow);
        if (toRemove.length) {
          const tx = db.transaction(STORE, 'readwrite');
          const store = tx.objectStore(STORE);
          toRemove.forEach(k => {
            store.delete(k);
            mem.delete(k);
            knownKeys.delete(k);
          });
        }
      } catch (_) {}
    }

    async function put(record) {
      if (!record || !record.url) return null;
      const key = normalizeKey(record.url);
      if (!key) return null;
      const cleanRec = {
        url: key,
        title: String(record.title || '').slice(0, 220),
        byline: String(record.byline || '').slice(0, 140),
        leadImage: sanitizeHttpUrl(record.leadImage || '') || '',
        blocks: Array.isArray(record.blocks) ? record.blocks.slice(0, 400) : [],
        plainLength: Number(record.plainLength) || 0,
        fetchedAt: Number(record.fetchedAt) || Date.now(),
        isPartial: Boolean(record.isPartial)
      };
      touchMem(key, cleanRec);
      try {
        const db = await openDb();
        await new Promise((resolve) => {
          const tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).put(cleanRec);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
        scheduleGc();
      } catch (_) {}
      return cleanRec;
    }

    async function warmKeys() {
      try {
        const db = await openDb();
        const now = Date.now();
        await new Promise((resolve) => {
          const tx = db.transaction(STORE, 'readonly');
          const req = tx.objectStore(STORE).openCursor();
          req.onsuccess = () => {
            const cur = req.result;
            if (!cur) { resolve(); return; }
            const v = cur.value || {};
            if (now - (Number(v.fetchedAt) || 0) <= TTL_MS && !v.isPartial && (v.plainLength || 0) >= 260) {
              knownKeys.add(cur.key);
            }
            cur.continue();
          };
          req.onerror = () => resolve();
        });
      } catch (_) {}
    }

    setTimeout(() => { warmKeys().catch(() => {}); }, 800);
    return { normalizeKey, has, getSync, get, put, del, pruneOld, warmKeys };
  })();
  window.ArticleVault = ArticleVault;

  // =========================================================
  // v78: STRUCTURED FULL-TEXT EXTRACTOR (JSON-LD + Relay Hop + Fast Pre-Strip)
  // =========================================================
  const _NOISE_RE = /^(cookie|accept|subscribe|sign in|log in|privacy|terms|copyright|all rights reserved|advertisement|sponsored|share this|follow us|related articles|recommended|read more|記事を共有|関連記事|おすすめ記事|会員登録|ログインして|有料会員限定|この記事は有料)/i;
  const _PAYWALL_RE = /(有料会員限定|会員登録して続きを読む|subscribe to continue reading|already a subscriber|sign in to read)/i;

  function extractJsonLdArticle(rawHtml) {
    if (!rawHtml || typeof rawHtml !== 'string') return null;
    const re = /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let m;
    let best = null;
    const visit = (obj) => {
      if (!obj || typeof obj !== 'object') return;
      if (Array.isArray(obj)) { obj.forEach(visit); return; }
      if (Array.isArray(obj['@graph'])) obj['@graph'].forEach(visit);
      const bodyRaw = typeof obj.articleBody === 'string' ? obj.articleBody.trim() : '';
      if (bodyRaw && bodyRaw.length >= 160) {
        if (!best || bodyRaw.length > best.body.length) {
          let author = '';
          if (typeof obj.author === 'string') author = obj.author;
          else if (Array.isArray(obj.author) && obj.author[0]) author = obj.author[0].name || String(obj.author[0] || '');
          else if (obj.author && typeof obj.author === 'object') author = obj.author.name || '';
          let img = '';
          if (typeof obj.image === 'string') img = obj.image;
          else if (Array.isArray(obj.image) && obj.image[0]) img = typeof obj.image[0] === 'string' ? obj.image[0] : (obj.image[0].url || '');
          else if (obj.image && typeof obj.image === 'object') img = obj.image.url || '';
          best = {
            title: typeof obj.headline === 'string' ? obj.headline : (typeof obj.name === 'string' ? obj.name : ''),
            byline: author,
            leadImage: img,
            body: decodeHtmlEntities(bodyRaw)
          };
        }
      }
    };
    while ((m = re.exec(rawHtml)) !== null) {
      const jsonStr = (m[1] || '').trim();
      if (!jsonStr || jsonStr.length > 350000) continue;
      try { visit(JSON.parse(jsonStr)); } catch (_) {}
    }
    return best;
  }

  function stripHeavyHtmlForDom(rawHtml) {
    if (!rawHtml || typeof rawHtml !== 'string') return '';
    return rawHtml
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(script|style|svg|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  }

  function findRelayArticleUrl(doc, pageUrl) {
    if (!doc || !pageUrl) return '';
    try {
      const u = new URL(pageUrl);
      const host = (u.hostname || '').toLowerCase();
      // Yahoo! News pickup -> full article page (/articles/...)
      if (host === 'news.yahoo.co.jp' && /\/pickup\//.test(u.pathname)) {
        const candidates = doc.querySelectorAll('a[href*="/articles/"], a[data-ual-gotocontent], a[href*="news.yahoo.co.jp/articles/"]');
        for (let i = 0; i < candidates.length; i++) {
          const href = sanitizeHttpUrl(candidates[i].getAttribute('href'), pageUrl);
          if (href && /news\.yahoo\.co\.jp\/articles\//.test(href)) return href;
        }
      }
      // Generic meta http-equiv="refresh"
      const refresh = doc.querySelector('meta[http-equiv="refresh" i]')?.getAttribute('content') || '';
      const rm = /url\s*=\s*['"]?([^'";\s]+)/i.exec(refresh);
      if (rm && rm[1]) {
        const next = sanitizeHttpUrl(rm[1], pageUrl);
        if (next && next !== pageUrl) return next;
      }
    } catch (_) {}
    return '';
  }

  function _splitPlainTextToBlocks(text, maxChars = 30000) {
    const raw = String(text || '').replace(/\r\n/g, '\n').trim();
    if (!raw) return { blocks: [], plainLength: 0 };
    let paras = raw.split(/\n{2,}|\n(?=[　\s]*[^　\s])/).map(s => s.replace(/\s+/g, ' ').trim()).filter(s => s.length >= 12);
    if (paras.length <= 1 && raw.length > 360) {
      // Split long single-block Japanese/English prose every ~2-3 sentences for broadsheet readability
      const parts = raw.replace(/\s+/g, ' ').split(/(?<=[。！？.!?])\s*/);
      paras = [];
      let buf = '';
      for (let i = 0; i < parts.length; i++) {
        buf += parts[i];
        if (buf.length >= 130) { paras.push(buf.trim()); buf = ''; }
      }
      if (buf.trim()) paras.push(buf.trim());
    }
    const blocks = [];
    let total = 0;
    for (let i = 0; i < paras.length; i++) {
      const p = paras[i];
      if (_NOISE_RE.test(p)) continue;
      const remain = maxChars - total;
      if (remain <= 0) break;
      const clipped = p.length > remain ? p.slice(0, remain) + '…' : p;
      blocks.push({ type: 'p', text: clipped });
      total += clipped.length;
    }
    return { blocks, plainLength: total };
  }

  function _collectBlocksFromContainer(root, maxChars = 30000) {
    const blocks = [];
    const seen = new Set();
    let total = 0;
    if (!root) return { blocks, plainLength: 0 };
    const nodes = root.querySelectorAll('h2, h3, p, blockquote, li');
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (el.tagName !== 'BLOCKQUOTE' && el.closest('blockquote') && el.closest('blockquote') !== root) continue;
      const tag = (el.tagName || '').toLowerCase();
      const text = decodeHtmlEntities((el.textContent || '').replace(/\s+/g, ' ').trim());
      if (!text) continue;
      const minLen = (tag === 'h2' || tag === 'h3') ? 3 : (tag === 'li' ? 8 : 14);
      if (text.length < minLen) continue;
      if (_NOISE_RE.test(text)) continue;
      if (tag === 'li' || tag === 'p') {
        const links = el.querySelectorAll('a');
        if (links.length >= 2) {
          let linkLen = 0;
          links.forEach(a => { linkLen += (a.textContent || '').trim().length; });
          if (linkLen > text.length * 0.78 && text.length < 140) continue;
        }
      }
      if (seen.has(text)) continue;
      seen.add(text);
      const type = tag === 'blockquote' ? 'quote' : (tag === 'h2' || tag === 'h3' || tag === 'li' ? tag : 'p');
      const remain = maxChars - total;
      if (remain <= 0) break;
      const clipped = text.length > remain ? text.slice(0, remain) + '…' : text;
      blocks.push({ type, text: clipped });
      total += clipped.length;
      if (total >= maxChars) break;
    }
    // Fallback for sites using <div> + <br> instead of <p>
    if (total < 240) {
      const rawHtml = (root.innerHTML || '').replace(/<br\s*\/?>/gi, '\n');
      const plain = decodeHtmlEntities(rawHtml.replace(/<[^>]+>/g, '\n')).replace(/\n{3,}/g, '\n\n').trim();
      const alt = _splitPlainTextToBlocks(plain, maxChars);
      if (alt.plainLength > total + 60) return alt;
    }
    return { blocks, plainLength: total };
  }

  function extractBlocksFromHtmlFragment(htmlFragment, pageUrl = '', meta = {}) {
    if (!htmlFragment || typeof DOMParser === 'undefined') return null;
    try {
      const clean = stripHeavyHtmlForDom(htmlFragment);
      const doc = new DOMParser().parseFromString(`<body><article>${clean}</article></body>`, 'text/html');
      return extractFullArticleBlocks(doc, pageUrl, meta);
    } catch (_) {
      return null;
    }
  }

  function extractFullArticleBlocks(doc, pageUrl = '', meta = {}, jsonLd = null) {
    if (!doc) return null;
    const rawTitle = meta.title
      || (jsonLd && jsonLd.title)
      || doc.querySelector('meta[property="og:title"]')?.getAttribute('content')
      || doc.querySelector('h1')?.textContent
      || doc.querySelector('title')?.textContent
      || '';
    const title = decodeHtmlEntities(String(rawTitle).replace(/\s+/g, ' ').trim()).slice(0, 220);

    const rawByline = meta.byline
      || (jsonLd && jsonLd.byline)
      || doc.querySelector('meta[name="author"]')?.getAttribute('content')
      || doc.querySelector('meta[property="article:author"]')?.getAttribute('content')
      || doc.querySelector('[rel="author"], [itemprop="author"], .byline, .author-name')?.textContent
      || '';
    const byline = decodeHtmlEntities(String(rawByline).replace(/\s+/g, ' ').trim()).slice(0, 140);

    const leadImage = resolveMediaUrl(
      meta.leadImage
      || (jsonLd && jsonLd.leadImage)
      || doc.querySelector('meta[property="og:image"]')?.getAttribute('content')
      || doc.querySelector('meta[name="twitter:image"]')?.getAttribute('content')
      || doc.querySelector('meta[property="og:image:url"]')?.getAttribute('content')
      || '',
      pageUrl
    );

    const baseRoot = doc.body || doc.documentElement;
    if (!baseRoot) return null;
    const clone = baseRoot.cloneNode(true);
    const noiseSelectors = [
      'script', 'style', 'noscript', 'iframe', 'svg', 'canvas', 'template',
      'nav', 'header', 'footer', 'aside', 'form', 'button', 'input', 'select', 'textarea',
      '.ad', '.ads', '.advert', '.advertisement', '.share', '.social', '.sns',
      '.related', '.recommend', '.comment', '.comments', '.breadcrumb', '.pagination',
      '.newsletter', '.sidebar', '.widget', '[role="navigation"]', '[role="banner"]',
      '[role="contentinfo"]', '[aria-hidden="true"]'
    ];
    try {
      clone.querySelectorAll(noiseSelectors.join(',')).forEach(n => n.remove());
    } catch (_) {}

    const prioritySelectors = [
      'article',
      '[itemprop="articleBody"]',
      'main article',
      '.article_body',
      '.article-body',
      '.entry-content',
      '.post-content',
      '.story-body',
      '.yjDirectSLinkTarget',
      'main'
    ];
    let bestEl = null;
    let bestScore = -1;
    const tested = new Set();

    const scoreContainer = (el) => {
      if (!el || tested.has(el)) return;
      tested.add(el);
      const pNodes = el.querySelectorAll('p');
      let textLen = 0;
      pNodes.forEach(p => {
        const t = (p.textContent || '').replace(/\s+/g, ' ').trim();
        if (t.length >= 18) textLen += t.length;
      });
      if (textLen < 80) {
        const rawLen = (el.textContent || '').replace(/\s+/g, ' ').trim().length;
        textLen = Math.max(textLen, rawLen * 0.45);
      }
      let linkLen = 0;
      el.querySelectorAll('a').forEach(a => { linkLen += (a.textContent || '').trim().length; });
      const score = textLen - linkLen * 0.65;
      if (score > bestScore) {
        bestScore = score;
        bestEl = el;
      }
    };

    prioritySelectors.forEach(sel => {
      try {
        clone.querySelectorAll(sel).forEach(el => scoreContainer(el));
      } catch (_) {}
    });

    let extracted = bestEl ? _collectBlocksFromContainer(bestEl, 30000) : { blocks: [], plainLength: 0 };
    if (extracted.plainLength < 180) {
      const bodyTry = _collectBlocksFromContainer(clone, 30000);
      if (bodyTry.plainLength > extracted.plainLength) extracted = bodyTry;
    }

    // Prefer JSON-LD articleBody when DOM extraction is missing or significantly shorter
    if (jsonLd && jsonLd.body && jsonLd.body.length > extracted.plainLength + 80) {
      const ldBlocks = _splitPlainTextToBlocks(jsonLd.body, 30000);
      if (ldBlocks.plainLength > extracted.plainLength) extracted = ldBlocks;
    }

    let finalImg = leadImage;
    if (!finalImg && bestEl) {
      const firstImg = bestEl.querySelector('img[src]');
      if (firstImg) finalImg = resolveMediaUrl(firstImg.getAttribute('src'), pageUrl);
    }

    const metaDesc = decodeHtmlEntities(
      (doc.querySelector('meta[property="og:description"]')?.getAttribute('content')
      || doc.querySelector('meta[name="description"]')?.getAttribute('content') || '').replace(/\s+/g, ' ').trim()
    );
    if (extracted.blocks.length === 0 && metaDesc) {
      extracted = { blocks: [{ type: 'p', text: metaDesc }], plainLength: metaDesc.length };
    }

    const fullSample = extracted.blocks.slice(0, 6).map(b => b.text).join(' ');
    const scopedPaywall = Boolean(
      extracted.plainLength < 420 && (
        _PAYWALL_RE.test(fullSample) ||
        (bestEl && bestEl.querySelector('.paywall, [class*="paywall"], [id*="paywall"]'))
      )
    );
    const isPartial = scopedPaywall || extracted.plainLength < 220;

    return {
      url: ArticleVault.normalizeKey(pageUrl) || pageUrl,
      title,
      byline,
      leadImage: finalImg || '',
      blocks: extracted.blocks,
      plainLength: extracted.plainLength,
      fetchedAt: Date.now(),
      isPartial
    };
  }

  function extractLongArticleText(doc) {
    const res = extractFullArticleBlocks(doc, '');
    if (!res || !res.blocks.length) return '';
    return res.blocks.map(b => b.text).join(' ').slice(0, 400);
  }

  function parseRssXmlText(xmlText, sourceUrl = '') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    const feedTitle = (doc.querySelector('channel > title, feed > title')?.textContent || 'EXTERNAL WIRE').trim();
    const channelLink = sanitizeHttpUrl(
      doc.querySelector('channel > link')?.textContent
      || doc.querySelector('feed > link[rel="alternate"][href]')?.getAttribute('href')
      || doc.querySelector('feed > link[href]')?.getAttribute('href')
      || sourceUrl || '',
      sourceUrl
    ) || sourceUrl;
    const feedImgEl = doc.querySelector('channel > image > url, feed > icon, feed > logo');
    const siteIconUrl = resolveMediaUrl(feedImgEl?.textContent || '', channelLink || sourceUrl) || getFaviconUrlForLink(channelLink || sourceUrl);

    let nodes = Array.from(doc.querySelectorAll('item'));
    if (nodes.length === 0) {
      nodes = Array.from(doc.getElementsByTagName('*')).filter(el => (el.localName || el.nodeName || '').toLowerCase() === 'item');
    }
    const isAtom = nodes.length === 0;
    if (isAtom) {
      nodes = Array.from(doc.querySelectorAll('entry'));
      if (nodes.length === 0) {
        nodes = Array.from(doc.getElementsByTagName('*')).filter(el => (el.localName || el.nodeName || '').toLowerCase() === 'entry');
      }
    }
    const items = nodes.slice(0, 8).map(el => {
      const title = stripHtmlClean(el.querySelector('title')?.textContent || '').slice(0, 110);
      let rawDesc = el.querySelector('description, summary, content')?.textContent || '';
      let rawEncoded = '';
      try {
        const allT = el.getElementsByTagName('*');
        for (let i = 0; i < allT.length; i++) {
          const ln = (allT[i].localName || allT[i].nodeName || '').toLowerCase();
          if (ln === 'encoded' || ln === 'content:encoded') { rawEncoded = allT[i].textContent || ''; break; }
        }
      } catch (_) {}
      const cleanDesc = stripHtmlClean(rawDesc);
      const cleanEnc = stripHtmlClean(rawEncoded);
      let desc = cleanEnc.length > cleanDesc.length ? cleanEnc : cleanDesc;
      if (feedTitle && desc.startsWith(feedTitle)) desc = desc.slice(feedTitle.length).trim();
      const shortDesc = desc.replace(/\s*(\[…\]|\[\.\.\.\]|\.\.\.|…)\s*$/g, '…').trim().slice(0, 400);
      let link = '';
      if (isAtom) {
        const lEl = el.querySelector('link[rel="alternate"][href]') || el.querySelector('link[href]');
        link = lEl ? (lEl.getAttribute('href') || '').trim() : (el.querySelector('link')?.textContent || '').trim();
      } else {
        link = (el.querySelector('link')?.textContent || '').trim();
      }
      const normLink = sanitizeHttpUrl(normalizeWebUrl(link), channelLink || sourceUrl);
      const imageUrl = extractItemImage(el, rawDesc + ' ' + rawEncoded, normLink || channelLink || sourceUrl);
      const rawDate = (el.querySelector('pubDate, published, updated, date')?.textContent || '').trim();
      const parsedMs = rawDate ? Date.parse(rawDate) : 0;
      const pubDateMs = Number.isFinite(parsedMs) && parsedMs > 0 ? parsedMs : 0;
      const itemIcon = siteIconUrl || getFaviconUrlForLink(normLink || sourceUrl);

      // If feed already carries rich full-text HTML (content:encoded / Atom content), store straight into ArticleVault
      const richHtml = rawEncoded.length >= rawDesc.length ? rawEncoded : rawDesc;
      if (normLink && (cleanEnc.length >= 420 || cleanDesc.length >= 520)) {
        const rec = extractBlocksFromHtmlFragment(richHtml, normLink, { title, leadImage: imageUrl });
        if (rec && rec.plainLength >= 360) {
          rec.isPartial = false;
          ArticleVault.put(rec).catch(() => {});
        }
      }

      return { title, desc: shortDesc, link: normLink, imageUrl, siteIconUrl: itemIcon, pubDateMs };
    }).filter(it => it.title);
    if (!items.length) return null;
    return { feedTitle, siteIconUrl, items };
  }

  function parseHtmlFallback(htmlText, pageUrl) {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(htmlText, 'text/html');
      let discoveredFeedUrl = '';
      const alt = doc.querySelector('link[rel~="alternate"][type*="rss" i][href], link[rel~="alternate"][type*="atom" i][href], link[rel~="alternate"][type*="xml" i][href]');
      if (alt) {
        const href = (alt.getAttribute('href') || '').trim();
        if (href) discoveredFeedUrl = sanitizeHttpUrl(href, pageUrl);
      }
      const ogTitle = doc.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
      const rawTitle = (ogTitle || doc.querySelector('title')?.textContent || '').replace(/\s+/g, ' ').trim();
      const ogDesc = doc.querySelector('meta[property="og:description"]')?.getAttribute('content')
        || doc.querySelector('meta[name="description"]')?.getAttribute('content') || '';
      const desc = ogDesc.replace(/\s+/g, ' ').trim().slice(0, 400);
      const ogImg = resolveMediaUrl(
        doc.querySelector('meta[property="og:image"]')?.getAttribute('content')
        || doc.querySelector('meta[name="twitter:image"]')?.getAttribute('content') || '',
        pageUrl
      );
      const siteIconUrl = getFaviconUrlForLink(pageUrl);
      let host = 'WEB DISPATCH';
      try { host = new URL(pageUrl).hostname.replace(/^www\./, '').toUpperCase(); } catch (_) {}
      const out = {};
      if (discoveredFeedUrl) out.discoveredFeedUrl = discoveredFeedUrl;
      if (rawTitle) {
        out.feedTitle = host;
        out.siteIconUrl = siteIconUrl;
        out.items = [{ title: rawTitle.slice(0, 110), desc: desc || pageUrl, link: sanitizeHttpUrl(pageUrl), imageUrl: ogImg, siteIconUrl, pubDateMs: Date.now() }];
      }
      if (out.discoveredFeedUrl || out.items) return out;
    } catch (_) {}
    return null;
  }

  const _nativeFetchPending = new Map();
  let _nativeFetchSeq = 1;
  window.__meridianNativeFetchDone = (reqId, text) => {
    const entry = _nativeFetchPending.get(reqId);
    if (!entry) return;
    _nativeFetchPending.delete(reqId);
    clearTimeout(entry.timer);
    entry.resolve(typeof text === 'string' ? text : '');
  };
  function nativeFetchTextAsync(url) {
    return new Promise((resolve) => {
      if (!HAS_ANDROID_BRIDGE) { resolve(''); return; }
      const safe = sanitizeHttpUrl(url);
      if (!safe) { resolve(''); return; }
      if (typeof window.AndroidBridge.fetchUrlTextAsync === 'function') {
        const reqId = `nf_${Date.now()}_${_nativeFetchSeq++}`;
        const timer = setTimeout(() => {
          _nativeFetchPending.delete(reqId);
          resolve('');
        }, 9000);
        _nativeFetchPending.set(reqId, { resolve, timer });
        try {
          window.AndroidBridge.fetchUrlTextAsync(reqId, safe);
        } catch (_) {
          _nativeFetchPending.delete(reqId);
          clearTimeout(timer);
          resolve('');
        }
        return;
      }
      if (typeof window.AndroidBridge.fetchUrlText === 'function') {
        try { resolve(window.AndroidBridge.fetchUrlText(safe) || ''); } catch (_) { resolve(''); }
        return;
      }
      resolve('');
    });
  }

  async function fetchRawTextMulti(url) {
    const safe = sanitizeHttpUrl(url);
    if (!safe) return '';
    if (HAS_ANDROID_BRIDGE) {
      try {
        const txt = await nativeFetchTextAsync(safe);
        if (txt && txt.length > 30) return txt;
      } catch (_) {}
    }
    for (const target of [`https://api.allorigins.win/raw?url=${encodeURIComponent(safe)}`, safe]) {
      try {
        const r = await fetchWithTimeout(target, 9000);
        if (r.ok) {
          const txt = await r.text();
          if (txt && txt.length > 30) return txt;
        }
      } catch (_) {}
    }
    return '';
  }

  // =========================================================
  // v78: FULL-ARTICLE FETCHER (JSON-LD + 1-Hop Relay) & LIGHTWEIGHT IDLE PREFETCH
  // =========================================================
  const _fullArticleInFlight = new Map();
  async function fetchFullArticle(rawUrl, opts = {}) {
    const safe = sanitizeHttpUrl(normalizeWebUrl(rawUrl));
    if (!safe) return null;
    const key = ArticleVault.normalizeKey(safe);
    if (!opts.force) {
      const cached = await ArticleVault.get(key);
      if (cached && (!cached.isPartial || opts.acceptPartial)) return cached;
    }
    if (_fullArticleInFlight.has(key)) return _fullArticleInFlight.get(key);
    const job = (async () => {
      try {
        let targetUrl = safe;
        let html = await fetchRawTextMulti(targetUrl);
        if (!html) return null;
        let jsonLd = extractJsonLdArticle(html);
        let doc = new DOMParser().parseFromString(stripHeavyHtmlForDom(html), 'text/html');
        // Follow 1-hop relay pages (e.g. Yahoo News /pickup/ -> /articles/)
        const relayUrl = findRelayArticleUrl(doc, targetUrl);
        if (relayUrl && relayUrl !== targetUrl) {
          const relayHtml = await fetchRawTextMulti(relayUrl);
          if (relayHtml && relayHtml.length > 200) {
            targetUrl = relayUrl;
            html = relayHtml;
            jsonLd = extractJsonLdArticle(html) || jsonLd;
            doc = new DOMParser().parseFromString(stripHeavyHtmlForDom(html), 'text/html');
          }
        }
        const rec = extractFullArticleBlocks(doc, targetUrl, opts.meta || {}, jsonLd);
        if (!rec) return null;
        // Always key under the original RSS item URL so subsequent taps hit cache immediately
        rec.url = key;
        if (rec.blocks.length > 0 && rec.plainLength >= 120) {
          await ArticleVault.put(rec);
        }
        return rec;
      } catch (_) {
        return null;
      } finally {
        _fullArticleInFlight.delete(key);
      }
    })();
    _fullArticleInFlight.set(key, job);
    return job;
  }

  const _prefetchQueue = [];
  const _prefetchQueuedKeys = new Set();
  let _prefetchActive = 0;
  let _prefetchScheduled = false;
  const MAX_PREFETCH_CONCURRENT = 1;

  function _drainPrefetchQueue() {
    _prefetchScheduled = false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (state.isAnimating || document.hidden) return;
    while (_prefetchActive < MAX_PREFETCH_CONCURRENT && _prefetchQueue.length > 0) {
      const job = _prefetchQueue.shift();
      if (!job || !job.url) continue;
      if (ArticleVault.has(job.url)) {
        _prefetchQueuedKeys.delete(job.key);
        continue;
      }
      _prefetchActive++;
      fetchFullArticle(job.url, { meta: job.meta })
        .catch(() => {})
        .finally(() => {
          _prefetchActive = Math.max(0, _prefetchActive - 1);
          _prefetchQueuedKeys.delete(job.key);
          if (_prefetchQueue.length > 0) _schedulePrefetchTick();
        });
    }
  }

  function _schedulePrefetchTick() {
    if (_prefetchScheduled || !_prefetchQueue.length) return;
    _prefetchScheduled = true;
    const run = () => { setTimeout(_drainPrefetchQueue, 1500); };
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(run, { timeout: 3000 });
    } else {
      run();
    }
  }

  function scheduleArticlePrefetch(items, currentIdx = 0) {
    if (!Array.isArray(items) || !items.length) return;
    const start = Math.max(0, Math.min(items.length - 1, currentIdx || 0));
    const it = items[start]; // v78: Prefetch current article only when idle to keep 60fps smooth
    const safe = sanitizeHttpUrl(normalizeWebUrl(it && it.link));
    if (!safe) return;
    const key = ArticleVault.normalizeKey(safe);
    if (!key || ArticleVault.has(key) || _prefetchQueuedKeys.has(key)) return;
    _prefetchQueuedKeys.add(key);
    _prefetchQueue.push({ url: safe, key, meta: { title: it.title || '', leadImage: it.imageUrl || '' } });
    _schedulePrefetchTick();
  }

  async function fetchRssFeedMulti(url, allowDiscover = true) {
    const safeUrl = sanitizeHttpUrl(url);
    if (!safeUrl) throw new Error('Invalid or blocked URL');
    const rawText = await fetchRawTextMulti(safeUrl);
    if (rawText) {
      const parsed = parseRssXmlText(rawText, safeUrl);
      if (parsed) return parsed;
      const htmlRes = parseHtmlFallback(rawText, safeUrl);
      if (htmlRes && htmlRes.discoveredFeedUrl && allowDiscover && htmlRes.discoveredFeedUrl !== safeUrl) {
        try {
          const sub = await fetchRssFeedMulti(htmlRes.discoveredFeedUrl, false);
          if (sub) return sub;
        } catch (_) {}
      }
      if (htmlRes && htmlRes.items) return htmlRes;
    }
    try {
      const resp = await fetchWithTimeout(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(safeUrl)}`, 9000);
      if (resp.ok) {
        const data = await resp.json();
        const rawItems = (data.items || []).slice(0, 8);
        const siteIconUrl = resolveMediaUrl(data.feed?.image || '', safeUrl) || getFaviconUrlForLink(data.feed?.link || safeUrl);
        if (rawItems.length) {
          return {
            feedTitle: (data.feed?.title || 'EXTERNAL WIRE').trim(),
            siteIconUrl,
            items: rawItems.map(it => {
              const normLink = sanitizeHttpUrl(normalizeWebUrl(it.link || ''), safeUrl);
              const img = resolveMediaUrl(it.thumbnail || it.enclosure?.link || '', normLink || safeUrl)
                || extractFirstImgFromHtml(it.description || it.content || '', normLink || safeUrl);
              const parsedMs = it.pubDate ? Date.parse(it.pubDate) : 0;
              return {
                title: stripHtmlClean(it.title || '').slice(0, 110),
                desc: stripHtmlClean(it.description || '').slice(0, 400),
                link: normLink,
                imageUrl: img,
                siteIconUrl: siteIconUrl || getFaviconUrlForLink(normLink || safeUrl),
                pubDateMs: Number.isFinite(parsedMs) && parsedMs > 0 ? parsedMs : 0
              };
            })
          };
        }
      }
    } catch (_) {}
    throw new Error('All RSS/site fetch paths failed');
  }

  async function syncRssFeed(silent = false, targetNode = null) {
    const rawUrl = (targetNode && targetNode.config && targetNode.config.rssUrl) ? targetNode.config.rssUrl : (state.shell.rssUrl || '');
    const url = sanitizeHttpUrl(normalizeWebUrl(rawUrl));
    if (!url) { if (!silent) showToast('購読するサイトの RSS URL を入力してください'); return false; }
    const lbl = document.getElementById('valLiveSync');
    if (lbl && !silent) lbl.textContent = '購読取得中…';
    try {
      const parsed = await fetchRssFeedMulti(url);
      const rssItems = parsed.items;
      const first = rssItems[0];
      const title = first.title;
      const desc = first.desc;
      let rawSiteName = (parsed.feedTitle || '').trim();
      if (!rawSiteName || rawSiteName === 'EXTERNAL WIRE') {
        try { rawSiteName = new URL(url).hostname.replace(/^www\./, ''); } catch (_) { rawSiteName = 'SITE'; }
      }
      const cleanSiteName = rawSiteName.slice(0, 32);
      const nowMs = Date.now();
      const applyToNode = (n) => {
        if (!n.config) n.config = {};
        n.config.kicker = cleanSiteName;
        n.config.headline = title;
        n.config.headlineJp = cleanSiteName;
        n.config.body = desc || n.config.body || '';
        n.config.link = first.link || url;
        n.config.imageUrl = first.imageUrl || '';
        n.config.siteIconUrl = first.siteIconUrl || parsed.siteIconUrl || getFaviconUrlForLink(first.link || url);
        n.config.pubDateMs = first.pubDateMs || 0;
        n.config.rssUrl = url;
        n.config.rssItems = rssItems;
        n.config.rssIdx = 0;
        n.config.rssUpdatedAt = nowMs;
      };
      if (targetNode) {
        applyToNode(targetNode);
      } else {
        FOLIO_DISPATCHES[0].kicker = cleanSiteName;
        FOLIO_DISPATCHES[0].headline = title;
        FOLIO_DISPATCHES[0].headlineJp = cleanSiteName;
        if (desc) FOLIO_DISPATCHES[0].body = desc;
        const visit = (n) => {
          if (!n) return;
          if (n.dir) { visit(n.a); visit(n.b); return; }
          if (n.type === 'article') applyToNode(n);
        };
        Object.keys(state.layouts).forEach(k => visit(state.layouts[k]));
        for (let i = 0; i < Math.max(1, getBoardDensity() - 1); i++) {
          visit(getPlateTree(state.depth, i));
        }
      }
      state.rssUpdatedAt = nowMs;
      saveState(); renderBoard(false);
      // v77: Background idle prefetch for current + next 3 articles (does not block 60fps board render)
      scheduleArticlePrefetch(rssItems, 0);
      if (!silent && !targetNode) closeAllSheets();
      if (lbl) lbl.textContent = '購読同期済';
      if (!silent) showToast(`購読見出し「${title.slice(0, 20)}…」を取り込みました`);
      return true;
    } catch (_) {
      if (lbl && !silent) lbl.textContent = '取得失敗';
      if (!silent) showToast('RSS取得に失敗しました（URLまたは通信環境を確認してください）');
      return false;
    }
  }

  let _dailyRssRefreshRunning = false;
  function getTodayLocalDateKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  async function maybeAutoRefreshDailyRss(force = false) {
    if (_dailyRssRefreshRunning) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const todayKey = getTodayLocalDateKey();
    const targets = [];
    const seenIds = new Set();
    const walk = (n) => {
      if (!n) return;
      if (n.dir) { walk(n.a); walk(n.b); return; }
      if (n.type === 'article' && n.config && n.config.rssUrl && !seenIds.has(n.id)) {
        seenIds.add(n.id);
        const lastMs = Number(n.config.rssUpdatedAt) || 0;
        const lastDay = lastMs ? (() => { const d = new Date(lastMs); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })() : '';
        if (force || lastDay !== todayKey) {
          targets.push(n);
        }
      }
    };
    Object.keys(state.layouts || {}).forEach(k => walk(state.layouts[k]));
    if (!targets.length) return;
    _dailyRssRefreshRunning = true;
    let okCount = 0;
    try {
      for (let i = 0; i < targets.length; i++) {
        const ok = await syncRssFeed(true, targets[i]);
        if (ok) okCount++;
        if (i < targets.length - 1) {
          await new Promise(r => setTimeout(r, 600));
        }
      }
      if (okCount > 0) {
        state.rssLastDailyDate = todayKey;
        saveState();
      }
    } catch (_) {
    } finally {
      _dailyRssRefreshRunning = false;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.rssLastDailyDate !== getTodayLocalDateKey()) {
      setTimeout(() => maybeAutoRefreshDailyRss(false), 1200);
    }
  });

  const _ogpCache = new Map();
  const _ogpInFlight = new Set();
  const _articleBodyCache = new Map();
  function _putBoundedCache(map, key, val, limit = 60) {
    if (map.has(key)) map.delete(key);
    map.set(key, val);
    while (map.size > limit) {
      const first = map.keys().next().value;
      if (first === undefined) break;
      map.delete(first);
    }
  }

  async function enrichArticleOgpImage(node) {
    if (!node || !node.config) return;
    const cfg = node.config;
    const rssItems = Array.isArray(cfg.rssItems) && cfg.rssItems.length ? cfg.rssItems : null;
    const idx = rssItems ? Math.max(0, Math.min(rssItems.length - 1, cfg.rssIdx || 0)) : 0;
    const targetItem = rssItems ? rssItems[idx] : null;
    const curImg = (targetItem && targetItem.imageUrl) || cfg.imageUrl || '';
    const curBody = String((targetItem && targetItem.desc) || cfg.body || '').trim();
    const link = sanitizeHttpUrl(normalizeWebUrl((targetItem && targetItem.link) || cfg.link || ''));
    const needsImg = !curImg;
    const needsBody = curBody.length < 120;
    if ((!needsImg && !needsBody) || !link || _ogpInFlight.has(link)) return;

    const isStillCurrent = () => {
      if (!node || !node.config) return false;
      if (rssItems) return node.config.rssItems === rssItems && (node.config.rssIdx || 0) === idx;
      return sanitizeHttpUrl(normalizeWebUrl(node.config.link || '')) === link;
    };

    if (_ogpCache.has(link)) {
      let changed = false;
      const cachedImg = _ogpCache.get(link);
      const cachedBody = _articleBodyCache.get(link) || '';
      if (isStillCurrent()) {
        if (needsImg && cachedImg) {
          if (targetItem) targetItem.imageUrl = cachedImg;
          cfg.imageUrl = cachedImg;
          changed = true;
        }
        if (needsBody && cachedBody && cachedBody.length > curBody.length + 20) {
          if (targetItem) targetItem.desc = cachedBody;
          cfg.body = cachedBody;
          changed = true;
        }
        if (changed) { saveState(); renderBoard(false, { currentOnly: true }); }
      }
      return;
    }

    _ogpInFlight.add(link);
    try {
      const html = await fetchRawTextMulti(link);
      if (!html) return;
      const ogImgMatch = html.match(/<meta[^>]+(?:property|name)\s*=\s*["'](?:og:image|twitter:image|og:image:url)["'][^>]+content\s*=\s*["']([^"']+)["']/i)
        || html.match(/<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+(?:property|name)\s*=\s*["'](?:og:image|twitter:image|og:image:url)["']/i);
      const ogDescMatch = html.match(/<meta[^>]+(?:property|name)\s*=\s*["'](?:og:description|description)["'][^>]+content\s*=\s*["']([^"']+)["']/i)
        || html.match(/<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]+(?:property|name)\s*=\s*["'](?:og:description|description)["']/i);
      const ogImg = ogImgMatch ? resolveMediaUrl(decodeHtmlEntities(ogImgMatch[1]), link) : '';
      const shortExcerpt = ogDescMatch ? decodeHtmlEntities(ogDescMatch[1]).replace(/\s+/g, ' ').trim().slice(0, 400) : '';
      if (ogImg) _putBoundedCache(_ogpCache, link, ogImg, 60);
      if (shortExcerpt) _putBoundedCache(_articleBodyCache, link, shortExcerpt, 60);

      if (!isStillCurrent()) return;
      let changed = false;
      if (needsImg && ogImg) {
        if (targetItem) targetItem.imageUrl = ogImg;
        cfg.imageUrl = ogImg;
        changed = true;
      }
      if (needsBody && shortExcerpt && shortExcerpt.length > curBody.length + 20) {
        if (targetItem) targetItem.desc = shortExcerpt;
        cfg.body = shortExcerpt;
        changed = true;
      }
      if (changed) {
        saveState();
        renderBoard(false, { currentOnly: true });
      }
    } catch (_) {
    } finally {
      _ogpInFlight.delete(link);
    }
  }

