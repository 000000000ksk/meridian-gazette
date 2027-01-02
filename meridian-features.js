'use strict';
// =========================================================
// THE MERIDIAN GAZETTE — v56 Modular Features Layer
// Bulletin Strip / Concordance / Hidden Apps / App Long-Press
// Bookmark Ribbon / Morning Brief / Time-Lock Seal / Share & Scrapbook
// =========================================================

  // --- Bulletin Strip (1-line headline / countdown band) ---
  function findFirstUndoneMemoText() {
    let found = '';
    const walk = (n) => {
      if (!n || found) return;
      if (n.dir) { walk(n.a); walk(n.b); return; }
      if (n.type === 'memo' && Array.isArray(n.config?.items)) {
        const u = n.config.items.find(x => x && !x.done && (x.text || '').trim());
        if (u) found = u.text.trim();
      }
    };
    Object.keys(state.layouts || {}).forEach(k => walk(state.layouts[k]));
    return found;
  }
  function updateBulletinStrip() {
    const strip = document.getElementById('bulletinStrip');
    if (!strip) return;
    const sh = state.shell || {};
    if (!sh.showBulletin) {
      strip.classList.add('is-hidden');
      return;
    }
    const mode = sh.bulletinMode || 'auto';
    let tag = (sh.bulletinTag || 'BULLETIN').trim() || 'BULLETIN';
    let text = '';
    let meta = '';
    if (sh.bulletinDate) {
      const target = new Date(sh.bulletinDate + 'T00:00:00');
      if (!Number.isNaN(target.getTime())) {
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const diff = Math.round((target.getTime() - today.getTime()) / 86400000);
        meta = diff > 0 ? `D-${diff}` : (diff === 0 ? 'TODAY' : `D+${Math.abs(diff)}`);
      }
    }
    if (mode === 'custom') {
      text = (sh.bulletinText || '').trim();
    } else if (mode === 'memo') {
      text = findFirstUndoneMemoText();
      tag = 'TELEGRAM';
    } else if (mode === 'agent' && typeof getAgentBulletinAlert === 'function') {
      const ag = getAgentBulletinAlert();
      tag = ag.tag;
      text = ag.text;
    } else if (mode === 'dispatch') {
      const top = androidNotifications[0];
      if (top) {
        tag = (top.appName || 'WIRE').slice(0, 10).toUpperCase();
        text = [top.title, top.text].filter(Boolean).join(' — ');
      }
    } else {
      // auto: custom text > agent alert > latest notification > first undone memo
      text = (sh.bulletinText || '').trim();
      if (!text && typeof getAgentBulletinAlert === 'function') {
        const ag = getAgentBulletinAlert();
        if (ag && ag.isAlert) { tag = ag.tag; text = ag.text; }
      }
      if (!text && androidNotifications[0]) {
        const top = androidNotifications[0];
        tag = (top.appName || 'WIRE').slice(0, 10).toUpperCase();
        text = [top.title, top.text].filter(Boolean).join(' — ');
      }
      if (!text) text = findFirstUndoneMemoText();
    }
    if (!text && !meta) {
      text = '号外帯：タップして締切カウントダウンや最優先メモを設定';
    }
    document.getElementById('bulletinTag').textContent = tag;
    document.getElementById('bulletinText').textContent = text;
    document.getElementById('bulletinMeta').textContent = meta;
    strip.classList.remove('is-hidden');
  }

  // Bind Bulletin Strip UI & Shell Sheet controls
  const bulStripEl = document.getElementById('bulletinStrip');
  if (bulStripEl) {
    bulStripEl.addEventListener('click', () => {
      syncShellChrome();
      openSheet('shellSheet');
    });
  }
  document.querySelectorAll('#segShowBulletin .seg-btn').forEach(b => b.addEventListener('click', () => {
    pushLayoutUndo(); state.shell.showBulletin = b.dataset.val === '1'; saveState(); syncShellChrome(); renderBoard(false); playSfx('tap');
  }));
  document.querySelectorAll('#segBulletinMode .seg-btn').forEach(b => b.addEventListener('click', () => {
    state.shell.bulletinMode = b.dataset.val; saveState(); syncShellChrome(); playSfx('snap');
  }));
  const iBTagEl = document.getElementById('inpBulletinTag');
  if (iBTagEl) iBTagEl.addEventListener('input', (e) => { state.shell.bulletinTag = e.target.value; updateBulletinStrip(); scheduleSaveState(300); });
  const iBTxtEl = document.getElementById('inpBulletinText');
  if (iBTxtEl) iBTxtEl.addEventListener('input', (e) => { state.shell.bulletinText = e.target.value; updateBulletinStrip(); scheduleSaveState(300); });
  const iBDateEl = document.getElementById('inpBulletinDate');
  if (iBDateEl) iBDateEl.addEventListener('input', (e) => { state.shell.bulletinDate = e.target.value; updateBulletinStrip(); scheduleSaveState(300); });

  // Bind Global Shelf Style in TUNER
  document.querySelectorAll('#segShelfStyle1 .seg-btn, #segShelfStyle2 .seg-btn').forEach(b => b.addEventListener('click', () => {
    state.shelfStyle = b.dataset.val;
    saveState();
    syncVisualTheme();
    folioCacheRev++;
    renderBoard(false);
    playSfx('snap');
  }));

  // --- Concordance Quick Index (App launch + inline calc + quick Telegram append) ---
  const concOverlay = document.getElementById('concordanceOverlay');
  const concInput = document.getElementById('concordanceInput');
  const concResults = document.getElementById('concordanceResults');
  var concCurrentAction = null;

  function appendQuickTelegramNote(text) {
    let added = false;
    const walk = (n) => {
      if (!n || added) return;
      if (n.dir) { walk(n.a); walk(n.b); return; }
      if (n.type === 'memo') {
        if (!n.config) n.config = {};
        if (!Array.isArray(n.config.items)) n.config.items = [];
        n.config.items.unshift({ id: nextId(), text, done: false });
        added = true;
      }
    };
    Object.keys(state.layouts || {}).forEach(k => walk(state.layouts[k]));
    if (!added) {
      state.shell.bulletinText = text;
      state.shell.showBulletin = true;
    }
    saveState();
    folioCacheRev++;
    renderBoard(false);
    updateBulletinStrip();
    showToast(added ? `電報メモに追記しました：${text}` : `号外帯に設定しました：${text}`);
  }

  function renderConcordanceList(rawQuery) {
    if (!concResults) return;
    concResults.innerHTML = '';
    concCurrentAction = null;
    const q = (rawQuery || '').trim();

    if (q.startsWith('+') && q.slice(1).trim()) {
      const noteTxt = q.slice(1).trim();
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'conc-item is-top';
      btn.innerHTML = `<span class="conc-icon-ring">+</span><span class="conc-name">電報メモに追記：${escapeHtml(noteTxt)}</span><span class="conc-sub">TELEGRAM</span>`;
      const act = () => { closeConcordance(); appendQuickTelegramNote(noteTxt); playSfx('snap'); };
      btn.addEventListener('click', act);
      concCurrentAction = act;
      concResults.appendChild(btn);
      return;
    }

    const expr = q.startsWith('=') ? q.slice(1).trim() : q;
    if (expr && /^[0-9+\-*/().\s%]+$/.test(expr) && /[+\-*/%]/.test(expr)) {
      const ans = (typeof safeEvalMath === 'function') ? safeEvalMath(expr) : null;
      if (ans !== null) {
        const ansStr = String(Number(ans.toFixed(6)));
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'conc-item is-top';
        btn.innerHTML = `<span class="conc-icon-ring">=</span><span class="conc-name">${escapeHtml(expr)} = ${escapeHtml(ansStr)}</span><span class="conc-sub">COPY</span>`;
        const act = () => {
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ansStr).catch(() => {});
          closeConcordance();
          showToast(`計算結果 ${ansStr} をコピーしました`);
          playSfx('snap');
        };
        btn.addEventListener('click', act);
        concCurrentAction = act;
        concResults.appendChild(btn);
        if (q.startsWith('=')) return;
      }
    }

    const ql = q.toLowerCase();
    const visibleRecent = (state.showRecentApps !== false && Array.isArray(state.recentApps))
      ? state.recentApps.filter(a => !isAppHidden(a))
      : [];
    const list = ql
      ? APP_CATALOG.filter(a => !isAppHidden(a) && ((a.name || '').toLowerCase().includes(ql) || (a.pkg || '').toLowerCase().includes(ql) || (a.cat || '').toLowerCase().includes(ql))).slice(0, 10)
      : (visibleRecent.length ? visibleRecent : APP_CATALOG.filter(a => !isAppHidden(a)).slice(0, 8));

    if (!list.length) {
      concResults.innerHTML = `<div class="disp-empty">一致するアプリなし（EnterでWeb検索 / 先頭に + でメモ追記 / = で計算）</div>`;
      concCurrentAction = () => {
        closeConcordance();
        launchNativeOrUrl(`https://www.google.com/search?q=${encodeURIComponent(q)}`, `「${q}」検索`, '');
      };
      return;
    }

    list.forEach((app, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'conc-item' + (i === 0 ? ' is-top' : '');
      const iconUrl = app.pkg ? getNativeCopperplateIcon(app.pkg) : '';
      const ringHtml = iconUrl
        ? `<span class="conc-icon-ring"><img class="conc-icon" src="${iconUrl}" alt=""></span>`
        : `<span class="conc-icon-ring">${escapeHtml((app.glyph || app.name || 'A').slice(0, 1).toUpperCase())}</span>`;
      btn.innerHTML = `${ringHtml}<span class="conc-name">${escapeHtml(app.name || 'APP')}</span><span class="conc-sub">${escapeHtml(app.cat || 'LAUNCH')}</span>`;
      const act = () => {
        closeConcordance();
        playSfx('musica', i);
        recordRecentApp(app);
        launchNativeOrUrl(app.url || '', app.name || 'APP', app.pkg || '');
      };
      btn.addEventListener('click', act);
      if (i === 0 && !concCurrentAction) concCurrentAction = act;
      concResults.appendChild(btn);
    });
  }

  function openConcordance() {
    if (!concOverlay) return;
    concOverlay.classList.add('is-open');
    concOverlay.setAttribute('aria-hidden', 'false');
    if (concInput) {
      concInput.value = '';
      renderConcordanceList('');
      setTimeout(() => concInput.focus(), 40);
    }
    playSfx('tap');
  }
  function closeConcordance() {
    if (!concOverlay) return;
    concOverlay.classList.remove('is-open');
    concOverlay.setAttribute('aria-hidden', 'true');
    if (concInput) concInput.blur();
  }
  document.getElementById('btnConcordance')?.addEventListener('click', (e) => { e.stopPropagation(); openConcordance(); });
  document.getElementById('closeConcordance')?.addEventListener('click', closeConcordance);
  concOverlay?.addEventListener('click', (e) => { if (e.target === concOverlay) closeConcordance(); });
  (() => {
    if (!concOverlay) return;
    let cSwipe = null;
    concOverlay.addEventListener('touchstart', (e) => {
      if (!concOverlay.classList.contains('is-open') || e.touches.length !== 1) { cSwipe = null; return; }
      const t = e.touches[0];
      cSwipe = { x: t.clientX, y: t.clientY, dx: 0, dy: 0, t0: Date.now() };
    }, { passive: true });
    concOverlay.addEventListener('touchmove', (e) => {
      if (!cSwipe || e.touches.length !== 1) return;
      cSwipe.dx = e.touches[0].clientX - cSwipe.x;
      cSwipe.dy = e.touches[0].clientY - cSwipe.y;
    }, { passive: true });
    concOverlay.addEventListener('touchend', () => {
      if (!cSwipe) return;
      const s = cSwipe; cSwipe = null;
      const dt = Date.now() - s.t0;
      if (s.dy < -48 && Math.abs(s.dy) > Math.abs(s.dx) * 1.15 && dt < 480) closeConcordance();
    }, { passive: true });
    concOverlay.addEventListener('touchcancel', () => { cSwipe = null; }, { passive: true });
  })();
  concInput?.addEventListener('input', (e) => renderConcordanceList(e.target.value));
  concInput?.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') { closeConcordance(); return; }
    if (e.key === 'Enter' && concCurrentAction) { e.preventDefault(); concCurrentAction(); }
  });

  // =========================================================
  // v53: HIDDEN APPS + APP LONG-PRESS CONTEXT MENU
  // =========================================================
  function getAppHiddenKey(item) {
    if (!item) return '';
    return String(item.pkg || item.id || item.name || '').trim();
  }
  function isAppHidden(item) {
    if (!item) return false;
    if (typeof getActiveAppSeal === 'function' && getActiveAppSeal(item)) return true;
    if (!Array.isArray(state.hiddenApps) || !state.hiddenApps.length) return false;
    const keys = [item.pkg, item.id, item.name].filter(Boolean).map(x => String(x).trim());
    return keys.some(k => state.hiddenApps.includes(k));
  }
  function renderHiddenAppsRestoreList() {
    const hidden = Array.isArray(state.hiddenApps) ? state.hiddenApps : [];
    const btnOpen = document.getElementById('btnOpenHiddenApps');
    if (btnOpen) {
      btnOpen.textContent = `非表示アプリ管理 (${hidden.length})`;
      btnOpen.classList.toggle('is-active', hidden.length > 0);
    }
    if (typeof renderSealedAppsVaultList === 'function') renderSealedAppsVaultList();
    const listEl = document.getElementById('hiddenAppsList');
    const cntEl = document.getElementById('hiddenAppsCount');
    if (!listEl) return;
    if (cntEl) cntEl.textContent = `${hidden.length} APPS`;
    listEl.innerHTML = '';
    if (!hidden.length) {
      listEl.innerHTML = '<div style="font-size:12px;opacity:.7;padding:8px 2px">非表示にしているアプリはありません</div>';
      return;
    }
    hidden.forEach((key) => {
      const match = APP_CATALOG.find(a => a.pkg === key || a.id === key || a.name === key);
      const label = match ? match.name : key;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'hidden-app-chip';
      chip.textContent = `${label} を再表示`;
      chip.addEventListener('click', () => {
        state.hiddenApps = (state.hiddenApps || []).filter(k => k !== key);
        folioCacheRev++;
        saveState();
        renderBoard(false);
        renderClassifiedDirectory(document.getElementById('telegraphInput')?.value || '');
        renderHiddenAppsRestoreList();
        playSfx('snap');
        showToast(`「${label}」を再表示しました`);
      });
      listEl.appendChild(chip);
    });
  }

  var _appCtxTarget = null;
  function openAppContextMenu(node, rawIdx, item, itemPkg) {
    const sheet = document.getElementById('appCtxSheet');
    if (!sheet || !item) return;
    _appCtxTarget = { node: node || null, rawIdx: typeof rawIdx === 'number' ? rawIdx : -1, item, itemPkg: itemPkg || item.pkg || '' };
    const titleEl = document.getElementById('appCtxTitle');
    const subEl = document.getElementById('appCtxSub');
    const notifBox = document.getElementById('appCtxNotif');
    const notifTxt = document.getElementById('appCtxNotifText');
    if (titleEl) titleEl.textContent = item.name || 'APP';
    if (subEl) subEl.textContent = itemPkg || item.url || 'BUILT-IN ENTRY';

    // Show latest 1-line notification for this app if available
    const matchedNotif = itemPkg && Array.isArray(androidNotifications)
      ? androidNotifications.find(n => n && n.pkg === itemPkg && (n.title || n.text))
      : null;
    if (notifBox && notifTxt) {
      if (matchedNotif) {
        const line = [matchedNotif.title, matchedNotif.text].filter(Boolean).join(' — ');
        notifTxt.textContent = line;
        notifBox.classList.remove('is-hidden');
      } else {
        notifBox.classList.add('is-hidden');
      }
    }

    const fromShelf = Boolean(node && Array.isArray(node.config?.items) && rawIdx >= 0);
    const arr = fromShelf ? node.config.items : [];
    const btnAddShelf = document.getElementById('btnCtxAddToShelf');
    const btnPrev = document.getElementById('btnCtxMovePrev');
    const btnNext = document.getElementById('btnCtxMoveNext');
    const btnRem = document.getElementById('btnCtxRemove');
    const btnEdit = document.getElementById('btnCtxEdit');
    const btnInfo = document.getElementById('btnCtxAppInfo');
    const btnUninst = document.getElementById('btnCtxUninstall');
    if (btnAddShelf) btnAddShelf.style.display = fromShelf ? 'none' : '';
    if (btnPrev) { btnPrev.style.display = fromShelf ? '' : 'none'; btnPrev.disabled = !(fromShelf && rawIdx > 0); }
    if (btnNext) { btnNext.style.display = fromShelf ? '' : 'none'; btnNext.disabled = !(fromShelf && rawIdx < arr.length - 1); }
    if (btnRem) btnRem.style.display = fromShelf ? '' : 'none';
    if (btnEdit) btnEdit.style.display = (!fromShelf && item.id) ? '' : 'none';
    const resolvedPkg = _appCtxTarget.itemPkg;
    const hasNativePkg = Boolean(resolvedPkg && HAS_ANDROID_BRIDGE);
    if (btnInfo) btnInfo.disabled = !hasNativePkg;
    if (btnUninst) btnUninst.disabled = !hasNativePkg;

    openSheet('appCtxSheet');
  }

  (() => {
    document.getElementById('closeAppCtx')?.addEventListener('click', closeAllSheets);

    const moveCtxItem = (delta) => {
      if (!_appCtxTarget) return;
      const { node, rawIdx, item } = _appCtxTarget;
      const arr = node.config?.items;
      if (!Array.isArray(arr)) return;
      const targetIdx = rawIdx + delta;
      if (targetIdx < 0 || targetIdx >= arr.length) return;
      if (typeof pushLayoutUndo === 'function') pushLayoutUndo();
      const tmp = arr[rawIdx];
      arr[rawIdx] = arr[targetIdx];
      arr[targetIdx] = tmp;
      _appCtxTarget.rawIdx = targetIdx;
      folioCacheRev++;
      saveState();
      renderBoard(false);
      playSfx('snap');
      const btnPrev = document.getElementById('btnCtxMovePrev');
      const btnNext = document.getElementById('btnCtxMoveNext');
      if (btnPrev) btnPrev.disabled = !(targetIdx > 0);
      if (btnNext) btnNext.disabled = !(targetIdx < arr.length - 1);
      showToast(`「${item.name || 'APP'}」を${delta < 0 ? '前' : '後ろ'}へ移動しました`, true);
    };

    document.getElementById('btnCtxMovePrev')?.addEventListener('click', () => moveCtxItem(-1));
    document.getElementById('btnCtxMoveNext')?.addEventListener('click', () => moveCtxItem(1));

    document.getElementById('btnCtxRemove')?.addEventListener('click', () => {
      if (!_appCtxTarget) return;
      const { node, rawIdx, item } = _appCtxTarget;
      const arr = node.config?.items;
      if (!Array.isArray(arr) || rawIdx < 0 || rawIdx >= arr.length) return;
      if (typeof pushLayoutUndo === 'function') pushLayoutUndo();
      arr.splice(rawIdx, 1);
      closeAllSheets();
      folioCacheRev++;
      saveState();
      renderBoard(false);
      playSfx('snap');
      showToast(`「${item.name || 'APP'}」をこの棚から外しました`, true);
    });

    document.getElementById('btnCtxAddToShelf')?.addEventListener('click', () => {
      if (!_appCtxTarget) return;
      const { item, itemPkg } = _appCtxTarget;
      const findFirstShelf = (n) => {
        if (!n) return null;
        if (!n.dir) return n.type === 'shelf' ? n : null;
        return findFirstShelf(n.a) || findFirstShelf(n.b);
      };
      let shelfLeaf = null;
      const curKey = typeof currentBoardKey === 'function' ? currentBoardKey() : String(state.depth || 0);
      const curPrefix = curKey + '_';
      Object.keys(state.layouts || {}).forEach(k => {
        if (!shelfLeaf && k.startsWith(curPrefix)) shelfLeaf = findFirstShelf(state.layouts[k]);
      });
      if (!shelfLeaf) {
        Object.keys(state.layouts || {}).forEach(k => {
          if (!shelfLeaf) shelfLeaf = findFirstShelf(state.layouts[k]);
        });
      }
      if (!shelfLeaf) {
        showToast('追加先のシェルフ枠が見つかりません（組版からシェルフ枠を作成してください）');
        return;
      }
      if (!shelfLeaf.config) shelfLeaf.config = {};
      if (!Array.isArray(shelfLeaf.config.items)) shelfLeaf.config.items = [];
      const exists = shelfLeaf.config.items.some(x => (itemPkg && x.pkg === itemPkg) || (item.id && x.id === item.id) || (item.url && x.url === item.url));
      if (!exists) {
        if (typeof pushLayoutUndo === 'function') pushLayoutUndo();
        shelfLeaf.config.items.push({
          id: item.id || ('app_' + Date.now().toString(36)),
          glyph: item.glyph || (item.name || 'A').slice(0, 1),
          name: item.name || 'APP',
          cat: item.cat || '端末',
          url: item.url || (itemPkg ? `android-app://${itemPkg}` : ''),
          pkg: itemPkg || ''
        });
        folioCacheRev++;
        saveState();
        renderBoard(false);
        playSfx('snap');
        showToast(`「${item.name || 'APP'}」をシェルフに追加しました`);
      } else {
        showToast(`「${item.name || 'APP'}」はすでにシェルフにあります`);
      }
      closeAllSheets();
    });

    document.getElementById('btnCtxEdit')?.addEventListener('click', () => {
      if (!_appCtxTarget || !_appCtxTarget.item?.id) return;
      const appId = _appCtxTarget.item.id;
      closeAllSheets();
      if (typeof openIndexSheet === 'function') openIndexSheet('apps', true);
      if (typeof openAppEditor === 'function') openAppEditor(appId);
      document.getElementById('appEditorPanel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });

    document.getElementById('btnCtxHide')?.addEventListener('click', () => {
      if (!_appCtxTarget) return;
      const { item, itemPkg } = _appCtxTarget;
      const key = itemPkg || getAppHiddenKey(item);
      if (!key) return;
      if (typeof pushLayoutUndo === 'function') pushLayoutUndo();
      if (!Array.isArray(state.hiddenApps)) state.hiddenApps = [];
      if (!state.hiddenApps.includes(key)) state.hiddenApps.push(key);
      closeAllSheets();
      folioCacheRev++;
      saveState();
      renderBoard(false);
      renderClassifiedDirectory(document.getElementById('telegraphInput')?.value || '');
      renderHiddenAppsRestoreList();
      playSfx('snap');
      showToast(`「${item.name || 'APP'}」を非表示にしました（TUNERから復帰可）`, true);
    });

    document.getElementById('closeHiddenApps')?.addEventListener('click', closeAllSheets);

    document.getElementById('btnCtxAppInfo')?.addEventListener('click', () => {
      if (!_appCtxTarget || !_appCtxTarget.itemPkg) return;
      closeAllSheets();
      if (HAS_ANDROID_BRIDGE && typeof window.AndroidBridge.openAppInfo === 'function') {
        window.AndroidBridge.openAppInfo(_appCtxTarget.itemPkg);
      } else {
        showToast('Androidホームアプリ実行時のみ利用できます');
      }
    });

    document.getElementById('btnCtxUninstall')?.addEventListener('click', () => {
      if (!_appCtxTarget || !_appCtxTarget.itemPkg) return;
      const pkg = _appCtxTarget.itemPkg;
      closeAllSheets();
      if (HAS_ANDROID_BRIDGE && typeof window.AndroidBridge.requestUninstallApp === 'function') {
        window.AndroidBridge.requestUninstallApp(pkg);
      } else {
        showToast('Androidホームアプリ実行時のみ利用できます');
      }
    });
  })();

  // =========================================================
  // v53: BOOKMARK RIBBON (紙面のしおり・直行直帰)
  // =========================================================
  var _bookmarkReturnPoint = null;
  function makeFolioBookmarkKey(depth, stack) {
    const trail = Array.isArray(stack) ? stack.map(s => s.id).join('/') : '';
    return `${depth}|${trail}`;
  }
  function getCurrentFolioIdentity() {
    const stack = (state.boardStack || []).map(s => ({ id: s.id, title: s.title }));
    const depth = Number(state.depth) || 0;
    const label = stack.length
      ? String(stack[stack.length - 1].title || `子面${stack.length}`).slice(0, 12)
      : `第${depth}面`;
    return { key: makeFolioBookmarkKey(depth, stack), depth, stack, label };
  }
  function renderBookmarkRibbonBar() {
    const bar = document.getElementById('bookmarkRibbonBar');
    const pinBtn = document.getElementById('btnPinBookmark');
    const cur = getCurrentFolioIdentity();
    const bms = Array.isArray(state.bookmarks) ? state.bookmarks : [];
    const isPinned = bms.some(b => makeFolioBookmarkKey(b.depth, b.stack) === cur.key);
    if (pinBtn) {
      pinBtn.classList.toggle('is-pinned', isPinned);
      pinBtn.title = isPinned ? '現在の面のしおりを外す' : '現在の面をしおりに挟む（最大3本）';
    }
    if (!bar) return;
    if (!bms.length && !_bookmarkReturnPoint) {
      bar.classList.add('is-hidden');
      bar.innerHTML = '';
      return;
    }
    bar.classList.remove('is-hidden');
    bar.innerHTML = '';
    bms.forEach((bm, idx) => {
      const bmKey = makeFolioBookmarkKey(bm.depth, bm.stack);
      const active = bmKey === cur.key;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bookmark-ribbon' + (active ? ' is-active' : '');
      btn.innerHTML = `<span>⚑ ${escapeHtml(bm.label || `第${bm.depth}面`)}</span><span class="bookmark-ribbon-del" title="しおりを外す">✕</span>`;
      btn.querySelector('.bookmark-ribbon-del').addEventListener('click', (ev) => {
        ev.stopPropagation();
        state.bookmarks = bms.filter((_, i) => i !== idx);
        saveState();
        renderBookmarkRibbonBar();
        playSfx('tap');
        showToast(`「${bm.label}」のしおりを外しました`);
      });
      btn.addEventListener('click', () => {
        if (active) {
          if (_bookmarkReturnPoint && _bookmarkReturnPoint.key !== cur.key) {
            const ret = _bookmarkReturnPoint;
            _bookmarkReturnPoint = null;
            jumpToFolioPath(ret.depth, ret.stack);
            playSfx('tap');
          }
          return;
        }
        _bookmarkReturnPoint = cur;
        jumpToFolioPath(bm.depth, bm.stack);
        playSfx('snap');
      });
      bar.appendChild(btn);
    });
    if (_bookmarkReturnPoint && _bookmarkReturnPoint.key !== cur.key) {
      const retBtn = document.createElement('button');
      retBtn.type = 'button';
      retBtn.className = 'bookmark-return-btn';
      retBtn.textContent = `↩ ${_bookmarkReturnPoint.label}へ戻る`;
      retBtn.addEventListener('click', () => {
        const ret = _bookmarkReturnPoint;
        _bookmarkReturnPoint = null;
        jumpToFolioPath(ret.depth, ret.stack);
        playSfx('tap');
      });
      bar.appendChild(retBtn);
    }
  }
  function toggleCurrentBookmark() {
    const cur = getCurrentFolioIdentity();
    if (!Array.isArray(state.bookmarks)) state.bookmarks = [];
    const idx = state.bookmarks.findIndex(b => makeFolioBookmarkKey(b.depth, b.stack) === cur.key);
    if (idx >= 0) {
      state.bookmarks.splice(idx, 1);
      saveState();
      renderBookmarkRibbonBar();
      playSfx('tap');
      showToast(`「${cur.label}」のしおりを外しました`);
      return;
    }
    if (state.bookmarks.length >= 3) {
      showToast('しおりは最大3本までです（不要な栞の ✕ を押してください）');
      return;
    }
    state.bookmarks.push({ id: nextId(), label: cur.label, depth: cur.depth, stack: cur.stack });
    saveState();
    renderBookmarkRibbonBar();
    playSfx('snap');
    showToast(`「${cur.label}」にしおりを挟みました`);
  }
  document.getElementById('btnPinBookmark')?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleCurrentBookmark();
  });

  // =========================================================
  // v53: MORNING BRIEF (朝刊ブリーフィング・号外カード)
  // =========================================================
  function getLocalDateIso(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  function collectAllLeavesFromLayouts() {
    const out = [];
    const walk = (n) => {
      if (!n) return;
      if (n.dir) { if (n.a) walk(n.a); if (n.b) walk(n.b); return; }
      out.push(n);
    };
    Object.values(state.layouts || {}).forEach(walk);
    return out;
  }
  function buildMorningBriefHtml() {
    const leaves = collectAllLeavesFromLayouts();
    // 1. Weather
    const lw = state.liveWeather;
    const wLeaf = leaves.find(n => n.type === 'weather');
    const city = (lw && lw.city) || (wLeaf && wLeaf.config?.city) || 'TOYAMA';
    const temp = (lw && typeof lw.temp === 'number') ? `${Math.round(lw.temp)}°C` : ((wLeaf && wLeaf.config?.temp !== undefined) ? `${wLeaf.config.temp}°C` : '—');
    const cond = (lw && (lw.note || lw.cond)) ? (lw.note || lw.cond) : '気圧・気象観測';
    const press = (lw && (lw.hpa || lw.pressure)) ? `${lw.hpa || lw.pressure} hPa` : '';

    // 2. Upcoming events
    const evList = (androidUpcomingEvents && Array.isArray(androidUpcomingEvents.events) && androidUpcomingEvents.events.length)
      ? androidUpcomingEvents.events.slice(0, 3)
      : (androidNextEvent && androidNextEvent.title ? [androidNextEvent] : []);
    const evHtml = evList.length
      ? evList.map(ev => {
          const t = ev.allDay ? '終日' : (ev.startTimeStr || (ev.startMs ? new Date(ev.startMs).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) : ''));
          return `<div class="brief-row">▸ ${t ? `<strong>${escapeHtml(t)}</strong> ` : ''}${escapeHtml(ev.title || '予定')}</div>`;
        }).join('')
      : `<div class="brief-sub">本日の登録予定なし</div>`;

    // 3. Incomplete telegram memos
    const openMemos = [];
    leaves.filter(n => n.type === 'memo').forEach(n => {
      (n.config?.items || []).forEach(it => {
        if (it && !it.done && it.text) openMemos.push(it.text);
      });
    });
    const memoHtml = openMemos.length
      ? openMemos.slice(0, 3).map(t => `<div class="brief-row">□ ${escapeHtml(t)}</div>`).join('') + (openMemos.length > 3 ? `<div class="brief-sub">ほか ${openMemos.length - 3} 件</div>` : '')
      : `<div class="brief-sub">未完了の電報メモなし</div>`;

    // 4. Yesterday's tally habits
    const yKey = getLocalDateIso(-1);
    const tKey = getLocalDateIso(0);
    let yDone = 0, tDone = 0, totalHabits = 0;
    leaves.filter(n => n.type === 'tally').forEach(n => {
      (n.config?.habits || []).forEach(h => {
        totalHabits++;
        if (h.log && h.log[yKey]) yDone++;
        if (h.log && h.log[tKey]) tDone++;
      });
    });
    const tallyBig = totalHabits ? `${yDone} / ${totalHabits}` : '—';
    const tallySub = totalHabits ? `昨日の日課達成（本日 ${tDone}/${totalHabits}）` : '日課モジュール未配置';

    return `
      <div class="brief-grid">
        <div class="brief-sec">
          <div class="brief-sec-title">WEATHER · ${escapeHtml(city)}</div>
          <div class="brief-stat-big">${escapeHtml(temp)}</div>
          <div class="brief-sub">${escapeHtml(cond)}${press ? ' · ' + escapeHtml(press) : ''}</div>
        </div>
        <div class="brief-sec">
          <div class="brief-sec-title">YESTERDAY TALLY · 日課</div>
          <div class="brief-stat-big">${escapeHtml(tallyBig)}</div>
          <div class="brief-sub">${escapeHtml(tallySub)}</div>
        </div>
        <div class="brief-sec is-wide">
          <div class="brief-sec-title">SCHEDULE · 直近の予定</div>
          ${evHtml}
        </div>
        <div class="brief-sec is-wide">
          <div class="brief-sec-title">TELEGRAM · 未完了メモ（${openMemos.length}件）</div>
          ${memoHtml}
        </div>
      </div>`;
  }
  function openMorningBrief(markSeen = true) {
    const sheet = document.getElementById('morningBriefSheet');
    const body = document.getElementById('briefBody');
    const dateEl = document.getElementById('briefDateLine');
    if (!sheet || !body) return;
    const now = new Date();
    const wdays = ['日', '月', '火', '水', '木', '金', '土'];
    if (dateEl) dateEl.textContent = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日（${wdays[now.getDay()]}）`;
    body.innerHTML = buildMorningBriefHtml();
    if (markSeen) {
      state.lastBriefDate = getLocalDateIso(0);
      saveState();
    }
    openSheet('morningBriefSheet');
  }
  function syncMorningBriefToggleBtn() {
    const btn = document.getElementById('btnToggleMorningBrief');
    if (btn) btn.textContent = `毎朝の号外：${state.morningBriefEnabled !== false ? 'ON' : 'OFF'}`;
  }
  (() => {
    const sheet = document.getElementById('morningBriefSheet');
    const dismiss = () => {
      state.lastBriefDate = getLocalDateIso(0);
      saveState();
      closeAllSheets();
    };
    document.getElementById('btnDismissBrief')?.addEventListener('click', dismiss);
    document.getElementById('btnOpenMorningBrief')?.addEventListener('click', () => openMorningBrief(true));
    document.getElementById('btnToggleMorningBrief')?.addEventListener('click', () => {
      state.morningBriefEnabled = (state.morningBriefEnabled === false);
      saveState();
      syncMorningBriefToggleBtn();
      playSfx('tap');
      showToast(`毎朝の朝刊ブリーフィングを ${state.morningBriefEnabled ? 'ON' : 'OFF'} にしました`);
    });
    syncMorningBriefToggleBtn();
    renderBookmarkRibbonBar();
    // Auto-show once on the first open of each day (after initial sync settles)
    setTimeout(() => {
      const today = getLocalDateIso(0);
      if (state.morningBriefEnabled !== false && state.lastBriefDate !== today && !document.querySelector('.sheet-backdrop.is-open') && !state.isEditMode) {
        openMorningBrief(true);
      }
    }, 950);
  })();

  // =========================================================
  // v54: TIME-LOCK SEAL (24H HARD CAP + ESCAPE-HATCH LOCK + 60s/24-CHAR EMERGENCY UNSEAL)
  // =========================================================
  var MAX_SEAL_HOURS = 24;
  function pruneExpiredSeals() {
    if (!Array.isArray(state.sealedApps)) { state.sealedApps = []; return false; }
    const now = Date.now();
    const before = state.sealedApps.length;
    state.sealedApps = state.sealedApps.filter(x => x && x.key && typeof x.until === 'number' && x.until > now);
    return state.sealedApps.length !== before;
  }
  function formatSealRemaining(ms) {
    const totalMin = Math.max(1, Math.ceil(ms / 60000));
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return h > 0 ? `${h}時間${m}分` : `${m}分`;
  }
  function getActiveAppSeal(itemOrKey) {
    pruneExpiredSeals();
    if (!itemOrKey || !state.sealedApps.length) return null;
    if (typeof itemOrKey === 'string') {
      const k = itemOrKey.trim();
      if (!k) return null;
      return state.sealedApps.find(s => s.key === k || (s.pkg && s.pkg === k) || (s.name && s.name === k)) || null;
    }
    const keys = [itemOrKey.pkg, itemOrKey.id, itemOrKey.name].filter(Boolean).map(x => String(x).trim());
    return state.sealedApps.find(s => keys.includes(s.key) || (s.pkg && keys.includes(s.pkg)) || (s.name && keys.includes(s.name))) || null;
  }
  function renderSealedAppsVaultList() {
    const changed = pruneExpiredSeals();
    if (changed) saveState();
    const sec = document.getElementById('sealedAppsSection');
    const listEl = document.getElementById('sealedAppsList');
    const cntEl = document.getElementById('sealedAppsCount');
    if (!sec || !listEl) return;
    const seals = state.sealedApps || [];
    if (!seals.length) {
      sec.classList.add('is-hidden');
      listEl.innerHTML = '';
      return;
    }
    sec.classList.remove('is-hidden');
    if (cntEl) cntEl.textContent = `${seals.length} SEALED`;
    listEl.innerHTML = '';
    const now = Date.now();
    seals.forEach((seal) => {
      const row = document.createElement('div');
      row.className = 'sealed-row';
      row.innerHTML = `<div class="sealed-meta"><span class="sealed-name">${escapeHtml(seal.name || seal.key)}</span><span class="sealed-rem">封印中 · 残り ${escapeHtml(formatSealRemaining(seal.until - now))}</span></div><button class="ledger-mini-btn app-ctx-danger" type="button">緊急解封</button>`;
      row.querySelector('button').addEventListener('click', () => openEmergencyUnsealSheet(seal));
      listEl.appendChild(row);
    });
  }

  var _sealDraftTarget = null;
  var _sealSelectedHours = 3;
  function openSealSetupSheet(item, itemPkg) {
    const key = (itemPkg || getAppHiddenKey(item) || '').trim();
    if (!key) return;
    _sealDraftTarget = { key, pkg: itemPkg || '', name: item.name || key };
    const nameEl = document.getElementById('sealTargetName');
    if (nameEl) nameEl.textContent = _sealDraftTarget.name;
    _sealSelectedHours = 3;
    document.querySelectorAll('#segSealHours .seg-btn').forEach(b => {
      b.classList.toggle('is-active', Number(b.dataset.hours) === _sealSelectedHours);
    });
    const durVal = document.getElementById('sealDurVal');
    if (durVal) durVal.textContent = `${_sealSelectedHours}時間`;
    openSheet('sealSetupSheet');
  }

  var _unsealTarget = null;
  var _unsealTimerId = null;
  var _unsealExpectedKey = '';
  function stopUnsealCountdown() {
    if (_unsealTimerId) { clearInterval(_unsealTimerId); _unsealTimerId = null; }
  }
  function generateEmergencyKey24() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const segs = [];
    for (let g = 0; g < 5; g++) {
      let seg = '';
      for (let i = 0; i < 4; i++) seg += chars[Math.floor(Math.random() * chars.length)];
      segs.push(seg);
    }
    return segs.join('-'); // 24 chars (5*4 + 4 hyphens)
  }
  function openEmergencyUnsealSheet(seal) {
    if (!seal) return;
    stopUnsealCountdown();
    _unsealTarget = seal;
    _unsealExpectedKey = generateEmergencyKey24();
    const nameEl = document.getElementById('unsealTargetName');
    const waitBox = document.getElementById('unsealWaitBox');
    const timerVal = document.getElementById('unsealTimerVal');
    const keyStage = document.getElementById('unsealKeyStage');
    const keyDisp = document.getElementById('unsealKeyDisplay');
    const keyIn = document.getElementById('unsealKeyInput');
    const btnOk = document.getElementById('btnConfirmUnseal');
    if (nameEl) nameEl.textContent = seal.name || seal.key;
    if (waitBox) waitBox.style.display = '';
    if (keyStage) keyStage.classList.add('is-hidden');
    if (keyDisp) keyDisp.textContent = _unsealExpectedKey;
    if (keyIn) keyIn.value = '';
    if (btnOk) btnOk.disabled = true;

    let remain = 60;
    if (timerVal) timerVal.textContent = `${remain}s`;
    openSheet('unsealSheet');

    _unsealTimerId = setInterval(() => {
      remain--;
      if (timerVal) timerVal.textContent = `${Math.max(0, remain)}s`;
      if (remain <= 0) {
        stopUnsealCountdown();
        if (waitBox) waitBox.style.display = 'none';
        if (keyStage) keyStage.classList.remove('is-hidden');
        playSfx('snap');
      }
    }, 1000);
  }

  (() => {
    document.getElementById('btnCtxTimeLock')?.addEventListener('click', () => {
      if (!_appCtxTarget) return;
      const { item, itemPkg } = _appCtxTarget;
      openSealSetupSheet(item, itemPkg);
    });
    document.getElementById('closeSealSetup')?.addEventListener('click', closeAllSheets);
    document.querySelectorAll('#segSealHours .seg-btn').forEach(b => {
      b.addEventListener('click', () => {
        _sealSelectedHours = Math.max(1, Math.min(MAX_SEAL_HOURS, Number(b.dataset.hours) || 3));
        document.querySelectorAll('#segSealHours .seg-btn').forEach(x => x.classList.toggle('is-active', x === b));
        const durVal = document.getElementById('sealDurVal');
        if (durVal) durVal.textContent = `${_sealSelectedHours}時間`;
        playSfx('tap');
      });
    });
    document.getElementById('btnConfirmSeal')?.addEventListener('click', () => {
      if (!_sealDraftTarget) return;
      const hours = Math.max(1, Math.min(MAX_SEAL_HOURS, _sealSelectedHours));
      const now = Date.now();
      const until = now + hours * 3600 * 1000;
      pruneExpiredSeals();
      state.sealedApps = (state.sealedApps || []).filter(s => s.key !== _sealDraftTarget.key);
      state.sealedApps.push({
        key: _sealDraftTarget.key,
        pkg: _sealDraftTarget.pkg,
        name: _sealDraftTarget.name,
        sealedAt: now,
        until
      });
      closeAllSheets();
      folioCacheRev++;
      saveState();
      renderBoard(false);
      renderSealedAppsVaultList();
      playSfx('snap');
      showToast(`「${_sealDraftTarget.name}」を ${hours}時間 封印しました`);
    });

    document.getElementById('closeUnseal')?.addEventListener('click', closeAllSheets);
    const keyIn = document.getElementById('unsealKeyInput');
    const btnOk = document.getElementById('btnConfirmUnseal');
    if (keyIn) {
      keyIn.addEventListener('paste', (e) => {
        e.preventDefault();
        showToast('緊急解封の特殊鍵は手入力が必要です');
      });
      keyIn.addEventListener('input', () => {
        const val = keyIn.value.trim().toUpperCase();
        if (btnOk) btnOk.disabled = (val !== _unsealExpectedKey);
      });
    }
    btnOk?.addEventListener('click', () => {
      if (!_unsealTarget || !keyIn) return;
      if (keyIn.value.trim().toUpperCase() !== _unsealExpectedKey) return;
      const name = _unsealTarget.name || _unsealTarget.key;
      state.sealedApps = (state.sealedApps || []).filter(s => s.key !== _unsealTarget.key);
      _unsealTarget = null;
      closeAllSheets();
      folioCacheRev++;
      saveState();
      renderBoard(false);
      renderClassifiedDirectory(document.getElementById('telegraphInput')?.value || '');
      playSfx('snap');
      showToast(`「${name}」の封印を緊急解除しました`);
    });
  })();

  // =========================================================
  // v54: ANDROID ACTION_SEND SHARE INTAKE & SCRAPBOOK (切り抜き帳)
  // =========================================================
  function updateScrapbookButtonLabel() {
    const btn = document.getElementById('btnOpenScrapbook');
    const cnt = Array.isArray(state.scrapbook) ? state.scrapbook.length : 0;
    if (btn) btn.textContent = `切り抜き帳を開く（SCRAPBOOK · ${cnt}件）`;
  }
  function appendQuickEpigraphEntry(text, src = 'CLIPPING') {
    const line = src ? `${text.replace(/\r?\n/g, ' ').trim()} | ${src.replace(/\r?\n/g, ' ').trim()}` : text.replace(/\r?\n/g, ' ').trim();
    let added = false;
    const walk = (n) => {
      if (!n || added) return;
      if (n.dir) { walk(n.a); walk(n.b); return; }
      if (n.type === 'epigraph') {
        if (!n.config) n.config = {};
        const cur = String(n.config.entries || '').trim();
        n.config.entries = cur ? `${line}\n${cur}` : line;
        n.config.offset = 0;
        added = true;
      }
    };
    Object.keys(state.layouts || {}).forEach(k => walk(state.layouts[k]));
    if (!added) {
      showToast('紙面に「寸言・抜粋」枠がないため、切り抜き帳へ保存しました');
      return false;
    }
    folioCacheRev++;
    saveState();
    renderBoard(false);
    showToast('寸言・抜粋欄に1件追加しました');
    return true;
  }
  function addScrapbookItem(title, text, url) {
    if (!Array.isArray(state.scrapbook)) state.scrapbook = [];
    state.scrapbook.unshift({
      id: nextId(),
      title: String(title || '').trim(),
      text: String(text || '').trim(),
      url: String(url || '').trim(),
      createdAt: Date.now()
    });
    state.scrapbook = state.scrapbook.slice(0, 80);
    saveState();
    updateScrapbookButtonLabel();
  }
  function openShareIntakeSheet(payload = null) {
    const p = payload && typeof payload === 'object' ? payload : {};
    const tEl = document.getElementById('shareInTitle');
    const xEl = document.getElementById('shareInText');
    const uEl = document.getElementById('shareInUrl');
    if (tEl) tEl.value = p.title || '';
    if (xEl) xEl.value = p.text || '';
    if (uEl) uEl.value = p.url || '';
    openSheet('shareIntakeSheet');
  }
  function renderScrapbookList() {
    const listEl = document.getElementById('scrapbookList');
    if (!listEl) return;
    const items = Array.isArray(state.scrapbook) ? state.scrapbook : [];
    updateScrapbookButtonLabel();
    if (!items.length) {
      listEl.innerHTML = `<div class="disp-empty">まだ切り抜きはありません。他アプリの「共有 → THE MERIDIAN GAZETTE」または右上の手動追加から格納できます。</div>`;
      return;
    }
    listEl.innerHTML = '';
    items.forEach((it, idx) => {
      const card = document.createElement('div');
      card.className = 'scrap-card';
      const dt = it.createdAt ? new Date(it.createdAt).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
      card.innerHTML = `
        <div class="scrap-head">
          <span class="scrap-title">${escapeHtml(it.title || '無題の切り抜き')}</span>
          <span class="scrap-date">${escapeHtml(dt)}</span>
        </div>
        ${it.text ? `<div class="scrap-text">${escapeHtml(it.text)}</div>` : ''}
        ${it.url ? `<div class="scrap-url">${escapeHtml(it.url)}</div>` : ''}
        <div class="scrap-actions">
          ${it.url ? `<button class="ledger-mini-btn" data-act="open" type="button">開く ↗</button>` : ''}
          <button class="ledger-mini-btn" data-act="memo" type="button">電報メモへ</button>
          <button class="ledger-mini-btn" data-act="copy" type="button">コピー</button>
          <button class="ledger-mini-btn app-ctx-danger" data-act="del" type="button">削除</button>
        </div>`;
      card.querySelector('[data-act="open"]')?.addEventListener('click', () => {
        closeAllSheets();
        launchNativeOrUrl(it.url, it.title || it.url, '');
      });
      card.querySelector('[data-act="memo"]')?.addEventListener('click', () => {
        const line = [it.title, it.text, it.url].filter(Boolean).join(' — ').slice(0, 140);
        appendQuickTelegramNote(line);
        playSfx('snap');
      });
      card.querySelector('[data-act="copy"]')?.addEventListener('click', () => {
        const body = [it.title, it.text, it.url].filter(Boolean).join('\n');
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(body).catch(() => {});
        playSfx('tap');
        showToast('切り抜きをコピーしました');
      });
      card.querySelector('[data-act="del"]')?.addEventListener('click', () => {
        state.scrapbook.splice(idx, 1);
        saveState();
        renderScrapbookList();
        playSfx('tap');
      });
      listEl.appendChild(card);
    });
  }

  window.meridianOnSharedText = (jsonStr) => {
    try {
      const data = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
      if (data && (data.text || data.url || data.title)) {
        openShareIntakeSheet(data);
        playSfx('snap');
      }
    } catch (_) {}
  };

  (() => {
    document.getElementById('closeShareIntake')?.addEventListener('click', closeAllSheets);
    const readShareInputs = () => ({
      title: (document.getElementById('shareInTitle')?.value || '').trim(),
      text: (document.getElementById('shareInText')?.value || '').trim(),
      url: (document.getElementById('shareInUrl')?.value || '').trim()
    });
    document.getElementById('btnShareToScrapbook')?.addEventListener('click', () => {
      const d = readShareInputs();
      if (!d.text && !d.url && !d.title) { showToast('内容が空です'); return; }
      addScrapbookItem(d.title, d.text, d.url);
      closeAllSheets();
      playSfx('snap');
      showToast('切り抜き帳に保存しました');
    });
    document.getElementById('btnShareToTelegram')?.addEventListener('click', () => {
      const d = readShareInputs();
      const line = [d.title, d.text, d.url].filter(Boolean).join(' — ').slice(0, 140);
      if (!line) { showToast('内容が空です'); return; }
      appendQuickTelegramNote(line);
      closeAllSheets();
      playSfx('snap');
    });
    document.getElementById('btnShareToAgent')?.addEventListener('click', () => {
    const t = (document.getElementById('shareInTitle')?.value || '').trim();
    const x = (document.getElementById('shareInText')?.value || '').trim();
    const u = (document.getElementById('shareInUrl')?.value || '').trim();
    const payload = [x, u].filter(Boolean).join('\n') || t;
    if (!payload) { showToast('取り込む内容が空です'); return; }
    if (typeof ingestAgentText === 'function') {
      const r = ingestAgentText(payload, t);
      if (r.ok) {
        closeAllSheets();
        playSfx('snap');
        showToast(r.count ? `AI日課に${r.count}件取り込みました` : 'AI日課の速報を更新しました');
      } else {
        showToast(r.reason === 'html' ? 'HTMLページのため取り込めませんでした' : 'AI日課への取り込みに失敗しました');
      }
    }
  });
  document.getElementById('btnShareToEpigraph')?.addEventListener('click', () => {
      const d = readShareInputs();
      const body = d.text || d.title || d.url;
      if (!body) { showToast('内容が空です'); return; }
      const ok = appendQuickEpigraphEntry(body, d.title || (d.url ? 'WEB' : 'CLIPPING'));
      if (!ok) addScrapbookItem(d.title, d.text, d.url);
      closeAllSheets();
      playSfx('snap');
    });

    document.getElementById('closeScrapbook')?.addEventListener('click', closeAllSheets);
    document.getElementById('btnOpenScrapbook')?.addEventListener('click', () => {
      renderScrapbookList();
      openSheet('scrapbookSheet');
    });
    document.getElementById('btnAddManualScrap')?.addEventListener('click', () => {
      openShareIntakeSheet({ title: '', text: '', url: '' });
    });


    // Consume any cold-start Android ACTION_SEND share payload
    setTimeout(() => {
      if (HAS_ANDROID_BRIDGE && typeof window.AndroidBridge.consumePendingShareJson === 'function') {
        try {
          const pending = window.AndroidBridge.consumePendingShareJson();
          if (pending && pending.trim()) window.meridianOnSharedText(pending);
        } catch (_) {}
      }
    }, 450);
  })();

  // Boot the complete Meridian Gazette application after all modules are loaded
  bootMeridianApp();

  // v68: Quietly rescue & migrate legacy idb:// or data: photos into Android permanent filesDir/meridian_photos/
  setTimeout(() => {
    if (typeof PhotoVault !== 'undefined' && typeof PhotoVault.migrateLegacyPhotosToAndroid === 'function') {
      PhotoVault.migrateLegacyPhotosToAndroid(state, (migratedCount) => {
        if (migratedCount > 0) {
          saveState();
          if (typeof folioCacheRev !== 'undefined') folioCacheRev++;
          if (typeof renderBoard === 'function') renderBoard(false);
        }
      }).catch(() => {});
    }
  }, 1200);
