/**
 * Studio 前端素材库：可复用的设计变量、毛玻璃基础样式、图标、装饰图形，以及两个实时渲染小部件。
 *
 * 全部零依赖、无外部资源（不引用任何字体 / 图片 / 脚本 CDN），可以整段内联进任何页面。
 *
 * 用法：
 *   import { studioStyleSheet, studioIcon, STUDIO_AMBIENT_JS, STUDIO_GAUGE_JS } from './studio-assets.mjs'
 *   html += '<style>' + studioStyleSheet() + '</style>'
 *   html += '<button class="btn btn-primary">' + studioIcon('play') + '<span>开始</span></button>'
 *   html += '<script>' + STUDIO_AMBIENT_JS + STUDIO_GAUGE_JS + '</script>'
 *
 * 约定：
 *   1. 素材里的客户端脚本不使用反引号与 ${} 插值（它们会被拼进外层模板字符串）。
 *   2. 页面文案保持清晰专业，不出现内部实现术语。
 *   3. 颜色 / 圆角 / 模糊 / 阴影一律走 CSS 变量（STUDIO_TOKENS），换肤只改这一处。
 *   4. 新增通用样式请放进 STUDIO_PRIMITIVES 并用 .btn / .chip / .panel 之类的前缀命名，页面专用样式留在页面文件里。
 */

/** 设计变量：整套界面的颜色、圆角、模糊、阴影、字体只在这里定义。 */
export const STUDIO_TOKENS = `
:root {
  --bg-0: #05080f;
  --bg-1: #0a1120;
  --bg-2: #101a30;
  --line: rgba(148, 180, 230, .16);
  --line-strong: rgba(148, 180, 230, .32);
  --text: #e9f0fb;
  --text-dim: #a9b8d3;
  --muted: #7f8fab;
  --accent: #56c8ff;
  --accent-2: #3d8bff;
  --violet: #8f7bff;
  --good: #3ddc97;
  --warn: #ffc857;
  --bad: #ff6b6b;
  --gold: #ffd166;
  --radius-xl: 22px;
  --radius-lg: 16px;
  --radius-md: 12px;
  --radius-sm: 9px;
  --radius-pill: 999px;
  --blur: 18px;
  --blur-strong: 28px;
  --shadow-1: 0 10px 30px rgba(0, 0, 0, .35);
  --shadow-2: 0 24px 60px rgba(0, 0, 0, .5);
  --ease: cubic-bezier(.2, .8, .2, 1);
  --font: "Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", system-ui, sans-serif;
  --mono: "Cascadia Mono", "Consolas", "SFMono-Regular", ui-monospace, monospace;
}
`

/** 背景网格图案（内联 SVG，不产生外部请求）。 */
export const STUDIO_GRID_DATA_URI = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64">'
  + '<path d="M64 0H0v64" fill="none" stroke="rgba(120,170,255,.10)" stroke-width="1"/>'
  + '<path d="M32 0v64M0 32h64" fill="none" stroke="rgba(120,170,255,.045)" stroke-width="1"/>'
  + '</svg>'
)

