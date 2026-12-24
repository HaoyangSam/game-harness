/**
 * Studio 的单页前端（零依赖、无外部资源、无构建）。
 * 通用样式、图标、背景与仪表在 ./studio-assets.mjs 里，这里只放这一页专用的布局、样式与交互。
 *
 * 约定：页面上只出现人话，不出现任何内部术语。
 * 注意：本文件用模板字符串拼 HTML，页面脚本（PAGE_SCRIPT）里不要用反引号与 ${} 插值。
 */
import { studioStyleSheet, studioIcon, STUDIO_LOGO_SVG, STUDIO_EMPTY_ART_SVG, STUDIO_AMBIENT_JS, STUDIO_GAUGE_JS } from './studio-assets.mjs'

const ico = studioIcon

const PAGE_CSS = `
/* ===== 骨架与实时背景 ===== */
body { overflow-x: hidden;
  background:
    radial-gradient(1100px 620px at 12% -12%, rgba(28, 58, 120, .55) 0%, transparent 62%),
    radial-gradient(900px 560px at 100% 0%, rgba(52, 38, 120, .45) 0%, transparent 58%),
    linear-gradient(180deg, var(--bg-1) 0%, var(--bg-0) 100%);
  background-attachment: fixed; }
#bg-grid, #bg-fx, #bg-glow { position: fixed; inset: 0; z-index: 0; pointer-events: none; }
#bg-grid { background-image: var(--studio-grid); background-size: 64px 64px; opacity: .9;
  -webkit-mask-image: radial-gradient(120% 90% at 50% 0%, #000 28%, transparent 86%);
  mask-image: radial-gradient(120% 90% at 50% 0%, #000 28%, transparent 86%); }
#bg-fx { width: 100%; height: 100%; filter: blur(36px) saturate(1.15); opacity: .85; }
#bg-glow { background: radial-gradient(520px circle at var(--mx, 50%) var(--my, 0%), rgba(86, 200, 255, .08), transparent 62%); }
.shell { position: relative; z-index: 1; max-width: 1500px; min-height: 100vh; margin: 0 auto; padding: 18px 22px 20px;
  display: flex; flex-direction: column; gap: 16px; }

/* ===== 顶栏：名字 / 阶段 / 上次试玩 ===== */
.topbar { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: "brand tools" "stages stages"; align-items: center; gap: 10px 18px; padding: 12px 18px 14px; }
.topbar nav { grid-area: stages; }
@media (max-width: 760px) { .topbar { grid-template-columns: minmax(0, 1fr); grid-template-areas: "brand" "tools" "stages"; } }
.brand { grid-area: brand; display: flex; align-items: center; gap: 14px; min-width: 0; }
.logo { flex: none; width: 46px; height: 46px; display: grid; place-items: center; border-radius: 14px; color: #04121f;
  background: linear-gradient(135deg, #7fdcff, #3d8bff); box-shadow: 0 8px 24px rgba(61, 139, 255, .45), inset 0 1px 0 rgba(255, 255, 255, .55); }
.studio-logo { width: 28px; height: 28px; }
.brand-main { min-width: 0; }
.brand-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.brand-row h1 { font-size: 24px; font-weight: 800; letter-spacing: .5px; line-height: 1.2; }
.brand-sub { margin-top: 4px; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.brand-sub:empty { display: none; }

.stages { display: flex; align-items: center; flex-wrap: wrap; }
.stages li { position: relative; display: flex; align-items: center; gap: 8px; padding: 7px 14px 7px 12px; border-radius: var(--radius-pill);
  color: var(--muted); font-size: 13.5px; font-weight: 600; white-space: nowrap; }
.stages li::before { content: ""; flex: none; width: 9px; height: 9px; border-radius: 50%; background: rgba(148, 180, 230, .3);
  box-shadow: 0 0 0 3px rgba(148, 180, 230, .1); }
.stages li + li { margin-left: 24px; }
.stages li + li::after { content: ""; position: absolute; left: -24px; top: 50%; width: 24px; height: 2px; margin-top: -1px;
  background: rgba(148, 180, 230, .18); }
.stages li.done { color: #b9f2d6; }
.stages li.done::before { background: var(--good); box-shadow: 0 0 0 3px rgba(61, 220, 151, .16); }
.stages li.done + li::after { background: linear-gradient(90deg, var(--good), rgba(148, 180, 230, .18)); }
.stages li.current { color: #06131f; background: linear-gradient(135deg, #ffe08a, #ffc857); box-shadow: 0 6px 20px rgba(255, 200, 87, .35); }
.stages li.current::before { background: #06131f; box-shadow: 0 0 0 3px rgba(6, 19, 31, .18); }

.top-tools { grid-area: tools; display: flex; align-items: center; gap: 10px; }
.score { display: flex; align-items: center; gap: 10px; padding: 5px 14px 5px 6px; border-radius: var(--radius-pill);
  border: 1px solid var(--line); background: rgba(0, 0, 0, .22); }
.score-text { display: flex; flex-direction: column; line-height: 1.25; }
.score-text b { font-size: 14px; }
.score-text span { font-size: 12px; }
.score-text .up { color: var(--good); }
.score-text .down { color: var(--bad); }

/* ===== 出错提示 ===== */
.alert { display: flex; flex-direction: column; gap: 10px; padding: 14px 16px; border-radius: var(--radius-lg);
  border: 1px solid rgba(255, 107, 107, .4); background: linear-gradient(180deg, rgba(66, 24, 30, .72), rgba(38, 14, 20, .64));
  -webkit-backdrop-filter: blur(var(--blur)); backdrop-filter: blur(var(--blur)); }
.alert-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
.alert-msg { display: flex; align-items: flex-start; gap: 10px; font-size: 15.5px; color: #ffd9d9; }
.alert-msg .ico { color: var(--bad); margin-top: 3px; }
.alert details { color: var(--text-dim); font-size: 13px; }
.alert summary { cursor: pointer; user-select: none; }
.alert pre { margin: 8px 0 0; padding: 10px 12px; max-height: 220px; overflow: auto; white-space: pre-wrap; word-break: break-all;
  border-radius: var(--radius-sm); background: rgba(8, 4, 6, .6); border: 1px solid rgba(255, 107, 107, .2);
  font-family: var(--mono); font-size: 12.5px; color: #e2c4c6; }

/* ===== 两栏主体 ===== */
.main { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 16px; align-items: start; }
.col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
@media (max-width: 1120px) { .main { grid-template-columns: minmax(0, 1fr); } }

/* ===== 画面区：单图 / 滑动对比 / 左右分屏 / 参考线 ===== */
.stage-panel { overflow: hidden; }
.stage-tools { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.vp { position: relative; margin: 0 14px 12px; border-radius: var(--radius-lg); overflow: hidden; border: 1px solid rgba(148, 180, 230, .18);
  background: radial-gradient(120% 90% at 50% 0%, #0d1626 0%, #05080f 72%); }
.vp-canvas { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); width: min(100%, calc(54vh * 16 / 9)); margin: 0 auto; aspect-ratio: 16 / 9;
  user-select: none; -webkit-user-select: none; touch-action: pan-y; }
.vp-cell { position: relative; grid-area: 1 / 1; min-width: 0; min-height: 0; overflow: hidden; }
.vp-cell img { width: 100%; height: 100%; object-fit: contain; }
.vp[data-view="latest"] .vp-cell-prev, .vp[data-view="previous"] .vp-cell-latest { display: none; }
.vp[data-view="compare"] .vp-canvas { cursor: ew-resize; }
.vp[data-view="compare"] .vp-cell-latest { clip-path: inset(0 calc(100% - var(--split, 50%)) 0 0); }
.vp[data-view="split"] .vp-canvas { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; padding: 10px; aspect-ratio: 32 / 9; width: min(100%, calc(54vh * 32 / 9)); }
.vp[data-view="split"] .vp-cell { grid-area: auto; border-radius: var(--radius-md); border: 1px solid rgba(148, 180, 230, .16); background: #05080f; }
.vp[data-view="split"] .vp-cell-latest { grid-column: 1; grid-row: 1; }
.vp[data-view="split"] .vp-cell-prev { grid-column: 2; grid-row: 1; }
.vp[data-view="split"] .vp-guides { display: none; }

.vp-divider { position: absolute; top: 0; bottom: 0; left: var(--split, 50%); z-index: 3; display: none; width: 2px; margin-left: -1px;
  background: linear-gradient(180deg, transparent, rgba(127, 220, 255, .9) 18%, rgba(127, 220, 255, .9) 82%, transparent);
  box-shadow: 0 0 18px rgba(86, 200, 255, .6); }
.vp[data-view="compare"] .vp-divider { display: block; }
.vp-divider::before { content: ""; position: absolute; inset: 0 -16px; }
.vp-divider i { position: absolute; left: 50%; top: 50%; width: 38px; height: 38px; margin: -19px 0 0 -19px; border-radius: 50%;
  background: rgba(10, 18, 32, .92); border: 1px solid rgba(127, 220, 255, .8); box-shadow: 0 6px 20px rgba(0, 0, 0, .5); }
.vp-divider i::before, .vp-divider i::after { content: ""; position: absolute; top: 50%; width: 7px; height: 7px; margin-top: -3.5px;
  border: solid #bfe9ff; border-width: 2px 0 0 2px; }
.vp-divider i::before { left: 9px; transform: rotate(-45deg); }
.vp-divider i::after { right: 9px; transform: rotate(135deg); }

.vp-guides { position: absolute; inset: 0; z-index: 2; width: 100%; height: 100%; pointer-events: none; fill: none; stroke: rgba(127, 220, 255, .6); stroke-width: 1.5; }
.vp-guides g { display: none; }
.vp[data-guide="thirds"] .g-thirds, .vp[data-guide="safe"] .g-safe, .vp[data-guide="center"] .g-center { display: inline; }
.vp-hud { position: absolute; inset: 10px; z-index: 2; pointer-events: none; }
.vp-hud::before, .vp-hud::after, .vp-hud span::before, .vp-hud span::after { content: ""; position: absolute; width: 22px; height: 22px;
  border: 2px solid rgba(127, 220, 255, .75); }
.vp-hud::before { left: 0; top: 0; border-right: 0; border-bottom: 0; border-top-left-radius: 8px; }
.vp-hud::after { right: 0; bottom: 0; border-left: 0; border-top: 0; border-bottom-right-radius: 8px; }
.vp-hud span::before { right: 0; top: 0; border-left: 0; border-bottom: 0; border-top-right-radius: 8px; }
.vp-hud span::after { left: 0; bottom: 0; border-right: 0; border-top: 0; border-bottom-left-radius: 8px; }
.vp-tags { position: absolute; left: 18px; right: 18px; top: 18px; z-index: 3; display: flex; justify-content: space-between; pointer-events: none; }
.vp[data-view="latest"] .vp-tags, .vp[data-view="previous"] .vp-tags { justify-content: flex-start; }
.vp[data-view="latest"] .vp-tag-prev, .vp[data-view="previous"] .vp-tag-latest { display: none; }
.vp-tag { padding: 3px 10px; border-radius: var(--radius-pill); font-size: 12px; font-weight: 700; color: var(--text-dim);
  background: rgba(6, 12, 22, .74); border: 1px solid var(--line); -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); }
.vp-tag-latest { color: #bfe9ff; border-color: rgba(86, 200, 255, .4); }
.vp:not(.has-shot) .vp-tags { display: none; }

.vp-empty { position: absolute; inset: 0; z-index: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px;
  padding: 24px; text-align: center; color: var(--text-dim); line-height: 1.8; }
.vp.has-shot .vp-empty { display: none; }
.empty-art { width: min(400px, 68%); height: auto; color: #56c8ff; }
.empty-scan { animation: studio-scan 3.6s linear infinite; }
@keyframes studio-scan { 0% { transform: translateY(0); opacity: 0; } 8% { opacity: .85; } 92% { opacity: .85; } 100% { transform: translateY(360px); opacity: 0; } }
.vp-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 0 16px 14px; font-size: 13px; }

/* ===== 这一轮改了什么 / 许愿池 ===== */
.change-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.change { display: flex; gap: 10px; padding: 10px 12px; border-radius: var(--radius-md); background: rgba(255, 255, 255, .04);
  border: 1px solid rgba(148, 180, 230, .1); font-size: 14.5px; line-height: 1.5; }
.change-no { flex: none; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 50%; font-size: 12px; font-weight: 700;
  color: #04121f; background: linear-gradient(135deg, #ffe08a, #ffc857); }
.change.empty { grid-column: 1 / -1; color: var(--muted); font-size: 14px; }
.wish-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.wish-col { padding: 12px 14px; border-radius: var(--radius-md); background: rgba(255, 255, 255, .035); border: 1px solid rgba(148, 180, 230, .1); }
.wish-col h3 { display: inline-block; margin-bottom: 6px; padding: 2px 10px; border-radius: var(--radius-pill); font-size: 13px; font-weight: 700; }
.wish-col:nth-child(1) h3 { color: #b7f5d6; background: rgba(61, 220, 151, .12); border: 1px solid rgba(61, 220, 151, .3); }
.wish-col:nth-child(2) h3 { color: #cdd6ff; background: rgba(143, 123, 255, .14); border: 1px solid rgba(143, 123, 255, .3); }
.wish-col:nth-child(3) h3 { color: #ffe2a6; background: rgba(255, 200, 87, .12); border: 1px solid rgba(255, 200, 87, .3); }
.wish-col p { font-size: 13.5px; line-height: 1.6; color: var(--text-dim); }
.wish-note { margin-top: 10px; font-size: 13px; line-height: 1.6; }
@media (max-width: 820px) { .change-grid, .wish-grid { grid-template-columns: minmax(0, 1fr); } }

/* ===== 右栏：动手 / 已确认 / 机器人试跑 / 版本时间线 ===== */
.actions { display: flex; flex-direction: column; gap: 10px; }
.actions-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.actions-row .btn { padding-left: 10px; padding-right: 10px; font-size: 14px; }
.round-btn { letter-spacing: .2px; }
.round-btn.ready { color: #06131f; border-color: transparent; background: linear-gradient(135deg, #ffe08a, #ffc857);
  box-shadow: 0 10px 28px rgba(255, 200, 87, .35), inset 0 1px 0 rgba(255, 255, 255, .45); }
.round-btn.ready:hover { filter: brightness(1.04); }
.round-hint { font-size: 12.5px; line-height: 1.55; color: var(--text-dim); word-break: break-word; }
.round-hint.warn { color: var(--warn); }
#rebuild-line { font-size: 13px; line-height: 1.5; color: var(--warn); }
#play-timer { font-size: 12.5px; }
.conf-body { display: flex; align-items: center; gap: 16px; }
.conf-list { flex: 1; min-width: 0; }
.conf-list li { display: flex; align-items: center; gap: 8px; padding: 4px 0; font-size: 14px; }
.conf-mark { flex: none; width: 18px; text-align: center; font-weight: 800; }
.conf-list li.ok { color: #d9f7e8; }
.conf-list li.ok .conf-mark { color: var(--good); }
.conf-list li.no { color: var(--text-dim); }
.conf-list li.no .conf-mark { color: var(--warn); }
.doctor-list { margin-top: 12px; }
.doctor-list li { display: flex; gap: 10px; padding: 10px 0; border-top: 1px solid rgba(148, 180, 230, .1); }
.doctor-list li:first-child { border-top: 0; }
.doctor-list .conf-mark { margin-top: 2px; }
.doctor-list li.ok .conf-mark { color: var(--good); }
.doctor-list li.no .conf-mark { color: var(--warn); }
.doctor-body b { display: block; font-size: 15px; }
.doctor-body .muted { font-size: 13px; word-break: break-all; }

#bot-summary { white-space: pre-line; font-size: 13.5px; line-height: 1.6; }
.bot-note { margin-top: 10px; font-size: 12.5px; line-height: 1.55; color: var(--text-dim); }
.bot-note.warn { color: var(--warn); }
.bot-rules { margin-top: 8px; font-size: 12.5px; line-height: 1.6; color: var(--text-dim); }
.bot-rules li::before { content: "· "; color: var(--warn); }
.bot-rules li.ok::before { color: var(--good); content: "✓ "; }
.export-line { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 2px; font-size: 12.5px; line-height: 1.5; }
.export-line span { min-width: 0; word-break: break-all; flex: 1 1 180px; }
.ai-command { margin-top: 9px; padding: 9px 10px; border-radius: var(--radius-md); border: 1px solid rgba(86, 200, 255, .32); background: rgba(8, 22, 40, .55); }
.ai-command-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 6px; font-size: 13px; color: #cfe9ff; }
.ai-command-text { width: 100%; min-height: 62px; resize: vertical; padding: 8px 10px; font-size: 12.5px; line-height: 1.55; color: var(--text-dim); background: rgba(0, 0, 0, .25); border: 1px solid var(--line); border-radius: var(--radius-sm); font-family: var(--mono); }
.bot-line { display: flex; align-items: center; gap: 10px; margin-top: 10px; font-size: 13px; }
.bot-line .meter { flex: 1; }
.bot-line b { font-variant-numeric: tabular-nums; }
.tag-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.tag-row .chip { padding: 2px 9px; font-size: 12px; }
.bot-seed { margin-top: 10px; font-size: 12px; }

.timeline { display: flex; flex-direction: column; gap: 12px; }
.tl-item { position: relative; display: flex; gap: 12px; }
.tl-item::before { content: ""; position: absolute; left: 5px; top: 16px; bottom: -14px; width: 2px; background: rgba(148, 180, 230, .16); }
.tl-item:last-child::before { display: none; }
.tl-dot { flex: none; width: 12px; height: 12px; margin-top: 4px; border-radius: 50%; background: rgba(148, 180, 230, .35);
  box-shadow: 0 0 0 3px rgba(148, 180, 230, .1); }
.tl-item.current .tl-dot { background: var(--accent); box-shadow: 0 0 0 3px rgba(86, 200, 255, .2), 0 0 12px rgba(86, 200, 255, .7); }
.tl-main { flex: 1; min-width: 0; }
.tl-head { display: flex; align-items: baseline; gap: 8px; }
.tl-head b { font-size: 14px; }
.tl-head .muted { font-size: 12px; font-variant-numeric: tabular-nums; }
.tl-title { font-size: 13.5px; color: var(--text-dim); }
.tl-sum li { font-size: 12.5px; line-height: 1.5; color: var(--muted); }
.tl-sum li::before { content: "· "; color: var(--accent); }
.tl-empty { font-size: 13px; }

/* ===== 吸底输入条 ===== */
.composer { position: sticky; bottom: 14px; z-index: 20; padding: 10px 14px 8px; border-radius: var(--radius-xl); }
.composer-main { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.quick { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.quick-label { margin-right: 2px; font-size: 12.5px; color: var(--muted); }
.say-form { display: flex; align-items: center; gap: 10px; flex: 1 1 320px; min-width: 0; }
.say-form .field { flex: 1; min-width: 0; padding: 10px 13px; font-size: 15.5px; }
.composer-status { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 8px; padding-top: 7px;
  border-top: 1px solid rgba(148, 180, 230, .1); font-size: 12px; }
.status-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--good); box-shadow: 0 0 0 3px rgba(61, 220, 151, .18);
  animation: studio-pulse 2.4s ease-in-out infinite; }
.status-dot.off { background: var(--bad); box-shadow: 0 0 0 3px rgba(255, 107, 107, .18); animation: none; }
@keyframes studio-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .45; } }
.pulse { flex: none; width: 120px; height: 22px; }
.status-spacer { flex: 1; }
.kbd-hint { display: inline-flex; align-items: center; gap: 6px; }
@media (max-width: 820px) { .kbd-hint { display: none; } }

/* ===== 试玩四问 / 快捷键 ===== */
.q { margin-top: 16px; }
.q-title { display: block; margin-bottom: 6px; font-size: 14.5px; font-weight: 600; color: #dcebff; }
.stars { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.stars button { width: 48px; height: 44px; border-radius: var(--radius-md); border: 1px solid var(--line); background: rgba(255, 255, 255, .05);
  font-size: 17px; font-weight: 700; transition: background .16s, border-color .16s, color .16s; }
.stars button:hover { border-color: var(--gold); }
.stars button.on { color: #1b1502; border-color: var(--gold); background: linear-gradient(135deg, #ffe08a, #ffc857); }
.stars .hint { margin-left: 6px; font-size: 13px; color: var(--muted); }
.modal-actions { display: flex; align-items: center; justify-content: flex-end; gap: 10px; flex-wrap: wrap; margin-top: 20px; }
.minutes { display: flex; align-items: center; gap: 8px; margin-right: auto; font-size: 14px; color: var(--muted); }
.minutes .field { width: 84px; padding: 7px 9px; }
.help-list { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 18px; margin-top: 14px; }
.help-list li { display: flex; align-items: center; gap: 10px; font-size: 14px; color: var(--text-dim); }
@media (max-width: 560px) { .help-list { grid-template-columns: 1fr; } }
`

