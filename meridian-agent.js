'use strict';
// =========================================================
// THE MERIDIAN GAZETTE — v64 AI Agent Wire Module
// AGENT WIRE · エージェント日課・進捗モニター
// Supports: JSON / GitHub Gist async sync + cache, Android Share Intent
// Markdown/JSON ingest, manual checklist, full-screen viewer, BULLETIN alert
// =========================================================

function createDefaultAgentWire() {
  return {
    agentName: 'MUSE',
    feedUrl: '',
    refreshMin: 15,
    lastSync: 0,
    status: 'STANDBY',
    headline: '日課の待機中 — JSON同期・共有取込・手動追記に対応',
    progressPct: 0,
    tasks: [
      { id: 'ag_1', title: '朝刊ブリーフィング確認', done: false, time: '08:00', note: '', alert: false },
      { id: 'ag_2', title: '定例リサーチ・要約の回収', done: false, time: '12:00', note: '', alert: false },
      { id: 'ag_3', title: '夜の進捗ログ整理', done: false, time: '21:00', note: '', alert: false }
    ],
    logs: []
  };
}

function ensureAgentWireState() {
  if (!state.agentWire || typeof state.agentWire !== 'object') {
    state.agentWire = createDefaultAgentWire();
  }
  const aw = state.agentWire;
  if (typeof aw.agentName !== 'string' || !aw.agentName.trim()) aw.agentName = 'MUSE';
  if (typeof aw.feedUrl !== 'string') aw.feedUrl = '';
  if (typeof aw.refreshMin !== 'number' || aw.refreshMin < 1) aw.refreshMin = 15;
  if (typeof aw.lastSync !== 'number') aw.lastSync = 0;
  if (!['ACTIVE', 'STANDBY', 'ALERT', 'OFFLINE'].includes(aw.status)) aw.status = 'STANDBY';
  if (typeof aw.headline !== 'string') aw.headline = '';
  if (!Array.isArray(aw.tasks)) aw.tasks = [];
  if (!Array.isArray(aw.logs)) aw.logs = [];
  aw.tasks = aw.tasks.filter(t => t && typeof t === 'object' && String(t.title || '').trim()).map((t, i) => ({
    id: String(t.id || ('ag_' + (i + 1) + '_' + Date.now())),
    title: String(t.title || '').trim().slice(0, 120),
    done: Boolean(t.done),
    time: String(t.time || '').trim().slice(0, 16),
    note: String(t.note || '').trim().slice(0, 160),
    alert: Boolean(t.alert)
  }));
  aw.progressPct = computeAgentProgress(aw);
  return aw;
}

function computeAgentProgress(aw) {
  const tasks = Array.isArray(aw?.tasks) ? aw.tasks : [];
  if (!tasks.length) {
    const p = Number(aw?.progressPct);
    return Number.isFinite(p) ? Math.max(0, Math.min(100, Math.round(p))) : 0;
  }
  const doneCnt = tasks.filter(t => t.done).length;
  return Math.round((doneCnt / tasks.length) * 100);
}