/** 基础样式：重置、毛玻璃面板、按钮、标签、分段开关、输入框、弹窗、提示条、仪表、滚动条。 */
export const STUDIO_PRIMITIVES = `
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin: 0; min-height: 100%; color: var(--text); font-family: var(--font); font-size: 15px; line-height: 1.55;
  -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility; }
h1, h2, h3, p, ul, ol, figure { margin: 0; }
ul, ol { padding: 0; list-style: none; }
button, input, textarea, select { font: inherit; color: inherit; }
button { cursor: pointer; }
button:disabled { cursor: not-allowed; opacity: .5; }
img, svg, canvas { display: block; max-width: 100%; }
.hidden { display: none !important; }
.muted { color: var(--muted); }
.num { font-variant-numeric: tabular-nums; }
.mono { font-family: var(--mono); }

/* 毛玻璃三件套：普通面板 / 强面板（顶栏、弹窗、吸底输入条）/ 轻量浮层 */
.glass { position: relative; border: 1px solid var(--line); border-radius: var(--radius-xl);
  background: linear-gradient(180deg, rgba(30, 44, 72, .62), rgba(14, 21, 38, .56));
  -webkit-backdrop-filter: blur(var(--blur)) saturate(150%); backdrop-filter: blur(var(--blur)) saturate(150%);
  box-shadow: var(--shadow-1), inset 0 1px 0 rgba(255, 255, 255, .07); }
.glass-strong { border-color: var(--line-strong);
  background: linear-gradient(180deg, rgba(26, 38, 64, .86), rgba(10, 16, 30, .9));
  -webkit-backdrop-filter: blur(var(--blur-strong)) saturate(160%); backdrop-filter: blur(var(--blur-strong)) saturate(160%);
  box-shadow: var(--shadow-2), inset 0 1px 0 rgba(255, 255, 255, .1); }
.glass-soft { border: 1px solid rgba(148, 180, 230, .1); border-radius: var(--radius-md); background: rgba(255, 255, 255, .04); }
/* 面板顶上一道高光：像一片被光扫过的玻璃 */
.glass::before { content: ""; position: absolute; left: 14px; right: 14px; top: 0; height: 1px; pointer-events: none;
  background: linear-gradient(90deg, transparent, rgba(160, 210, 255, .55), transparent); }

.panel-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 18px 10px; flex-wrap: wrap; }
.panel-body { padding: 0 18px 16px; }
.panel-title { display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 700; letter-spacing: .3px; color: #dcebff; }
.panel-title .ico { color: var(--accent); }
.card { padding: 14px 16px; border-radius: var(--radius-lg); border: 1px solid var(--line); background: rgba(255, 255, 255, .035); }

.btn { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 10px 16px;
  border-radius: var(--radius-md); border: 1px solid var(--line); background: rgba(255, 255, 255, .05); color: var(--text);
  font-weight: 600; line-height: 1.2; white-space: nowrap;
  transition: transform .12s var(--ease), border-color .16s, background .16s, box-shadow .16s, color .16s; }
.btn:hover:not(:disabled) { border-color: var(--line-strong); background: rgba(255, 255, 255, .09); }
.btn:active:not(:disabled) { transform: translateY(1px); }
.btn:focus-visible, .seg button:focus-visible, .chip-btn:focus-visible, .field:focus-visible, .vp-divider:focus-visible {
  outline: 2px solid var(--accent); outline-offset: 2px; }
.btn-primary { border-color: transparent; color: #04121f; background: linear-gradient(135deg, #7fdcff 0%, #56c8ff 45%, #3d8bff 100%);
  box-shadow: 0 10px 28px rgba(61, 139, 255, .35), inset 0 1px 0 rgba(255, 255, 255, .5); }
.btn-primary:hover:not(:disabled) { background: linear-gradient(135deg, #9be6ff 0%, #6ed0ff 45%, #4f99ff 100%);
  box-shadow: 0 12px 34px rgba(61, 139, 255, .5), inset 0 1px 0 rgba(255, 255, 255, .6); }
.btn-ghost { background: rgba(255, 255, 255, .035); }
.btn-danger { color: #ffd9d9; border-color: rgba(255, 107, 107, .45); background: rgba(255, 107, 107, .12); }
.btn-lg { padding: 14px 18px; font-size: 17px; border-radius: var(--radius-lg); }
.btn-sm { padding: 7px 12px; font-size: 13px; border-radius: var(--radius-sm); }
.btn-xs { padding: 5px 10px; font-size: 12px; border-radius: var(--radius-sm); gap: 6px; }
.btn-block { width: 100%; }

.chip { display: inline-flex; align-items: center; gap: 6px; padding: 3px 11px; border-radius: var(--radius-pill); font-size: 13px;
  font-weight: 600; white-space: nowrap; border: 1px solid var(--line); background: rgba(255, 255, 255, .05); color: var(--text-dim); }
.chip-accent { color: #bfe9ff; border-color: rgba(86, 200, 255, .4); background: rgba(86, 200, 255, .12); }
.chip-btn { padding: 7px 14px; border-radius: var(--radius-pill); border: 1px solid var(--line); background: rgba(255, 255, 255, .05);
  color: #cfe6ff; font-size: 14px; font-weight: 600; transition: border-color .16s, background .16s, color .16s; }
.chip-btn:hover { border-color: var(--accent); background: rgba(86, 200, 255, .12); color: #eaf7ff; }
.badge { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: var(--radius-pill); font-size: 12.5px;
  font-weight: 600; white-space: nowrap; border: 1px solid var(--line); background: rgba(255, 255, 255, .05); color: var(--text-dim); }
.badge-good { color: #b7f5d6; border-color: rgba(61, 220, 151, .35); background: rgba(61, 220, 151, .12); }
.badge-warn { color: #ffe2a6; border-color: rgba(255, 200, 87, .35); background: rgba(255, 200, 87, .12); }
.badge-bad { color: #ffd0d0; border-color: rgba(255, 107, 107, .35); background: rgba(255, 107, 107, .12); }
.badge-info { color: #cdd6ff; border-color: rgba(143, 123, 255, .35); background: rgba(143, 123, 255, .14); }

.seg { display: inline-flex; padding: 3px; gap: 2px; border-radius: var(--radius-md); background: rgba(0, 0, 0, .28); border: 1px solid var(--line); }
.seg button { border: 0; background: transparent; color: var(--text-dim); padding: 6px 12px; border-radius: var(--radius-sm); font-size: 13px;
  font-weight: 600; transition: background .16s, color .16s; }
.seg button:hover:not(:disabled) { color: var(--text); }
.seg button.on { color: #e9f7ff; background: linear-gradient(180deg, rgba(86, 200, 255, .28), rgba(61, 139, 255, .22));
  box-shadow: inset 0 0 0 1px rgba(86, 200, 255, .45); }

.field { width: 100%; padding: 11px 13px; border-radius: var(--radius-md); border: 1px solid var(--line); background: rgba(4, 8, 16, .55);
  color: var(--text); transition: border-color .16s, box-shadow .16s; }
.field::placeholder { color: #6f7f9c; }
.field:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px rgba(86, 200, 255, .18); }
textarea.field { min-height: 60px; resize: vertical; }

.modal { position: fixed; inset: 0; z-index: 40; display: flex; align-items: center; justify-content: center; padding: 20px;
  background: rgba(3, 6, 12, .62); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); animation: studio-fade .18s var(--ease); }
.modal-card { width: min(660px, 100%); max-height: 92vh; overflow: auto; border-radius: var(--radius-xl); padding: 22px 24px;
  animation: studio-rise .22s var(--ease); }
.modal-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 6px; }
.modal-head h2 { font-size: 22px; }
@keyframes studio-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes studio-rise { from { opacity: 0; transform: translateY(10px) scale(.985); } to { opacity: 1; transform: none; } }

.toast { position: fixed; left: 50%; bottom: 124px; transform: translate(-50%, 0); z-index: 50; max-width: min(560px, 92vw);
  padding: 11px 16px; border-radius: var(--radius-md); background: rgba(12, 22, 40, .94); border: 1px solid rgba(86, 200, 255, .4);
  color: #d7efff; box-shadow: var(--shadow-2); font-size: 14.5px; animation: studio-toast .2s var(--ease); }
@keyframes studio-toast { from { opacity: 0; transform: translate(-50%, 10px); } to { opacity: 1; transform: translate(-50%, 0); } }

.meter { position: relative; height: 8px; border-radius: var(--radius-pill); background: rgba(148, 180, 230, .14); overflow: hidden; }
.meter > i { position: absolute; inset: 0 auto 0 0; width: var(--v, 0%); border-radius: inherit;
  background: linear-gradient(90deg, var(--accent-2), var(--accent)); transition: width .5s var(--ease); }
.meter.good > i { background: linear-gradient(90deg, #1fae74, var(--good)); }
.meter.warn > i { background: linear-gradient(90deg, #d99a1c, var(--warn)); }
.meter.bad > i { background: linear-gradient(90deg, #d94848, var(--bad)); }

.kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(84px, 1fr)); gap: 8px; }
.kpi { padding: 8px 10px; border-radius: var(--radius-sm); background: rgba(255, 255, 255, .04); border: 1px solid rgba(148, 180, 230, .1); }
.kpi b { display: block; font-size: 18px; font-weight: 700; letter-spacing: .2px; font-variant-numeric: tabular-nums; }
.kpi span { font-size: 12px; color: var(--muted); }

.ring { position: relative; flex: none; width: var(--ring-size, 56px); height: var(--ring-size, 56px); }
.ring canvas { width: 100%; height: 100%; }
.ring-label { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 700;
  font-variant-numeric: tabular-nums; }

.ico { width: 1.15em; height: 1.15em; flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
kbd { display: inline-block; min-width: 22px; padding: 1px 6px; border-radius: 6px; border: 1px solid var(--line-strong); border-bottom-width: 2px;
  background: rgba(255, 255, 255, .06); font-family: var(--mono); font-size: 12px; text-align: center; color: var(--text-dim); }

::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: rgba(148, 180, 230, .22); border: 2px solid transparent; border-radius: 999px; background-clip: content-box; }
::-webkit-scrollbar-thumb:hover { background: rgba(148, 180, 230, .4); border: 2px solid transparent; background-clip: content-box; }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: .001ms !important; animation-iteration-count: 1 !important; transition-duration: .001ms !important; }
}
`

