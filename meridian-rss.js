'use strict';
// =========================================================
// THE MERIDIAN GAZETTE — v57 Modular RSS Engine
// Real Image / Site Icon Extraction / Latin Detection / Daily Auto-Refresh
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

  function getFaviconUrlForLink(urlStr) {
    try {
      const u = new URL(normalizeWebUrl(urlStr));
      if (!u.hostname) return '';
      return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(u.hostname)}&sz=128`;
    } catch (_) {
      return '';
    }
  }

  function resolveMediaUrl(raw, baseUrl) {
    const s = String(raw || '').trim();
    if (!s || /^data:/i.test(s)) return '';
    try {
      const u = new URL(s, baseUrl || undefined);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      return u.href;
    } catch (_) {
      return '';
    }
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

  function parseRssXmlText(xmlText, sourceUrl = '') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    const feedTitle = (doc.querySelector('channel > title, feed > title')?.textContent || 'EXTERNAL WIRE').trim();
    const channelLink = (doc.querySelector('channel > link')?.textContent || doc.querySelector('feed > link[href]')?.getAttribute('href') || sourceUrl || '').trim();
    const feedImgEl = doc.querySelector('channel > image > url, feed > icon, feed > logo');
    const siteIconUrl = resolveMediaUrl(feedImgEl?.textContent || '', channelLink || sourceUrl) || getFaviconUrlForLink(channelLink || sourceUrl);

    let nodes = Array.from(doc.querySelectorAll('item'));
    if (nodes.length === 0) {
      nodes = Array.from(doc.getElementsByTagName('*')).filter(el => (el.localName || el.nodeName || '').toLowerCase() === 'item');
    }
    const isAtom = nodes.length === 0;
    if (isAtom) nodes = Array.from(doc.querySelectorAll('entry'));
    const stripHtml = (s) => decodeHtmlEntities((s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    const items = nodes.slice(0, 8).map(el => {
      const title = stripHtml(el.querySelector('title')?.textContent || '').slice(0, 110);
      let rawDesc = el.querySelector('description, summary, content')?.textContent || '';
      // Also check content:encoded if present
      let rawEncoded = '';
      try {
        const allT = el.getElementsByTagName('*');
        for (let i = 0; i < allT.length; i++) {
          const ln = (allT[i].localName || allT[i].nodeName || '').toLowerCase();
          if (ln === 'encoded' || ln === 'content:encoded') { rawEncoded = allT[i].textContent || ''; break; }
        }
      } catch (_) {}
      const cleanDesc = stripHtml(rawDesc);
      const cleanEnc = stripHtml(rawEncoded);
      let desc = cleanEnc.length > cleanDesc.length ? cleanEnc : cleanDesc;
      if (feedTitle && desc.startsWith(feedTitle)) desc = desc.slice(feedTitle.length).trim();
      desc = desc.replace(/\s*(\[…\]|\[\.\.\.\]|\.\.\.|…)\s*$/g, '…').trim().slice(0, 1600);
      let link = '';
      if (isAtom) {
        const lEl = el.querySelector('link[href]');
        link = lEl ? (lEl.getAttribute('href') || '').trim() : (el.querySelector('link')?.textContent || '').trim();
      } else {
        link = (el.querySelector('link')?.textContent || '').trim();
      }
      const normLink = normalizeWebUrl(link);
      const imageUrl = extractItemImage(el, rawDesc + ' ' + rawEncoded, normLink || channelLink || sourceUrl);
      const rawDate = (el.querySelector('pubDate, published, updated, date')?.textContent || '').trim();
      const parsedMs = rawDate ? Date.parse(rawDate) : 0;
      const pubDateMs = Number.isFinite(parsedMs) && parsedMs > 0 ? parsedMs : 0;
      const itemIcon = siteIconUrl || getFaviconUrlForLink(normLink || sourceUrl);
      return { title, desc, link: normLink, imageUrl, siteIconUrl: itemIcon, pubDateMs };
    }).filter(it => it.title);
    if (!items.length) return null;
    return { feedTitle, siteIconUrl, items };
  }

  function parseHtmlFallback(htmlText, pageUrl) {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(htmlText, 'text/html');
      const alt = doc.querySelector('link[rel~="alternate"][type*="rss" i][href], link[rel~="alternate"][type*="atom" i][href], link[rel~="alternate"][type*="xml" i][href]');
      if (alt) {
        const href = (alt.getAttribute('href') || '').trim();
        if (href) {
          try { return { discoveredFeedUrl: new URL(href, pageUrl).href }; } catch (_) {}
        }
      }
      const ogTitle = doc.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
      const rawTitle = (ogTitle || doc.querySelector('title')?.textContent || '').replace(/\s+/g, ' ').trim();
      const ogDesc = doc.querySelector('meta[property="og:description"]')?.getAttribute('content')
        || doc.querySelector('meta[name="description"]')?.getAttribute('content') || '';
      const desc = ogDesc.replace(/\s+/g, ' ').trim().slice(0, 1600);
      const ogImg = resolveMediaUrl(
        doc.querySelector('meta[property="og:image"]')?.getAttribute('content')
        || doc.querySelector('meta[name="twitter:image"]')?.getAttribute('content') || '',
        pageUrl
      );
      const siteIconUrl = getFaviconUrlForLink(pageUrl);
      let host = 'WEB DISPATCH';
      try { host = new URL(pageUrl).hostname.replace(/^www\./, '').toUpperCase(); } catch (_) {}
      if (rawTitle) {
        return {
          feedTitle: host,
          siteIconUrl,
          items: [{ title: rawTitle.slice(0, 110), desc: desc || pageUrl, link: pageUrl, imageUrl: ogImg, siteIconUrl, pubDateMs: Date.now() }]
        };
      }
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
      if (typeof window.AndroidBridge.fetchUrlTextAsync === 'function') {
        const reqId = `nf_${Date.now()}_${_nativeFetchSeq++}`;
        const timer = setTimeout(() => {
          _nativeFetchPending.delete(reqId);
          resolve('');
        }, 9000);
        _nativeFetchPending.set(reqId, { resolve, timer });
        try {
          window.AndroidBridge.fetchUrlTextAsync(reqId, url);
        } catch (_) {
          _nativeFetchPending.delete(reqId);
          clearTimeout(timer);
          resolve('');
        }
        return;
      }
      if (typeof window.AndroidBridge.fetchUrlText === 'function') {
        try { resolve(window.AndroidBridge.fetchUrlText(url) || ''); } catch (_) { resolve(''); }
        return;
      }
      resolve('');
    });
  }

  async function fetchRawTextMulti(url) {
    if (HAS_ANDROID_BRIDGE) {
      try {
        const txt = await nativeFetchTextAsync(url);
        if (txt && txt.length > 30) return txt;
      } catch (_) {}
    }
    for (const target of [`https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`, url]) {
      try {
        const r = await fetch(target);
        if (r.ok) {
          const txt = await r.text();
          if (txt && txt.length > 30) return txt;
        }
      } catch (_) {}
    }
    return '';
  }

  async function fetchRssFeedMulti(url, allowDiscover = true) {
    const rawText = await fetchRawTextMulti(url);
    if (rawText) {
      const parsed = parseRssXmlText(rawText, url);
      if (parsed) return parsed;
      const htmlRes = parseHtmlFallback(rawText, url);
      if (htmlRes && htmlRes.discoveredFeedUrl && allowDiscover && htmlRes.discoveredFeedUrl !== url) {
        try {
          const sub = await fetchRssFeedMulti(htmlRes.discoveredFeedUrl, false);
          if (sub) return sub;
        } catch (_) {}
      }
      if (htmlRes && htmlRes.items) return htmlRes;
    }
    try {
      const resp = await fetch(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(url)}`);
      if (resp.ok) {
        const data = await resp.json();
        const rawItems = (data.items || []).slice(0, 8);
        const siteIconUrl = resolveMediaUrl(data.feed?.image || '', url) || getFaviconUrlForLink(data.feed?.link || url);
        if (rawItems.length) {
          return {
            feedTitle: (data.feed?.title || 'EXTERNAL WIRE').trim(),
            siteIconUrl,
            items: rawItems.map(it => {
              const normLink = normalizeWebUrl(it.link || '');
              const img = resolveMediaUrl(it.thumbnail || it.enclosure?.link || '', normLink || url)
                || extractFirstImgFromHtml(it.description || it.content || '', normLink || url);
              const parsedMs = it.pubDate ? Date.parse(it.pubDate) : 0;
              return {
                title: decodeHtmlEntities(it.title || '').slice(0, 110),
                desc: decodeHtmlEntities((it.description || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 1600),
                link: normLink,
                imageUrl: img,
                siteIconUrl: siteIconUrl || getFaviconUrlForLink(normLink || url),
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
    const url = normalizeWebUrl(rawUrl);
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
    try {
      for (let i = 0; i < targets.length; i++) {
        await syncRssFeed(true, targets[i]);
        if (i < targets.length - 1) {
          await new Promise(r => setTimeout(r, 600));
        }
      }
      state.rssLastDailyDate = todayKey;
      saveState();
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
  function extractLongArticleText(doc) {
    if (!doc) return '';
    const selectors = [
      'article p',
      '[itemprop="articleBody"] p',
      'main article p',
      '.article-body p',
      '.entry-content p',
      '.post-content p',
      'main p',
      'p'
    ];
    for (const sel of selectors) {
      let nodes;
      try { nodes = Array.from(doc.querySelectorAll(sel)); } catch (_) { nodes = []; }
      if (!nodes.length) continue;
      const parts = [];
      let total = 0;
      for (const p of nodes) {
        const t = decodeHtmlEntities((p.textContent || '').replace(/\s+/g, ' ').trim());
        if (t.length < 24) continue;
        if (/^(cookie|accept|subscribe|sign in|log in|privacy|terms|copyright|all rights reserved|advertisement)/i.test(t)) continue;
        if (parts.includes(t)) continue;
        parts.push(t);
        total += t.length + 1;
        if (total >= 1500) break;
      }
      if (total >= 140) return parts.join(' ').slice(0, 1600);
    }
    const metaDesc = decodeHtmlEntities(
      (doc.querySelector('meta[property="og:description"]')?.getAttribute('content')
      || doc.querySelector('meta[name="description"]')?.getAttribute('content') || '').replace(/\s+/g, ' ').trim()
    );
    return metaDesc.slice(0, 1600);
  }

  async function enrichArticleOgpImage(node) {
    if (!node || !node.config) return;
    const cfg = node.config;
    const rssItems = Array.isArray(cfg.rssItems) && cfg.rssItems.length ? cfg.rssItems : null;
    const idx = rssItems ? Math.max(0, Math.min(rssItems.length - 1, cfg.rssIdx || 0)) : 0;
    const targetItem = rssItems ? rssItems[idx] : null;
    const curImg = (targetItem && targetItem.imageUrl) || cfg.imageUrl || '';
    const curBody = String((targetItem && targetItem.desc) || cfg.body || '').trim();
    const needsImg = !curImg;
    const needsBody = curBody.length < 420 || /…$|\.\.\.$|\[…\]$/.test(curBody);
    const link = normalizeWebUrl((targetItem && targetItem.link) || cfg.link || '');
    if ((!needsImg && !needsBody) || !link || _ogpInFlight.has(link)) return;
    if (_ogpCache.has(link) && _articleBodyCache.has(link)) {
      let changed = false;
      const cachedImg = _ogpCache.get(link);
      const cachedBody = _articleBodyCache.get(link);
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
      return;
    }
    _ogpInFlight.add(link);
    try {
      const html = await fetchRawTextMulti(link);
      if (!html) { _ogpCache.set(link, ''); _articleBodyCache.set(link, ''); return; }
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, 'text/html');
      const ogImg = resolveMediaUrl(
        doc.querySelector('meta[property="og:image"]')?.getAttribute('content')
        || doc.querySelector('meta[name="twitter:image"]')?.getAttribute('content')
        || doc.querySelector('meta[property="og:image:url"]')?.getAttribute('content') || '',
        link
      );
      const longBody = extractLongArticleText(doc);
      _ogpCache.set(link, ogImg || '');
      _articleBodyCache.set(link, longBody || '');
      let changed = false;
      if (needsImg && ogImg) {
        if (targetItem) targetItem.imageUrl = ogImg;
        cfg.imageUrl = ogImg;
        changed = true;
      }
      if (needsBody && longBody && longBody.length > curBody.length + 20) {
        if (targetItem) targetItem.desc = longBody;
        cfg.body = longBody;
        changed = true;
      }
      if (changed) {
        saveState();
        renderBoard(false, { currentOnly: true });
      }
    } catch (_) {
      _ogpCache.set(link, '');
      _articleBodyCache.set(link, '');
    } finally {
      _ogpInFlight.delete(link);
    }
  }