const PAGE_MARKUP = `
<div id="bg-grid" aria-hidden="true"></div>
<canvas id="bg-fx" aria-hidden="true"></canvas>
<div id="bg-glow" aria-hidden="true"></div>

<div class="shell">
  <header class="topbar glass">
    <div class="brand">
      <div class="logo">${STUDIO_LOGO_SVG}</div>
      <div class="brand-main">
        <div class="brand-row">
          <h1 id="game-title">我的游戏</h1>
          <span id="version-chip" class="chip chip-accent">第 0 版</span>
          <span id="stale-chip" class="badge badge-warn hidden"></span>
        </div>
        <div class="brand-sub"><span id="game-sub" class="muted"></span></div>
      </div>
    </div>
    <nav aria-label="进度"><ol id="stages" class="stages"></ol></nav>
    <div class="top-tools">
      <div class="score" id="score-pill" title="上次试玩打分">
        <div class="ring" style="--ring-size:46px"><canvas id="score-ring"></canvas><span class="ring-label" id="score-ring-label">–</span></div>
        <div class="score-text"><b id="score-value">还没有试玩记录</b><span id="score-delta" class="muted"></span></div>
      </div>
      <button type="button" class="btn btn-ghost btn-sm" id="doctor-btn">${ico('shield')}<span>环境自检</span></button>
      <button type="button" class="btn btn-ghost btn-sm" id="help-btn" aria-label="快捷键" title="快捷键">${ico('keyboard')}</button>
    </div>
  </header>

  <div id="error-box" class="alert hidden" role="alert">
    <div class="alert-row">
      <div class="alert-msg">${ico('alert')}<span id="error-human"></span></div>
      <button type="button" id="fix-btn" class="btn btn-danger btn-sm">${ico('wrench')}<span>让 AI 修</span></button>
    </div>
    <details>
      <summary>给懂技术的人看</summary>
      <pre id="error-detail"></pre>
    </details>
  </div>

  <main class="main">
    <div class="col">
      <section class="panel glass stage-panel">
        <div class="panel-head">
          <div class="seg" id="view-tabs" role="tablist" aria-label="画面显示方式">
            <button type="button" role="tab" data-view="latest" class="on">最新画面</button>
            <button type="button" role="tab" data-view="previous">上一版</button>
            <button type="button" role="tab" data-view="compare">${ico('compare')}滑动对比</button>
            <button type="button" role="tab" data-view="split">${ico('split')}左右分屏</button>
          </div>
          <div class="stage-tools">
            <button type="button" class="btn btn-ghost btn-xs" id="guide-btn" title="切换参考线（L）">${ico('grid')}<span id="guide-label">参考线</span></button>
            <button type="button" class="btn btn-ghost btn-xs" id="shot-toggle" disabled>${ico('history')}<span id="shot-toggle-label">看上一版</span></button>
          </div>
        </div>
        <div class="vp" id="viewport" data-view="latest" data-guide="off">
          <div class="vp-canvas" id="vp-canvas">
            <div class="vp-cell vp-cell-prev"><img id="shot-prev" alt="上一版的游戏画面" class="hidden"></div>
            <div class="vp-cell vp-cell-latest"><img id="shot-main" alt="游戏画面" class="hidden"></div>
            <div class="vp-divider" id="vp-divider" role="slider" tabindex="0" aria-label="左右拖动比较两个版本" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50"><i></i></div>
            <svg class="vp-guides" viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden="true">
              <g class="g-thirds"><path d="M533.3 0v900M1066.7 0v900M0 300h1600M0 600h1600"/></g>
              <g class="g-safe"><rect x="160" y="90" width="1280" height="720" rx="8"/><path d="M800 410v80M760 450h80"/></g>
              <g class="g-center"><path d="M800 0v900M0 450h1600"/></g>
            </svg>
            <div class="vp-hud" aria-hidden="true"><span></span></div>
            <div class="vp-tags" aria-hidden="true"><span class="vp-tag vp-tag-latest">最新</span><span class="vp-tag vp-tag-prev">上一版</span></div>
          </div>
          <div id="shot-empty" class="vp-empty">
            ${STUDIO_EMPTY_ART_SVG}
            <div>还没有游戏截图。<br>让 AI 打包一次并截一张图，这里就会出现画面。</div>
          </div>
        </div>
        <div class="vp-foot"><span id="shot-caption" class="muted"></span><span id="shot-meta" class="muted"></span></div>
      </section>

      <section class="panel glass">
        <div class="panel-head">
          <div class="panel-title">${ico('sparkle')}<span>这一轮改了什么</span></div>
          <span id="changes-meta" class="muted"></span>
        </div>
        <div class="panel-body"><ol id="changes" class="change-grid"></ol></div>
      </section>

      <section class="panel glass" id="wish-pool">
        <div class="panel-head">
          <div class="panel-title">${ico('star')}<span>许愿池</span></div>
          <span class="muted">想加什么都先说一句记进来；每一版只挑一个愿望动手，其它先排队。</span>
        </div>
        <div class="panel-body">
          <div class="wish-grid">
            <div class="wish-col"><h3>今天做</h3><p>3D 小场景（固定相机、方块美术）、一个核心循环、升级 / 拾取 / 敌人 AI、存档、菜单、音效开关</p></div>
            <div class="wish-col"><h3>以后做</h3><p>第三人称跟随镜头、简单过场镜头、更好看的美术、多关卡</p></div>
            <div class="wish-col"><h3>换个做法</h3><p>联机先做本地双人 / 热座 / 本地排行榜；大场面 CG 先做开场镜头 / 过场 / 几秒动画；开放世界先做一张图一个场景</p></div>
          </div>
          <p class="muted wish-note">刚开工时 AI 会先问三件事：最像哪款游戏？10 分钟里想玩到什么？哪件事最不能少？然后给你一张人话范围卡（第一版做什么 / 不做什么 / 怎么算完成 / 大概几分钟能玩）。</p>
        </div>
      </section>
    </div>

    <aside class="col">
      <section class="panel glass">
        <div class="panel-head">
          <div class="panel-title">${ico('play')}<span>动手</span></div>
          <span id="play-timer" class="muted"></span>
        </div>
        <div class="panel-body actions">
          <button type="button" id="round-btn" class="btn btn-lg btn-block round-btn"><span id="round-label">按我说的改一轮</span></button>
          <div id="round-hint" class="round-hint hidden"></div>
          <button type="button" id="play-btn" class="btn btn-primary btn-lg btn-block"><span id="play-label">▶ 试玩</span></button>
          <div class="actions-row">
            <button type="button" id="restore-btn" class="btn btn-ghost" disabled><span id="restore-label">↩ 回到上一版</span></button>
            <button type="button" id="share-btn" class="btn btn-ghost">${ico('share')}<span id="share-label">发给朋友</span></button>
          </div>
          <div id="export-line" class="export-line hidden"><span id="export-text" class="muted"></span><button type="button" id="open-folder-btn" class="btn btn-ghost btn-xs">打开文件夹</button></div>
          <div id="rebuild-line" class="hidden"></div>
        </div>
      </section>

      <section class="panel glass">
        <div class="panel-head">
          <div class="panel-title">${ico('shield')}<span>已确认</span></div>
          <span id="conf-meta" class="muted"></span>
        </div>
        <div class="panel-body conf-body">
          <div class="ring" style="--ring-size:66px"><canvas id="conf-ring"></canvas><span class="ring-label" id="conf-ring-label">0/4</span></div>
          <ul id="confidence" class="conf-list"></ul>
        </div>
      </section>

      <section class="panel glass" id="bot-card">
        <div class="panel-head">
          <div class="panel-title">${ico('bot')}<span>机器人试跑</span></div>
          <span id="bot-outcome" class="badge hidden"></span>
        </div>
        <div class="panel-body">
          <div id="bot-summary" class="muted">还没跑过机器人试跑。改完数值后让 AI 跑几局，就能看到这一版达不达标。</div>
          <div id="bot-detail" class="hidden">
            <div class="kpi-grid" id="bot-kpis"></div>
            <div id="bot-fresh" class="bot-note"></div>
            <ul id="bot-rules" class="bot-rules"></ul>
          </div>
        </div>
      </section>

      <section class="panel glass" id="timeline-card">
        <div class="panel-head">
          <div class="panel-title">${ico('history')}<span>版本时间线</span></div>
          <span id="timeline-meta" class="muted"></span>
        </div>
        <div class="panel-body"><ol id="timeline" class="timeline"></ol></div>
      </section>
    </aside>
  </main>

  <footer class="composer glass-strong">
    <div class="composer-main">
      <div class="quick" id="quick">
        <span class="quick-label">一句话反馈：</span>
        <button type="button" class="chip-btn">太难了</button>
        <button type="button" class="chip-btn">太简单了</button>
        <button type="button" class="chip-btn">加个新东西</button>
        <button type="button" class="chip-btn">挺好</button>
      </div>
      <form id="say-form" class="say-form">
        <input id="say-input" class="field" placeholder="想让游戏哪里不一样？说一句就行，比如：怪太多了" autocomplete="off" aria-label="想对 AI 说的话">
        <button type="submit" class="btn btn-primary">${ico('send')}<span>说给 AI 听</span></button>
      </form>
    </div>
    <div id="ai-command" class="ai-command hidden">
      <div class="ai-command-head"><b>把下面这段话复制给 AI，让它改下一轮：</b><button type="button" id="copy-command" class="btn btn-ghost btn-xs">复制指令</button></div>
      <textarea id="ai-command-text" class="ai-command-text" readonly rows="3" aria-label="可直接粘贴给 AI 的指令"></textarea>
    </div>
    <div class="composer-status">
      <span class="status-dot" id="status-dot"></span>
      <span id="status-text" class="muted">正在连接本地服务…</span>
      <canvas id="pulse" class="pulse" aria-hidden="true"></canvas>
      <span class="status-spacer"></span>
      <span id="inbox-count" class="muted"></span>
      <span class="muted kbd-hint"><kbd>/</kbd>说一句话<kbd>P</kbd>试玩<kbd>C</kbd>对比<kbd>L</kbd>参考线</span>
    </div>
  </footer>
</div>

<div id="toast" class="toast hidden" role="status"></div>

<div id="ask" class="modal hidden">
  <div class="modal-card glass-strong" role="dialog" aria-modal="true" aria-labelledby="ask-title">
    <div class="modal-head"><h2 id="ask-title">试玩回来啦！这一局感觉怎么样？</h2></div>
    <div class="muted">随便答几句就行，答完 AI 下一轮就照着改。</div>

    <div class="q">
      <span class="q-title">1. 好玩吗？（点一个分数）</span>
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
      <textarea id="ask-stuck" class="field" placeholder="比如：不知道往哪走、被围住跑不掉…"></textarea>
    </div>
    <div class="q">
      <label class="q-title" for="ask-bored">3. 哪里无聊，或者太难了？</label>
      <textarea id="ask-bored" class="field" placeholder="比如：一直站着不动也没事、怪太肉打不动…"></textarea>
    </div>
    <div class="q">
      <label class="q-title" for="ask-wish">4. 最想改的一件事是什么？</label>
      <textarea id="ask-wish" class="field" placeholder="只写一件最想改的就行，比如：加一种会远程打的怪"></textarea>
    </div>

    <div class="modal-actions">
      <span class="minutes">这一局玩了 <input id="ask-minutes" class="field" type="number" step="0.1" min="0" max="600" placeholder="分钟"> 分钟</span>
      <button type="button" id="ask-later" class="btn btn-ghost">等会再说</button>
      <button type="button" id="ask-submit" class="btn btn-primary">记下来</button>
    </div>
  </div>
</div>

<div id="doctor" class="modal hidden">
  <div class="modal-card glass-strong" role="dialog" aria-modal="true" aria-labelledby="doctor-title">
    <div class="modal-head">
      <h2 id="doctor-title">环境自检</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close="doctor">${ico('close')}<span>关闭</span></button>
    </div>
    <div class="muted">四项都打勾，才算这台电脑准备好了。</div>
    <ul id="doctor-list" class="doctor-list"></ul>
  </div>
</div>

<div id="help" class="modal hidden">
  <div class="modal-card glass-strong" role="dialog" aria-modal="true" aria-labelledby="help-title">
    <div class="modal-head">
      <h2 id="help-title">快捷键</h2>
      <button type="button" class="btn btn-ghost btn-xs" data-close="help">${ico('close')}<span>关闭</span></button>
    </div>
    <div class="muted">手不离开键盘也能把一轮做完。</div>
    <ul class="help-list">
      <li><kbd>/</kbd>跳到输入框说一句</li>
      <li><kbd>P</kbd>试玩</li>
      <li><kbd>R</kbd>回到上一版</li>
      <li><kbd>C</kbd>滑动对比 / 收起</li>
      <li><kbd>L</kbd>切换参考线</li>
      <li><kbd>D</kbd>环境自检</li>
      <li><kbd>?</kbd>打开这张表</li>
      <li><kbd>Esc</kbd>关掉弹窗</li>
    </ul>
  </div>
</div>
`