/** 整套基础样式（变量 + 网格图案变量 + 基础样式），页面直接内联这一段即可。 */
export function studioStyleSheet() {
  return STUDIO_TOKENS + '\n:root { --studio-grid: url("' + STUDIO_GRID_DATA_URI + '"); }\n' + STUDIO_PRIMITIVES
}

/** 线性图标（24x24，描边跟随文字颜色）。需要新图标时往这里加一行即可。 */
export const STUDIO_ICONS = {
  dot: '<circle cx="12" cy="12" r="3"/>',
  play: '<path d="M8 5.5v13l11-6.5z"/>',
  restore: '<path d="M4 9h10a5 5 0 0 1 0 10h-3"/><path d="M8 5 4 9l4 4"/>',
  share: '<path d="M12 15V4"/><path d="m8 8 4-4 4 4"/><path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  alert: '<path d="M12 4 3 20h18z"/><path d="M12 10v4"/><path d="M12 17.5v.5"/>',
  wrench: '<path d="M14.5 6.5a4 4 0 0 0 5 5L11 20a2.1 2.1 0 0 1-3-3l8.5-8.5a4 4 0 0 0-2-2z"/>',
  bot: '<rect x="5" y="8" width="14" height="10" rx="3"/><path d="M12 4v4"/><circle cx="9.5" cy="13" r="1"/><circle cx="14.5" cy="13" r="1"/><path d="M9.5 16h5"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>',
  grid: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M4 14h16M10 4v16M14 4v16"/>',
  compare: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M12 5v14"/><path d="m9 9-2 3 2 3M15 9l2 3-2 3"/>',
  split: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M12 5v14"/>',
  image: '<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m5 18 5-5 4 4 2-2 3 3"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  heart: '<path d="M12 20s-7-4.4-7-9.5A4 4 0 0 1 12 8a4 4 0 0 1 7 2.5C19 15.6 12 20 12 20z"/>',
  shield: '<path d="M12 4 5 7v5c0 4 3 7 7 8 4-1 7-4 7-8V7z"/><path d="m9 12 2 2 4-4"/>',
  keyboard: '<rect x="3" y="7" width="18" height="10" rx="2"/><path d="M7 11h.01M11 11h.01M15 11h.01M8 14h8"/>',
  pulse: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  send: '<path d="M4 12 20 4l-6 16-2.5-6.5z"/><path d="M11.5 13.5 20 4"/>',
  star: '<path d="m12 4 2.4 5 5.6.8-4 3.9.9 5.6-4.9-2.6-4.9 2.6.9-5.6-4-3.9 5.6-.8z"/>',
  layers: '<path d="m12 4 8 4-8 4-8-4z"/><path d="m4 12 8 4 8-4"/><path d="m4 16 8 4 8-4"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 5v4h4"/><path d="M12 8v4l3 2"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  gauge: '<path d="M4 16a8 8 0 1 1 16 0"/><path d="m12 16 4-5"/>',
  info: '<circle cx="12" cy="12" r="8"/><path d="M12 11v5"/><path d="M12 8v.5"/>',
  fullscreen: '<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
}

