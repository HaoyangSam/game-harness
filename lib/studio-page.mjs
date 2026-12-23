/**
 * Studio v1 的单页前端（零依赖、无外部资源、无构建）。
 * 约定：页面上只出现人话，不出现任何内部术语（job / gate / guided / free / bridge / evidence / 阶段门 / 垂直切片 / P0）。
 * 注意：本文件是普通 JS 字符串拼接出来的 HTML，页面脚本里不要用反引号与 ${} 插值，避免和外层模板字符串冲突。
 */
export function renderStudioPage() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>我的游戏 · 工作室</title>
<style>
  :root {
    --bg: #0d1117; --panel: #151b26; --panel-2: #1b2230; --line: #2a3447;
    --text: #e8edf7; --muted: #8b98b3; --accent: #4d9fff; --accent-2: #2f7ee6;
    --good: #3ecf7a; --warn: #f0b429; --bad: #ef5b5b; --gold: #ffd166;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: var(--bg); color: var(--text);
    font-family: "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Segoe UI", sans-serif; }
  button { font-family: inherit; cursor: pointer; }
  button:disabled { opacity: .45; cursor: not-allowed; }
  .hidden { display: none !important; }
  .muted { color: var(--muted); font-size: 14px; }

  #app { max-width: 1240px; margin: 0 auto; padding: 22px 24px 30px; }

  header.top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px; margin-bottom: 16px; }
  .title-block h1 { margin: 0; font-size: 30px; letter-spacing: .5px; }
  .title-block .sub { margin-top: 8px; display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .chip { display: inline-block; padding: 3px 12px; border-radius: 999px; background: #1d3252; color: #9ecbff; font-size: 14px; font-weight: 600; }

  ol.stages { list-style: none; display: flex; gap: 6px; margin: 0; padding: 0; flex-wrap: wrap; }
  ol.stages li { padding: 6px 14px; border-radius: 999px; background: var(--panel); border: 1px solid var(--line); color: var(--muted); font-size: 14px; }
  ol.stages li.done { color: #9ddcba; border-color: #25543d; background: #11251c; }
  ol.stages li.current { color: #0d1117; background: var(--gold); border-color: var(--gold); font-weight: 700; }

  .stale-badge { display: inline-block; padding: 3px 10px; border-radius: 999px; background: #3a2a10; border: 1px solid #7a5a1a; color: #ffd28a; font-size: 13px; }
  .stale-badge.hidden { display: none; }
  #rebuild-line { min-height: 20px; text-align: center; color: var(--warn); font-size: 13px; }
  .error { background: #2a1618; border: 1px solid #6b2a2f; border-radius: 14px; padding: 14px 18px; margin-bottom: 16px; }
  .error .row { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
  .error .msg { font-size: 16px; color: #ffd7d7; }
  .error details { margin-top: 10px; color: var(--muted); font-size: 13px; }
  .error pre { white-space: pre-wrap; word-break: break-all; background: #120b0c; border-radius: 10px; padding: 10px 12px; max-height: 220px; overflow: auto; color: #c9b3b5; }

  main.grid { display: grid; grid-template-columns: minmax(0, 1fr) 330px; gap: 18px; align-items: start; }
  @media (max-width: 980px) { main.grid { grid-template-columns: 1fr; } }

  .shot-frame { position: relative; background: #070a0f; border: 1px solid var(--line); border-radius: 16px; overflow: hidden;
    aspect-ratio: 16 / 9; display: flex; align-items: center; justify-content: center; }
  .shot-frame img { width: 100%; height: 100%; object-fit: contain; display: block; }
  .shot-empty { color: var(--muted); font-size: 15px; padding: 30px; text-align: center; line-height: 1.8; }
  .shot-tools { display: flex; align-items: center; justify-content: space-between; margin-top: 10px; gap: 12px; }
  .shot-tools button { padding: 8px 14px; border-radius: 10px; border: 1px solid var(--line); background: var(--panel-2); color: var(--text); font-size: 14px; }
  .shot-tools button:hover:not(:disabled) { border-color: #4a5b7a; background: #222c3d; }

  aside.side { display: flex; flex-direction: column; gap: 14px; }
  .card { background: var(--panel); border: 1px solid var(--line); border-radius: 16px; padding: 16px 18px; }
  .card h2 { margin: 0 0 10px; font-size: 16px; color: #cfe0ff; font-weight: 700; }
  .card ul { margin: 0; padding: 0; list-style: none; }
  .card li { padding: 5px 0; font-size: 15px; line-height: 1.55; }
  #changes li::before { content: "• "; color: var(--gold); }
  #changes li.empty::before { content: ""; }
  .confidence li { color: var(--muted); }
  .confidence li.ok { color: var(--good); }
  .confidence li.no { color: var(--warn); }
  #wish-pool .muted { font-size: 13px; line-height: 1.55; margin-top: 8px; }
  #wish-pool .wish-list li { color: var(--muted); font-size: 14px; }
  #wish-pool .wish-list b { color: #cfe0ff; }

  .actions { display: flex; flex-direction: column; gap: 10px; }
  .actions button { width: 100%; padding: 12px 14px; border-radius: 12px; font-size: 17px; font-weight: 700; border: 1px solid var(--line); background: var(--panel-2); color: var(--text); }
  .actions button.primary { background: var(--accent); border-color: var(--accent); color: #08111f; }
  .actions button.primary:hover:not(:disabled) { background: #66adff; }
  .actions button.ghost:hover:not(:disabled) { border-color: #4a5b7a; background: #222c3d; }
  #play-timer { min-height: 20px; text-align: center; }

  footer.composer { margin-top: 18px; background: var(--panel); border: 1px solid var(--line); border-radius: 16px; padding: 14px 16px; }
  .quick { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
  .quick button { padding: 7px 14px; border-radius: 999px; border: 1px solid var(--line); background: var(--panel-2); color: #cfe0ff; font-size: 14px; }
  .quick button:hover { border-color: var(--accent); }
  #say-form { display: flex; gap: 10px; }
  #say-input { flex: 1; min-width: 0; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--line); background: #0f141d; color: var(--text); font-size: 16px; font-family: inherit; }
  #say-input:focus { outline: none; border-color: var(--accent); }
  #say-form button { padding: 12px 18px; border-radius: 12px; border: 1px solid var(--accent); background: var(--accent); color: #08111f; font-size: 16px; font-weight: 700; }
  .toast { margin-top: 10px; padding: 9px 12px; border-radius: 10px; background: #16304a; color: #bfe0ff; font-size: 15px; }

  .modal { position: fixed; inset: 0; background: rgba(4, 7, 12, .78); display: flex; align-items: center; justify-content: center; padding: 20px; z-index: 20; }
  .modal-card { width: min(640px, 100%); max-height: 92vh; overflow: auto; background: var(--panel); border: 1px solid var(--line); border-radius: 18px; padding: 22px 24px; }
  .modal-card h2 { margin: 0 0 4px; font-size: 23px; }
  .modal-card .q { margin-top: 16px; }
  .modal-card label.q-title { display: block; font-size: 15px; color: #cfe0ff; margin-bottom: 6px; font-weight: 600; }
  .modal-card input[type=text], .modal-card input[type=number], .modal-card textarea { width: 100%; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--line); background: #0f141d; color: var(--text); font-size: 15px; font-family: inherit; resize: vertical; }
  .modal-card textarea { min-height: 58px; }
  .stars { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .stars button { width: 48px; height: 44px; border-radius: 10px; border: 1px solid var(--line); background: var(--panel-2); color: var(--text); font-size: 17px; font-weight: 700; }
  .stars button.on { background: var(--gold); border-color: var(--gold); color: #1b1502; }
  .stars .hint { color: var(--muted); font-size: 13px; margin-left: 6px; }
  .modal-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 20px; align-items: center; }
  .modal-actions .minutes { margin-right: auto; display: flex; align-items: center; gap: 8px; color: var(--muted); font-size: 14px; }
  .modal-actions .minutes input { width: 76px; padding: 7px 8px; border-radius: 8px; border: 1px solid var(--line); background: #0f141d; color: var(--text); font-size: 14px; }
  .modal-actions button { padding: 11px 18px; border-radius: 12px; font-size: 16px; font-weight: 700; border: 1px solid var(--line); background: var(--panel-2); color: var(--text); }
  .modal-actions button.primary { background: var(--accent); border-color: var(--accent); color: #08111f; }
  .modal-actions button.link { border: none; background: transparent; color: var(--muted); font-weight: 400; }
</style>
</head>
<body>
<div id="app">
  <header class="top">
    <div class="title-block">
      <h1 id="game-title">我的游戏</h1>
      <div class="sub">
        <span id="version-chip" class="chip">第 0 版</span>
        <span id="stale-chip" class="stale-badge hidden"></span>
        <span id="last-play" class="muted"></span>
      </div>
    </div>
    <ol id="stages" class="stages"></ol>
  </header>

  <div id="error-box" class="error hidden">
    <div class="row">
      <div class="msg" id="error-human"></div>
      <button id="fix-btn" class="ghost">让 AI 修</button>
    </div>
    <details>
      <summary>给懂技术的人看</summary>
      <pre id="error-detail"></pre>
    </details>
  </div>

  <main class="grid">
    <section class="shot-panel">
      <div class="shot-frame">
        <img id="shot-main" alt="游戏画面" class="hidden">
        <div id="shot-empty" class="shot-empty">还没有游戏截图。<br>让 AI 打包一次并截一张图，这里就会出现画面。</div>
      </div>
      <div class="shot-tools">
        <span id="shot-caption" class="muted"></span>
        <button id="shot-toggle" class="ghost" disabled>看上一版</button>
      </div>
    </section>

    <aside class="side">
      <section class="card">
        <h2>这一轮改了什么</h2>
        <ul id="changes"></ul>
      </section>
      <section class="card actions">
        <button id="play-btn" class="primary">▶ 试玩</button>
        <button id="restore-btn" class="ghost" disabled>↩ 回到上一版</button>
        <button id="share-btn" class="ghost" disabled title="第一版先占个位置，很快就能发给朋友">发给朋友</button>
        <div id="rebuild-line" class="muted"></div>
        <div id="play-timer" class="muted"></div>
      </section>
      <section class="card">
        <h2>已确认</h2>
        <ul id="confidence" class="confidence"></ul>
      </section>
      <section class="card" id="bot-card">
        <h2>机器人试跑</h2>
        <div id="bot-summary" class="muted">还没跑过机器人试跑。改完数值后让 AI 跑一局，就能看到能不能打完。</div>
      </section>
      <section class="card" id="wish-pool">
        <h2>许愿池</h2>
        <div class="muted">想加什么都先说一句记进来；每一版只挑一个愿望动手，其它先排队。</div>
        <ul class="wish-list">
          <li><b>今天做</b>：3D 小场景（固定相机、方块美术）、一个核心循环、升级 / 拾取 / 敌人 AI、存档、菜单、音效开关</li>
          <li><b>以后做</b>：第三人称跟随镜头、简单过场镜头、更好看的美术、多关卡</li>
          <li><b>换个做法</b>：联机先做本地双人 / 热座 / 本地排行榜；大场面 CG 先做开场镜头 / 过场 / 几秒动画；开放世界先做一张图一个场景</li>
        </ul>
        <div class="muted">刚开工时 AI 会先问三件事：最像哪款游戏？10 分钟里想玩到什么？哪件事最不能少？然后给你一张人话范围卡（第一版做什么 / 不做什么 / 怎么算完成 / 大概几分钟能玩）。</div>
      </section>
    </aside>
  </main>

  <footer class="composer">
    <div class="quick" id="quick">
      <button type="button">太难了</button>
      <button type="button">太简单了</button>
      <button type="button">加个新东西</button>
      <button type="button">挺好</button>
    </div>
    <form id="say-form">
      <input id="say-input" placeholder="想让游戏哪里不一样？说一句就行，比如：怪太多了" autocomplete="off">
      <button type="submit">说给 AI 听</button>
    </form>
    <div id="toast" class="toast hidden"></div>
  </footer>
</div>

<div id="ask" class="modal hidden">
  <div class="modal-card">
    <h2>试玩回来啦！这一局感觉怎么样？</h2>
    <div class="muted">随便答几句就行，答完 AI 下一轮就照着改。</div>

    <div class="q">
      <label class="q-title">1. 好玩吗？（点一个分数）</label>
      <div class="stars" id="stars">
        <button type="button" data-v="1">1</button>
        <button type="button" data-v="2">2</button>
        <button type="button" data-v="3">3</button>
        <button type="button" data-v="4">4</button>
        <button type="button" data-v="5">5</button>
        <span class="hint">1 = 不想再玩 · 5 = 还想再来一局</span>
      </div>
    </div>
    <div class="q">
      <label class="q-title" for="ask-stuck">2. 哪里卡住了？</label>
      <textarea id="ask-stuck" placeholder="比如：不知道往哪走、被围住跑不掉…"></textarea>
    </div>
    <div class="q">
      <label class="q-title" for="ask-bored">3. 哪里无聊，或者太难了？</label>
      <textarea id="ask-bored" placeholder="比如：一直站着不动也没事、怪太肉打不动…"></textarea>
    </div>
    <div class="q">
      <label class="q-title" for="ask-wish">4. 最想改的一件事是什么？</label>
      <textarea id="ask-wish" placeholder="只写一件最想改的就行，比如：加一种会远程打的怪"></textarea>
    </div>

    <div class="modal-actions">
      <span class="minutes">这一局玩了 <input id="ask-minutes" type="number" step="0.1" min="0" max="600" placeholder="分钟"> 分钟</span>
      <button type="button" id="ask-later" class="link">等会再说</button>
      <button type="button" id="ask-submit" class="primary">记下来</button>
    </div>
  </div>
</div>

<script>
(function () {
  var state = null;
  var showingPrevious = false;
  var askOpen = false;
  var handledLaunchStart = null;
  var fun = 0;
  var launchBase = null;
  var lastLaunchFinished = false;
  var pollTimer = null;

  function el(id) { return document.getElementById(id); }

  function fetchJson(url, opts) {
    return fetch(url, opts || {}).then(function (r) {
      return r.json().catch(function () { return { ok: false, message: '返回内容看不懂' }; });
    });
  }
  function post(url, body) {
    return fetchJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  }
  function toast(text) {
    var t = el('toast');
    t.textContent = text;
    t.classList.remove('hidden');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () { t.classList.add('hidden'); }, 4600);
  }
  function fmtClock(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return (m < 10 ? '0' + m : '' + m) + ':' + (r < 10 ? '0' + r : '' + r);
  }

  function tickTimer() {
    var btn = el('play-btn');
    if (launchBase === null) return;
    btn.textContent = '试玩中… ' + fmtClock(Date.now() - launchBase);
  }

  function render() {
    if (!state || !state.ok) return;
    el('game-title').textContent = state.game.name || '我的游戏';
    el('version-chip').textContent = state.version_number > 0 ? ('第 ' + state.version_number + ' 版') : '还没写完第一版';

    var stagesBox = el('stages');
    stagesBox.replaceChildren();
    state.stage.stages.forEach(function (label, i) {
      var li = document.createElement('li');
      li.textContent = label;
      if (i < state.stage.index) li.className = 'done';
      if (i === state.stage.index) li.className = 'current';
      stagesBox.appendChild(li);
    });

    var lastPlay = '还没有试玩记录';
    if (state.last_playtest) {
      lastPlay = '上次试玩：' + state.last_playtest.fun + ' 分';
      if (state.playtest_delta !== null && state.playtest_delta !== undefined && state.last_playtest.fun !== undefined) {
        if (state.playtest_delta > 0) lastPlay += '（比上次 +' + state.playtest_delta + '）';
        else if (state.playtest_delta < 0) lastPlay += '（比上次 ' + state.playtest_delta + '）';
        else lastPlay += '（和上次一样）';
      }
    }
    el('last-play').textContent = lastPlay;

    if (state.error) {
      el('error-box').classList.remove('hidden');
      el('error-human').textContent = state.error.human || '上一次运行没有成功。';
      el('error-detail').textContent = state.error.detail || '';
    } else {
      el('error-box').classList.add('hidden');
    }

    var changesBox = el('changes');
    changesBox.replaceChildren();
    var changes = state.changes || [];
    if (!changes.length) {
      var emptyLi = document.createElement('li');
      emptyLi.className = 'empty muted';
      emptyLi.textContent = '还没写记录：下一轮改完，AI 会在这里写 1–3 条你能感觉到的变化。';
      changesBox.appendChild(emptyLi);
    } else {
      changes.slice(0, 3).forEach(function (line) {
        var li = document.createElement('li');
        li.textContent = line;
        changesBox.appendChild(li);
      });
    }

    var confBox = el('confidence');
    confBox.replaceChildren();
    (state.confidence || []).forEach(function (item) {
      var li = document.createElement('li');
      li.textContent = (item.ok ? '✓ ' : '… ') + item.label + (item.ok ? '' : '（还没确认）');
      li.className = item.ok ? 'ok' : 'no';
      confBox.appendChild(li);
    });

    var botBox = el('bot-summary');
    if (state.sim && state.sim.summary) {
      botBox.textContent = state.sim.summary;
      botBox.style.whiteSpace = 'pre-line';
    } else {
      botBox.textContent = '还没跑过机器人试跑。改完数值后让 AI 跑一局，就能看到能不能打完。';
    }

    var shotUrl = showingPrevious ? state.shots.previous : state.shots.latest;
    if (shotUrl) {
      el('shot-main').src = shotUrl;
      el('shot-main').classList.remove('hidden');
      el('shot-empty').classList.add('hidden');
      el('shot-caption').textContent = showingPrevious ? '这是上一版的样子' : '这是最新的样子';
    } else {
      el('shot-main').classList.add('hidden');
      el('shot-empty').classList.remove('hidden');
      el('shot-caption').textContent = '';
    }
    el('shot-toggle').disabled = !state.shots.previous;
    el('shot-toggle').textContent = showingPrevious ? '看最新画面' : '看上一版';

    var btnPlay = el('play-btn');
    var stale = state.stale || {};
    var rebuild = state.rebuild || {};
    var staleLabels = [];
    if (stale.build) staleLabels.push('这一版还没重新打包');
    if (stale.tests) staleLabels.push('这一版还没跑测试');
    if (stale.shots) staleLabels.push('这一版还没截图');
    if (rebuild.running) staleLabels.push('正在重新打包…');
    var staleChip = el('stale-chip');
    if (staleLabels.length) {
      staleChip.textContent = staleLabels.join(' · ');
      staleChip.classList.remove('hidden');
    } else {
      staleChip.textContent = '';
      staleChip.classList.add('hidden');
    }
    var rebuildLine = el('rebuild-line');
    if (stale.build) {
      if (rebuild.running) rebuildLine.textContent = '正在重新打包…好了会自动更新，先别试玩。';
      else if (rebuild.reason) rebuildLine.textContent = rebuild.reason;
      else if (rebuild.error) rebuildLine.textContent = '重新打包没成功：' + rebuild.error;
      else rebuildLine.textContent = '这一版还没重新打包，重新打包后才能试玩。';
    } else {
      rebuildLine.textContent = '';
    }
    if (state.launch && state.launch.active) {
      btnPlay.disabled = true;
      launchBase = state.launch.started_ms;
      el('play-timer').textContent = '玩完关掉游戏窗口，就会跳出来问你几个问题';
      tickTimer();
    } else if (stale.build || rebuild.running) {
      btnPlay.disabled = true;
      btnPlay.textContent = rebuild.running ? '正在重新打包…' : '要重新打包才能试玩';
      if (launchBase !== null) { launchBase = null; }
      el('play-timer').textContent = '';
    } else {
      btnPlay.disabled = false;
      btnPlay.textContent = '▶ 试玩';
      if (launchBase !== null) { launchBase = null; el('play-timer').textContent = ''; }
      if (state.launch && state.launch.finished_ms && state.launch.started_ms !== handledLaunchStart) {
        handledLaunchStart = state.launch.started_ms;
        openAsk();
      }
    }

    var restoreBtn = el('restore-btn');
    if (state.restore && state.restore.seq) {
      restoreBtn.disabled = false;
      restoreBtn.textContent = '↩ 回到上一版' + (state.restore.label ? '（' + state.restore.label + '）' : '');
    } else {
      restoreBtn.disabled = true;
      restoreBtn.textContent = '↩ 回到上一版';
    }

  }


  function refresh() {
    return fetchJson('/api/state').then(function (data) {
      state = data;
      render();
      schedulePoll();
      return data;
    });
  }

  function schedulePoll() {
    if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
    if (!state || !state.ok) return;
    var need = (state.stale && state.stale.build) || (state.rebuild && state.rebuild.running);
    if (need) {
      pollTimer = setTimeout(function () { refresh(); }, 2000);
    }
  }

  function sendInbox(text, kind) {
    var t = (text || '').trim();
    if (!t) { toast('先说一句想让游戏变成什么样吧'); return; }
    post('/api/inbox', { text: t, kind: kind || 'say' }).then(function (res) {
      if (res.ok) {
        el('say-input').value = '';
        toast(kind === 'fix' ? '已经告诉 AI 了：让它先修好上次的问题。' : '已记下：“' + t + '”。下一轮 AI 会照着改。');
        refresh();
      } else {
        toast(res.message || '没记上，再试一次');
      }
    });
  }

  function openAsk() {
    if (askOpen) return;
    askOpen = true;
    fun = 0;
    el('stars').querySelectorAll('button').forEach(function (b) { b.classList.remove('on'); });
    el('ask-stuck').value = '';
    el('ask-bored').value = '';
    el('ask-wish').value = '';
    el('ask-minutes').value = state && state.launch && state.launch.minutes ? state.launch.minutes : '';
    el('ask').classList.remove('hidden');
  }
  function closeAsk() {
    askOpen = false;
    el('ask').classList.add('hidden');
  }

  function submitAsk() {
    if (fun < 1) { toast('先点一下 1–5 分：好玩吗？'); return; }
    var minutesText = el('ask-minutes').value;
    var payload = {
      fun: fun,
      minutes: minutesText === '' ? null : Number(minutesText),
      stuck: el('ask-stuck').value.trim(),
      bored: el('ask-bored').value.trim(),
      wish: el('ask-wish').value.trim(),
      build_label: state.version_number > 0 ? ('第 ' + state.version_number + ' 版') : ''
    };
    post('/api/playtests', payload).then(function (res) {
      if (!res.ok) { toast(res.message || '没记上，再试一次'); return; }
      closeAsk();
      var msg = '记下了！这一局 ' + res.playtest.fun + ' 分';
      if (res.compare && res.compare.fun_before !== null && res.compare.fun_before !== undefined) {
        var d = res.compare.fun_after - res.compare.fun_before;
        if (d > 0) msg += '，比上次 +' + d;
        else if (d < 0) msg += '，比上次 ' + d;
        else msg += '，和上次一样';
      } else {
        msg += '（第一次试玩记录）';
      }
      toast(msg);
      refresh();
    });
  }

  el('play-btn').addEventListener('click', function () {
    if (!state) return;
    el('play-btn').disabled = true;
    el('play-btn').textContent = '正在打开游戏…';
    post('/api/launch', {}).then(function (res) {
      if (!res.ok) {
        toast(res.message || '没打开，再试一次');
        refresh();
        return;
      }
      refresh();
    });
  });
  el('restore-btn').addEventListener('click', function () {
    if (!state || !state.restore || !state.restore.seq) return;
    var ok = window.confirm('确定回到上一版吗？\\n现在的内容和刚才的试玩记录会先自动存进一份存档，不会丢。');
    if (!ok) return;
    post('/api/snapshots/restore', { seq: state.restore.seq }).then(function (res) {
      if (!res.ok) { toast(res.message || '没回退成功'); return; }
      toast(res.message || '已经回到上一版');
      refresh();
    });
  });
  el('share-btn').addEventListener('click', function () {
    toast('发给朋友：第一版先占个位置，很快就能用。');
  });
  el('shot-toggle').addEventListener('click', function () {
    showingPrevious = !showingPrevious;
    render();
  });
  el('fix-btn').addEventListener('click', function () {
    sendInbox('请修一下上次出错的地方', 'fix');
  });
  el('say-form').addEventListener('submit', function (e) {
    e.preventDefault();
    sendInbox(el('say-input').value, 'say');
  });
  el('stars').addEventListener('click', function (e) {
    var v = e.target && e.target.getAttribute ? e.target.getAttribute('data-v') : null;
    if (!v) return;
    fun = Number(v);
    el('stars').querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', Number(b.getAttribute('data-v')) <= fun);
    });
  });
  el('quick').querySelectorAll('button').forEach(function (b) {
    b.addEventListener('click', function () { sendInbox(b.textContent, 'say'); });
  });
  el('ask-submit').addEventListener('click', submitAsk);
  el('ask-later').addEventListener('click', closeAsk);

  setInterval(function () { if (launchBase !== null) tickTimer(); }, 500);
  setInterval(refresh, 2500);
  refresh();
})();
</script>
</body>
</html>`
}