'use strict';
// =========================================================
// THE MERIDIAN GAZETTE — v67 AI Agent Wire Module (Report & Dispatch Reader)
// AGENT WIRE · エージェント日課・実績レポート閲覧盤
// Read-only AI status badges + actual report text + tap-to-open full reader
// Supports: JSON / GitHub Gist async sync + cache, Android Share Intent ingest,
// BULLETIN alert integration, and scrapbook clipping.
// =========================================================

let _agentViewerFocusId = null;

const AGENT_SYNC_SVG = '<svg class="meridian-ico" width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="square" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.4-3.5"/><polyline points="13 2.5 13 5.5 10 5.5"/></svg>';
const AGENT_OPEN_SVG = '<svg class="meridian-ico" width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="square" aria-hidden="true"><line x1="4" y1="12" x2="12" y2="4"/><polyline points="6.5 4 12 4 12 9.5"/></svg>';

function normalizeAgentFeedUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  // Google Drive file share -> direct download
  let m = /^https?:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i.exec(s);
  if (m) return `https://drive.google.com/uc?export=download&id=${m[1]}`;
  m = /^https?:\/\/drive\.google\.com\/open\?(?:[^#]*&)?id=([a-zA-Z0-9_-]+)/i.exec(s);
  if (m) return `https://drive.google.com/uc?export=download&id=${m[1]}`;
  // Google Docs share -> plain text export
  m = /^https?:\/\/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/i.exec(s);
  if (m && !/\/export(?:[/?#]|$)/i.test(s)) return `https://docs.google.com/document/d/${m[1]}/export?format=txt`;
  // GitHub Gist web page -> raw
  m = /^https?:\/\/gist\.github\.com\/([^\/?#]+)\/([a-f0-9]+)(?:\/?(?:#.*)?)?$/i.exec(s);
  if (m) return `https://gist.githubusercontent.com/${m[1]}/${m[2]}/raw`;
  // GitHub blob page -> raw.githubusercontent.com
  m = /^https?:\/\/github\.com\/([^\/?#]+)\/([^\/?#]+)\/blob\/(.+)$/i.exec(s);
  if (m) return `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}`;
  return s;
}

function isLikelyHtmlDocument(txt) {
  const head = String(txt || '').trim().slice(0, 600);
  if (!head) return false;
  if (/^<!doctype\s+html\b/i.test(head) || /^<html[\s>]/i.test(head)) return true;
  if (/_DRIVE_VIEWER_ctiming|<head[\s>]|<meta\s+name="google"|accounts\.google\.com\/ServiceLogin/i.test(head)) return true;
  return false;
}

function createDefaultAgentWire() {
  return {
    agentName: 'MUSE',
    feedUrl: '',
    refreshMin: 15,
    lastSync: 0,
    status: 'STANDBY',
    headline: 'JSONフィード同期または他アプリからの「共有」でAIエージェントの報告・日課を受信します。',
    progressPct: 0,
    tasks: [
      {
        id: 'ag_1',
        title: '朝刊ブリーフィングの収集',
        status: 'done',
        done: true,
        time: '08:00',
        summary: '主要ニュースと予定の要点を整理済み。タップすると詳細本文を開けます。',
        body: '朝の巡回レポートのサンプルです。\n\nGitHub Gist の JSON URL を設定するか、Gemini や Muse などの出力を「共有 → THE MERIDIAN GAZETTE → AI日課に取込」で送ると、実際の報告本文がここに格納され、盤面タップでそのまま全文を読めます。',
        url: '',
        alert: false
      },
      {
        id: 'ag_2',
        title: '定例リサーチ・要約の回収',
        status: 'running',
        done: false,
        time: '12:00',
        summary: '対象トピックの最新動向を巡回収集中。完了次第ここに本文が反映されます。',
        body: '現在巡回中のタスクのサンプルです。JSON フィードの status を running / done / pending / alert で渡すと、盤面の表示と進捗ゲージが自動更新されます。',
        url: '',
        alert: false
      },
      {
        id: 'ag_3',
        title: '夜の進捗ログ整理',
        status: 'pending',
        done: false,
        time: '21:00',
        summary: '本日の完了事項と翌日の引き継ぎ事項をまとめる予定。',
        body: '夜のまとめ枠のサンプルです。共有テキスト（見出し＋本文、または箇条書き）をそのまま取り込めます。',
        url: '',
        alert: false
      }
    ],
    logs: []
  };
}

function normalizeItemStatus(rawStatus, doneFlag, alertFlag) {
  const s = String(rawStatus || '').trim().toLowerCase();
  if (alertFlag || ['alert', 'error', 'blocked', 'warn', 'warning', 'urgent', 'failed'].includes(s)) return 'alert';
  if (doneFlag || ['done', 'completed', 'ok', 'finished', 'success'].includes(s)) return 'done';
  if (['running', 'active', 'working', 'in_progress', 'progress'].includes(s)) return 'running';
  return 'pending';
}

function agentItemStatusLabel(st) {
  if (st === 'done') return '完了';
  if (st === 'running') return '実行中';
  if (st === 'alert') return '要確認';
  return '待機';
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
  aw.tasks = aw.tasks.filter(t => t && typeof t === 'object' && String(t.title || t.summary || t.body || '').trim()).map((t, i) => {
    const st = normalizeItemStatus(t.status, Boolean(t.done), Boolean(t.alert));
    const rawBody = String(t.body || t.detail || t.content || t.note || t.summary || '').trim();
    const rawSummary = String(t.summary || t.note || rawBody.split(/\r?\n/)[0] || '').trim();
    return {
      id: String(t.id || ('ag_' + (i + 1) + '_' + Date.now())),
      title: String(t.title || rawSummary || 'エージェント報告').trim().slice(0, 120),
      status: st,
      done: st === 'done',
      alert: st === 'alert',
      time: String(t.time || t.at || t.updatedAt || '').trim().slice(0, 20),
      summary: rawSummary.slice(0, 180),
      body: rawBody.slice(0, 8000),
      url: String(t.url || t.link || '').trim().slice(0, 500)
    };
  });
  aw.progressPct = computeAgentProgress(aw);
  return aw;
}

function computeAgentProgress(aw) {
  const tasks = Array.isArray(aw?.tasks) ? aw.tasks : [];
  if (!tasks.length) {
    const p = Number(aw?.progressPct);
    return Number.isFinite(p) ? Math.max(0, Math.min(100, Math.round(p))) : 0;
  }
  const doneCnt = tasks.filter(t => t.status === 'done' || t.done).length;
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
  if (typeof hl === 'string' && hl.trim()) aw.headline = hl.trim().slice(0, 220);

  const rawTasks = obj.reports || obj.tasks || obj.routines || obj.items || obj.entries;
  if (Array.isArray(rawTasks)) {
    aw.tasks = rawTasks.map((it, idx) => {
      if (typeof it === 'string') {
        const s = it.trim();
        return { id: 'ag_' + idx + '_' + Date.now(), title: s.slice(0, 80), status: 'done', done: true, alert: false, time: '', summary: s.slice(0, 160), body: s, url: '' };
      }
      if (!it || typeof it !== 'object') return null;
      const body = String(it.body || it.content || it.detail || it.note || it.summary || '').trim();
      const title = String(it.title || it.text || it.name || it.label || body.split(/\r?\n/)[0] || '').trim();
      if (!title && !body) return null;
      const st = normalizeItemStatus(it.status, Boolean(it.done ?? it.completed ?? it.checked), Boolean(it.alert));
      return {
        id: String(it.id || ('ag_' + idx + '_' + Date.now())),
        title: title.slice(0, 120),
        status: st,
        done: st === 'done',
        alert: st === 'alert',
        time: String(it.time || it.at || it.due || it.updatedAt || '').trim().slice(0, 20),
        summary: String(it.summary || it.note || body.split(/\r?\n/)[0] || '').trim().slice(0, 180),
        body: (body || title).slice(0, 8000),
        url: String(it.url || it.link || '').trim().slice(0, 500)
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
  if (isLikelyHtmlDocument(txt)) {
    return { ok: false, reason: 'html' };
  }
  const aw = ensureAgentWireState();

  // 1. Try JSON payload (also supports ```json ... ``` fenced blocks)
  const jsonCandidate = txt.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  if (jsonCandidate.startsWith('{') && jsonCandidate.endsWith('}')) {
    try {
      const parsed = JSON.parse(jsonCandidate);
      parseAgentJsonObject(parsed);
      appendAgentLog(`JSON受信: ${aw.headline || (aw.tasks.length + '件の報告')}`, aw.status === 'ALERT' ? 'alert' : 'info');
      saveState();
      refreshAgentSurface();
      return { ok: true, mode: 'json', count: aw.tasks.length };
    } catch (_) {}
  }

  // 2. Parse Markdown sections / bullets / free-form AI report text while preserving full body
  const extractCleanUrl = (s) => {
    const m = /https?:\/\/[^\s<>"{}|\\^`\[\]]+/.exec(String(s || ''));
    return m ? m[0].replace(/[).,;!?」』】）>]+$/, '') : '';
  };
  const foundUrl = extractCleanUrl(txt);
  const lines = txt.split(/\r?\n/);
  const parsedItems = [];
  let currentItem = null;
  let headlineCandidate = sourceTitle ? String(sourceTitle).trim() : '';
  let hasAlert = false;

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      if (currentItem) currentItem.body += '\n';
      return;
    }
    const chk = /^(?:[-*•・]\s*)?\[([ xX✓✔■!])\]\s*(.+)$/.exec(line);
    const bul = !chk ? /^(?:[-*•・]|\d+[.)]|#{1,3})\s+(.+)$/.exec(line) : null;
    if (chk || bul) {
      const mark = chk ? chk[1] : '';
      const title = (chk ? chk[2] : bul[1]).trim();
      if (!title) return;
      const isDone = mark === 'x' || mark === 'X' || mark === '✓' || mark === '✔' || mark === '■' || /(完了|済み|DONE)/i.test(title);
      const isAlert = mark === '!' || /(要確認|ALERT|警告|エラー|失敗)/i.test(title);
      const isRun = /(実行中|進行中|処理中|RUNNING)/i.test(title);
      const st = isAlert ? 'alert' : (isDone ? 'done' : (isRun ? 'running' : 'pending'));
      if (st === 'alert') hasAlert = true;
      currentItem = {
        id: 'ag_in_' + idx + '_' + Date.now(),
        title: title.slice(0, 120),
        status: st,
        done: st === 'done',
        alert: st === 'alert',
        time: new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }),
        summary: '',
        body: title,
        url: extractCleanUrl(title)
      };
      parsedItems.push(currentItem);
      return;
    }
    if (currentItem) {
      currentItem.body += '\n' + line;
      if (!currentItem.summary) currentItem.summary = line.slice(0, 180);
    } else if (!headlineCandidate) {
      headlineCandidate = line.slice(0, 160);
    }
  });

  if (parsedItems.length > 0) {
    parsedItems.forEach(it => {
      it.body = it.body.trim().slice(0, 8000);
      if (!it.url) it.url = extractCleanUrl(it.body) || foundUrl;
      if (!it.summary) it.summary = it.body.split(/\r?\n/).slice(1).join(' ').trim().slice(0, 180) || it.title;
    });
    aw.tasks = parsedItems;
    if (headlineCandidate) aw.headline = headlineCandidate;
    aw.status = hasAlert ? 'ALERT' : 'ACTIVE';
    aw.progressPct = computeAgentProgress(aw);
    aw.lastSync = Date.now();
    appendAgentLog(`報告受信: ${parsedItems.length}件`, hasAlert ? 'alert' : 'info');
  } else {
    // Plain prose report from AI: prepend as a full readable report card!
    const title = (headlineCandidate || txt.split(/\r?\n/)[0] || 'AIエージェント報告').slice(0, 80);
    const alert = /(要確認|ALERT|警告|エラー|失敗)/i.test(txt);
    const nowTime = new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
    aw.tasks.unshift({
      id: 'ag_rep_' + Date.now(),
      title,
      status: alert ? 'alert' : 'done',
      done: !alert,
      alert,
      time: nowTime,
      summary: txt.replace(/\s+/g, ' ').trim().slice(0, 180),
      body: txt.slice(0, 8000),
      url: foundUrl
    });
    if (aw.tasks.length > 24) aw.tasks = aw.tasks.slice(0, 24);
    aw.headline = title;
    aw.status = alert ? 'ALERT' : 'ACTIVE';
    aw.progressPct = computeAgentProgress(aw);
    aw.lastSync = Date.now();
    appendAgentLog(title, alert ? 'alert' : 'info');
  }

  saveState();
  refreshAgentSurface();
  return { ok: true, mode: parsedItems.length ? 'reports' : 'prose', count: parsedItems.length || 1 };
}

function deleteAgentTask(taskId) {
  const aw = ensureAgentWireState();
  aw.tasks = aw.tasks.filter(x => x.id !== taskId);
  aw.progressPct = computeAgentProgress(aw);
  saveState();
  refreshAgentSurface();
}

function clearAllAgentTasks() {
  const aw = ensureAgentWireState();
  aw.tasks = [];
  aw.headline = '';
  aw.status = 'STANDBY';
  aw.progressPct = 0;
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
let _agentNextRetryAt = 0;
async function syncAgentWireFeed(manual = false) {
  const aw = ensureAgentWireState();
  const rawUrl = (aw.feedUrl || '').trim();
  if (!rawUrl) {
    if (manual && typeof showToast === 'function') showToast('同期URL（JSON / Gist）を枠設定またはビューアーで入力してください');
    return false;
  }
  const url = normalizeAgentFeedUrl(rawUrl);
  const safeUrl = (typeof sanitizeHttpUrl === 'function') ? sanitizeHttpUrl(url) : (/^https?:\/\//i.test(url) ? url : '');
  if (!safeUrl) {
    if (manual && typeof showToast === 'function') showToast('有効な http(s) の同期URLを入力してください');
    return false;
  }
  if (safeUrl !== rawUrl) {
    aw.feedUrl = safeUrl;
    saveState();
  }
  if (_agentSyncInFlight) return false;
  _agentSyncInFlight = true;
  try {
    let raw = '';
    if (typeof nativeFetchTextAsync === 'function' && typeof HAS_ANDROID_BRIDGE !== 'undefined' && HAS_ANDROID_BRIDGE) {
      raw = await nativeFetchTextAsync(safeUrl);
    } else if (typeof HAS_ANDROID_BRIDGE !== 'undefined' && HAS_ANDROID_BRIDGE && window.AndroidBridge && typeof window.AndroidBridge.fetchUrlText === 'function') {
      raw = await new Promise((resolve) => {
        setTimeout(() => {
          try { resolve(window.AndroidBridge.fetchUrlText(safeUrl) || ''); } catch (_) { resolve(''); }
        }, 0);
      });
    } else {
      const res = (typeof fetchWithTimeout === 'function')
        ? await fetchWithTimeout(safeUrl, 9000, { cache: 'no-store' })
        : await fetch(safeUrl, { cache: 'no-store' });
      if (res && res.ok) raw = await res.text();
    }
    if (!raw || !raw.trim()) {
      _agentNextRetryAt = Date.now() + 5 * 60000;
      if (manual && typeof showToast === 'function') showToast('エージェント報告の取得に失敗しました');
      return false;
    }
    const r = ingestAgentText(raw);
    if (r.ok) {
      _agentNextRetryAt = 0;
      if (manual && typeof showToast === 'function') showToast(`${aw.agentName} の最新報告を同期しました`);
      return true;
    }
    _agentNextRetryAt = Date.now() + 5 * 60000;
    if (r.reason === 'html') {
      appendAgentLog('HTMLページ受信のため取込を中止', 'alert');
      saveState();
      if (manual && typeof showToast === 'function') showToast('JSONではなくHTMLページが返りました。共有URLや公開設定を確認してください');
      return false;
    }
    return false;
  } catch (_) {
    _agentNextRetryAt = Date.now() + 5 * 60000;
    if (manual && typeof showToast === 'function') showToast('通信エラーのためキャッシュを表示中です');
    return false;
  } finally {
    _agentSyncInFlight = false;
  }
}

function getAgentBulletinAlert() {
  const aw = ensureAgentWireState();
  const alertTask = aw.tasks.find(t => t.status === 'alert' || t.alert);
  if (aw.status === 'ALERT' || alertTask) {
    const msg = alertTask ? (alertTask.title + (alertTask.summary && alertTask.summary !== alertTask.title ? ' — ' + alertTask.summary : '')) : (aw.headline || '要確認のアラートがあります');
    return {
      tag: `${(aw.agentName || 'AGENT').slice(0, 8).toUpperCase()} !`,
      text: msg,
      isAlert: true
    };
  }
  const running = aw.tasks.find(t => t.status === 'running') || aw.tasks[0];
  const doneCnt = aw.tasks.filter(t => t.status === 'done' || t.done).length;
  return {
    tag: (aw.agentName || 'AGENT').slice(0, 10).toUpperCase(),
    text: running ? `[${doneCnt}/${aw.tasks.length}] ${running.title}` : (aw.headline || `報告待機中 (${aw.progressPct}%)`),
    isAlert: false
  };
}

function openAgentReportViewer(originEl, node, focusId = null) {
  _agentViewerFocusId = focusId || null;
  if (typeof openLeafViewer === 'function') {
    openLeafViewer(originEl, node);
  }
}

function renderAgentPlate(leafEl, node, isMicro, w = 260) {
  const aw = ensureAgentWireState();
  const cfg = node.config || {};
  const agentTitle = (cfg.agentName || aw.agentName || 'MUSE').trim();
  const doneCnt = aw.tasks.filter(t => t.status === 'done' || t.done).length;
  const totalCnt = aw.tasks.length;
  const pct = computeAgentProgress(aw);
  const isNarrow = Number.isFinite(w) && w < 170;

  if (!isMicro) {
    const head = document.createElement('div');
    head.className = 'mod-head';
    const kickerTxt = isNarrow ? `AGENT · ${agentTitle.slice(0, 6)}` : `AGENT WIRE · ${agentTitle}`;
    const tagTxt = isNarrow ? `${pct}%` : (totalCnt ? `${doneCnt}/${totalCnt} · ${pct}%` : `${pct}%`);
    head.innerHTML = `<span class="mod-kicker is-banner">${escapeHtml(kickerTxt)}</span><span class="mod-folio-tag">${escapeHtml(tagTxt)}</span>`;
    leafEl.appendChild(head);
  }

  const wrap = document.createElement('div');
  wrap.className = 'agent-wrap';

  // Status + Sync bar (pinned at top)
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
    syncBtn.innerHTML = AGENT_SYNC_SVG;
    syncBtn.title = '今すぐ同期';
    syncBtn.setAttribute('aria-label', '今すぐ同期');
    syncBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (state.isEditMode) return;
      playSfx('snap');
      syncAgentWireFeed(true);
    });
    topRow.appendChild(syncBtn);
  }
  wrap.appendChild(topRow);

  // 1-bit ink progress bar (pinned at top)
  const meterTrack = document.createElement('div');
  meterTrack.className = 'agent-meter-track';
  const meterFill = document.createElement('div');
  meterFill.className = 'agent-meter-fill';
  meterFill.style.width = `${pct}%`;
  meterTrack.appendChild(meterFill);
  wrap.appendChild(meterTrack);

  // v70: Scrollable body so full headline and ALL reports render without top/bottom clipping
  const scrollBody = document.createElement('div');
  scrollBody.className = 'agent-scroll-body';

  if (aw.headline && !isMicro) {
    const hl = document.createElement('div');
    hl.className = 'agent-headline';
    hl.textContent = aw.headline;
    scrollBody.appendChild(hl);
  }

  const list = document.createElement('div');
  list.className = 'agent-task-list';
  if (!aw.tasks.length) {
    const empty = document.createElement('div');
    empty.className = 'agent-empty';
    empty.textContent = 'タップしてAI報告・同期設定を開く';
    list.appendChild(empty);
  } else {
    const itemsToShow = isMicro ? aw.tasks.slice(0, 3) : aw.tasks;
    itemsToShow.forEach(t => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'agent-report-row is-st-' + (t.status || 'pending');
      const excerpt = (t.summary && t.summary !== t.title) ? t.summary : '';
      row.innerHTML = `
        <div class="agent-report-head">
          <span class="agent-st-badge is-st-${escapeAttr(t.status || 'pending')}">${escapeHtml(agentItemStatusLabel(t.status))}</span>
          <span class="agent-task-title">${escapeHtml(t.title)}</span>
          ${t.time ? `<span class="agent-task-time">${escapeHtml(t.time)}</span>` : ''}
          <span class="agent-open-chev">${AGENT_OPEN_SVG}</span>
        </div>
        ${(!isMicro && excerpt) ? `<div class="agent-report-excerpt">${escapeHtml(excerpt)}</div>` : ''}`;
      row.addEventListener('click', (e) => {
        e.stopPropagation();
        if (state.isEditMode) return;
        playSfx('tap');
        openAgentReportViewer(row, node, t.id);
      });
      list.appendChild(row);
    });
  }
  scrollBody.appendChild(list);
  wrap.appendChild(scrollBody);

  // Tap background to open full-screen hub
  wrap.addEventListener('click', () => {
    if (state.isEditMode) return;
    openAgentReportViewer(wrap, node, null);
  });

  leafEl.appendChild(wrap);
}

function renderAgentViewerBody(box, node) {
  let focusedId = _agentViewerFocusId;
  _agentViewerFocusId = null;

  const render = () => {
    const aw = ensureAgentWireState();
    const pct = computeAgentProgress(aw);
    const doneCnt = aw.tasks.filter(t => t.status === 'done' || t.done).length;

    // Detail Reader Mode when a specific report is focused
    const focusedItem = focusedId ? aw.tasks.find(t => t.id === focusedId) : null;
    if (focusedItem) {
      const idx = aw.tasks.indexOf(focusedItem);
      const prevItem = idx > 0 ? aw.tasks[idx - 1] : null;
      const nextItem = idx >= 0 && idx < aw.tasks.length - 1 ? aw.tasks[idx + 1] : null;
      box.innerHTML = `
        <div class="agent-viewer">
          <div class="agent-viewer-head" style="margin-bottom:10px">
            <button class="action-btn" id="agBackToList" type="button" style="padding:5px 10px;font-size:11px">← 報告一覧へ</button>
            <span class="agent-st-badge is-st-${escapeAttr(focusedItem.status)}" style="margin-left:auto">${escapeHtml(agentItemStatusLabel(focusedItem.status))}</span>
            ${focusedItem.time ? `<span style="font-family:var(--font-mono);font-size:11px;opacity:.75">${escapeHtml(focusedItem.time)}</span>` : ''}
          </div>
          <h3 style="font-family:var(--font-serif, serif);font-size:17px;line-height:1.35;margin:0 0 10px;padding-bottom:8px;border-bottom:1.5px solid var(--ink)">${escapeHtml(focusedItem.title)}</h3>
          <div class="agent-full-body">${escapeHtml(focusedItem.body || focusedItem.summary || '本文なし')}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:14px">
            <button class="action-btn" id="agCopyReport" type="button" style="flex:1">本文コピー</button>
            <button class="action-btn" id="agClipReport" type="button" style="flex:1">切り抜き保存</button>
            ${focusedItem.url ? `<button class="action-btn primary" id="agOpenUrl" type="button" style="flex:1">リンクを開く ↗</button>` : ''}
          </div>
          <div style="display:flex;gap:6px;margin-top:10px">
            <button class="action-btn" id="agPrevRep" type="button" style="flex:1" ${prevItem ? '' : 'disabled'}>◀ 前の報告</button>
            <button class="action-btn" id="agNextRep" type="button" style="flex:1" ${nextItem ? '' : 'disabled'}>次の報告 ▶</button>
          </div>
        </div>`;

      box.querySelector('#agBackToList')?.addEventListener('click', () => { focusedId = null; playSfx('tap'); render(); });
      box.querySelector('#agPrevRep')?.addEventListener('click', () => { if (prevItem) { focusedId = prevItem.id; playSfx('tap'); render(); } });
      box.querySelector('#agNextRep')?.addEventListener('click', () => { if (nextItem) { focusedId = nextItem.id; playSfx('tap'); render(); } });
      box.querySelector('#agCopyReport')?.addEventListener('click', async () => {
        const fullTxt = `${focusedItem.title}\n\n${focusedItem.body || focusedItem.summary || ''}`;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(fullTxt);
          } else {
            const ta = document.createElement('textarea');
            ta.value = fullTxt;
            ta.style.position = 'fixed'; ta.style.opacity = '0';
            document.body.appendChild(ta); ta.select();
            const ok = document.execCommand && document.execCommand('copy');
            ta.remove();
            if (!ok) throw new Error('copy-failed');
          }
          playSfx('snap');
          showToast('報告本文をコピーしました');
        } catch (_) {
          showToast('コピーに失敗しました');
        }
      });
      box.querySelector('#agClipReport')?.addEventListener('click', () => {
        if (typeof clipArticleToScrapbook === 'function') {
          clipArticleToScrapbook(focusedItem.title, focusedItem.body || focusedItem.summary, focusedItem.url);
        }
      });
      box.querySelector('#agOpenUrl')?.addEventListener('click', () => {
        if (focusedItem.url && typeof launchNativeOrUrl === 'function') {
          launchNativeOrUrl(focusedItem.url, focusedItem.title, '');
        }
      });
      return;
    }

    // Hub / List Mode
    box.innerHTML = `
      <div class="agent-viewer">
        <div class="agent-viewer-head">
          <span class="agent-status-pill ${aw.status === 'ALERT' ? 'is-alert' : (aw.status === 'ACTIVE' ? 'is-active' : '')}">${escapeHtml(aw.status)}</span>
          <span style="font-weight:700;letter-spacing:.06em">${escapeHtml(aw.agentName)}</span>
          <span style="margin-left:auto;font-family:var(--font-mono);font-size:11px">${doneCnt}/${aw.tasks.length} (${pct}%) · ${escapeHtml(formatAgentRelativeTime(aw.lastSync))}</span>
        </div>
        <div class="agent-meter-track" style="height:8px;margin:8px 0"><div class="agent-meter-fill" style="width:${pct}%"></div></div>
        ${aw.headline ? `<div class="agent-headline" style="margin-bottom:10px">${escapeHtml(aw.headline)}</div>` : ''}

        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px">
          <div class="ctrl-label" style="margin:0">受信済みの報告・日課（タップして全文）</div>
          ${aw.tasks.length ? `<button class="action-btn" id="agClearAllBtn" type="button" style="padding:3px 8px;font-size:10px;white-space:nowrap">全件クリア</button>` : ''}
        </div>
        <div id="agViewerList" class="agent-task-list" style="margin-bottom:14px"></div>

        <div class="ctrl-label" style="margin-bottom:4px">AI出力・JSON・Markdown テキストの手動取込</div>
        <textarea class="field-input" id="agIngestBox" rows="3" placeholder="AIエージェントの出力本文・箇条書き・JSONを貼り付けて取り込めます" style="resize:vertical;margin-bottom:6px"></textarea>
        <div style="display:flex;gap:6px;margin-bottom:14px">
          <button class="action-btn" id="agPasteBtn" type="button" style="flex:1">クリップボード貼付</button>
          <button class="action-btn primary" id="agIngestBtn" type="button" style="flex:1">報告として取込</button>
        </div>

        <div class="ctrl-label" style="margin-bottom:4px">外部フィード自動同期 URL（JSON / GitHub Gist Raw）</div>
        <div style="display:flex;gap:6px;margin-bottom:12px">
          <input class="field-input" id="agFeedUrlInput" type="url" value="${escapeAttr(aw.feedUrl)}" placeholder="https://gist.githubusercontent.com/..." style="flex:1">
          <button class="action-btn" id="agSyncNowBtn" type="button" style="white-space:nowrap">今すぐ同期</button>
        </div>

        ${aw.logs.length ? `<div class="ctrl-label" style="margin-bottom:4px">最近の受信ログ</div><div class="agent-log-list">${aw.logs.slice(0, 6).map(l => `<div class="agent-log-item${l.level === 'alert' ? ' is-alert' : ''}"><span>${escapeHtml(formatAgentRelativeTime(l.ts))}</span> ${escapeHtml(l.text)}</div>`).join('')}</div>` : ''}
      </div>`;

    const listEl = box.querySelector('#agViewerList');
    if (listEl) {
      if (!aw.tasks.length) {
        listEl.innerHTML = '<div class="agent-empty">まだ報告はありません。共有またはJSON同期で取り込めます。</div>';
      } else {
        aw.tasks.forEach(t => {
          const row = document.createElement('div');
          row.className = 'agent-viewer-card is-st-' + (t.status || 'pending');
          const excerpt = (t.summary && t.summary !== t.title) ? t.summary : (t.body || '');
          row.innerHTML = `
            <button type="button" class="agent-viewer-card-main">
              <div class="agent-report-head">
                <span class="agent-st-badge is-st-${escapeAttr(t.status || 'pending')}">${escapeHtml(agentItemStatusLabel(t.status))}</span>
                <span class="agent-task-title" style="white-space:normal;font-weight:700">${escapeHtml(t.title)}</span>
                ${t.time ? `<span class="agent-task-time">${escapeHtml(t.time)}</span>` : ''}
              </div>
              ${excerpt ? `<div class="agent-report-excerpt" style="-webkit-line-clamp:2;margin-top:3px">${escapeHtml(excerpt)}</div>` : ''}
            </button>
            <button type="button" class="agent-del-btn" aria-label="削除">×</button>`;
          row.querySelector('.agent-viewer-card-main')?.addEventListener('click', () => {
            focusedId = t.id;
            playSfx('tap');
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

    const ingestBox = box.querySelector('#agIngestBox');
    box.querySelector('#agPasteBtn')?.addEventListener('click', async () => {
      const clip = typeof readMeridianClipboardText === 'function' ? await readMeridianClipboardText() : '';
      if (clip && ingestBox) {
        ingestBox.value = clip;
        showToast('クリップボードから貼り付けました');
      } else {
        showToast('クリップボードが空か取得できませんでした');
      }
    });
    box.querySelector('#agClearAllBtn')?.addEventListener('click', () => {
      playSfx('snap');
      clearAllAgentTasks();
      showToast('エージェント報告をすべてクリアしました');
      render();
    });
    box.querySelector('#agIngestBtn')?.addEventListener('click', () => {
      if (!ingestBox || !ingestBox.value.trim()) return;
      const r = ingestAgentText(ingestBox.value);
      if (r.ok) {
        playSfx('snap');
        showToast('エージェント報告を取り込みました');
        render();
      } else if (r.reason === 'html') {
        showToast('HTMLページのため取り込めませんでした。JSONまたは本文テキストを貼り付けてください');
      }
    });

    const urlInp = box.querySelector('#agFeedUrlInput');
    urlInp?.addEventListener('change', () => {
      aw.feedUrl = normalizeAgentFeedUrl(urlInp.value.trim());
      urlInp.value = aw.feedUrl;
      saveState();
    });
    box.querySelector('#agSyncNowBtn')?.addEventListener('click', async () => {
      if (urlInp) {
        aw.feedUrl = normalizeAgentFeedUrl(urlInp.value.trim());
        urlInp.value = aw.feedUrl;
        saveState();
      }
      playSfx('snap');
      await syncAgentWireFeed(true);
      if (box.isConnected) render();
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
    <p class="sheet-note" style="margin-top:6px">盤面上の各項目をタップするとAIの報告全文が開きます。他アプリの「共有 → THE MERIDIAN GAZETTE → AI日課に取込」からも本文をそのまま格納できます。</p>`;

  box.querySelector('#mfAgName')?.addEventListener('input', (e) => {
    const v = e.target.value.trim() || 'MUSE';
    cfg.agentName = v;
    aw.agentName = v;
    applyAndRefresh(true);
  });
  box.querySelector('#mfAgUrl')?.addEventListener('change', (e) => {
    const norm = normalizeAgentFeedUrl(e.target.value.trim());
    e.target.value = norm;
    aw.feedUrl = norm;
    saveState();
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
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (_agentNextRetryAt && Date.now() < _agentNextRetryAt) return;
    const aw = ensureAgentWireState();
    if (!aw.feedUrl) return;
    const intervalMs = Math.max(1, aw.refreshMin || 15) * 60000;
    if (!aw.lastSync || (Date.now() - aw.lastSync) >= intervalMs) {
      syncAgentWireFeed(false);
    }
  } catch (_) {}
}, 60000);