/** 取一个内联图标；name 不认识时退回一个小圆点，不会报错。 */
export function studioIcon(name, className) {
  const body = STUDIO_ICONS[name] || STUDIO_ICONS.dot
  const cls = className ? 'ico ' + className : 'ico'
  return '<svg class="' + cls + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + body + '</svg>'
}

/** 品牌标记（六边形 + 播放三角），可放在顶栏、启动器、关于页。 */
export const STUDIO_LOGO_SVG = '<svg class="studio-logo" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  + '<path d="M24 4 41 14v20L24 44 7 34V14z"/>'
  + '<path d="M20 17.5v13l11-6.5z" fill="currentColor" stroke="none"/>'
  + '<path d="M24 4v5M41 14l-4.3 2.5M41 34l-4.3-2.5M24 44v-5M7 34l4.3-2.5M7 14l4.3 2.5" stroke-opacity=".55"/>'
  + '</svg>'

/** 没有画面时的占位插画：线框场景 + 一条会动的扫描线（配合 .empty-scan 的动画使用）。 */
export const STUDIO_EMPTY_ART_SVG = '<svg class="empty-art" viewBox="0 0 640 360" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true">'
  + '<defs><linearGradient id="studio-empty-floor" x1="0" y1="0" x2="0" y2="1">'
  + '<stop offset="0" stop-color="#56c8ff" stop-opacity="0"/><stop offset="1" stop-color="#56c8ff" stop-opacity=".55"/>'
  + '</linearGradient></defs>'
  + '<path d="M0 210h640" stroke-opacity=".5"/>'
  + '<g stroke="url(#studio-empty-floor)">'
  + '<path d="M320 210 0 360M320 210 110 360M320 210 215 360M320 210 320 360M320 210 425 360M320 210 530 360M320 210 640 360"/>'
  + '<path d="M0 240h640M0 275h640M0 315h640"/>'
  + '</g>'
  + '<g stroke-opacity=".85"><path d="M320 120 372 150 320 180 268 150z"/><path d="M268 150v44l52 30 52-30v-44"/><path d="M320 180v44"/></g>'
  + '<g stroke-opacity=".55"><circle cx="170" cy="150" r="14"/><circle cx="170" cy="150" r="4"/>'
  + '<circle cx="478" cy="136" r="18"/><circle cx="478" cy="136" r="5"/><circle cx="430" cy="196" r="9"/><circle cx="212" cy="204" r="7"/></g>'
  + '<path class="empty-scan" d="M0 0h640" stroke="#7fdcff" stroke-opacity=".7"/>'
  + '</svg>'