const PAGE_SCRIPT = `
(function () {
  var state = null;
  var view = 'latest';
  var guide = 'off';
  var splitPct = 50;
  var askOpen = false;
  var doctorOpen = false;
  var helpOpen = false;
  var handledLaunchStart = null;
  var fun = 0;
  var launchBase = null;
  var pollTimer = null;
  var timelineData = null;
  var refreshCount = 0;
  var latencies = [];
  var broken = { latest: false, previous: false };
  var shotSeen = { latest: '', previous: '' };
  var cache = {};
  var exporting = false;
  var roundWatchingId = null;
  var roundWasRunning = false;
  var roundPosting = false;
  var GUIDE_ORDER = ['off', 'thirds', 'safe', 'center'];
  var GUIDE_LABEL = { off: '参考线', thirds: '参考线：九宫格', safe: '参考线：安全区', center: '参考线：中心十字' };

  function el(id) { return document.getElementById(id); }
  function setText(id, text) { var node = el(id); if (node && node.textContent !== text) node.textContent = text; }
  function setHidden(id, hidden) { var node = el(id); if (node) node.classList.toggle('hidden', !!hidden); }
  function setDisabled(id, disabled) { var node = el(id); if (node) node.disabled = !!disabled; }
  function make(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }
  function sig(value) { try { return JSON.stringify(value); } catch (e) { return String(value); } }
  function changed(key, value) { if (cache[key] === value) return false; cache[key] = value; return true; }
  function setSrc(id, url) {
    var img = el(id);
    if (!img) return;
    if (!url) { img.removeAttribute('src'); return; }
    if (img.getAttribute('src') !== url) img.setAttribute('src', url);
  }
  function fmtClock(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return (m < 10 ? '0' + m : '' + m) + ':' + (r < 10 ? '0' + r : '' + r);
  }
  function fmtTime(iso) { return iso ? String(iso).replace('T', ' ').slice(5, 16) : ''; }
  function fmtBytes(n) {
    if (!n) return '0 KB';
    if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
  }

  function fetchJson(url, opts) {
    var t0 = Date.now();
    return fetch(url, opts || {}).then(function (r) {
      return r.json().catch(function () { return { ok: false, message: '返回内容看不懂' }; });
    }).then(function (data) {
      if (url === '/api/state') {
        latencies.push(Date.now() - t0);
        if (latencies.length > 30) latencies.shift();
      }
      return data;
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
  function tickTimer() {
    if (launchBase === null) return;
    setText('play-label', '试玩中… ' + fmtClock(Date.now() - launchBase));
  }

  /* ---------- 画面区 ---------- */
  function setView(name) {
    var shots = (state && state.shots) || {};
    if (name !== 'latest' && !shots.previous) name = 'latest';
    view = name;
    if (state) renderViewport();
  }
  function cycleGuide() {
    guide = GUIDE_ORDER[(GUIDE_ORDER.indexOf(guide) + 1) % GUIDE_ORDER.length];
    if (state) renderViewport();
  }
  function setSplit(pct) {
    splitPct = Math.max(0, Math.min(100, pct));
    el('viewport').style.setProperty('--split', splitPct.toFixed(2) + '%');
    el('vp-divider').setAttribute('aria-valuenow', String(Math.round(splitPct)));
  }
  function renderViewport() {
    var shots = state.shots || {};
    if (shots.latest !== shotSeen.latest) { shotSeen.latest = shots.latest || ''; broken.latest = false; }
    if (shots.previous !== shotSeen.previous) { shotSeen.previous = shots.previous || ''; broken.previous = false; }
    var latest = shots.latest && !broken.latest ? shots.latest : null;
    var previous = shots.previous && !broken.previous ? shots.previous : null;
    if (view !== 'latest' && !previous) view = 'latest';

    var vp = el('viewport');
    vp.setAttribute('data-view', view);
    vp.setAttribute('data-guide', guide);
    vp.classList.toggle('has-shot', !!(latest || previous));
    setSrc('shot-main', latest);
    setSrc('shot-prev', previous);
    el('shot-main').classList.toggle('hidden', !latest);
    el('shot-prev').classList.toggle('hidden', !previous);

    var caption = '';
    if (view === 'latest') caption = latest ? '这是最新的样子' : '';
    else if (view === 'previous') caption = '这是上一版的样子';
    else if (view === 'compare') caption = '左边最新 · 右边上一版 · 拖动中间那条线比较';
    else caption = '左边最新 · 右边上一版';
    setText('shot-caption', caption);
    setText('shot-meta', shots.count ? ('一共 ' + shots.count + ' 张画面') : '');

    var tabs = el('view-tabs').querySelectorAll('button');
    for (var i = 0; i < tabs.length; i++) {
      var name = tabs[i].getAttribute('data-view');
      tabs[i].classList.toggle('on', name === view);
      tabs[i].disabled = name !== 'latest' && !previous;
      tabs[i].setAttribute('aria-selected', name === view ? 'true' : 'false');
    }
    setDisabled('shot-toggle', !previous);
    setText('shot-toggle-label', view === 'previous' ? '看最新画面' : '看上一版');
    setText('guide-label', GUIDE_LABEL[guide]);
  }

  /* ---------- 顶栏 ---------- */
  function renderHeader() {
    setText('game-title', state.game.name || '我的游戏');
    setText('version-chip', state.version_number > 0 ? ('第 ' + state.version_number + ' 版') : '还没写完第一版');
    setText('game-sub', [state.game.genre, state.game.core_loop].filter(Boolean).join(' · '));

    if (changed('stages', sig(state.stage.stages) + '|' + state.stage.index)) {
      var stagesBox = el('stages');
      stagesBox.replaceChildren();
      state.stage.stages.forEach(function (label, i) {
        var li = make('li', i < state.stage.index ? 'done' : (i === state.stage.index ? 'current' : ''), label);
        if (i === state.stage.index) li.setAttribute('aria-current', 'step');
        stagesBox.appendChild(li);
      });
    }

    var lp = state.last_playtest;
    if (changed('score', sig([lp ? lp.fun : null, state.playtest_delta]))) {
      var d = state.playtest_delta;
      var hasDelta = !!lp && d !== null && d !== undefined;
      setText('score-value', lp ? ('上次试玩 ' + lp.fun + ' 分') : '还没有试玩记录');
      setText('score-delta', hasDelta ? (d > 0 ? ('比上次 +' + d) : (d < 0 ? ('比上次 ' + d) : '和上次一样')) : '');
      el('score-delta').className = 'muted' + (hasDelta && d > 0 ? ' up' : (hasDelta && d < 0 ? ' down' : ''));
      setText('score-ring-label', lp ? String(lp.fun) : '–');
      window.StudioGauge.ring(el('score-ring'), lp ? lp.fun / 5 : 0, { size: 46, thickness: 4, from: '#ffe08a', to: '#ff9f43', glow: 'rgba(255,200,87,.55)' });
    }
  }

  /* ---------- 这一轮改了什么 / 已确认 ---------- */
  function renderChanges() {
    var changes = state.changes || [];
    if (!changed('changes', sig(changes) + '|' + state.version_number)) return;
    var box = el('changes');
    box.replaceChildren();
    if (!changes.length) {
      box.appendChild(make('li', 'change empty', '还没写记录：下一轮改完，AI 会在这里写 1–3 条你能感觉到的变化。'));
    } else {
      changes.slice(0, 3).forEach(function (line, i) {
        var li = make('li', 'change');
        li.appendChild(make('span', 'change-no', String(i + 1)));
        li.appendChild(make('span', 'change-text', line));
        box.appendChild(li);
      });
    }
    setText('changes-meta', state.version_number > 0 ? ('第 ' + state.version_number + ' 版') : '');
  }
  function renderConfidence() {
    var conf = state.confidence || [];
    if (!changed('conf', sig(conf))) return;
    var box = el('confidence');
    box.replaceChildren();
    var okCount = 0;
    conf.forEach(function (item) {
      if (item.ok) okCount++;
      var li = make('li', item.ok ? 'ok' : 'no');
      li.appendChild(make('span', 'conf-mark', item.ok ? '✓' : '…'));
      li.appendChild(make('span', 'conf-label', item.label + (item.ok ? '' : '（还没确认）')));
      box.appendChild(li);
    });
    setText('conf-ring-label', okCount + '/' + conf.length);
    setText('conf-meta', okCount === conf.length && conf.length ? '全部确认过了' : ('还有 ' + (conf.length - okCount) + ' 项没确认'));
    window.StudioGauge.ring(el('conf-ring'), conf.length ? okCount / conf.length : 0, { size: 66, thickness: 5 });
  }

  /* ---------- 机器人试跑 ---------- */
  function fillTags(id, label, list, limit) {
    var box = el(id);
    box.replaceChildren();
    if (!list || !list.length) return;
    box.appendChild(make('span', 'muted', label));
    (limit ? list.slice(0, limit) : list).forEach(function (name) { box.appendChild(make('span', 'chip', String(name))); });
    if (limit && list.length > limit) box.appendChild(make('span', 'chip', '还有 ' + (list.length - limit) + ' 次'));
  }
  function kpi(label, value) {
    var box = make('div', 'kpi');
    box.appendChild(make('b', null, value));
    box.appendChild(make('span', null, label));
    return box;
  }
  function renderBot() {
    var sim = state.sim;
    var r = sim && sim.result;
    var key = r && typeof r === 'object' ? sig([sim.pass, sim.fresh, r]) : 'none';
    if (!changed('bot', key)) return;
    var summary = el('bot-summary');
    var detail = el('bot-detail');
    var outcome = el('bot-outcome');
    if (r && typeof r === 'object' && r.bots) {
      summary.classList.add('hidden');
      detail.classList.remove('hidden');
      var pass = sim.pass === true;
      outcome.textContent = pass ? '达标' : '不达标';
      outcome.className = 'badge ' + (pass ? 'badge-good' : 'badge-bad');
      var box = el('bot-kpis');
      box.replaceChildren();
      Object.keys(r.bots).forEach(function (id) {
        var b = r.bots[id];
        if (!b) return;
        var winsCount = b.wins === undefined ? 0 : b.wins;
        var runsCount = b.runs || 0;
        var text;
        if (b.death_second_median !== undefined) {
          text = '胜 ' + winsCount + '/' + runsCount + ' · 中位 ' + Number(b.death_second_median || 0).toFixed(1) + ' 秒';
        } else {
          var rate = b.win_rate === undefined ? 0 : Number(b.win_rate);
          var pct = Math.round(rate * 1000) / 10;
          text = '胜 ' + winsCount + '/' + runsCount + '（' + pct + '%）· 平均剩血 ' + Number(b.avg_base_hp || 0).toFixed(1);
        }
        box.appendChild(kpi(id, text));
      });
      var fresh = el('bot-fresh');
      if (sim.fresh) {
        var isTower = r.template === 'tower' || r.max_seconds !== undefined;
        fresh.textContent = isTower
          ? '对应当前内容 · ' + r.seeds.length + ' 个种子 × 最长 ' + Number(r.max_seconds || 0).toFixed(0) + ' 秒'
          : '对应当前内容 · ' + r.seeds.length + ' 个种子 × ' + Number(r.duration_seconds || 0).toFixed(0) + ' 秒';
        fresh.className = 'bot-note';
      } else {
        fresh.textContent = '这份结果是在旧内容上跑的，已经过期。让 AI 重新跑一次机器人试跑，才能看当前这一版达不达标。';
        fresh.className = 'bot-note warn';
      }
      var rules = el('bot-rules');
      rules.replaceChildren();
      var failed = (r.verdict && r.verdict.failed_rules) || [];
      if (pass) {
        rules.appendChild(make('li', 'ok', '所有门槛都过了'));
      } else if (failed.length) {
        failed.forEach(function (line) { rules.appendChild(make('li', null, line)); });
      } else {
        rules.appendChild(make('li', null, '有几项门槛还没过'));
      }
    } else {
      detail.classList.add('hidden');
      summary.classList.remove('hidden');
      outcome.className = 'badge hidden';
      summary.textContent = sim && sim.summary ? sim.summary : '还没跑过机器人试跑。改完数值后让 AI 跑几局，就能看到这一版达不达标。';
    }
  }

  /* ---------- 动手区 / 出错 / 状态条 ---------- */
  function renderRound() {
    var r = state.round || {};
    var pending = Number(state.inbox_count) || 0;
    var btn = el('round-btn');
    var avail = r.available !== false;
    var last = r.last || null;
    if (roundWasRunning && !r.running) {
      roundWasRunning = false;
      if (last && last.id === roundWatchingId) {
        if (last.ok) {
          toast('第 ' + state.version_number + ' 版改好了！');
          loadTimeline();
        } else {
          toast(r.error || '这一轮 AI 没改完，看看下面的提示');
        }
      }
      roundWatchingId = null;
    }
    if (r.running) {
      roundWasRunning = true;
      if (!roundWatchingId) roundWatchingId = r.id || null;
      btn.disabled = true;
      btn.classList.remove('ready');
      setText('round-label', 'AI 正在改，大约 1–3 分钟…');
      setText('round-hint', 'AI 正在读你的话和试玩记录、改文件、跑检查；完成后这里会自动刷新。');
      el('round-hint').className = 'round-hint';
      setHidden('round-hint', false);
    } else if (roundPosting) {
      btn.disabled = true;
      btn.classList.remove('ready');
      setText('round-label', '正在启动 AI…');
    } else if (!avail) {
      btn.disabled = true;
      btn.classList.remove('ready');
      setText('round-label', '按我说的改一轮');
      setText('round-hint', r.unavailable_message || '先装好并登录 Claude Code，或按 docs/studio.md 配置自己的 AI 命令');
      el('round-hint').className = 'round-hint warn';
      setHidden('round-hint', false);
    } else {
      btn.disabled = false;
      btn.classList.toggle('ready', pending > 0);
      setText('round-label', '按我说的改一轮');
      if (pending > 0) {
        setText('round-hint', '有 ' + pending + ' 条话等着改，点上面的按钮让 AI 直接改一轮。');
        el('round-hint').className = 'round-hint';
        setHidden('round-hint', false);
      } else if (last && last.ok === false) {
        setText('round-hint', '上一轮 AI 没改完：' + (r.error || (last.missing_steps && last.missing_steps.join('；')) || '看看下面提示'));
        el('round-hint').className = 'round-hint warn';
        setHidden('round-hint', false);
      } else if (last && last.ok === true) {
        setText('round-hint', '上一轮改好了，现在是第 ' + state.version_number + ' 版。');
        el('round-hint').className = 'round-hint';
        setHidden('round-hint', false);
      } else {
        el('round-hint').className = 'round-hint hidden';
      }
    }
  }
  function renderActions() {
    var stale = state.stale || {};
    var rebuild = state.rebuild || {};
    var staleLabels = [];
    if (stale.build) staleLabels.push('这一版还没重新打包');
    if (stale.tests) staleLabels.push('这一版还没跑测试');
    if (stale.shots) staleLabels.push('这一版还没截图');
    if (rebuild.running) staleLabels.push('正在重新打包…');
    if (staleLabels.length) {
      setText('stale-chip', staleLabels.join(' · '));
      setHidden('stale-chip', false);
    } else {
      setText('stale-chip', '');
      setHidden('stale-chip', true);
    }

    var rebuildText = '';
    if (stale.build) {
      if (rebuild.running) rebuildText = '正在重新打包…好了会自动更新，先别试玩。';
      else if (rebuild.reason) rebuildText = rebuild.reason;
      else if (rebuild.error) rebuildText = '重新打包没成功：' + rebuild.error;
      else rebuildText = '这一版还没重新打包，重新打包后才能试玩。';
    }
    setText('rebuild-line', rebuildText);
    setHidden('rebuild-line', !rebuildText);

    var btnPlay = el('play-btn');
    if (state.launch && state.launch.active) {
      btnPlay.disabled = true;
      launchBase = state.launch.started_ms;
      setText('play-timer', '玩完关掉游戏窗口，就会跳出来问你几个问题');
      tickTimer();
    } else if (stale.build || rebuild.running) {
      btnPlay.disabled = true;
      setText('play-label', rebuild.running ? '正在重新打包…' : '要重新打包才能试玩');
      launchBase = null;
      setText('play-timer', '');
    } else {
      btnPlay.disabled = false;
      setText('play-label', '▶ 试玩');
      if (launchBase !== null) { launchBase = null; setText('play-timer', ''); }
      if (state.launch && state.launch.finished_ms && state.launch.started_ms !== handledLaunchStart) {
        handledLaunchStart = state.launch.started_ms;
        openAsk();
      }
    }

    var restore = state.restore;
    if (restore && restore.seq) {
      setDisabled('restore-btn', false);
      setText('restore-label', '↩ 回到上一版' + (restore.label ? '（' + restore.label + '）' : ''));
    } else {
      setDisabled('restore-btn', true);
      setText('restore-label', '↩ 回到上一版');
    }

    var exp = state.export || {};
    setDisabled('share-btn', !exp.ready || exporting);
    setText('share-label', exporting ? '正在打包…' : '发给朋友');
    if (exp.last && exp.last.path) {
      setText('export-text', '上次打包：' + exp.last.path);
      setHidden('export-line', false);
    }
  }
  function renderError() {
    var r = state.round || {};
    var roundError = null;
    if (!r.running && r.error) {
      var missing = (r.last && r.last.missing_steps) || [];
      var lines = missing.slice();
      if (r.last && r.last.log_path) lines.push('运行记录：' + r.last.log_path);
      roundError = { human: r.error, detail: lines.join('\\n') };
    }
    var shown = state.error || roundError;
    if (shown) {
      setHidden('error-box', false);
      setText('error-human', shown.human || '上一次运行没有成功。');
      setText('error-detail', shown.detail || '');
    } else {
      setHidden('error-box', true);
    }
  }
  function renderStatus(online) {
    el('status-dot').classList.toggle('off', !online);
    setText('status-text', online ? '已连接 · 每 2.5 秒自动同步' : '连不上本地服务了，稍后自动重试…');
    var pending = Number(state.inbox_count) || 0;
    setText('inbox-count', pending > 0 ? ('未处理 ' + pending + ' 条') : '没有未处理的话');
    if (pending > 0 && state.ai_instruction) {
      el('ai-command-text').value = state.ai_instruction;
      setHidden('ai-command', false);
    } else {
      setHidden('ai-command', true);
    }
    window.StudioGauge.spark(el('pulse'), latencies);
  }

  function render() {
    if (!state || !state.ok) return;
    renderHeader();
    renderError();
    renderViewport();
    renderChanges();
    renderConfidence();
    renderBot();
    renderRound();
    renderActions();
    renderStatus(true);
  }

  /* ---------- 版本时间线（只读，来自 /api/snapshots） ---------- */
  function loadTimeline() {
    return fetchJson('/api/snapshots').then(function (data) {
      if (!data || !data.ok) return;
      timelineData = data;
      renderTimeline();
    }).catch(function () {});
  }
  function renderTimeline() {
    if (!timelineData) return;
    var versions = timelineData.versions || [];
    var snaps = timelineData.snapshots || [];
    var lastV = versions.length ? versions[versions.length - 1].seq : 0;
    var lastS = snaps.length ? snaps[snaps.length - 1].seq : 0;
    if (!changed('timeline', sig([versions.length, lastV, snaps.length, lastS]))) return;
    var box = el('timeline');
    box.replaceChildren();
    if (!versions.length) {
      box.appendChild(make('li', 'tl-empty muted', '还没有版本记录。AI 每改完一轮，会在这里留下一版。'));
    }
    versions.slice(-6).reverse().forEach(function (v, i) {
      var li = make('li', 'tl-item' + (i === 0 ? ' current' : ''));
      li.appendChild(make('span', 'tl-dot'));
      var main = make('div', 'tl-main');
      var head = make('div', 'tl-head');
      head.appendChild(make('b', null, '第 ' + v.seq + ' 版'));
      head.appendChild(make('span', 'muted', fmtTime(v.created_at)));
      main.appendChild(head);
      if (v.title) main.appendChild(make('div', 'tl-title', v.title));
      var sum = v.summary || [];
      if (sum.length) {
        var ul = make('ul', 'tl-sum');
        sum.slice(0, 3).forEach(function (line) { ul.appendChild(make('li', null, line)); });
        main.appendChild(ul);
      }
      li.appendChild(main);
      box.appendChild(li);
    });
    if (versions.length > 6) box.appendChild(make('li', 'tl-empty muted', '更早的 ' + (versions.length - 6) + ' 版已经收进存档'));
    var bytes = snaps.reduce(function (total, item) { return total + (Number(item.bytes) || 0); }, 0);
    setText('timeline-meta', snaps.length ? (snaps.length + ' 份存档 · ' + fmtBytes(bytes)) : '');
  }

  /* ---------- 环境自检 ---------- */
  function openDoctor() {
    doctorOpen = true;
    setHidden('doctor', false);
    var box = el('doctor-list');
    box.replaceChildren(make('li', 'muted', '正在检查…'));
    fetchJson('/api/doctor').then(function (data) {
      box.replaceChildren();
      var items = (data && data.items) || [];
      items.forEach(function (item) {
        var li = make('li', item.ok ? 'ok' : 'no');
        li.appendChild(make('span', 'conf-mark', item.ok ? '✓' : '…'));
        var body = make('div', 'doctor-body');
        body.appendChild(make('b', null, item.label + (item.ok ? '' : '（还没准备好）')));
        if (item.hint) body.appendChild(make('div', 'muted', item.hint));
        li.appendChild(body);
        box.appendChild(li);
      });
      if (!items.length) box.appendChild(make('li', 'muted', '没有拿到检查结果。'));
    }).catch(function () {
      box.replaceChildren(make('li', 'muted', '检查没成功，稍后再试一次。'));
    });
  }
  function closeDoctor() { doctorOpen = false; setHidden('doctor', true); }
  function openHelp() { helpOpen = true; setHidden('help', false); }
  function closeHelp() { helpOpen = false; setHidden('help', true); }

  /* ---------- 轮询 ---------- */
  function refresh() {
    return fetchJson('/api/state').then(function (data) {
      state = data;
      if (state && state.ok) {
        render();
        schedulePoll();
        refreshCount++;
        if (refreshCount === 1 || refreshCount % 8 === 0) loadTimeline();
      } else {
        renderStatus(false);
      }
      return data;
    }).catch(function () {
      renderStatus(false);
    });
  }
  function schedulePoll() {
    if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
    if (!state || !state.ok) return;
    var need = (state.stale && state.stale.build) || (state.rebuild && state.rebuild.running) || (state.round && state.round.running);
    if (need) pollTimer = setTimeout(function () { refresh(); }, 2000);
  }

  /* ---------- 说给 AI 听 ---------- */
  function sendInbox(text, kind) {
    var t = (text || '').trim();
    if (!t) { toast('先说一句想让游戏变成什么样吧'); return; }
    post('/api/inbox', { text: t, kind: kind || 'say' }).then(function (res) {
      if (res.ok) {
        el('say-input').value = '';
        if (res.instruction) {
          el('ai-command-text').value = res.instruction;
          setHidden('ai-command', false);
        }
        toast(kind === 'fix' ? '已经告诉 AI 了：让它先修好上次的问题。' : '已记下：“' + t + '”。下一轮 AI 会照着改。');
        refresh();
      } else {
        toast(res.message || '没记上，再试一次');
      }
    });
  }

  /* ---------- 试玩回来四问 ---------- */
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
  function closeAsk() { askOpen = false; setHidden('ask', true); }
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

  /* ---------- 按我说的改一轮 ---------- */
  function runRound() {
    if (!state || roundPosting) return;
    var r = state.round || {};
    if (r.running) { toast('AI 还在改上一轮，等它改完再点'); return; }
    if (r.available === false) { toast(r.unavailable_message || '先装好并登录 Claude Code，或按 docs/studio.md 配置自己的 AI 命令'); return; }
    var ok = window.confirm('让 AI 自动改一轮吗？\\nAI 会直接修改工作区里的文件并运行命令，可能需要 1–3 分钟；改完会自动写一版摘要，并把处理过的话标成已完成。');
    if (!ok) return;
    roundPosting = true;
    renderRound();
    post('/api/round/run', {}).then(function (res) {
      roundPosting = false;
      if (res && res.ok) {
        roundWatchingId = res.job_id || (res.round && res.round.id) || null;
        roundWasRunning = true;
        toast('AI 开始改这一轮了，大约 1–3 分钟…');
        refresh();
      } else {
        toast((res && res.message) || '没能启动 AI，稍后再试一次');
        refresh();
      }
    }).catch(function () {
      roundPosting = false;
      toast('没能启动 AI，稍后再试一次');
      if (state && state.ok) renderRound();
    });
  }

  /* ---------- 事件 ---------- */
  el('round-btn').addEventListener('click', runRound);
  el('play-btn').addEventListener('click', function () {
    if (!state) return;
    el('play-btn').disabled = true;
    setText('play-label', '正在打开游戏…');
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
    if (!state || exporting) return;
    exporting = true;
    renderActions();
    post('/api/export', {}).then(function (res) {
      exporting = false;
      if (res.ok) {
        setText('export-text', '已打包：' + res.path);
        setHidden('export-line', false);
        toast(res.message || '已经打包好了');
      } else {
        toast(res.message || '没打成包，再试一次');
      }
      refresh();
    }).catch(function () {
      exporting = false;
      toast('没打成包，再试一次');
      if (state && state.ok) renderActions();
    });
  });
  el('open-folder-btn').addEventListener('click', function () {
    post('/api/export/open', {}).then(function (res) {
      if (!res.ok) toast(res.message || '打不开文件夹');
    }).catch(function () { toast('打不开文件夹'); });
  });
  el('copy-command').addEventListener('click', function () {
    var node = el('ai-command-text');
    if (!node || !node.value) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(node.value).then(function () { toast('已复制，去粘贴给 AI 吧'); }, function () { node.select(); toast('已选中，按 Ctrl+C 复制'); });
    } else {
      node.select();
      try { document.execCommand('copy'); toast('已复制，去粘贴给 AI 吧'); } catch (e) { toast('已选中，按 Ctrl+C 复制'); }
    }
  });
  el('shot-toggle').addEventListener('click', function () { setView(view === 'previous' ? 'latest' : 'previous'); });
  el('guide-btn').addEventListener('click', cycleGuide);
  el('view-tabs').addEventListener('click', function (e) {
    var name = e.target && e.target.closest ? e.target.closest('button[data-view]') : null;
    if (name) setView(name.getAttribute('data-view'));
  });
  el('fix-btn').addEventListener('click', function () { sendInbox('请修一下上次出错的地方', 'fix'); });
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
  el('doctor-btn').addEventListener('click', openDoctor);
  el('help-btn').addEventListener('click', openHelp);
  document.querySelectorAll('[data-close]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (b.getAttribute('data-close') === 'doctor') closeDoctor(); else closeHelp();
    });
  });
  ['ask', 'doctor', 'help'].forEach(function (id) {
    el(id).addEventListener('mousedown', function (e) {
      if (e.target !== el(id)) return;
      if (id === 'ask') closeAsk(); else if (id === 'doctor') closeDoctor(); else closeHelp();
    });
  });
  el('shot-main').addEventListener('error', function () { broken.latest = true; if (state && state.ok) renderViewport(); });
  el('shot-prev').addEventListener('error', function () { broken.previous = true; if (state && state.ok) renderViewport(); });

  (function () {
    var vp = el('viewport');
    var dragging = false;
    function fromEvent(e) {
      var rect = el('vp-canvas').getBoundingClientRect();
      if (rect.width) setSplit(((e.clientX - rect.left) / rect.width) * 100);
    }
    vp.addEventListener('pointerdown', function (e) {
      if (view !== 'compare') return;
      dragging = true;
      try { vp.setPointerCapture(e.pointerId); } catch (err) { /* 抓不住就算了 */ }
      fromEvent(e);
      e.preventDefault();
    });
    vp.addEventListener('pointermove', function (e) { if (dragging) fromEvent(e); });
    function end() { dragging = false; }
    vp.addEventListener('pointerup', end);
    vp.addEventListener('pointercancel', end);
    el('vp-divider').addEventListener('keydown', function (e) {
      if (view !== 'compare') return;
      if (e.key === 'ArrowLeft') { setSplit(splitPct - 2); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { setSplit(splitPct + 2); e.preventDefault(); }
    });
  })();

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (askOpen) closeAsk();
      if (doctorOpen) closeDoctor();
      if (helpOpen) closeHelp();
      return;
    }
    var tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || e.metaKey || e.ctrlKey || e.altKey) return;
    if (askOpen || doctorOpen || helpOpen) return;
    var k = (e.key || '').toLowerCase();
    if (k === '/') { e.preventDefault(); el('say-input').focus(); }
    else if (k === 'p') { if (!el('play-btn').disabled) el('play-btn').click(); }
    else if (k === 'r') { if (!el('restore-btn').disabled) el('restore-btn').click(); }
    else if (k === 'c') { setView(view === 'compare' ? 'latest' : 'compare'); }
    else if (k === 'l') { cycleGuide(); }
    else if (k === 'd') { openDoctor(); }
    else if (k === '?') { openHelp(); }
  });

  setInterval(function () { if (launchBase !== null) tickTimer(); }, 500);
  setInterval(refresh, 2500);
  refresh();
})();
`

export function renderStudioPage() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>我的游戏 · 工作室</title>
<style>
${studioStyleSheet()}
${PAGE_CSS}
</style>
</head>
<body>
${PAGE_MARKUP}
<script>
${STUDIO_AMBIENT_JS}
${STUDIO_GAUGE_JS}
${PAGE_SCRIPT}
</script>
</body>
</html>`
}