function formatAgentRelativeTime(ts) {
  if (!ts || typeof ts !== 'number') return '未同期';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'たった今';
  const m = Math.floor(diffSec / 60);
  if (m < 60) return `${m}分前`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}時間前`;
  return `${Math.floor(h / 24)}日前`;
}

function appendAgentLog(text, level = 'info') {
  const aw = ensureAgentWireState();
  const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  if (!clean) return;
  aw.logs.unshift({ ts: Date.now(), text: clean, level: level === 'alert' ? 'alert' : 'info' });
  if (aw.logs.length > 16) aw.logs = aw.logs.slice(0, 16);
}

function normalizeAgentStatus(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (['ALERT', 'WARN', 'WARNING', 'ERROR', 'URGENT', 'CRITICAL'].includes(s)) return 'ALERT';
  if (['ACTIVE', 'RUNNING', 'WORKING', 'OK', 'ONLINE', 'LIVE'].includes(s)) return 'ACTIVE';
  if (['OFFLINE', 'PAUSED', 'STOPPED'].includes(s)) return 'OFFLINE';
  return 'STANDBY';
}

function parseAgentJsonObject(obj) {
  if (!obj || typeof obj !== 'object') return null;
  const aw = ensureAgentWireState();
  const name = obj.agent || obj.agentName || obj.name || obj.sender;
  if (typeof name === 'string' && name.trim()) aw.agentName = name.trim().slice(0, 28);
  if (obj.status) aw.status = normalizeAgentStatus(obj.status);
  const hl = obj.headline || obj.summary || obj.message || obj.note;
  if (typeof hl === 'string' && hl.trim()) aw.headline = hl.trim().slice(0, 180);

  const rawTasks = obj.tasks || obj.routines || obj.items || obj.checklist;
  if (Array.isArray(rawTasks)) {
    aw.tasks = rawTasks.map((it, idx) => {
      if (typeof it === 'string') {
        return { id: 'ag_' + idx + '_' + Date.now(), title: it.trim(), done: false, time: '', note: '', alert: false };
      }
      if (!it || typeof it !== 'object') return null;
      const title = String(it.title || it.text || it.name || it.label || '').trim();
      if (!title) return null;
      const st = String(it.status || '').toLowerCase();
      const done = Boolean(it.done ?? it.completed ?? it.checked ?? (st === 'done' || st === 'completed' || st === 'ok'));
      const alert = Boolean(it.alert ?? (st === 'alert' || st === 'blocked' || st === 'error' || st === 'urgent'));
      return {
        id: String(it.id || ('ag_' + idx + '_' + Date.now())),
        title: title.slice(0, 120),
        done,
        time: String(it.time || it.at || it.due || '').trim().slice(0, 16),
        note: String(it.note || it.detail || '').trim().slice(0, 160),
        alert
      };
    }).filter(Boolean);
  }
  if (typeof obj.progress === 'number' || typeof obj.progressPct === 'number') {
    const p = Number(obj.progress ?? obj.progressPct);
    if (!aw.tasks.length && Number.isFinite(p)) aw.progressPct = Math.max(0, Math.min(100, Math.round(p)));
  }
  if (Array.isArray(obj.logs)) {
    obj.logs.slice(0, 6).reverse().forEach(lg => {
      if (typeof lg === 'string') appendAgentLog(lg, 'info');
      else if (lg && typeof lg === 'object' && lg.text) appendAgentLog(lg.text, lg.level || 'info');
    });
  }
  aw.progressPct = computeAgentProgress(aw);
  aw.lastSync = Date.now();
  return aw;
}

function ingestAgentText(rawText, sourceTitle = '') {
  const txt = String(rawText || '').trim();
  if (!txt) return { ok: false, reason: 'empty' };
  const aw = ensureAgentWireState();

  // 1. Try JSON object extraction (supports fenced ```json ... ``` blocks too)
  const jsonCandidate = txt.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  if (jsonCandidate.startsWith('{') && jsonCandidate.endsWith('}')) {
    try {
      const parsed = JSON.parse(jsonCandidate);
      parseAgentJsonObject(parsed);
      appendAgentLog(`JSON取込: ${aw.headline || (aw.tasks.length + '件の日課')}`, aw.status === 'ALERT' ? 'alert' : 'info');
      saveState();
      refreshAgentSurface();
      return { ok: true, mode: 'json', count: aw.tasks.length };
    } catch (_) {}
  }

  // 2. Parse Markdown / plain-text checklist lines
  const lines = txt.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const parsedTasks = [];
  let headlineCandidate = sourceTitle ? String(sourceTitle).trim() : '';
  let hasAlert = false;

  lines.forEach((line, idx) => {
    const chk = /^(?:[-*•・]\s*)?\[([ xX✓✔■!])\]\s*(.+)$/.exec(line);
    if (chk) {
      const mark = chk[1];
      const title = chk[2].trim();
      const done = mark === 'x' || mark === 'X' || mark === '✓' || mark === '✔' || mark === '■';
      const alert = mark === '!' || /(!|要確認|ALERT|警告|エラー)/i.test(title);
      if (alert && !done) hasAlert = true;
      parsedTasks.push({ id: 'ag_in_' + idx + '_' + Date.now(), title: title.slice(0, 120), done, time: '', note: '', alert });
      return;
    }
    const bul = /^(?:[-*•・]|\d+[.)])\s+(.+)$/.exec(line);
    if (bul) {
      const title = bul[1].trim();
      const alert = /(要確認|ALERT|警告|エラー)/i.test(title);
      if (alert) hasAlert = true;
      parsedTasks.push({ id: 'ag_in_' + idx + '_' + Date.now(), title: title.slice(0, 120), done: false, time: '', note: '', alert });
      return;
    }
    if (!headlineCandidate) headlineCandidate = line.slice(0, 160);
  });

  if (parsedTasks.length > 0) {
    aw.tasks = parsedTasks;
    if (headlineCandidate) aw.headline = headlineCandidate;
    aw.status = hasAlert ? 'ALERT' : 'ACTIVE';
    aw.progressPct = computeAgentProgress(aw);
    aw.lastSync = Date.now();
    appendAgentLog(`テキスト取込: ${parsedTasks.length}件の日課を更新`, hasAlert ? 'alert' : 'info');
  } else {
    aw.headline = (headlineCandidate || txt).slice(0, 160);
    const alert = /(要確認|ALERT|警告|エラー|失敗)/i.test(txt);
    aw.status = alert ? 'ALERT' : 'ACTIVE';
    aw.lastSync = Date.now();
    appendAgentLog(aw.headline, alert ? 'alert' : 'info');
  }

  saveState();
  refreshAgentSurface();
  return { ok: true, mode: parsedTasks.length ? 'checklist' : 'headline', count: parsedTasks.length };
}

function toggleAgentTask(taskId) {
  const aw = ensureAgentWireState();
  const t = aw.tasks.find(x => x.id === taskId);
  if (!t) return;
  t.done = !t.done;
  aw.progressPct = computeAgentProgress(aw);
  if (aw.status === 'ALERT' && !aw.tasks.some(x => x.alert && !x.done)) {
    aw.status = 'ACTIVE';
  }
  saveState();
  refreshAgentSurface();
}

function addAgentTask(title, time = '') {
  const clean = String(title || '').trim();
  if (!clean) return false;
  const aw = ensureAgentWireState();
  aw.tasks.push({
    id: 'ag_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
    title: clean.slice(0, 120),
    done: false,
    time: String(time || '').trim().slice(0, 16),
    note: '',
    alert: false
  });
  aw.progressPct = computeAgentProgress(aw);
  saveState();
  refreshAgentSurface();
  return true;
}

function deleteAgentTask(taskId) {
  const aw = ensureAgentWireState();
  aw.tasks = aw.tasks.filter(x => x.id !== taskId);
  aw.progressPct = computeAgentProgress(aw);
  saveState();
  refreshAgentSurface();
}

function refreshAgentSurface() {
  try {
    if (typeof renderBoard === 'function') renderBoard(false, { currentOnly: true });
    if (typeof updateBulletinStrip === 'function') updateBulletinStrip();
  } catch (_) {}
}

let _agentSyncInFlight = false;
async function syncAgentWireFeed(manual = false) {
  const aw = ensureAgentWireState();
  const url = (aw.feedUrl || '').trim();
  if (!url) {
    if (manual && typeof showToast === 'function') showToast('同期URL（JSON / Gist）を枠設定またはビューアーで入力してください');
    return false;
  }
  if (_agentSyncInFlight) return false;
  _agentSyncInFlight = true;
  try {
    let raw = '';
    if (typeof HAS_ANDROID_BRIDGE !== 'undefined' && HAS_ANDROID_BRIDGE && window.AndroidBridge && typeof window.AndroidBridge.fetchUrl === 'function') {
      raw = await new Promise((resolve) => {
        setTimeout(() => {
          try { resolve(window.AndroidBridge.fetchUrl(url) || ''); } catch (_) { resolve(''); }
        }, 0);
      });
    } else {
      const res = await fetch(url, { cache: 'no-store' });
      if (res && res.ok) raw = await res.text();
    }
    if (!raw || !raw.trim()) {
      if (manual && typeof showToast === 'function') showToast('エージェント日課の取得に失敗しました');
      return false;
    }
    const r = ingestAgentText(raw);
    if (r.ok) {
      if (manual && typeof showToast === 'function') showToast(`${aw.agentName} の日課を同期しました（${aw.progressPct}%）`);
      return true;
    }
    return false;
  } catch (_) {
    if (manual && typeof showToast === 'function') showToast('通信エラーのためキャッシュを表示中です');
    return false;
  } finally {
    _agentSyncInFlight = false;
  }
}

function getAgentBulletinAlert() {
  const aw = ensureAgentWireState();
  const alertTask = aw.tasks.find(t => t.alert && !t.done);
  if (aw.status === 'ALERT' || alertTask) {
    const msg = alertTask ? alertTask.title : (aw.headline || '要確認のアラートがあります');
    return {
      tag: `${(aw.agentName || 'AGENT').slice(0, 8).toUpperCase()} !`,
      text: msg,
      isAlert: true
    };
  }
  const undone = aw.tasks.find(t => !t.done);
  const doneCnt = aw.tasks.filter(t => t.done).length;
  return {
    tag: (aw.agentName || 'AGENT').slice(0, 10).toUpperCase(),
    text: undone ? `[${doneCnt}/${aw.tasks.length}] ${undone.title}` : (aw.headline || `全日課完了 (${aw.progressPct}%)`),
    isAlert: false
  };
}

function renderAgentPlate(leafEl, node, isMicro) {
  const aw = ensureAgentWireState();
  const cfg = node.config || {};
  const agentTitle = (cfg.agentName || aw.agentName || 'MUSE').trim();
  const doneCnt = aw.tasks.filter(t => t.done).length;
  const totalCnt = aw.tasks.length;
  const pct = computeAgentProgress(aw);

  if (!isMicro) {
    const head = document.createElement('div');
    head.className = 'mod-head';
    head.innerHTML = `<span class="mod-kicker is-banner">AGENT WIRE · ${escapeHtml(agentTitle)}</span><span class="mod-folio-tag">${totalCnt ? `${doneCnt}/${totalCnt} · ${pct}%` : `${pct}%`}</span>`;
    leafEl.appendChild(head);
  }

  const wrap = document.createElement('div');
  wrap.className = 'agent-wrap';

  // Status + Sync bar
  const topRow = document.createElement('div');
  topRow.className = 'agent-top-row';
  const statusPill = document.createElement('span');
  statusPill.className = 'agent-status-pill' + (aw.status === 'ALERT' ? ' is-alert' : (aw.status === 'ACTIVE' ? ' is-active' : ''));
  statusPill.textContent = aw.status;
  topRow.appendChild(statusPill);

  const syncInfo = document.createElement('span');
  syncInfo.className = 'agent-sync-time';
  syncInfo.textContent = formatAgentRelativeTime(aw.lastSync);
  topRow.appendChild(syncInfo);

  if (aw.feedUrl) {
    const syncBtn = document.createElement('button');
    syncBtn.type = 'button';
    syncBtn.className = 'agent-mini-btn';
    syncBtn.textContent = '↻';
    syncBtn.title = '今すぐ同期';
    syncBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (state.editing) return;
      playSfx('snap');
      syncAgentWireFeed(true);
    });
    topRow.appendChild(syncBtn);
  }
  wrap.appendChild(topRow);

  // 1-bit ink progress bar
  const meterTrack = document.createElement('div');
  meterTrack.className = 'agent-meter-track';
  const meterFill = document.createElement('div');
  meterFill.className = 'agent-meter-fill';
  meterFill.style.width = `${pct}%`;
  meterTrack.appendChild(meterFill);
  wrap.appendChild(meterTrack);

  // Headline
  if (aw.headline && !isMicro) {
    const hl = document.createElement('div');
    hl.className = 'agent-headline';
    hl.textContent = aw.headline;
    wrap.appendChild(hl);
  }

  // Interactive routine checklist
  const list = document.createElement('div');
  list.className = 'agent-task-list';
  const maxShow = isMicro ? 2 : 5;
  if (!aw.tasks.length) {
    const empty = document.createElement('div');
    empty.className = 'agent-empty';
    empty.textContent = 'タップして日課を追加・共有取込';
    list.appendChild(empty);
  } else {
    aw.tasks.slice(0, maxShow).forEach(t => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'agent-task-row' + (t.done ? ' is-done' : '') + (t.alert && !t.done ? ' is-alert' : '');
      row.innerHTML = `<span class="agent-check-box">${t.done ? '■' : ' '}</span><span class="agent-task-title">${escapeHtml(t.title)}</span>${t.time ? `<span class="agent-task-time">${escapeHtml(t.time)}</span>` : ''}`;
      row.addEventListener('click', (e) => {
        e.stopPropagation();
        if (state.editing) return;
        playSfx('tap');
        toggleAgentTask(t.id);
      });
      list.appendChild(row);
    });
    if (aw.tasks.length > maxShow) {
      const more = document.createElement('div');
      more.className = 'agent-more-hint';
      more.textContent = `他 ${aw.tasks.length - maxShow} 件 — タップで全画面表示`;
      list.appendChild(more);
    }
  }
  wrap.appendChild(list);

  // Tap background to open full-screen viewer
  wrap.addEventListener('click', () => {
    if (state.editing) return;
    if (typeof openViewer === 'function') openViewer(node, wrap);
  });

  leafEl.appendChild(wrap);
}

function renderAgentViewerBody(box, node) {
  const render = () => {
    const aw = ensureAgentWireState();
    const pct = computeAgentProgress(aw);
    const doneCnt = aw.tasks.filter(t => t.done).length;
    box.innerHTML = `
      <div class="agent-viewer">
        <div class="agent-viewer-head">
          <span class="agent-status-pill ${aw.status === 'ALERT' ? 'is-alert' : (aw.status === 'ACTIVE' ? 'is-active' : '')}">${escapeHtml(aw.status)}</span>
          <span style="font-weight:700;letter-spacing:.06em">${escapeHtml(aw.agentName)}</span>
          <span style="margin-left:auto;font-family:var(--font-mono);font-size:11px">${doneCnt}/${aw.tasks.length} (${pct}%) · ${escapeHtml(formatAgentRelativeTime(aw.lastSync))}</span>
        </div>
        <div class="agent-meter-track" style="height:8px;margin:8px 0"><div class="agent-meter-fill" style="width:${pct}%"></div></div>
        ${aw.headline ? `<div class="agent-headline" style="-webkit-line-clamp:3;margin-bottom:10px">${escapeHtml(aw.headline)}</div>` : ''}

        <div class="ctrl-label" style="margin-bottom:4px">日課・タスク一覧（タップで完了切替）</div>
        <div id="agViewerList" class="agent-task-list" style="margin-bottom:10px"></div>

        <div style="display:flex;gap:6px;margin-bottom:14px">
          <input class="field-input" id="agNewTaskInput" type="text" placeholder="新しい日課を追加..." style="flex:1">
          <button class="action-btn primary" id="agNewTaskBtn" type="button" style="white-space:nowrap">追加</button>
        </div>

        <div class="ctrl-label" style="margin-bottom:4px">JSON / Markdown チェックリスト取込</div>
        <textarea class="field-input" id="agIngestBox" rows="3" placeholder="- [x] 完了タスク&#10;- [ ] 未完了タスク&#10;または JSON ペイロード" style="resize:vertical;margin-bottom:6px"></textarea>
        <div style="display:flex;gap:6px;margin-bottom:14px">
          <button class="action-btn" id="agPasteBtn" type="button" style="flex:1">クリップボード貼付</button>
          <button class="action-btn primary" id="agIngestBtn" type="button" style="flex:1">日課に反映</button>
        </div>

        <div class="ctrl-label" style="margin-bottom:4px">外部フィード同期 URL（JSON / GitHub Gist Raw）</div>
        <div style="display:flex;gap:6px;margin-bottom:12px">
          <input class="field-input" id="agFeedUrlInput" type="url" value="${escapeAttr(aw.feedUrl)}" placeholder="https://gist.githubusercontent.com/..." style="flex:1">
          <button class="action-btn" id="agSyncNowBtn" type="button" style="white-space:nowrap">今すぐ同期</button>
        </div>

        ${aw.logs.length ? `<div class="ctrl-label" style="margin-bottom:4px">最近の通信記録</div><div class="agent-log-list">${aw.logs.slice(0, 6).map(l => `<div class="agent-log-item${l.level === 'alert' ? ' is-alert' : ''}"><span>${escapeHtml(formatAgentRelativeTime(l.ts))}</span> ${escapeHtml(l.text)}</div>`).join('')}</div>` : ''}
      </div>`;

    const listEl = box.querySelector('#agViewerList');
    if (listEl) {
      if (!aw.tasks.length) {
        listEl.innerHTML = '<div class="agent-empty">日課はまだありません</div>';
      } else {
        aw.tasks.forEach(t => {
          const row = document.createElement('div');
          row.className = 'agent-task-row is-viewer' + (t.done ? ' is-done' : '') + (t.alert && !t.done ? ' is-alert' : '');
          row.innerHTML = `<button type="button" class="agent-row-main"><span class="agent-check-box">${t.done ? '■' : ' '}</span><span class="agent-task-title">${escapeHtml(t.title)}</span>${t.time ? `<span class="agent-task-time">${escapeHtml(t.time)}</span>` : ''}</button><button type="button" class="agent-del-btn" aria-label="削除">×</button>`;
          row.querySelector('.agent-row-main')?.addEventListener('click', () => {
            playSfx('tap');
            toggleAgentTask(t.id);
            render();
          });
          row.querySelector('.agent-del-btn')?.addEventListener('click', () => {
            playSfx('snap');
            deleteAgentTask(t.id);
            render();
          });
          listEl.appendChild(row);
        });
      }
    }

    const inp = box.querySelector('#agNewTaskInput');
    box.querySelector('#agNewTaskBtn')?.addEventListener('click', () => {
      if (inp && addAgentTask(inp.value)) {
        playSfx('snap');
        render();
      }
    });
    inp?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && addAgentTask(inp.value)) {
        playSfx('snap');
        render();
      }
    });

    const ingestBox = box.querySelector('#agIngestBox');
    box.querySelector('#agPasteBtn')?.addEventListener('click', async () => {
      try {
        if (navigator.clipboard && navigator.clipboard.readText) {
          const clip = await navigator.clipboard.readText();
          if (clip && ingestBox) {
            ingestBox.value = clip;
            showToast('クリップボードから貼り付けました');
          }
        }
      } catch (_) {
        showToast('貼り付け欄を長押ししてペーストしてください');
      }
    });
    box.querySelector('#agIngestBtn')?.addEventListener('click', () => {
      if (!ingestBox || !ingestBox.value.trim()) return;
      const r = ingestAgentText(ingestBox.value);
      if (r.ok) {
        playSfx('snap');
        showToast('エージェント日課を更新しました');
        render();
      }
    });

    const urlInp = box.querySelector('#agFeedUrlInput');
    urlInp?.addEventListener('change', () => {
      aw.feedUrl = urlInp.value.trim();
      saveState();
    });
    box.querySelector('#agSyncNowBtn')?.addEventListener('click', async () => {
      if (urlInp) {
        aw.feedUrl = urlInp.value.trim();
        saveState();
      }
      playSfx('snap');
      await syncAgentWireFeed(true);
      render();
    });
  };
  render();
}

function renderAgentInspector(box, cfg) {
  const aw = ensureAgentWireState();
  box.innerHTML = `
    <label class="ctrl-label">エージェント名（例：MUSE / CLAUDE / GEMINI）</label>
    <input class="field-input" id="mfAgName" value="${escapeAttr(cfg.agentName || aw.agentName)}" placeholder="MUSE">
    <label class="ctrl-label" style="margin-top:6px">同期フィード URL（JSON / GitHub Gist Raw）</label>
    <input class="field-input" id="mfAgUrl" type="url" value="${escapeAttr(aw.feedUrl)}" placeholder="https://gist.githubusercontent.com/...">
    <label class="ctrl-label" style="margin-top:6px">自動同期間隔（分）</label>
    <input class="field-input" id="mfAgMin" type="number" min="1" max="240" value="${escapeAttr(String(aw.refreshMin || 15))}">
    <button class="action-btn primary" id="mfAgSync" type="button" style="width:100%;margin-top:8px">今すぐ同期を実行</button>
    <p class="sheet-note" style="margin-top:6px">Androidの「共有 → THE MERIDIAN GAZETTE」からもチェックリストやJSONをそのまま取り込めます。</p>`;

  box.querySelector('#mfAgName')?.addEventListener('input', (e) => {
    const v = e.target.value.trim() || 'MUSE';
    cfg.agentName = v;
    aw.agentName = v;
    applyAndRefresh(true);
  });
  box.querySelector('#mfAgUrl')?.addEventListener('input', (e) => {
    aw.feedUrl = e.target.value.trim();
    saveState();
  });
  box.querySelector('#mfAgMin')?.addEventListener('input', (e) => {
    const n = parseInt(e.target.value, 10);
    if (Number.isFinite(n) && n >= 1) {
      aw.refreshMin = Math.min(240, n);
      saveState();
    }
  });
  box.querySelector('#mfAgSync')?.addEventListener('click', () => {
    playSfx('snap');
    syncAgentWireFeed(true);
  });
}

// Lightweight background auto-sync scheduler (never blocks boot)
setInterval(() => {
  try {
    if (document.hidden) return;
    const aw = ensureAgentWireState();
    if (!aw.feedUrl) return;
    const intervalMs = Math.max(1, aw.refreshMin || 15) * 60000;
    if (!aw.lastSync || (Date.now() - aw.lastSync) >= intervalMs) {
      syncAgentWireFeed(false);
    }
  } catch (_) {}
}, 60000);