/**
 * 实时渲染背景：低分辨率画布上飘三团极光，再交给 CSS 模糊成背景；
 * 同时把鼠标位置写进 --mx / --my，让页面用一层径向光跟随指针。
 * 半分辨率 + 约 30 帧 + 标签页隐藏时暂停，CPU 占用很低；系统开了「减少动态效果」就只画静止的一帧。
 */
export const STUDIO_AMBIENT_JS = `
(function () {
  if (window.__studioAmbient) return;
  window.__studioAmbient = true;
  var canvas = document.getElementById('bg-fx');
  if (canvas && canvas.getContext) {
    var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var ctx = canvas.getContext('2d');
    var w = 0, h = 0, raf = 0, last = 0, clock = 0;
    var blobs = [
      { c: '86,200,255', r: 0.55, x: 0.22, y: 0.18, vx: 0.00011, vy: 0.00007, a: 0.20 },
      { c: '143,123,255', r: 0.50, x: 0.78, y: 0.30, vx: -0.00009, vy: 0.00010, a: 0.16 },
      { c: '61,220,151', r: 0.42, x: 0.55, y: 0.85, vx: 0.00008, vy: -0.00006, a: 0.09 }
    ];
    var resize = function () {
      var scale = 0.5 * Math.min(window.devicePixelRatio || 1, 1.25);
      w = Math.max(2, Math.round(window.innerWidth * scale));
      h = Math.max(2, Math.round(window.innerHeight * scale));
      canvas.width = w; canvas.height = h;
    };
    var draw = function (dt) {
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      for (var i = 0; i < blobs.length; i++) {
        var b = blobs[i];
        b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.x < 0.05 || b.x > 0.95) b.vx = -b.vx;
        if (b.y < 0.05 || b.y > 0.95) b.vy = -b.vy;
        var rad = b.r * Math.max(w, h) * (0.9 + 0.1 * Math.sin(clock * 0.0004 + i));
        var g = ctx.createRadialGradient(b.x * w, b.y * h, 0, b.x * w, b.y * h, rad);
        g.addColorStop(0, 'rgba(' + b.c + ',' + b.a + ')');
        g.addColorStop(1, 'rgba(' + b.c + ',0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.globalCompositeOperation = 'source-over';
    };
    var frame = function (now) {
      raf = 0;
      if (document.hidden) return;
      if (!last) last = now;
      var dt = Math.min(64, now - last);
      if (dt < 30) { raf = requestAnimationFrame(frame); return; }
      last = now; clock += dt;
      draw(dt);
      raf = requestAnimationFrame(frame);
    };
    var start = function () { if (!raf && !reduce) { last = 0; raf = requestAnimationFrame(frame); } };
    var stop = function () { if (raf) { cancelAnimationFrame(raf); raf = 0; } };
    resize();
    draw(0);
    start();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else start(); });
  }
  var mx = 0, my = 0, pending = false;
  window.addEventListener('pointermove', function (e) {
    mx = e.clientX; my = e.clientY;
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () {
      pending = false;
      document.documentElement.style.setProperty('--mx', mx + 'px');
      document.documentElement.style.setProperty('--my', my + 'px');
    });
  }, { passive: true });
})();
`

