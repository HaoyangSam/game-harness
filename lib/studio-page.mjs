/**
 * Studio 单页界面（零依赖、无 CDN、无外部字体）：内联 HTML/CSS/JS。
 * 多项目工作台：项目首页 + 项目内左侧导航（总览 / 预览 / 版本 / 试玩与反馈 / AI 任务 / 构建与导出 / 环境与设置）。
 * 路由使用 location.hash（#/ 与 #/p/<encodeURIComponent(absPath)>/<page>），刷新与直达都可用。
 * 注意：页面静态文本同样受 tests/helpers.mjs 的写作规范约束，不要在文案或标识符里使用被禁用的词。
 */
export function renderStudioPage() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Game Harness Studio</title>
<style>
:root{--bg:#f5f6f8;--panel:#ffffff;--ink:#1d2430;--muted:#647084;--line:#dde2ea;--brand:#2459c6;--brand-ink:#ffffff;--ok:#1c7c48;--warn:#a15a09;--bad:#b42318;--soft:#eef3fb;--radius:10px}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei","PingFang SC",Arial,sans-serif;font-size:14px;line-height:1.55;color:var(--ink);background:var(--bg)}
button,input,textarea,select{font:inherit;color:inherit}
a{color:var(--brand);text-decoration:none}
a:hover{text-decoration:underline}
[hidden]{display:none !important}
.skip{position:absolute;left:-9999px;top:0;background:#fff;padding:8px 12px;z-index:20}
.skip:focus{left:8px;top:8px}
.topbar{position:sticky;top:0;z-index:10;height:50px;display:flex;align-items:center;gap:16px;padding:0 18px;background:#fff;border-bottom:1px solid var(--line)}
.brand{font-weight:700;letter-spacing:.2px}
.brand span{color:var(--muted);font-weight:500;margin-left:4px}
.top-context{color:var(--muted);font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.error-bar{background:#fef1f0;border-bottom:1px solid #f2b8b2;color:#7a1710;padding:10px 18px}
.error-main{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.error-main strong{white-space:nowrap}
#error-text{flex:1;min-width:240px}
#error-details{margin-top:6px}
#error-details summary{cursor:pointer;font-size:12px;color:#8a3a33}
#error-details pre{white-space:pre-wrap;word-break:break-word;background:#fff;border:1px solid #f0cbc6;border-radius:6px;padding:8px;font-size:12px;margin:6px 0 0;max-height:220px;overflow:auto}
.app{display:flex;min-height:calc(100vh - 50px)}
.sidebar{width:220px;flex:0 0 220px;background:#fff;border-right:1px solid var(--line);padding:16px 12px;display:flex;flex-direction:column;gap:12px;position:sticky;top:50px;height:calc(100vh - 50px);overflow:auto}
.side-project{padding:4px 6px 10px;border-bottom:1px solid var(--line)}
.side-project-name{font-weight:700;font-size:15px;word-break:break-word}
.side-project-meta{color:var(--muted);font-size:12px;margin-top:4px}
.nav-list{display:flex;flex-direction:column;gap:2px}
.nav-list a{display:block;padding:8px 10px;border-radius:8px;color:var(--ink)}
.nav-list a:hover{background:var(--soft);text-decoration:none}
.nav-list a.active{background:var(--soft);color:var(--brand);font-weight:600}
.side-foot{margin-top:auto;padding-top:10px;border-top:1px solid var(--line)}
.side-foot a{display:block;padding:8px 10px;border-radius:8px;color:var(--muted)}
.side-foot a:hover{background:var(--soft);text-decoration:none}
.main{flex:1;min-width:0;padding:22px 26px 60px;outline:none}
.home-wrap{max-width:1040px;margin:0 auto}
.page-head{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px}
.page-head h1{font-size:22px;margin:0}
.page-head p{margin:4px 0 0}
.muted{color:var(--muted)}
.small{font-size:12px}
.loading{padding:30px;color:var(--muted)}
.card{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:16px;margin-bottom:16px}
.card h2{font-size:16px;margin:0 0 10px}
.card h3{font-size:13px;margin:12px 0 6px;color:var(--muted);font-weight:600}
.card-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-bottom:16px}
.fact-card{background:#fff;border:1px solid var(--line);border-radius:var(--radius);padding:12px}
.fact-label{font-size:12px;color:var(--muted)}
.fact-value{font-size:16px;font-weight:700;margin-top:4px;word-break:break-word}
.fact-note{font-size:12px;color:var(--muted);margin-top:4px;word-break:break-word}
.ok{color:var(--ok)}.warn{color:var(--warn)}.bad{color:var(--bad)}
.next-strip{display:flex;flex-wrap:wrap;align-items:center;gap:8px;background:#fff8e8;border:1px solid #efd59b;border-radius:var(--radius);padding:10px 12px;margin-bottom:16px}
.next-strip .next-title{font-weight:700;color:#7a4b00;font-size:13px;margin-right:4px}
.next-chip{display:inline-flex;align-items:center;gap:6px;background:#fff;border:1px solid #e7cd92;border-radius:999px;padding:3px 6px 3px 10px;font-size:13px}
.next-chip button{border:0;background:var(--soft);color:var(--brand);border-radius:999px;padding:2px 9px;cursor:pointer}
.two-col{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.two-col .card{margin-bottom:16px}
.actions-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--line);background:#fff;color:var(--ink);border-radius:8px;padding:8px 13px;cursor:pointer;line-height:1.2;text-align:center}
.btn:hover{border-color:#b9c4d6;text-decoration:none}
.btn:disabled{opacity:.55;cursor:not-allowed}
.btn.primary{background:var(--brand);border-color:var(--brand);color:var(--brand-ink)}
.btn.primary:hover{background:#1d4ba8}
.btn.btn-small{padding:5px 9px;font-size:12px}
.btn.btn-ghost{background:transparent;border-color:transparent;color:var(--muted)}
.btn.btn-danger{color:var(--bad);border-color:#e7b4af}
.btn[aria-pressed="true"]{background:var(--soft);border-color:#9eb7e4;color:var(--brand);font-weight:600}
label{display:block;font-size:13px;font-weight:600;margin:10px 0 4px}
input[type="text"],input[type="number"],textarea,select{width:100%;border:1px solid var(--line);border-radius:8px;padding:8px 10px;background:#fff}
textarea{resize:vertical;min-height:76px}
input:focus,textarea:focus,select:focus,button:focus,a:focus{outline:2px solid #7fa6ec;outline-offset:1px}
.hint{font-size:12px;color:var(--muted);margin:6px 0 0}
.badge{display:inline-block;background:var(--soft);color:var(--brand);border-radius:999px;padding:2px 9px;font-size:12px;font-weight:600}
.tag{display:inline-block;background:var(--soft);color:#334a75;border-radius:999px;padding:1px 8px;font-size:12px;margin-left:4px;vertical-align:middle}
.tag-ok{background:#e6f5ec;color:var(--ok)}
.tag-warn{background:#fdf0dc;color:var(--warn)}
.tag-bad{background:#fdecea;color:var(--bad)}
.empty{color:var(--muted);background:#fafbfc;border:1px dashed var(--line);border-radius:8px;padding:14px;margin:8px 0 0}
.list-plain{list-style:none;margin:0;padding:0}
.list-plain li{padding:8px 0;border-bottom:1px solid #eef1f5}
.list-plain li:last-child{border-bottom:0}
.thumb-btn{display:block;border:1px solid var(--line);border-radius:8px;padding:0;background:#fff;cursor:pointer;max-width:520px;overflow:hidden;text-align:left}
.thumb-btn img{display:block;width:100%;height:auto;background:#eef1f5}
.thumb-btn span{display:block;padding:7px 10px;font-size:12px;color:var(--muted)}
.project-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 16px}
.project-form .full{grid-column:1 / -1}
.tpl-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.tpl-card{display:block;border:1px solid var(--line);border-radius:8px;padding:10px;cursor:pointer;margin:0;font-weight:400;background:#fff}
.tpl-card input{margin-right:6px}
.tpl-card strong{display:block;font-size:14px;margin-bottom:3px}
.tpl-card span{display:block;font-size:12px;color:var(--muted);line-height:1.45}
.tpl-card:has(input:checked){border-color:#7fa6ec;background:var(--soft)}
.project-list{list-style:none;margin:0;padding:0}
.project-row{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:10px 0;border-bottom:1px solid #eef1f5}
.project-row:last-child{border-bottom:0}
.project-row.broken{color:#8b95a6}
.project-row.broken .project-title{color:#8b95a6}
.project-title{font-weight:600;word-break:break-word}
.project-path{font-size:12px;color:var(--muted);word-break:break-all}
.project-meta{font-size:12px;color:var(--muted)}
.project-actions{display:flex;gap:6px;flex:0 0 auto}
.preview-toolbar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:10px}
.preview-frame{position:relative;background:#10151d;border-radius:8px;overflow:hidden;max-width:960px;line-height:0}
.preview-frame img{display:block;width:100%;height:auto}
.preview-frame .overlay{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:contain;object-position:left top}
.guide-line{position:absolute;top:0;bottom:0;width:2px;background:#ffd166;box-shadow:0 0 0 1px rgba(0,0,0,.35);pointer-events:none}
.compare-controls{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-top:10px;max-width:960px}
.compare-controls input[type="range"]{flex:1;min-width:180px}
.meta-table{width:100%;border-collapse:collapse;font-size:13px}
.meta-table th,.meta-table td{text-align:left;padding:7px 8px;border-bottom:1px solid #eef1f5;vertical-align:top;word-break:break-word}
.meta-table th{color:var(--muted);font-weight:600;white-space:nowrap}
.timeline{list-style:none;margin:0;padding:0}
.version-card{background:#fff;border:1px solid var(--line);border-radius:var(--radius);padding:14px;margin-bottom:12px}
.version-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.version-title{font-weight:700}
.version-meta{font-size:12px;color:var(--muted);margin-top:3px}
.version-shots{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.version-shots a{display:block;border:1px solid var(--line);border-radius:6px;overflow:hidden;width:150px;background:#eef1f5}
.version-shots img{display:block;width:100%;height:auto}
.version-linked{margin-top:8px;font-size:13px}
.version-linked h3{margin:6px 0 2px}
.quick-row{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.inbox-list li{display:flex;justify-content:space-between;gap:10px;font-size:13px}
.log{white-space:pre-wrap;word-break:break-word;background:#10151d;color:#e7edf7;border-radius:8px;padding:10px;font-size:12px;max-height:280px;overflow:auto;margin:8px 0 0}
.round-item{border:1px solid var(--line);border-radius:8px;padding:8px 10px;margin-bottom:8px;background:#fff}
.round-item summary{cursor:pointer;font-size:13px;font-weight:600}
.round-body{margin-top:8px}
.round-body h3{margin-top:8px}
.client-row{padding:10px 0;border-bottom:1px solid #eef1f5}
.client-row:last-child{border-bottom:0}
.mono{font-family:Consolas,"SFMono-Regular",Menlo,monospace;font-size:12px;word-break:break-all}
.bar{height:8px;background:#eef1f5;border-radius:999px;overflow:hidden;margin-top:6px}
.bar > span{display:block;height:100%;background:var(--brand)}
.toast{position:fixed;right:18px;bottom:18px;max-width:420px;background:#1d2430;color:#fff;padding:9px 13px;border-radius:8px;font-size:13px;box-shadow:0 4px 16px rgba(0,0,0,.22);z-index:30}
@media (max-width:1100px){.card-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.tpl-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:860px){.app{display:block}.sidebar{width:auto;height:auto;position:static;border-right:0;border-bottom:1px solid var(--line)}.nav-list{flex-direction:row;flex-wrap:wrap}.side-foot{margin-top:8px}.main{padding:16px}.two-col,.project-form{grid-template-columns:1fr}.card-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
</head>
<body>
<a class="skip" href="#main">跳到主内容</a>
<header class="topbar">
  <div class="brand">Game Harness <span>Studio</span></div>
  <div id="top-context" class="top-context">项目工作台</div>
</header>
<div id="error-bar" class="error-bar" role="alert" hidden>
  <div class="error-main">
    <strong>出了点问题：</strong>
    <span id="error-text"></span>
    <button id="error-fix-btn" class="btn btn-small" type="button">提交修复请求</button>
    <button id="error-close-btn" class="btn btn-small btn-ghost" type="button">关闭</button>
  </div>
  <details id="error-details" hidden>
    <summary>给懂技术的人看</summary>
    <pre id="error-detail-text"></pre>
  </details>
</div>
<div id="app" class="app">
  <aside id="sidebar" class="sidebar" aria-label="项目导航" hidden>
    <div class="side-project">
      <div id="side-project-name" class="side-project-name">我的游戏</div>
      <div id="side-project-meta" class="side-project-meta">加载中…</div>
    </div>
    <nav class="nav-list" aria-label="项目页面">
      <a data-nav="overview" href="#/">总览</a>
      <a data-nav="preview" href="#/">预览</a>
      <a data-nav="versions" href="#/">版本</a>
      <a data-nav="playtest" href="#/">试玩与反馈</a>
      <a data-nav="ai" href="#/">AI 任务</a>
      <a data-nav="builds" href="#/">构建与导出</a>
      <a data-nav="settings" href="#/">环境与设置</a>
    </nav>
    <div class="side-foot">
      <a id="all-projects-link" href="#/">← 所有项目</a>
    </div>
  </aside>
  <main id="main" class="main" tabindex="-1">
    <div id="view">
      <div class="home-wrap">
        <div class="page-head"><div><h1>项目首页</h1><p class="muted">新建项目，或打开最近的项目。</p></div></div>
        <div class="loading">正在加载项目列表…</div>
      </div>
    </div>
  </main>
</div>
<div id="toast" class="toast" role="status" aria-live="polite" hidden></div>
<script>
(function () {
  'use strict';

  var PAGE_NAMES = { overview: '总览', preview: '预览', versions: '版本', playtest: '试玩与反馈', ai: 'AI 任务', builds: '构建与导出', settings: '环境与设置' };
  var AI_UNAVAILABLE_TEXT = '先装好并登录 Claude Code，或按 docs/studio.md 配置自己的 AI 命令';
  var QUICK_IDEAS = ['太难了', '太简单了', '加个新东西', '挺好'];
  var JOB_LABELS = { unity_editmode_tests: 'EditMode 测试', unity_build_windows: 'Windows 构建', unity_compile: '编译检查', unity_playmode_tests: 'PlayMode 测试', unity_open: '打开工程' };
  var JOB_STATUS = { queued: '排队中', running: '运行中', passed: '通过', failed: '失败', timed_out: '超时', cancelled: '已取消' };
  var ROUND_STATUS = { running: '运行中', passed: '已完成', failed: '失败', timed_out: '超时', incomplete: '未完成' };

  var VIEW = document.getElementById('view');
  var SIDEBAR = document.getElementById('sidebar');
  var ERROR_BAR = document.getElementById('error-bar');
  var ERROR_TEXT = document.getElementById('error-text');
  var ERROR_DETAILS = document.getElementById('error-details');
  var ERROR_DETAIL_TEXT = document.getElementById('error-detail-text');
  var TOAST = document.getElementById('toast');

  var state = {
    route: null, ws: null, page: null, data: null, projects: null, settings: null,
    snapshots: null, rounds: null, jobs: null, exports: null, lastError: '',
    previewMode: 'latest', previewPercent: 50, showGuides: true,
    lastBindResults: null
  };
  var routeSeq = 0;
  var pollTimer = null;
  var tickTimer = null;
  var toastTimer = null;

  function q(id) { return document.getElementById(id); }

  function esc(value) {
    return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, function (ch) {
      if (ch === '&') return '&amp;';
      if (ch === '<') return '&lt;';
      if (ch === '>') return '&gt;';
      if (ch === '"') return '&quot;';
      return '&#39;';
    });
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function fmtTime(value) {
    if (!value) return '—';
    var d = new Date(value);
    if (isNaN(d.getTime())) return String(value);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function fmtDuration(ms) {
    if (ms === null || ms === undefined) return '—';
    var sec = Math.max(0, Math.round(Number(ms) / 1000));
    if (sec < 60) return sec + ' 秒';
    var min = Math.floor(sec / 60);
    return min + ' 分 ' + (sec % 60) + ' 秒';
  }

  function fmtBytes(n) {
    var v = Number(n) || 0;
    if (v < 1024) return v + ' B';
    if (v < 1024 * 1024) return (v / 1024).toFixed(1) + ' KB';
    return (v / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function joinPath(root, name) {
    var sep = String(root).indexOf('/') >= 0 ? '/' : '\\\\';
    return String(root).replace(/[\\\\/]+$/, '') + sep + name;
  }

  function projectHash(ws, page) { return '#/p/' + encodeURIComponent(ws) + '/' + page; }
  function wsQuery() { return '?ws=' + encodeURIComponent(state.ws); }
  function goHash(hash) { if (location.hash === hash) renderRoute(); else location.hash = hash; }

  function toast(message) {
    if (!message) return;
    TOAST.textContent = message;
    TOAST.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { TOAST.hidden = true; }, 4200);
  }

  function showError(err, detail) {
    var message = err && err.message ? err.message : String(err || '请求失败');
    state.lastError = message;
    ERROR_TEXT.textContent = message;
    var extra = detail || (err && err.data && err.data.code ? '错误代码：' + err.data.code : '');
    if (extra) { ERROR_DETAIL_TEXT.textContent = extra; ERROR_DETAILS.hidden = false; } else { ERROR_DETAIL_TEXT.textContent = ''; ERROR_DETAILS.hidden = true; }
    ERROR_BAR.hidden = false;
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
  }

  function clearError() {
    ERROR_BAR.hidden = true;
    ERROR_TEXT.textContent = '';
    ERROR_DETAILS.hidden = true;
    ERROR_DETAIL_TEXT.textContent = '';
  }

  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
  }

  function startPolling(fn, ms) {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    pollTimer = setInterval(fn, ms);
  }

  async function api(path, opts) {
    opts = opts || {};
    var init = { method: opts.method || 'GET', headers: {} };
    if (opts.body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
    var res;
    try { res = await fetch(path, init); } catch (err) { throw new Error('连接不上本地 Studio 服务，请确认终端里的 studio 还在运行。'); }
    var data = null;
    try { data = await res.json(); } catch (err) { data = null; }
    if (!res.ok) {
      var message = data && data.message ? data.message : ('请求失败（' + res.status + '）');
      var error = new Error(message); error.status = res.status; error.data = data; throw error;
    }
    if (!data) data = {};
    if (data.ok === false && !opts.allowFalse) {
      var error2 = new Error(data.message || '请求失败'); error2.status = res.status; error2.data = data; throw error2;
    }
    return data;
  }

  function parseRoute() {
    var raw = location.hash || '#/';
    if (raw === '' || raw === '#' || raw === '#/') return { page: 'home', ws: null };
    var m = raw.match(/^#\\/p\\/([^/]+)\\/(overview|preview|versions|playtest|ai|builds|settings)(?:\\?.*)?$/);
    if (!m) return { page: 'home', ws: null };
    var ws;
    try { ws = decodeURIComponent(m[1]); } catch (err) { return { page: 'home', ws: null }; }
    return { page: m[2], ws: ws };
  }

  function infoFromState(st) {
    return {
      name: st.project ? st.project.name : '我的游戏',
      template_label: st.project ? st.project.template_label : '',
      version_number: st.version_number,
      mode_label: st.project ? st.project.mode_label : ''
    };
  }

  function setSidebar(info, activePage) {
    if (!info) {
      SIDEBAR.hidden = true;
      q('top-context').textContent = '所有项目';
      return;
    }
    SIDEBAR.hidden = false;
    q('side-project-name').textContent = info.name || '我的游戏';
    q('side-project-meta').textContent = (info.template_label || '项目') + ' · ' + (info.version_number ? '第 ' + info.version_number + ' 版' : '尚无版本');
    q('top-context').textContent = (info.name || '我的游戏') + ' · ' + (info.version_number ? '第 ' + info.version_number + ' 版' : '尚无版本') + ' · ' + (info.template_label || '');
    var links = SIDEBAR.querySelectorAll('[data-nav]');
    for (var i = 0; i < links.length; i++) {
      var name = links[i].getAttribute('data-nav');
      links[i].setAttribute('href', projectHash(state.ws, name));
      if (name === activePage) { links[i].classList.add('active'); links[i].setAttribute('aria-current', 'page'); }
      else { links[i].classList.remove('active'); links[i].removeAttribute('aria-current'); }
    }
  }

  function updateSidebarFromState(st) {
    if (state.page && state.page !== 'home') setSidebar(infoFromState(st), state.page);
  }

  async function copyPlain(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try { await navigator.clipboard.writeText(text); return true; } catch (err) { /* 落到下面的旧办法 */ }
    }
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'readonly');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  // ---------- 首页 ----------

  async function renderHome(seq) {
    setSidebar(null);
    state.page = 'home';
    state.ws = null;
    state.data = null;
    document.title = '项目首页 · Game Harness';
    VIEW.innerHTML = '<div class="home-wrap"><div class="page-head"><div><h1>项目首页</h1><p class="muted">新建项目，或打开最近的项目。</p></div></div><div class="loading">正在加载项目列表…</div></div>';
    var data;
    try { data = await api('/api/projects'); } catch (err) {
      if (seq !== routeSeq) return;
      showError(err);
      VIEW.innerHTML = '<div class="home-wrap"><div class="page-head"><div><h1>项目首页</h1></div></div><div class="card"><h2>读取不到项目列表</h2><p>' + esc(err.message) + '</p><button class="btn" id="home-retry" type="button">重试</button></div></div>';
      var retry = q('home-retry');
      if (retry) retry.addEventListener('click', function () { renderRoute(); });
      return;
    }
    if (seq !== routeSeq) return;
    state.projects = data;
    var showHomeFlag = false;
    try { showHomeFlag = sessionStorage.getItem('gh-show-home') === '1'; sessionStorage.removeItem('gh-show-home'); } catch (err) { showHomeFlag = false; }
    if (data.bound_workspace && !showHomeFlag) {
      location.hash = projectHash(data.bound_workspace, 'overview');
      return;
    }
    renderHomePage(data);
    bindHomeEvents(data);
  }

  function projectRowHtml(p) {
    var meta = (p.template_label || '') + ' · ' + (p.version_number ? '第 ' + p.version_number + ' 版' : '尚无版本') + ' · ' + (p.mtime ? fmtTime(p.mtime) : '时间未知');
    var html = '<li class="project-row' + (p.broken ? ' broken' : '') + '">';
    html += '<div class="project-main"><div class="project-title">' + esc(p.name);
    if (p.recent) html += '<span class="tag">最近</span>';
    if (p.broken) html += '<span class="tag tag-warn">不可用</span>';
    html += '</div><div class="project-path">' + esc(p.path) + '</div><div class="project-meta">' + esc(meta) + (p.error ? ' · ' + esc(p.error) : '') + '</div></div>';
    html += '<div class="project-actions">';
    if (p.valid) html += '<button class="btn btn-small" data-open-project="' + esc(p.path) + '" type="button">打开</button>';
    if (p.recent && p.broken) html += '<button class="btn btn-small btn-ghost" data-remove-recent="' + esc(p.path) + '" type="button">移除</button>';
    html += '</div></li>';
    return html;
  }

  function renderHomePage(data) {
    var root = data.root || '';
    var templates = data.templates || [];
    var projects = data.projects || [];
    var defaultDir = joinPath(root, '我的游戏');
    var html = '<div class="home-wrap">';
    html += '<div class="page-head"><div><h1>项目首页</h1><p class="muted">项目根目录：<span class="mono">' + esc(root) + '</span>' + (data.root_exists ? '' : '（尚未创建，新建项目时会自动创建）') + '</p></div>';
    html += '<div class="actions-row"><button class="btn" id="refresh-projects" type="button">刷新列表</button></div></div>';
    if (data.bound_workspace) {
      html += '<div class="next-strip"><span class="next-title">当前已直接打开一个项目</span><a class="btn btn-small" href="' + esc(projectHash(data.bound_workspace, 'overview')) + '">回到当前项目</a><span class="small muted">' + esc(data.bound_workspace) + '</span></div>';
    }
    html += '<section class="card" aria-labelledby="new-title"><h2 id="new-title">新建项目</h2>';
    html += '<form id="new-project-form" data-root="' + esc(root) + '" novalidate>';
    html += '<div class="project-form">';
    html += '<div><label for="new-name">项目名</label><input id="new-name" name="name" type="text" maxlength="120" value="我的游戏" autocomplete="off" required><p class="hint">必填；不能包含路径字符 &lt; &gt; : &quot; / \\\\ | ? *。</p></div>';
    html += '<div><label for="new-dir">存放目录</label><input id="new-dir" name="dir" type="text" value="' + esc(defaultDir) + '" autocomplete="off"><p class="hint">默认放在项目根目录下，可修改，但必须位于根目录内；目录已存在会报错，不覆盖任何文件。<button class="btn btn-small btn-ghost" id="reset-dir" type="button">恢复默认目录</button></p></div>';
    html += '<div class="full"><label>选一个模板</label><div class="tpl-grid" role="radiogroup" aria-label="项目模板">';
    for (var i = 0; i < templates.length; i++) {
      var t = templates[i];
      html += '<label class="tpl-card"><input type="radio" name="template" value="' + esc(t.id) + '"' + (i === 0 ? ' checked' : '') + '><strong>' + esc(t.name) + '</strong><span>' + esc(t.description) + '</span></label>';
    }
    html += '</div></div>';
    html += '</div><div class="actions-row"><button class="btn primary" id="create-project-btn" type="submit">创建项目</button><span class="hint">会复用项目初始化与 Unity 工程模板；创建成功后直接进入项目总览。</span></div>';
    html += '</form></section>';

    html += '<section class="card" aria-labelledby="list-title"><h2 id="list-title">最近打开与项目目录</h2>';
    if (!projects.length) {
      html += '<div class="empty">还没有项目。在上方新建一个，或在下面打开已有项目目录。</div>';
    } else {
      html += '<ul class="project-list">';
      for (var j = 0; j < projects.length; j++) html += projectRowHtml(projects[j]);
      html += '</ul>';
    }
    html += '</section>';

    html += '<section class="card" aria-labelledby="open-title"><h2 id="open-title">打开已有项目</h2>';
    html += '<form id="open-project-form"><label for="open-path">项目目录（绝对路径）</label><input id="open-path" type="text" placeholder="例如 ' + esc(joinPath(root, '我的游戏')) + '" autocomplete="off"><div class="actions-row"><button class="btn" id="open-project-btn" type="submit">打开项目</button><span class="hint">目录里必须有 .game-harness/project.json，否则会被拒绝。</span></div></form>';
    html += '</section></div>';
    VIEW.innerHTML = html;
  }

  function bindHomeEvents(data) {
    var root = data.root || '';
    var form = q('new-project-form');
    var nameInput = q('new-name');
    var dirInput = q('new-dir');
    if (nameInput && dirInput) {
      nameInput.addEventListener('input', function () {
        if (form.dataset.dirTouched === '1') return;
        dirInput.value = joinPath(root, nameInput.value.trim() || '我的游戏');
      });
      dirInput.addEventListener('input', function () { form.dataset.dirTouched = '1'; });
    }
    var resetDir = q('reset-dir');
    if (resetDir) resetDir.addEventListener('click', function () {
      form.dataset.dirTouched = '0';
      if (nameInput && dirInput) dirInput.value = joinPath(root, nameInput.value.trim() || '我的游戏');
    });
    if (form) form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var checked = form.querySelector('input[name="template"]:checked');
      var name = nameInput ? nameInput.value.trim() : '';
      var dir = dirInput ? dirInput.value.trim() : '';
      var template = checked ? checked.value : '';
      var btn = q('create-project-btn');
      if (btn) btn.disabled = true;
      try {
        var result = await api('/api/projects', { method: 'POST', body: { name: name || '我的游戏', template: template, dir: dir } });
        toast(result.message || '项目已创建。');
        goHash(projectHash(result.workspace, 'overview'));
      } catch (err) {
        showError(err);
        if (btn) btn.disabled = false;
      }
    });
    var openForm = q('open-project-form');
    if (openForm) openForm.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var input = q('open-path');
      var btn = q('open-project-btn');
      var value = input ? input.value.trim() : '';
      if (!value) { showError(new Error('请先填写项目目录路径。')); return; }
      if (btn) btn.disabled = true;
      try {
        var result = await api('/api/projects/open', { method: 'POST', body: { path: value } });
        toast(result.message || '已打开项目。');
        goHash(projectHash(result.workspace, 'overview'));
      } catch (err) {
        showError(err);
        if (btn) btn.disabled = false;
      }
    });
    var refresh = q('refresh-projects');
    if (refresh) refresh.addEventListener('click', function () { renderRoute(); });
    var openButtons = VIEW.querySelectorAll('[data-open-project]');
    for (var oi = 0; oi < openButtons.length; oi++) openButtons[oi].addEventListener('click', async function (ev) {
      var openBtn = ev.currentTarget;
      openBtn.disabled = true;
      try {
        var res = await api('/api/projects/open', { method: 'POST', body: { path: openBtn.getAttribute('data-open-project') } });
        goHash(projectHash(res.workspace, 'overview'));
      } catch (err) { showError(err); openBtn.disabled = false; }
    });
    var removeButtons = VIEW.querySelectorAll('[data-remove-recent]');
    for (var ri = 0; ri < removeButtons.length; ri++) removeButtons[ri].addEventListener('click', async function (ev) {
      var removeBtn = ev.currentTarget;
      removeBtn.disabled = true;
      try {
        await api('/api/projects/recent/remove', { method: 'POST', body: { path: removeBtn.getAttribute('data-remove-recent') } });
        renderRoute();
      } catch (err) { showError(err); removeBtn.disabled = false; }
    });
  }

  // ---------- 项目内页面公共 ----------

  async function renderProject(seq) {
    SIDEBAR.hidden = false;
    q('side-project-name').textContent = '加载中…';
    q('side-project-meta').textContent = '';
    q('top-context').textContent = '加载中…';
    document.title = '加载中 · Game Harness';
    VIEW.innerHTML = '<div class="loading">正在读取项目…</div>';
    var st;
    try { st = await api('/api/state' + wsQuery()); } catch (err) {
      if (seq !== routeSeq) return;
      showError(err);
      document.title = '打不开项目 · Game Harness';
      VIEW.innerHTML = '<section class="card"><h2>打不开这个项目</h2><p>' + esc(err.message) + '</p><p>如果是从最近列表打开的旧路径，可以回到项目首页把它移除。</p><div class="actions-row"><a class="btn" href="#/" id="back-home-link">← 返回项目首页</a></div></section>';
      setSidebar(null);
      return;
    }
    if (seq !== routeSeq) return;
    state.data = st;
    setSidebar(infoFromState(st), state.page);
    document.title = (PAGE_NAMES[state.page] || '项目') + ' · ' + st.project.name + ' · Game Harness';
    try {
      await renderPageContent(seq, st);
    } catch (err) {
      if (seq !== routeSeq) return;
      showError(err);
      VIEW.innerHTML = '<section class="card"><h2>这个页面暂时打不开</h2><p>' + esc(err.message) + '</p><button class="btn" id="page-retry" type="button">重试</button></section>';
      var retry = q('page-retry');
      if (retry) retry.addEventListener('click', function () { renderRoute(); });
    }
  }

  async function refreshStateAndRender(seq) {
    try {
      var st = await api('/api/state' + wsQuery());
      if (seq !== routeSeq) return;
      state.data = st;
      updateSidebarFromState(st);
      await renderPageContent(seq, st);
    } catch (err) {
      if (seq === routeSeq) showError(err);
    }
  }

  async function renderPageContent(seq, st) {
    if (state.page === 'overview') {
      VIEW.innerHTML = renderOverview(st);
      bindOverview(st);
      return;
    }
    if (state.page === 'preview') {
      VIEW.innerHTML = renderPreview(st);
      bindPreview(st);
      return;
    }
    if (state.page === 'versions') {
      VIEW.innerHTML = pageHead('版本', '每次修改记录为一个版本，每个版本都带一份可回退的快照。') + '<div class="loading">正在读取版本记录…</div>';
      var snapData = await api('/api/snapshots' + wsQuery());
      if (seq !== routeSeq) return;
      state.snapshots = snapData;
      VIEW.innerHTML = renderVersions(st, snapData);
      bindVersions(snapData);
      return;
    }
    if (state.page === 'playtest') {
      VIEW.innerHTML = renderPlaytest(st);
      bindPlaytest(st, seq);
      return;
    }
    if (state.page === 'ai') {
      VIEW.innerHTML = pageHead('AI 任务', '把修改意见写进收件箱，复制指令给外部 AI，或在本机直接运行 AI 回合。') + '<div class="loading">正在读取回合记录…</div>';
      var roundsData = await api('/api/rounds' + wsQuery());
      if (seq !== routeSeq) return;
      state.rounds = roundsData;
      VIEW.innerHTML = renderAi(st, roundsData);
      bindAi(st, roundsData, seq);
      return;
    }
    if (state.page === 'builds') {
      VIEW.innerHTML = pageHead('构建与导出', '运行 EditMode 测试或 Windows 构建，查看任务记录，并导出可分发压缩包。') + '<div class="loading">正在读取任务与导出记录…</div>';
      var both = await Promise.all([api('/api/jobs' + wsQuery()), api('/api/exports' + wsQuery())]);
      if (seq !== routeSeq) return;
      state.jobs = both[0];
      state.exports = both[1];
      VIEW.innerHTML = renderBuilds(st, both[0], both[1]);
      bindBuilds(st, both[0], both[1], seq);
      if ((both[0].running || 0) > 0 || (st.rebuild && st.rebuild.running)) startBuildPolling(seq);
      return;
    }
    if (state.page === 'settings') {
      VIEW.innerHTML = pageHead('环境与设置', '环境检查、AI 客户端接入、AI 命令与工作模式。') + '<div class="loading">正在读取设置…</div>';
      var settings = await api('/api/settings' + wsQuery());
      if (seq !== routeSeq) return;
      state.settings = settings;
      VIEW.innerHTML = renderSettings(settings, state.lastBindResults);
      bindSettings(settings, seq);
    }
  }

  function pageHead(title, subtitle) {
    return '<div class="page-head"><div><h1>' + esc(title) + '</h1>' + (subtitle ? '<p class="muted">' + esc(subtitle) + '</p>' : '') + '</div></div>';
  }

  // ---------- 总览 ----------

  function factCard(label, value, note, tone) {
    return '<div class="fact-card"><div class="fact-label">' + esc(label) + '</div><div class="fact-value' + (tone ? ' ' + tone : '') + '">' + esc(value) + '</div>' + (note ? '<div class="fact-note">' + esc(note) + '</div>' : '') + '</div>';
  }

  function renderOverview(st) {
    var f = st.facts || {};
    var tests = f.tests;
    var testText = tests ? (tests.passed + '/' + tests.total + (tests.failed ? '（失败 ' + tests.failed + '）' : '')) : '还没有测试';
    var testNote = f.latest_test ? fmtTime(f.latest_test.at) : '运行测试后显示结果';
    var buildText = f.exe_exists ? (f.build_ok ? '可试玩' : '需要重新构建') : '还没有构建';
    var buildNote = f.latest_build ? fmtTime(f.latest_build.at) : '还没有打包记录';
    var previewText = st.shots.latest_meta ? (st.shots.latest_meta.version_seq ? '第 ' + st.shots.latest_meta.version_seq + ' 版截图' : '有截图') : '还没有截图';
    var previewNote = st.shots.latest_meta ? fmtTime(st.shots.latest_meta.created_at) : '构建并截图后显示';
    var exportText = f.exportable ? '可以导出' : '还不能导出';
    var exportNote = st.export && st.export.last ? ('上次：' + fmtTime(st.export.last.created_at || null)) : '需要先有可运行构建';
    var versionText = f.version_number ? '第 ' + f.version_number + ' 版' : '尚无版本';
    var versionNote = st.version && st.version.created_at ? fmtTime(st.version.created_at) : '记录第一版后会显示';

    var html = pageHead('总览', (st.game.genre || '') + (st.game.core_loop ? ' · ' + st.game.core_loop : ''));
    var steps = st.next_steps || [];
    html += '<section class="next-strip" aria-label="下一步"><span class="next-title">下一步</span>';
    for (var i = 0; i < steps.length; i++) {
      var s = steps[i];
      html += '<span class="next-chip">' + esc(s.text) + (s.action && s.action !== 'clear' ? ' <button type="button" data-go-page="' + esc(s.action) + '">去处理</button>' : '') + '</span>';
    }
    html += '</section>';

    html += '<section class="card-grid" aria-label="关键事实">';
    html += factCard('测试', testText, testNote, f.tests && f.tests.failed === 0 && f.tests.total > 0 ? 'ok' : '');
    html += factCard('构建', buildText, buildNote, f.build_ok ? 'ok' : '');
    html += factCard('最新预览', previewText, previewNote, st.shots.latest ? 'ok' : '');
    html += factCard('可导出', exportText, exportNote, f.exportable ? 'ok' : '');
    html += factCard('版本号', versionText, versionNote, f.version_number ? 'ok' : '');
    html += '</section>';

    html += '<div class="two-col">';
    html += '<section class="card"><h2>工程状态</h2><h3>已确认</h3><ul class="list-plain">';
    var conf = st.confidence || [];
    for (var c = 0; c < conf.length; c++) {
      var item = conf[c];
      html += '<li><span class="' + (item.ok ? 'ok' : 'warn') + '">' + (item.ok ? '✓ ' : '○ ') + '</span>' + esc(item.label) + '</li>';
    }
    html += '</ul>';
    if (st.rebuild && st.rebuild.running) html += '<div class="bar" aria-label="重新打包中"><span style="width:55%"></span></div><p class="hint">这一版正在自动重新打包……</p>';
    else if (st.rebuild && st.rebuild.status && st.rebuild.status !== 'idle') html += '<p class="hint">最近一次重新打包：' + esc(st.rebuild.status === 'passed' ? '已完成' : st.rebuild.status === 'unavailable' ? '未启动' : st.rebuild.status === 'failed' ? '失败' : st.rebuild.status) + (st.rebuild.reason ? ' · ' + esc(st.rebuild.reason) : '') + '</p>';
    html += '</section>';

    html += '<section class="card"><h2>版本变更</h2>';
    if (st.changes && st.changes.length) {
      html += '<ol>' + st.changes.map(function (line) { return '<li>' + esc(line) + '</li>'; }).join('') + '</ol>';
    } else {
      html += '<div class="empty">还没有版本记录。</div>';
    }
    html += '</section></div>';

    html += '<section class="card"><h2>最新截图</h2>';
    if (st.shots.latest) {
      html += '<button class="thumb-btn" type="button" data-go="preview"><img src="' + esc(st.shots.latest) + '" alt="最新预览截图"><span>' + (st.shots.latest_meta && st.shots.latest_meta.version_seq ? '第 ' + esc(st.shots.latest_meta.version_seq) + ' 版' : '当前画面') + ' · 点击进入预览</span></button>';
    } else {
      html += '<div class="empty">还没有截图。构建并截图后会出现在这里。</div>';
    }
    html += '</section>';

    html += '<div class="actions-row">';
    html += '<button class="btn primary" id="ov-play" type="button">▶ 试玩</button>';
    html += '<button class="btn" id="ov-ai" type="button">让 AI 修改</button>';
    html += '<button class="btn" id="ov-build" type="button">构建</button>';
    html += '<button class="btn" id="ov-export" type="button">导出构建</button>';
    html += '</div>';

    if (st.error) {
      html += '<section class="card error-card" style="margin-top:16px"><h2>最近一次问题</h2><p>' + esc(st.error.human) + '</p><details><summary>给懂技术的人看</summary><pre class="log">' + esc(st.error.detail) + '</pre></details></section>';
    }
    return html;
  }

  function bindOverview(st) {
    var playBtn = q('ov-play');
    if (playBtn) playBtn.addEventListener('click', async function () {
      playBtn.disabled = true;
      try {
        await api('/api/launch' + wsQuery(), { method: 'POST', body: {} });
        toast('游戏已启动。');
        goHash(projectHash(state.ws, 'playtest'));
      } catch (err) { showError(err); playBtn.disabled = false; }
    });
    var aiBtn = q('ov-ai');
    if (aiBtn) aiBtn.addEventListener('click', function () { goHash(projectHash(state.ws, 'ai')); });
    var buildBtn = q('ov-build');
    if (buildBtn) buildBtn.addEventListener('click', function () { goHash(projectHash(state.ws, 'builds')); });
    var exportBtn = q('ov-export');
    if (exportBtn) exportBtn.addEventListener('click', async function () {
      exportBtn.disabled = true;
      try {
        var res = await api('/api/export' + wsQuery(), { method: 'POST', body: {} });
        toast(res.message || '已导出构建。');
        await refreshStateAndRender(routeSeq);
      } catch (err) { showError(err); exportBtn.disabled = false; }
    });
    var goPreview = VIEW.querySelector('[data-go="preview"]');
    if (goPreview) goPreview.addEventListener('click', function () { goHash(projectHash(state.ws, 'preview')); });
    var chips = VIEW.querySelectorAll('[data-go-page]');
    for (var i = 0; i < chips.length; i++) chips[i].addEventListener('click', function (ev) {
      var page = ev.currentTarget.getAttribute('data-go-page');
      if (PAGE_NAMES[page]) goHash(projectHash(state.ws, page));
    });
  }

  // ---------- 预览 ----------

  function shotMetaRow(label, meta) {
    if (!meta) return '';
    var ver = meta.version_seq ? '第 ' + meta.version_seq + ' 版' : '未标注版本';
    var snap = meta.snapshot_seq ? ('快照 #' + meta.snapshot_seq) : '未关联快照';
    return '<tr><th>' + esc(label) + '</th><td>版本号：' + esc(ver) + ' · ' + esc(snap) + '<br>时间：' + esc(fmtTime(meta.created_at)) + '<br>文件：<span class="mono">' + esc(meta.file) + '</span></td></tr>';
  }

  function renderPreview(st) {
    var latest = st.shots.latest;
    var previous = st.shots.previous;
    var html = pageHead('预览', '最新画面、与上一版的对比滑杆，以及截图对应的版本与文件。');
    if (!latest) {
      html += '<section class="card"><div class="empty">还没有预览截图。去“构建与导出”运行一次构建或测试，再让 AI 截图后就会出现在这里。</div><div class="actions-row"><button class="btn" type="button" data-go="builds">去构建与导出</button></div></section>';
      return html;
    }
    var pct = state.previewPercent;
    var split = state.previewMode === 'split' && previous;
    html += '<section class="card">';
    html += '<div class="preview-toolbar">';
    html += '<button class="btn btn-small" type="button" data-preview-mode="latest" aria-pressed="' + (!split ? 'true' : 'false') + '">只看当前版</button>';
    html += '<button class="btn btn-small" type="button" data-preview-mode="split" aria-pressed="' + (split ? 'true' : 'false') + '"' + (previous ? '' : ' disabled') + '>与上一版对比</button>';
    html += '<span class="hint">' + (previous ? '上一版有截图，可以拖动滑杆对照。' : '上一版还没有截图，暂时只能看当前版。') + '</span>';
    html += '</div>';
    html += '<div class="preview-frame" id="preview-frame">';
    html += '<img id="preview-current" src="' + esc(latest) + '" alt="当前版本截图">';
    if (previous) {
      html += '<img id="preview-previous" class="overlay" src="' + esc(previous) + '" alt="上一版截图" style="' + (split ? 'clip-path:inset(0 ' + (100 - pct) + '% 0 0)' : 'display:none') + '">';
      html += '<div id="preview-guide" class="guide-line" style="left:' + pct + '%;' + (split && state.showGuides ? '' : 'display:none') + '"></div>';
    }
    html += '</div>';
    if (previous) {
      html += '<div class="compare-controls"' + (split ? '' : ' hidden') + ' id="compare-controls">';
      html += '<label for="preview-range" style="margin:0;font-weight:500">对比位置（左：上一版，右：当前版）</label>';
      html += '<input id="preview-range" type="range" min="0" max="100" value="' + pct + '">';
      html += '<label style="margin:0;font-weight:500"><input id="preview-guides" type="checkbox"' + (state.showGuides ? ' checked' : '') + '> 显示参考线</label>';
      html += '</div>';
    }
    html += '</section>';

    html += '<section class="card"><h2>截图信息</h2><table class="meta-table"><tbody>';
    html += shotMetaRow('当前截图', st.shots.latest_meta);
    html += shotMetaRow('上一版截图', st.shots.previous_meta);
    html += '</tbody></table></section>';
    return html;
  }

  function bindPreview(st) {
    var previous = st.shots.previous;
    var frame = q('preview-frame');
    var overlay = q('preview-previous');
    var guide = q('preview-guide');
    var controls = q('compare-controls');
    var range = q('preview-range');
    var guidesBox = q('preview-guides');
    function paint() {
      var split = state.previewMode === 'split' && previous && overlay;
      if (overlay) overlay.style.display = split ? 'block' : 'none';
      if (guide) guide.style.display = split && state.showGuides ? 'block' : 'none';
      if (controls) controls.hidden = !split;
      if (range) range.value = String(state.previewPercent);
      if (overlay && split) overlay.style.clipPath = 'inset(0 ' + (100 - state.previewPercent) + '% 0 0)';
      if (guide) guide.style.left = state.previewPercent + '%';
      var modeButtons = VIEW.querySelectorAll('[data-preview-mode]');
      for (var i = 0; i < modeButtons.length; i++) {
        var active = modeButtons[i].getAttribute('data-preview-mode') === (split ? 'split' : 'latest');
        modeButtons[i].setAttribute('aria-pressed', active ? 'true' : 'false');
      }
    }
    var modeButtons = VIEW.querySelectorAll('[data-preview-mode]');
    for (var i = 0; i < modeButtons.length; i++) modeButtons[i].addEventListener('click', function (ev) {
      var mode = ev.currentTarget.getAttribute('data-preview-mode');
      if (mode === 'split' && !previous) return;
      state.previewMode = mode;
      paint();
    });
    if (range) range.addEventListener('input', function () {
      state.previewPercent = Number(range.value) || 0;
      paint();
    });
    if (guidesBox) guidesBox.addEventListener('change', function () {
      state.showGuides = guidesBox.checked;
      paint();
    });
    var goBuilds = VIEW.querySelector('[data-go="builds"]');
    if (goBuilds) goBuilds.addEventListener('click', function () { goHash(projectHash(state.ws, 'builds')); });
    if (frame) paint();
  }

  // ---------- 版本 ----------

  function renderVersions(st, data) {
    var versions = (data && data.versions) || [];
    var snapshots = (data && data.snapshots) || [];
    var snapSet = {};
    for (var s = 0; s < snapshots.length; s++) snapSet[snapshots[s].seq] = true;
    var html = pageHead('版本', '每次修改记录为一个版本；回到上一版已收进版本时间线：选择对应版本后点击「回退到此快照」。');
    if (!versions.length) {
      html += '<section class="card"><div class="empty">还没有版本记录。让 AI 改一次或手动记录第一版后，会在这里形成时间线。</div><div class="actions-row"><button class="btn" type="button" data-go="ai">去 AI 任务</button></div></section>';
      return html;
    }
    html += '<ul class="timeline">';
    for (var i = versions.length - 1; i >= 0; i--) {
      var v = versions[i];
      var hasSnap = v.snapshot_id && snapSet[v.snapshot_id];
      html += '<li class="version-card">';
      html += '<div class="version-head"><div><div class="version-title">第 ' + esc(v.seq) + ' 版 · ' + esc(v.title || '') + '</div>';
      html += '<div class="version-meta">快照 #' + esc(v.snapshot_id || '无') + ' · ' + esc(fmtTime(v.created_at)) + '</div></div>';
      html += '<button class="btn btn-small" type="button" data-restore-seq="' + esc(v.snapshot_id || '') + '" data-restore-version="' + esc(v.seq) + '"' + (hasSnap ? '' : ' disabled') + '>回退到此快照</button></div>';
      if (v.summary && v.summary.length) html += '<ul>' + v.summary.map(function (line) { return '<li>' + esc(line) + '</li>'; }).join('') + '</ul>';
      else html += '<p class="muted">这个版本没有摘要。</p>';
      if (v.screenshots && v.screenshots.length) {
        html += '<div class="version-shots">' + v.screenshots.map(function (shot) {
          return '<a href="' + esc(projectHash(state.ws, 'preview')) + '" title="' + esc(shot.file) + '"><img src="' + esc(shot.url) + '" alt="第 ' + esc(v.seq) + ' 版截图" loading="lazy"></a>';
        }).join('') + '</div>';
      }
      if (v.playtests && v.playtests.length) {
        html += '<div class="version-linked"><h3>当时的反馈</h3><ul class="list-plain">';
        for (var p = 0; p < v.playtests.length; p++) {
          var pt = v.playtests[p];
          html += '<li><strong>' + esc(fmtTime(pt.created_at)) + '</strong> · ' + esc(pt.minutes) + ' 分钟' + (pt.stuck ? ' · 卡住：' + esc(pt.stuck) : '') + (pt.bored ? ' · 无聊或太难：' + esc(pt.bored) : '') + (pt.wish ? ' · 最想改：' + esc(pt.wish) : '') + '</li>';
        }
        html += '</ul></div>';
      }
      html += '</li>';
    }
    html += '</ul>';
    return html;
  }

  function bindVersions(data) {
    var buttons = VIEW.querySelectorAll('[data-restore-seq]');
    for (var i = 0; i < buttons.length; i++) buttons[i].addEventListener('click', async function (ev) {
      var btn = ev.currentTarget;
      var seq = Number(btn.getAttribute('data-restore-seq'));
      var ver = btn.getAttribute('data-restore-version');
      if (!seq) return;
      var ok = window.confirm('确定回退到第 ' + ver + ' 版的快照 #' + seq + ' 吗？当前内容会自动另存一份快照，不会丢失。');
      if (!ok) return;
      btn.disabled = true;
      try {
        var res = await api('/api/snapshots/restore' + wsQuery(), { method: 'POST', body: { seq: seq } });
        toast(res.message || '已回退。');
        await renderRoute();
      } catch (err) { showError(err); btn.disabled = false; }
    });
    var goAi = VIEW.querySelector('[data-go="ai"]');
    if (goAi) goAi.addEventListener('click', function () { goHash(projectHash(state.ws, 'ai')); });
  }

  // ---------- 试玩与反馈 ----------

  function renderPlaytest(st) {
    var launch = st.launch || {};
    var pts = (st.playtests || []).slice().reverse();
    var html = pageHead('试玩与反馈', '启动游戏并记录时间；玩完填写反馈，只记文字与分钟。');
    html += '<div class="two-col">';
    html += '<section class="card"><h2>启动游戏</h2>';
    if (st.stale && st.stale.build) html += '<div class="next-strip"><span class="next-title">提示</span><span>这一版还没重新打包，打包好才能试玩。</span><button type="button" class="btn btn-small" data-go="builds">去构建与导出</button></div>';
    html += '<div id="play-timer" class="fact-value">' + (launch.active ? '正在运行 · ' + fmtDuration(launch.elapsed_ms) + '（' + (Math.round((launch.elapsed_ms || 0) / 6000) / 10) + ' 分钟）' : (launch.finished_ms ? '上次试玩：' + fmtDuration(launch.elapsed_ms) + ' · ' + (launch.minutes !== null && launch.minutes !== undefined ? launch.minutes + ' 分钟' : '—') + (launch.exit_code !== null && launch.exit_code !== undefined ? ' · 退出码 ' + launch.exit_code : '') : '还没有在本次会话里启动过游戏')) + '</div>';
    if (launch.error) html += '<p class="bad">启动出错：' + esc(launch.error) + '</p>';
    html += '<div class="actions-row"><button class="btn primary" id="launch-btn" type="button"' + (launch.active ? ' disabled' : '') + '>▶ 试玩</button><span class="hint">启动后会自动计时；关掉游戏窗口即停止。</span></div>';
    html += '</section>';

    html += '<section class="card"><h2>记一条反馈</h2><form id="playtest-form">';
    html += '<label for="pt-minutes">玩了多久（分钟）</label><input id="pt-minutes" type="number" min="0" max="600" step="0.5" inputmode="decimal" placeholder="例如 5">';
    html += '<label for="pt-stuck">卡在哪里</label><textarea id="pt-stuck" placeholder="哪里看不懂、卡住、操作别扭"></textarea>';
    html += '<label for="pt-bored">哪里无聊或太难</label><textarea id="pt-bored" placeholder="哪一段没意思、难度不合适"></textarea>';
    html += '<label for="pt-wish">最想改什么</label><textarea id="pt-wish" placeholder="最想先改的一件事"></textarea>';
    html += '<label for="pt-note">备注</label><textarea id="pt-note" placeholder="其它想说的"></textarea>';
    html += '<div class="actions-row"><button class="btn" id="pt-submit" type="submit">保存反馈</button><span class="hint">只记文字与分钟。</span></div>';
    html += '</form></section></div>';

    html += '<section class="card"><h2>历史反馈</h2>';
    if (!pts.length) html += '<div class="empty">还没有试玩反馈。</div>';
    else {
      html += '<ul class="list-plain">';
      for (var i = 0; i < pts.length; i++) {
        var pt = pts[i];
        html += '<li><div><strong>' + esc(fmtTime(pt.created_at)) + '</strong> · 第 ' + esc(pt.seq || '?') + ' 版 · ' + esc(pt.minutes) + ' 分钟</div>';
        html += '<div class="small">卡住：' + esc(pt.stuck || '—') + ' · 无聊或太难：' + esc(pt.bored || '—') + ' · 最想改：' + esc(pt.wish || '—') + (pt.note ? ' · 备注：' + esc(pt.note) : '') + '</div></li>';
      }
      html += '</ul>';
    }
    html += '</section>';
    return html;
  }

  function updatePlayTimer(st) {
    var el = q('play-timer');
    if (!el || !st.launch) return;
    var l = st.launch;
    if (l.active && l.started_ms) {
      var elapsed = Math.max(0, Date.now() - l.started_ms);
      el.textContent = '正在运行 · ' + fmtDuration(elapsed) + '（' + (Math.round(elapsed / 6000) / 10) + ' 分钟）';
    } else if (l.finished_ms) {
      el.textContent = '上次试玩：' + fmtDuration(l.elapsed_ms) + ' · ' + (l.minutes !== null && l.minutes !== undefined ? l.minutes + ' 分钟' : '—') + (l.exit_code !== null && l.exit_code !== undefined ? ' · 退出码 ' + l.exit_code : '');
      var minutesInput = q('pt-minutes');
      if (minutesInput && !minutesInput.value && l.minutes !== null && l.minutes !== undefined) minutesInput.value = String(l.minutes);
    } else {
      el.textContent = '还没有在本次会话里启动过游戏';
    }
  }

  function bindPlaytest(st, seq) {
    var launchBtn = q('launch-btn');
    if (launchBtn) launchBtn.addEventListener('click', async function () {
      launchBtn.disabled = true;
      try {
        await api('/api/launch' + wsQuery(), { method: 'POST', body: {} });
        toast('游戏已启动。');
        await refreshStateAndRender(seq);
      } catch (err) { showError(err); launchBtn.disabled = false; }
    });
    var form = q('playtest-form');
    if (form) form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var minutesRaw = q('pt-minutes').value.trim();
      var minutes = minutesRaw === '' ? null : Number(minutesRaw);
      var btn = q('pt-submit');
      if (btn) btn.disabled = true;
      try {
        await api('/api/playtests' + wsQuery(), {
          method: 'POST',
          body: {
            minutes: minutes,
            stuck: q('pt-stuck').value.trim(),
            bored: q('pt-bored').value.trim(),
            wish: q('pt-wish').value.trim(),
            note: q('pt-note').value.trim()
          }
        });
        toast('已记录试玩反馈。');
        await refreshStateAndRender(seq);
      } catch (err) { showError(err); if (btn) btn.disabled = false; }
    });
    var goBuilds = VIEW.querySelector('[data-go="builds"]');
    if (goBuilds) goBuilds.addEventListener('click', function () { goHash(projectHash(state.ws, 'builds')); });
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    if (st.launch && st.launch.active) {
      tickTimer = setInterval(function () { if (seq === routeSeq && state.data) updatePlayTimer(state.data); }, 1000);
      startPolling(async function () {
        if (seq !== routeSeq) return;
        try {
          var fresh = await api('/api/state' + wsQuery());
          if (seq !== routeSeq) return;
          state.data = fresh;
          updateSidebarFromState(fresh);
          updatePlayTimer(fresh);
          if (!fresh.launch.active) { stopPolling(); await refreshStateAndRender(seq); }
        } catch (err) { /* 下一次轮询再试 */ }
      }, 2000);
    }
  }

  // ---------- AI 任务 ----------

  function roundItemHtml(r, index) {
    var open = index === 0 ? ' open' : '';
    var html = '<details class="round-item"' + open + '>';
    html += '<summary>' + esc(r.id) + ' · ' + esc(fmtTime(r.started_at)) + ' · ' + esc(fmtDuration(r.elapsed_ms)) + ' · ' + esc(r.status_label || ROUND_STATUS[r.status] || r.status) + ' · 缺步骤：' + (r.has_missing_steps ? '有' : '无') + ' · 版本递增：' + (r.version_incremented ? '是' : '否') + '</summary>';
    html += '<div class="round-body">';
    if (r.missing_steps && r.missing_steps.length) html += '<p class="warn small">缺少的步骤：' + esc(r.missing_steps.join(' | ')) + '</p>';
    html += '<h3>prompt 摘要</h3><pre class="log">' + esc(r.prompt_excerpt || '（没有 prompt.md）') + '</pre>';
    html += '<h3>run.log 尾部</h3><pre class="log">' + esc(r.log_tail || '（没有日志）') + '</pre>';
    html += '</div></details>';
    return html;
  }

  function renderAi(st, roundsData) {
    var rv = st.round || {};
    var rounds = (roundsData && roundsData.rounds) || [];
    var running = !!(roundsData && roundsData.running);
    var available = rv.available === true;
    var unavailable = rv.unavailable_message || AI_UNAVAILABLE_TEXT;
    var pending = st.inbox_pending || [];
    var html = pageHead('AI 任务', '把修改意见写进收件箱，复制指令给外部 AI，或在本机直接运行 AI 回合。');
    html += '<div class="two-col">';
    html += '<section class="card"><h2>修改意见</h2>';
    html += '<label for="idea-input">想让 AI 改什么</label><textarea id="idea-input" placeholder="比如：第 2 波太难了，敌人血量降一点"></textarea>';
    html += '<div class="quick-row">';
    var shortcuts = (st.shortcuts && st.shortcuts.length) ? st.shortcuts : QUICK_IDEAS;
    for (var i = 0; i < shortcuts.length; i++) html += '<button class="btn btn-small quick-idea" type="button" data-idea="' + esc(shortcuts[i]) + '">' + esc(shortcuts[i]) + '</button>';
    html += '</div><p class="hint">快捷句与输入都只写入收件箱，等待 AI 回合读取。</p>';
    html += '<div class="actions-row"><button class="btn" id="idea-submit" type="button">写入收件箱</button><span id="inbox-count" class="badge">未处理 ' + esc(st.inbox_count || 0) + ' 条</span></div>';
    if (pending.length) {
      html += '<ul class="list-plain inbox-list">' + pending.map(function (it) { return '<li><span>' + esc(it.text) + '</span><span class="muted small">' + esc(fmtTime(it.at)) + '</span></li>'; }).join('') + '</ul>';
    }
    html += '</section>';

    html += '<section class="card" id="ai-command"><h2>复制指令给外部 AI</h2>';
    html += '<textarea id="ai-command-text" readonly rows="9">' + esc(st.ai_instruction || '') + '</textarea>';
    html += '<div class="actions-row"><button class="btn" id="copy-command" type="button">复制指令</button><span class="hint">粘贴到外部 AI 后，让它按指令调用本项目的 MCP 工具。</span></div>';
    html += '</section></div>';

    html += '<section class="card"><h2>运行 AI 回合</h2>';
    html += '<p id="round-availability" class="' + (available ? 'ok' : 'warn') + '">' + (available ? 'AI 命令可用。' : esc(unavailable)) + '</p>';
    if (running && roundsData.current_id) html += '<p class="muted small">当前回合：' + esc(roundsData.current_id) + '（运行中）</p>';
    html += '<div class="actions-row"><button class="btn primary" id="round-btn" type="button"' + (running || !available ? ' disabled' : '') + '>交给 AI 修改</button>';
    html += '<span id="round-status" class="muted small">' + (running ? '回合运行中…' : (roundsData && roundsData.current_id ? '上次回合：' + esc(roundsData.current_id) : '还没有运行过回合')) + '</span></div>';
    var liveRound = null;
    if (roundsData && roundsData.current_id) {
      for (var k = 0; k < rounds.length; k++) if (rounds[k].id === roundsData.current_id) liveRound = rounds[k];
    }
    html += '<pre id="round-live-log" class="log"' + (running && liveRound && liveRound.log_tail ? '' : ' hidden') + '>' + esc(running && liveRound ? (liveRound.log_tail || '') : '') + '</pre>';
    html += '</section>';

    html += '<section class="card"><h2>回合历史</h2>';
    if (!rounds.length) html += '<div class="empty">还没有 AI 回合记录。</div>';
    else {
      for (var r = 0; r < rounds.length; r++) html += roundItemHtml(rounds[r], r);
    }
    html += '</section>';
    return html;
  }

  function bindAi(st, roundsData, seq) {
    var quick = VIEW.querySelectorAll('.quick-idea');
    for (var i = 0; i < quick.length; i++) quick[i].addEventListener('click', async function (ev) {
      var btn = ev.currentTarget;
      btn.disabled = true;
      try {
        var res = await api('/api/inbox' + wsQuery(), { method: 'POST', body: { text: btn.getAttribute('data-idea'), kind: 'say' } });
        toast(res.message || '已写入收件箱。');
        await refreshStateAndRender(seq);
      } catch (err) { showError(err); btn.disabled = false; }
    });
    var submitIdea = q('idea-submit');
    if (submitIdea) submitIdea.addEventListener('click', async function () {
      var box = q('idea-input');
      var text = box ? box.value.trim() : '';
      if (!text) { showError(new Error('先说一句想让游戏变成什么样吧。')); return; }
      submitIdea.disabled = true;
      try {
        var res = await api('/api/inbox' + wsQuery(), { method: 'POST', body: { text: text, kind: 'say' } });
        toast(res.message || '已写入收件箱。');
        await refreshStateAndRender(seq);
      } catch (err) { showError(err); submitIdea.disabled = false; }
    });
    var copyBtn = q('copy-command');
    if (copyBtn) copyBtn.addEventListener('click', async function () {
      var ta = q('ai-command-text');
      var ok = await copyPlain(ta ? ta.value : (st.ai_instruction || ''));
      if (ok) toast('已复制指令。');
      else { if (ta) { ta.focus(); ta.select(); } showError(new Error('没能自动复制，已帮你选中文本，请按 Ctrl+C 复制。')); }
    });
    var roundBtn = q('round-btn');
    if (roundBtn) roundBtn.addEventListener('click', async function () {
      roundBtn.disabled = true;
      try {
        await api('/api/round/run' + wsQuery(), { method: 'POST', body: {} });
        toast('AI 回合已启动。');
        await refreshStateAndRender(seq);
      } catch (err) { showError(err); roundBtn.disabled = false; }
    });
    if (roundsData.running) startRoundPolling(seq);
  }

  function startRoundPolling(seq) {
    startPolling(async function () {
      if (seq !== routeSeq) return;
      try {
        var data = await api('/api/rounds' + wsQuery());
        if (seq !== routeSeq) return;
        var live = q('round-live-log');
        var status = q('round-status');
        var btn = q('round-btn');
        var cur = null;
        for (var i = 0; i < data.rounds.length; i++) {
          if (data.current_id && data.rounds[i].id === data.current_id) cur = data.rounds[i];
          if (!cur && data.rounds[i].status === 'running') cur = data.rounds[i];
        }
        if (data.running) {
          if (btn) btn.disabled = true;
          if (status) status.textContent = '回合 ' + (data.current_id || '') + ' 运行中…';
          if (live) { live.hidden = false; live.textContent = (cur && cur.log_tail) ? cur.log_tail : '等待日志…'; }
        } else {
          stopPolling();
          await refreshStateAndRender(seq);
          toast('AI 回合已结束。');
        }
      } catch (err) { /* 暂时读不到日志，下一轮再试 */ }
    }, 1500);
  }

  // ---------- 构建与导出 ----------

  function renderBuilds(st, jd, ed) {
    var jobs = (jd && jd.jobs) || [];
    var exportsData = (ed && ed.exports) || [];
    var html = pageHead('构建与导出', '运行 EditMode 测试或 Windows 构建，查看任务记录，并导出可分发压缩包。');
    html += '<div class="two-col">';
    html += '<section class="card"><h2>运行任务</h2>';
    html += '<p class="muted small">测试预设 unity_editmode_tests；构建预设 unity_build_windows。任务在后台运行，页面会自动刷新状态。</p>';
    html += '<div class="actions-row"><button class="btn primary" id="run-tests-btn" type="button" data-run-preset="unity_editmode_tests">运行测试</button><button class="btn" id="run-build-btn" type="button" data-run-preset="unity_build_windows">运行构建</button></div>';
    if (st.rebuild && st.rebuild.running) html += '<p class="hint">回退后的自动重新打包任务正在运行：' + esc(st.rebuild.job_id || '') + '</p>';
    if ((jd && jd.running) > 0) html += '<p class="hint">当前有 ' + esc(jd.running) + ' 个任务在运行。</p>';
    html += '</section>';

    html += '<section class="card"><h2>导出</h2>';
    html += '<p class="muted small">' + (st.facts && st.facts.exportable ? '当前有可运行的 Windows 构建，可以导出压缩包。' : '还没有可运行的 Windows 构建，先运行构建。') + '</p>';
    html += '<div class="actions-row"><button class="btn" id="export-btn" type="button">导出构建</button><button class="btn" id="open-export-btn" type="button">打开文件夹</button></div>';
    html += '<p class="hint">导出目录：<span class="mono">' + esc((ed && ed.dir) || 'exports') + '</span></p>';
    html += '</section></div>';

    html += '<section class="card"><h2>任务记录（最近 20 条）</h2>';
    if (!jobs.length) html += '<div class="empty">还没有任务记录。</div>';
    else {
      html += '<table class="meta-table"><thead><tr><th>时间</th><th>预设</th><th>状态</th><th>耗时</th><th>退出码</th><th>任务 ID</th></tr></thead><tbody>';
      for (var i = 0; i < jobs.length; i++) {
        var j = jobs[i];
        var statusTone = j.status === 'passed' ? 'ok' : (j.status === 'failed' || j.status === 'timed_out' ? 'bad' : 'warn');
        html += '<tr><td>' + esc(fmtTime(j.started_at)) + '</td><td>' + esc(JOB_LABELS[j.preset] || j.preset) + '<br><span class="muted small mono">' + esc(j.preset) + '</span></td>';
        html += '<td class="' + statusTone + '">' + esc(JOB_STATUS[j.status] || j.status) + '</td><td>' + esc(fmtDuration(j.elapsed_ms)) + '</td>';
        html += '<td>' + esc(j.exit_code === null || j.exit_code === undefined ? '—' : j.exit_code) + '</td><td class="mono">' + esc(j.id) + '</td></tr>';
      }
      html += '</tbody></table>';
    }
    html += '</section>';

    html += '<section class="card"><h2>导出历史</h2>';
    if (!exportsData.length) html += '<div class="empty">还没有导出记录。</div>';
    else {
      html += '<ul class="list-plain">';
      for (var k = 0; k < exportsData.length; k++) {
        var e = exportsData[k];
        html += '<li><div><strong class="mono">' + esc(e.name) + '</strong> · ' + esc(fmtBytes(e.bytes)) + ' · ' + esc(fmtTime(e.mtime)) + '</div></li>';
      }
      html += '</ul>';
    }
    html += '</section>';
    return html;
  }

  function bindBuilds(st, jd, ed, seq) {
    var runButtons = VIEW.querySelectorAll('[data-run-preset]');
    for (var i = 0; i < runButtons.length; i++) runButtons[i].addEventListener('click', async function (ev) {
      var btn = ev.currentTarget;
      var preset = btn.getAttribute('data-run-preset');
      var all = VIEW.querySelectorAll('[data-run-preset]');
      for (var x = 0; x < all.length; x++) all[x].disabled = true;
      try {
        var res = await api('/api/jobs/run' + wsQuery(), { method: 'POST', body: { preset: preset } });
        toast(res.message || '已启动任务。');
        await refreshStateAndRender(seq);
      } catch (err) { showError(err); for (var y = 0; y < all.length; y++) all[y].disabled = false; }
    });
    var exportBtn = q('export-btn');
    if (exportBtn) exportBtn.addEventListener('click', async function () {
      exportBtn.disabled = true;
      try {
        var res = await api('/api/export' + wsQuery(), { method: 'POST', body: {} });
        toast(res.message || '已导出构建。');
        await refreshStateAndRender(seq);
      } catch (err) { showError(err); exportBtn.disabled = false; }
    });
    var openBtn = q('open-export-btn');
    if (openBtn) openBtn.addEventListener('click', async function () {
      try {
        var res = await api('/api/export/open' + wsQuery(), { method: 'POST', body: {} });
        toast(res.message || '已打开导出文件夹。');
      } catch (err) { showError(err); }
    });
  }

  function startBuildPolling(seq) {
    startPolling(async function () {
      if (seq !== routeSeq) return;
      try {
        var all = await Promise.all([api('/api/jobs' + wsQuery()), api('/api/exports' + wsQuery()), api('/api/state' + wsQuery())]);
        if (seq !== routeSeq) return;
        state.jobs = all[0];
        state.exports = all[1];
        state.data = all[2];
        updateSidebarFromState(all[2]);
        VIEW.innerHTML = renderBuilds(all[2], all[0], all[1]);
        bindBuilds(all[2], all[0], all[1], seq);
        if (!((all[0].running || 0) > 0 || (all[2].rebuild && all[2].rebuild.running))) stopPolling();
      } catch (err) { /* 下一次轮询再试 */ }
    }, 1500);
  }

  // ---------- 环境与设置 ----------

  function renderSettings(data, bindResults) {
    var html = pageHead('环境与设置', '环境检查、AI 客户端接入、AI 命令与工作模式。');
    html += '<section class="card"><h2>当前项目路径</h2><div class="actions-row"><span class="mono">' + esc(data.workspace) + '</span><button class="btn btn-small" id="copy-project-path" type="button">复制项目路径</button></div></section>';

    html += '<section class="card"><h2>环境检查</h2><ul class="list-plain">';
    var items = (data.doctor && data.doctor.items) || [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      html += '<li><span class="' + (it.ok ? 'ok' : 'warn') + '">' + (it.ok ? '✓ ' : '○ ') + '</span><strong>' + esc(it.label) + '</strong> <span class="muted small">' + esc(it.hint || '') + '</span></li>';
    }
    html += '</ul></section>';

    html += '<section class="card" id="ai-clients"><h2>接入 AI 面板</h2><p class="muted small">' + esc((data.ai_bind && data.ai_bind.note) || '只在点击按钮时写入检测到的客户端配置；修改前自动备份，已一致时不重复写入。') + '</p>';
    var clients = data.ai_clients || [];
    if (!clients.length) html += '<div class="empty">没有检测到可识别的 AI 客户端配置目标。</div>';
    else {
      html += '<ul class="list-plain">';
      for (var c = 0; c < clients.length; c++) {
        var cl = clients[c];
        var points = cl.points_to_current === true;
        var tag = cl.kind === 'dsh_plugin' || cl.kind === 'plugin'
          ? '<span class="tag">官方插件接入</span>'
          : (points ? '<span class="tag tag-ok">已指向当前项目</span>' : '<span class="tag tag-warn">' + (cl.configured_workspace ? '指向其他项目' : '未写入当前项目') + '</span>');
        html += '<li class="client-row"><div><strong>' + esc(cl.name) + '</strong> <span class="tag ' + (cl.installed ? 'tag-ok' : 'tag-warn') + '">' + (cl.installed ? '已安装' : '未检测到') + '</span>' + tag + '</div>';
        if (cl.config_path) html += '<div class="small muted">配置文件：<span class="mono">' + esc(cl.config_path) + '</span></div>';
        if (cl.configured_workspace) html += '<div class="small muted">当前指向：<span class="mono">' + esc(cl.configured_workspace) + '</span></div>';
        html += '<div class="small">' + esc(points && cl.kind !== 'dsh_plugin' ? '已指向当前项目' : (cl.message || '')) + '</div></li>';
      }
      html += '</ul>';
    }
    html += '<div class="actions-row"><button class="btn" id="bind-ai" type="button">把当前项目写入 MCP 配置</button></div>';
    if (bindResults && bindResults.length) {
      html += '<div id="bind-result" class="card" style="margin-top:12px;background:#fafbfc"><h3 style="margin-top:0">刚才的写入结果</h3><ul class="list-plain">';
      for (var b = 0; b < bindResults.length; b++) {
        var r = bindResults[b];
        var stText = r.status === 'skipped' ? '跳过' : (r.status === 'unchanged' ? '已是最新' : (r.status === 'created' ? '已新建' : (r.status === 'updated' ? '已更新（已备份）' : (r.status === 'plugin' ? '插件接入' : (r.status === 'error' ? '出错' : r.status)))));
        html += '<li><strong>' + esc(r.name || r.id) + '</strong> · ' + esc(stText) + (r.message ? ' · ' + esc(r.message) : '') + (r.backup ? '<br><span class="small muted mono">备份：' + esc(r.backup) + '</span>' : '') + (r.command ? '<br><span class="small muted mono">' + esc(Array.isArray(r.command) ? r.command.join(' ') : r.command) + '</span>' : '') + '</li>';
      }
      html += '</ul></div>';
    }
    html += '</section>';

    var ai = data.ai_command || {};
    html += '<section class="card"><h2>AI 命令设置</h2>';
    if (ai.exists && ai.valid === false) html += '<p class="bad">当前 .game-harness/studio/ai.json 无效：' + esc(ai.error || '非法 JSON') + '。在修好原文件前，保存会被拒绝（不会覆盖原文件）。</p>';
    html += '<label for="ai-command-input">自定义 AI 命令（留空则使用默认命令）</label>';
    html += '<textarea id="ai-command-input" placeholder="' + esc(ai.default_command || '') + '">' + esc(ai.command_text || '') + '</textarea>';
    html += '<p class="hint">默认命令：<span class="mono">' + esc(ai.default_command || '') + '</span>；环境变量 GH_AI_CMD 优先级更高' + (ai.env_override ? '（当前已设置，会覆盖这里）' : '（当前未设置）') + '。实际生效来源：' + esc(ai.effective_source || 'default') + '。</p>';
    html += '<div class="actions-row"><button class="btn" id="save-ai-command" type="button">保存命令</button><button class="btn" id="test-ai-command" type="button">测试命令可用</button></div>';
    html += '<pre id="ai-test-output" class="log" hidden></pre></section>';

    var mode = data.mode || {};
    var choices = mode.choices || [];
    html += '<section class="card"><h2>工作模式</h2><p>当前：<strong>' + esc(mode.label || '') + '</strong> <span class="muted small">只有你点击按钮才会切换，AI 不会自动切换。</span></p><div class="actions-row">';
    for (var m = 0; m < choices.length; m++) {
      var ch = choices[m];
      var active = ch.value === mode.current;
      html += '<button class="btn" type="button" data-mode-value="' + esc(ch.value) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + esc(ch.label) + '</button>';
    }
    html += '</div><p class="hint">' + esc((choices.filter(function (x) { return x.value === mode.current; })[0] || {}).description || '') + '</p></section>';
    return html;
  }

  function bindSettings(data, seq) {
    var copyPathBtn = q('copy-project-path');
    if (copyPathBtn) copyPathBtn.addEventListener('click', async function () {
      var ok = await copyPlain(data.workspace || '');
      if (ok) toast('已复制项目路径。'); else showError(new Error('没能自动复制，请手动选中路径复制。'));
    });

    var bindBtn = q('bind-ai');
    if (bindBtn) bindBtn.addEventListener('click', async function () {
      var ok = window.confirm('将把当前项目写入检测到的 AI 客户端 MCP 配置（修改前自动备份，已一致则不动）。继续吗？');
      if (!ok) return;
      bindBtn.disabled = true;
      try {
        var res = await api('/api/ai/bind' + wsQuery(), { method: 'POST', body: {} });
        state.lastBindResults = res.results || [];
        toast(res.message || '已处理 AI 客户端配置。');
        var fresh = await api('/api/settings' + wsQuery());
        if (seq !== routeSeq) return;
        state.settings = fresh;
        VIEW.innerHTML = renderSettings(fresh, state.lastBindResults);
        bindSettings(fresh, seq);
      } catch (err) { showError(err); bindBtn.disabled = false; }
    });

    var saveAiBtn = q('save-ai-command');
    if (saveAiBtn) saveAiBtn.addEventListener('click', async function () {
      var input = q('ai-command-input');
      saveAiBtn.disabled = true;
      try {
        var res = await api('/api/settings/ai' + wsQuery(), { method: 'POST', body: { command: input ? input.value : '' } });
        toast(res.message || '已保存 AI 命令。');
        var fresh = await api('/api/settings' + wsQuery());
        if (seq !== routeSeq) return;
        state.settings = fresh;
        VIEW.innerHTML = renderSettings(fresh, state.lastBindResults);
        bindSettings(fresh, seq);
      } catch (err) { showError(err); saveAiBtn.disabled = false; }
    });

    var testAiBtn = q('test-ai-command');
    if (testAiBtn) testAiBtn.addEventListener('click', async function () {
      var input = q('ai-command-input');
      var output = q('ai-test-output');
      testAiBtn.disabled = true;
      try {
        var res = await api('/api/settings/ai/test' + wsQuery(), { method: 'POST', body: { command: input ? input.value : '' }, allowFalse: true });
        if (output) {
          output.hidden = false;
          output.textContent = (res.ok ? '可用：' : '不可用：') + (res.message || '') + (res.exit_code !== null && res.exit_code !== undefined ? '（退出码 ' + res.exit_code + '）' : '') + (res.output ? '\\n' + res.output : '');
        }
        if (res.ok) toast('命令可以运行。'); else showError(new Error(res.message || '命令不可用。'));
      } catch (err) { showError(err); }
      finally { if (testAiBtn) testAiBtn.disabled = false; }
    });

    var modeBtns = VIEW.querySelectorAll('[data-mode-value]');
    for (var i = 0; i < modeBtns.length; i++) modeBtns[i].addEventListener('click', async function (ev) {
      var btn = ev.currentTarget;
      var value = btn.getAttribute('data-mode-value');
      var label = btn.textContent;
      var ok = window.confirm('切换为「' + label + '」？只有你点击按钮才会执行这个切换。');
      if (!ok) return;
      btn.disabled = true;
      try {
        var res = await api('/api/settings/mode' + wsQuery(), { method: 'POST', body: { mode: value } });
        toast(res.message || '已切换模式。');
        var fresh = await api('/api/settings' + wsQuery());
        if (seq !== routeSeq) return;
        state.settings = fresh;
        VIEW.innerHTML = renderSettings(fresh, state.lastBindResults);
        bindSettings(fresh, seq);
      } catch (err) { showError(err); btn.disabled = false; }
    });
  }

  // ---------- 路由与全局事件 ----------

  async function renderRoute() {
    var seq = ++routeSeq;
    stopPolling();
    clearError();
    state.lastBindResults = null;
    var route = parseRoute();
    state.route = route;
    state.ws = route.ws;
    state.page = route.page;
    if (route.page === 'home') {
      try { await renderHome(seq); } catch (err) { if (seq === routeSeq) showError(err); }
      return;
    }
    try { await renderProject(seq); } catch (err) { if (seq === routeSeq) showError(err); }
  }

  var errorClose = q('error-close-btn');
  if (errorClose) errorClose.addEventListener('click', function () { clearError(); });
  var errorFix = q('error-fix-btn');
  if (errorFix) errorFix.addEventListener('click', async function () {
    if (!state.ws || state.page === 'home') { toast('先打开一个项目，再提交修复请求。'); return; }
    var text = '请先修上次的问题：' + (state.lastError || '页面报错');
    try {
      var res = await api('/api/inbox' + wsQuery(), { method: 'POST', body: { text: text, kind: 'fix' } });
      toast(res.message || '已提交修复请求。');
    } catch (err) { showError(err); }
  });

  var allProjects = q('all-projects-link');
  if (allProjects) allProjects.addEventListener('click', function () {
    try { sessionStorage.setItem('gh-show-home', '1'); } catch (err) { /* 忽略 */ }
  });

  window.addEventListener('hashchange', function () { renderRoute(); });
  if (!location.hash) location.replace('#/');
  renderRoute();
})();
</script>
</body>
</html>`
}