/**
 * 实时仪表：window.StudioGauge.ring(canvas, 0~1, 选项) 画 270 度环形进度；
 * window.StudioGauge.spark(canvas, 数组, 选项) 画迷你折线。两者都按屏幕像素比自适应，改数据重画即可。
 */
export const STUDIO_GAUGE_JS = `
window.StudioGauge = {
  ring: function (canvas, ratio, opts) {
    if (!canvas || !canvas.getContext) return;
    opts = opts || {};
    var size = opts.size || canvas.clientWidth || 48;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var px = Math.max(2, Math.round(size * dpr));
    if (canvas.width !== px || canvas.height !== px) { canvas.width = px; canvas.height = px; }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    var thick = opts.thickness || 4;
    var r = size / 2 - thick / 2 - 1;
    var a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
    ctx.lineCap = 'round';
    ctx.lineWidth = thick;
    ctx.strokeStyle = opts.track || 'rgba(148,180,230,.2)';
    ctx.beginPath(); ctx.arc(size / 2, size / 2, r, a0, a1); ctx.stroke();
    var v = Math.max(0, Math.min(1, Number(ratio) || 0));
    if (v <= 0) return;
    var grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, opts.from || '#56c8ff');
    grad.addColorStop(1, opts.to || '#3ddc97');
    ctx.strokeStyle = grad;
    ctx.shadowColor = opts.glow || 'rgba(86,200,255,.55)';
    ctx.shadowBlur = opts.blur === undefined ? 8 : opts.blur;
    ctx.beginPath(); ctx.arc(size / 2, size / 2, r, a0, a0 + (a1 - a0) * v); ctx.stroke();
    ctx.shadowBlur = 0;
  },
  spark: function (canvas, values, opts) {
    if (!canvas || !canvas.getContext) return;
    opts = opts || {};
    var w = canvas.clientWidth || canvas.width || 120;
    var h = canvas.clientHeight || canvas.height || 28;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    var list = (values || []).slice(-30);
    if (list.length < 2) return;
    var max = Math.max.apply(null, list), min = Math.min.apply(null, list);
    var span = Math.max(1, max - min);
    var pad = 3, i, pts = [];
    for (i = 0; i < list.length; i++) {
      pts.push([pad + (w - pad * 2) * (i / (list.length - 1)), h - pad - (h - pad * 2) * ((list[i] - min) / span)]);
    }
    var area = ctx.createLinearGradient(0, 0, 0, h);
    area.addColorStop(0, opts.fill || 'rgba(86,200,255,.28)');
    area.addColorStop(1, 'rgba(86,200,255,0)');
    ctx.beginPath();
    ctx.moveTo(pts[0][0], h);
    for (i = 0; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.lineTo(pts[pts.length - 1][0], h);
    ctx.closePath();
    ctx.fillStyle = area;
    ctx.fill();
    ctx.beginPath();
    for (i = 0; i < pts.length; i++) { if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]); else ctx.lineTo(pts[i][0], pts[i][1]); }
    ctx.strokeStyle = opts.stroke || '#56c8ff';
    ctx.lineWidth = 1.5;
    ctx.lineJoin = 'round';
    ctx.stroke();
    var last = pts[pts.length - 1];
    ctx.beginPath();
    ctx.arc(last[0], last[1], 2.2, 0, Math.PI * 2);
    ctx.fillStyle = '#bfe9ff';
    ctx.fill();
  }
};
`
