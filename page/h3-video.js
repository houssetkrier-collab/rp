// RP Hub 多平台视频工作台，沿用 H3 视频入口、分镜与角色片库。
(() => {
  "use strict";

  const rootId = "rph-h3-addon-root";
  if (!document.body || document.getElementById(rootId)) return;

  const FALLBACK_INLINE_STYLES = `
    .magic-h3-badge{margin-left:auto;min-width:1.25rem;height:1.25rem;padding:0 5px;border-radius:999px;background:rgb(var(--primary-500,90 111 240));color:#fff;font-size:11px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;line-height:1}
    .magic-h3-badge[hidden]{display:none}
    .magic-h3-msg-btn svg{width:0.9rem;height:0.9rem;display:block}
    .magic-h3-img-btn{position:absolute;left:0.65rem;bottom:0.65rem;z-index:4;display:inline-flex;align-items:center;gap:4px;height:1.85rem;padding:0 0.6rem;border:1px solid rgba(255,255,255,.26);border-radius:999px;background:rgba(15,23,42,.58);color:#fff;font-size:12px;font-weight:600;line-height:1;cursor:pointer;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);box-shadow:0 2px 8px rgba(15,23,42,.28);transition:opacity .18s ease,transform .18s ease,background .18s ease}
    .magic-h3-img-btn:hover{background:rgba(90,111,240,.88);transform:translateY(-1px)}
    .magic-h3-img-btn:focus-visible{outline:2px solid rgb(var(--primary-400,123 143 248));outline-offset:2px}
    .magic-h3-img-btn svg{width:13px;height:13px;flex:none}
    .generated-image-card:is(.is-generating,.is-rerolling) .magic-h3-img-btn,.magic-h3-img-btn[hidden]{opacity:0;pointer-events:none;display:none}
    .magic-h3-inline-card{margin:10px 0 4px;padding:10px 12px;border:1px solid var(--glass-edge,rgba(148,163,184,.3));border-radius:12px;background:rgb(var(--surface,255 255 255)/.78);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);color:rgb(var(--gray-800,43 43 54));font-size:13px;line-height:1.5;box-shadow:var(--shadow-1,0 2px 8px rgba(15,23,42,.08))}
    .magic-h3-inline-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}
    .magic-h3-inline-title{display:inline-flex;align-items:center;gap:6px;font-weight:700;font-size:12.5px;color:rgb(var(--primary-600,70 89 226))}
    .magic-h3-inline-title svg{width:14px;height:14px;flex:none}
    .magic-h3-inline-meta{font-size:11.5px;color:rgb(var(--gray-500,115 115 132))}
    .magic-h3-inline-text{margin:0 0 8px;color:rgb(var(--gray-700,64 64 79));white-space:pre-wrap;word-break:break-word;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
    .magic-h3-inline-card.is-expanded .magic-h3-inline-text{display:block;-webkit-line-clamp:unset}
    .magic-h3-inline-actions{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
    .magic-h3-inline-btn{display:inline-flex;align-items:center;gap:4px;min-height:30px;padding:4px 10px;border-radius:8px;border:1px solid rgb(var(--gray-200,228 228 234));background:rgb(var(--gray-50,247 247 249));color:rgb(var(--gray-700,64 64 79));font-size:12px;font-weight:600;cursor:pointer;transition:background .15s ease,border-color .15s ease,color .15s ease}
    .magic-h3-inline-btn:hover{border-color:rgb(var(--primary-300,165 181 252));color:rgb(var(--primary-600,70 89 226))}
    .magic-h3-inline-btn.is-primary{border-color:transparent;background:rgb(var(--primary-500,90 111 240));color:#fff}
    .magic-h3-inline-btn.is-primary:hover{background:rgb(var(--primary-600,70 89 226));color:#fff}
    .magic-h3-selection-pill{position:fixed;z-index:9400;display:inline-flex;align-items:center;gap:5px;min-height:34px;padding:0 12px;border:1px solid rgba(90,111,240,.35);border-radius:999px;background:rgb(var(--surface,255 255 255)/.94);color:rgb(var(--primary-600,70 89 226));font-size:12.5px;font-weight:700;cursor:pointer;box-shadow:0 8px 24px rgba(15,23,42,.18);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);transform:translate(-50%,-100%);transition:transform .14s ease,background .14s ease}
    .magic-h3-selection-pill:hover{background:rgb(var(--primary-500,90 111 240));color:#fff}
    .magic-h3-selection-pill svg{width:13px;height:13px;flex:none}
    @media (prefers-reduced-motion: reduce){.magic-h3-img-btn,.magic-h3-inline-btn,.magic-h3-selection-pill{transition:none}}
  `;

  if (!document.getElementById("magic-extension-style") && !document.getElementById("rph-h3-inline-style")) {
    const s = document.createElement("style");
    s.id = "rph-h3-inline-style";
    s.textContent = FALLBACK_INLINE_STYLES;
    document.head.append(s);
  }

  const DRAWER_STYLES = `
    :host {
      all: initial;
      color-scheme: light;
      --bg: #f7f7f9;
      --surface: #ffffff;
      --surface-2: #f0f0f4;
      --field: #ffffff;
      --line: #e4e4ea;
      --line-strong: #ceced7;
      --text: #1b1b23;
      --text-2: #40404f;
      --muted: #737384;
      --accent: #5a6ff0;
      --accent-hover: #4659e2;
      --accent-soft: rgba(90, 111, 240, 0.11);
      --accent-text: #ffffff;
      --success: #2f9e61;
      --success-soft: rgba(47, 158, 97, 0.12);
      --error: #d6333a;
      --error-soft: rgba(214, 51, 58, 0.1);
      --backdrop: rgba(15, 23, 42, 0.36);
      --shadow: 0 20px 54px -16px rgba(15, 23, 42, 0.28);
      font: 400 14px/1.5 "Inter", "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei UI", system-ui, sans-serif;
      color: var(--text);
    }
    :host([data-theme="dark"]) {
      color-scheme: dark;
      --bg: #16161a;
      --surface: #232329;
      --surface-2: #2d2d34;
      --field: #1b1b21;
      --line: #3d3d47;
      --line-strong: #545461;
      --text: #f6f6f9;
      --text-2: #dbdbe3;
      --muted: #acacb9;
      --accent: #6a7cf0;
      --accent-hover: #5f71ea;
      --accent-soft: rgba(106, 124, 240, 0.18);
      --accent-text: #ffffff;
      --success: #46b97a;
      --success-soft: rgba(70, 185, 122, 0.16);
      --error: #ff8a8f;
      --error-soft: rgba(229, 72, 77, 0.16);
      --backdrop: rgba(6, 6, 10, 0.58);
      --shadow: 0 24px 64px rgba(0, 0, 0, 0.56);
    }
    *, *::before, *::after { box-sizing: border-box; }
    [hidden] { display: none !important; }
    button, input, select, textarea { font: inherit; color: inherit; }
    button, a, .photo, summary { -webkit-tap-highlight-color: transparent; }
    button, a.btn, .photo, summary { cursor: pointer; }
    button:disabled, .photo.disabled { cursor: default; opacity: .52; }
    :focus-visible, .photo:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
    dialog {
      position: fixed;
      inset: auto 0 0;
      margin: 0;
      padding: 0;
      width: 100%;
      max-width: none;
      max-height: 92vh;
      max-height: 92dvh;
      overflow: hidden;
      background: var(--bg);
      color: var(--text);
      border: 1px solid var(--line);
      border-bottom: 0;
      border-radius: 20px 20px 0 0;
      box-shadow: var(--shadow);
    }
    dialog:focus, dialog:focus-visible { outline: none; }
    dialog[open] { display: flex; flex-direction: column; }
    dialog::backdrop { background: var(--backdrop); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px); }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px max(14px, env(safe-area-inset-right)) 10px max(16px, env(safe-area-inset-left));
      background: var(--surface);
      border-bottom: 1px solid var(--line);
      min-height: 58px;
      flex: none;
    }
    .head-title { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .head-icon {
      width: 30px; height: 30px; border-radius: 9px;
      display: grid; place-items: center; flex: none;
      background: var(--accent-soft); color: var(--accent);
    }
    .head-icon svg { width: 17px; height: 17px; }
    h2, h3, p { margin: 0; }
    h2 { font-size: 16.5px; font-weight: 750; letter-spacing: -0.01em; }
    .conn-pill {
      font-size: 11.5px; font-weight: 650; padding: 2px 8px; border-radius: 999px;
      background: var(--surface-2); color: var(--muted); white-space: nowrap;
    }
    .conn-pill.ok { background: var(--success-soft); color: var(--success); }
    .close {
      width: 40px; height: 40px; flex: none;
      background: transparent; border: 1px solid transparent; border-radius: 10px;
      color: var(--muted); font-size: 22px; line-height: 1;
      display: grid; place-items: center;
      transition: background .15s ease, color .15s ease;
    }
    .close:hover { background: var(--surface-2); color: var(--text); }
    .body {
      --body-pad-b: calc(18px + env(safe-area-inset-bottom, 0px));
      min-height: 0;
      flex: 1 1 auto;
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 12px max(14px, env(safe-area-inset-right)) var(--body-pad-b) max(14px, env(safe-area-inset-left));
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .tabs-bar {
      flex: none;
      padding: 8px max(14px, env(safe-area-inset-right)) 10px max(14px, env(safe-area-inset-left));
      background: var(--surface);
      border-bottom: 1px solid var(--line);
    }
    .tabs {
      display: grid;
      grid-template-columns: repeat(3,minmax(0,1fr));
      gap: 4px;
      padding: 4px;
      border-radius: 12px;
      background: var(--surface-2);
      border: 1px solid var(--line);
    }
    .tabs button {
      min-height: 38px;
      border: 0;
      border-radius: 9px;
      background: transparent;
      color: var(--muted);
      font-weight: 650;
      font-size: 13.5px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      transition: color .08s ease;
    }
    .tabs [aria-selected="true"] {
      background: var(--surface);
      color: var(--text);
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12);
    }
    :host([data-theme="dark"]) .tabs [aria-selected="true"] {
      background: #363744;
      color: #ffffff;
      box-shadow: inset 0 0 0 1px var(--line-strong), 0 2px 6px rgba(0, 0, 0, 0.36);
    }
    .tab-badge {
      min-width: 19px; height: 19px; padding: 0 5px; border-radius: 999px;
      background: var(--accent); color: var(--accent-text);
      font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center;
    }
    #workspace {
      display: grid;
      gap: 12px;
      min-width: 0;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 13px;
      display: grid;
      gap: 10px;
      min-width: 0;
    }
    .card.conn-card {
      padding: 10px 12px;
    }
    .compose-primary, .compose-side {
      display: grid;
      gap: 12px;
      min-width: 0;
      align-content: start;
    }
    .compose-sticky-bar {
      position: sticky;
      bottom: calc(-1 * var(--body-pad-b));
      z-index: 5;
      display: grid;
      grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
      gap: 8px;
      padding: 10px 12px calc(10px + env(safe-area-inset-bottom, 0px));
      margin: 4px 0 calc(-1 * var(--body-pad-b));
      border-radius: 14px 14px 0 0;
      background: var(--surface);
      border: 1px solid var(--line);
      border-bottom: 0;
      box-shadow: 0 -10px 26px -14px rgba(15, 23, 42, 0.24);
    }
    .compose-sticky-bar .btn {
      min-height: 44px;
      white-space: normal;
      text-align: center;
    }
    .fold-group {
      display: grid;
      min-width: 0;
      border: 1px solid var(--line);
      border-radius: 13px;
      background: var(--surface);
      overflow: hidden;
    }
    .fold-group > details.fold {
      border: 0;
      border-radius: 0;
      background: transparent;
      padding: 9px 12px;
    }
    .fold-group > details.fold + details.fold {
      border-top: 1px solid var(--line);
    }
    .fold-group > details.fold[open] {
      background: color-mix(in srgb, var(--surface-2) 45%, var(--surface));
    }
    #video-options, #video-id-fields { display: grid; gap: 9px; min-width: 0; }
    #video-help { line-height: 1.55; color: var(--text-2); }
    #video-model-menu { text-overflow: ellipsis; }
    #rp-release > summary { color: var(--accent); font-weight: 600; }
    #rp-release p { margin-top: 6px; line-height: 1.6; }
    .conn-summary {
      display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
    }
    .conn-info { display: flex; align-items: center; gap: 7px; min-width: 0; flex: 1 1 160px; }
    .dot { width: 8px; height: 8px; border-radius: 999px; background: var(--muted); flex: none; }
    .dot.ok { background: var(--success); }
    .conn-host { font-size: 13px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .conn-src { font-size: 11.5px; color: var(--muted); flex: none; }
    .row { display: flex; gap: 7px; align-items: center; flex-wrap: wrap; min-width: 0; }
    .row-nowrap { display: flex; gap: 7px; align-items: center; min-width: 0; }
    .row-nowrap > input { flex: 1 1 auto; }
    .preset-toggle-row {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 10px 12px; border-radius: 12px; background: var(--surface); border: 1px solid var(--line);
    }
    .preset-toggle-copy { display: grid; gap: 2px; min-width: 0; }
    .preset-toggle-title { font-size: 13px; font-weight: 700; color: var(--text); }
    .preset-toggle-actions { display: flex; align-items: center; gap: 8px; flex: none; }
    .switch {
      position: relative; display: inline-flex; align-items: center;
      width: 42px; height: 24px; flex: none; cursor: pointer;
    }
    .switch input { position: absolute; opacity: 0; width: 0; height: 0; }
    .switch-track {
      width: 100%; height: 100%; border-radius: 999px;
      background: var(--line-strong); transition: background .16s ease;
      position: relative;
    }
    .switch-track::after {
      content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px;
      border-radius: 999px; background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, .24);
      transition: transform .16s ease;
    }
    .switch input:checked + .switch-track { background: var(--accent); }
    .switch input:checked + .switch-track::after { transform: translateX(18px); }
    .switch input:focus-visible + .switch-track { outline: 2px solid var(--accent); outline-offset: 2px; }
    form { display: grid; gap: 10px; min-width: 0; }
    .field { display: grid; gap: 5px; min-width: 0; }
    label, .field-label { font-size: 12.5px; font-weight: 650; color: var(--text-2); }
    .field-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
    input:not([type=file]):not([type=checkbox]), select, textarea {
      min-height: 40px;
      width: 100%;
      min-width: 0;
      padding: 8px 10px;
      border-radius: 10px;
      border: 1px solid var(--line-strong);
      background: var(--field);
      color: var(--text);
      font-size: 14px;
      transition: border-color .15s ease, box-shadow .15s ease;
    }
    input:not([type=file]):not([type=checkbox])::placeholder, textarea::placeholder {
      color: var(--muted);
      opacity: 0.92;
    }
    input:not([type=file]):not([type=checkbox]):focus, select:focus, textarea:focus {
      outline: none;
      border-color: var(--accent);
      box-shadow: 0 0 0 3px var(--accent-soft);
    }
    textarea { resize: vertical; line-height: 1.55; }
    .hint { color: var(--muted); font-size: 12px; font-weight: 400; overflow-wrap: anywhere; }
    .btn, .chip {
      min-height: 36px;
      padding: 6px 11px;
      border: 1px solid var(--line-strong);
      border-radius: 10px;
      background: var(--surface);
      color: var(--text);
      font-size: 13px;
      font-weight: 650;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      text-decoration: none;
      white-space: nowrap;
      transition: background .14s ease, border-color .14s ease, color .14s ease;
    }
    .btn:hover:not(:disabled), .chip:hover:not(:disabled) {
      border-color: var(--accent);
      color: var(--accent);
    }
    .btn.sm { min-height: 30px; padding: 3px 9px; font-size: 12px; border-radius: 8px; }
    .btn.primary {
      background: var(--accent);
      border-color: transparent;
      color: var(--accent-text);
    }
    .btn.primary:hover:not(:disabled) { background: var(--accent-hover); color: var(--accent-text); }
    .btn.primary:disabled {
      opacity: 1;
      background: var(--surface-2);
      border-color: var(--line);
      color: var(--muted);
    }
    .btn.soft {
      background: var(--accent-soft);
      border-color: transparent;
      color: var(--accent);
    }
    .btn.soft:hover:not(:disabled) { background: var(--accent); color: var(--accent-text); }
    .btn.danger { color: var(--error); border-color: var(--line); }
    .btn.danger:hover:not(:disabled) { background: var(--error-soft); border-color: var(--error); color: var(--error); }
    .btn.full { width: 100%; min-height: 44px; font-size: 14.5px; }
    .chip {
      min-height: 30px; padding: 3px 9px; font-size: 12px;
      background: var(--accent-soft); border-color: transparent; color: var(--accent);
    }
    .chip:hover:not(:disabled) { background: var(--accent); color: var(--accent-text); }
    .ai-box {
      padding: 12px;
      border-radius: 14px;
      background: var(--surface);
      border: 1px solid var(--line);
      display: grid;
      gap: 10px;
      min-width: 0;
    }
    .ai-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .ai-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .ai-grid > label:last-child:nth-child(odd) { grid-column: 1 / -1; }
    .ai-grid label { display: grid; gap: 3px; font-size: 11.5px; color: var(--muted); font-weight: 600; }
    .ai-grid select { min-height: 34px; padding: 4px 8px; font-size: 12.5px; border-radius: 8px; }
    .check-row {
      display: inline-flex; align-items: center; gap: 7px;
      font-size: 12.5px; color: var(--text-2); font-weight: 550; cursor: pointer;
    }
    .check-row input[type=checkbox] { width: 16px; height: 16px; margin: 0; accent-color: var(--accent); }
    #dialogue-bar { justify-content: space-between; }
    #dialogue-summary { flex: 1; }
    #dialogue-panel { display: grid; align-content: start; gap: 6px; }
    #dlg-list {
      display: grid; align-content: start; grid-auto-rows: max-content; gap: 6px;
      max-height: 240px; overflow: auto;
    }
    #rp-presets-panel { display: grid; gap: 5px; min-width: 0; }
    #rp-presets-list { display: grid; align-content: start; grid-auto-rows: max-content; gap: 5px; max-height: 160px; overflow: auto; }
    #rp-presets-list .dlg-item { grid-template-columns: auto minmax(0, 1fr) auto auto; overflow-wrap: anywhere; }
    .dlg-item {
      display: grid; grid-template-columns: auto auto minmax(0, 1fr) auto; align-items: center; gap: 3px 6px;
      min-height: 44px; padding: 5px 7px; border: 1px solid var(--line); border-radius: 8px;
      font-size: 12px; cursor: pointer;
    }
    .dlg-item input { margin: 0; accent-color: var(--accent); }
    .dlg-item .state { justify-self: start; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .dlg-preview {
      grid-column: 2 / -1; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical;
      overflow: hidden; overflow-wrap: anywhere;
    }
    details.fold {
      border: 1px solid var(--line);
      border-radius: 11px;
      background: var(--surface-2);
      padding: 8px 10px;
      min-width: 0;
    }
    details.fold > summary {
      font-size: 12.5px; font-weight: 650; color: var(--text-2);
      list-style: none; display: flex; align-items: center; justify-content: space-between; gap: 8px;
    }
    details.fold > summary::-webkit-details-marker { display: none; }
    details.fold > summary::after { content: "▸"; color: var(--muted); font-size: 12px; transition: transform .15s ease; }
    details.fold[open] > summary::after { transform: rotate(90deg); }
    .fold-body { margin-top: 9px; display: grid; gap: 8px; min-width: 0; }
    #profile-variant { width: auto; max-width: 100%; min-height: 32px; font-size: 12.5px; }
    #profile-slots { display: grid; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); gap: 6px; align-content: start; grid-auto-rows: max-content; }
    .profile-slot { display: grid; gap: 4px; padding: 4px; border: 1px solid var(--line); border-radius: 8px; text-align: center; font-size: 12px; }
    .profile-thumb { display: block; width: 100%; height: 58px; object-fit: cover; background: var(--field); border-radius: 5px; }
    .profile-slot .row { justify-content: center; gap: 3px; }
    .profile-slot .btn { padding-inline: 4px; }
    #debug-payload { margin: 0; max-height: 200px; overflow: auto; padding: 8px; border-radius: 8px; background: var(--field); border: 1px solid var(--line); font: 400 11.5px/1.45 ui-monospace, monospace; white-space: pre-wrap; word-break: break-word; }
    #refine-input { flex: 1 1 190px; min-height: 32px; font-size: 12.5px; }
    #timeline-preview .hint { white-space: pre-wrap; }
    #parts-list { display: grid; gap: 6px; }
    .part-card { display: grid; gap: 6px; padding: 8px; border: 1px solid var(--line); border-radius: 8px; }
    .part-preview { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .recipe-list { display: grid; gap: 6px; max-height: 240px; overflow: auto; }
    .recipe-card { display: grid; gap: 5px; padding: 8px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); }
    .recipe-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
    .recipe-title { font-size: 12.5px; font-weight: 700; color: var(--text); }
    .refs { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 8px; }
    .refs:empty { display: none; }
    .ref {
      position: relative;
      aspect-ratio: 1;
      overflow: hidden;
      border-radius: 10px;
      background: var(--surface-2);
      border: 1px solid var(--line);
    }
    .ref img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .ref-placeholder { display: grid; place-items: center; height: 100%; color: var(--muted); font-size: 12px; }
    .ref-role {
      position: absolute; inset: auto 4px 4px 4px;
      border: 0; border-radius: 6px; padding: 3px 5px;
      background: rgba(15, 23, 42, 0.72); color: #fff;
      font-size: 10.5px; font-weight: 600; line-height: 1.25;
      text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      backdrop-filter: blur(6px);
    }
    .ref-role:hover { background: var(--accent); }
    .remove {
      position: absolute; inset: 4px 4px auto auto;
      width: 24px; height: 24px; border: 0; border-radius: 7px;
      background: rgba(15, 23, 42, 0.72); color: #fff;
      font-size: 15px; line-height: 1; display: grid; place-items: center;
    }
    .remove:hover { background: var(--error); }
    .media-list { display: grid; gap: 6px; }
    .media-item {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 6px 9px; border-radius: 9px; background: var(--surface); border: 1px solid var(--line);
      font-size: 12px; min-width: 0;
    }
    .media-item span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .photo { position: relative; overflow: hidden; }
    .photo input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: inherit; }
    .notice {
      padding: 9px 11px; border-radius: 10px;
      background: var(--accent-soft); color: var(--accent);
      font-size: 12.5px; font-weight: 600; overflow-wrap: anywhere;
    }
    .notice.error { background: var(--error-soft); color: var(--error); }
    .filters { display: flex; gap: 6px; flex-wrap: wrap; }
    .filter-pill {
      min-height: 32px; padding: 4px 12px; border-radius: 999px;
      border: 1px solid var(--line-strong); background: var(--surface); color: var(--muted);
      font-size: 12.5px; font-weight: 650;
    }
    .filter-pill.active { background: var(--accent); border-color: transparent; color: var(--accent-text); }
    .lib-tools { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 7px; align-items: center; }
    #lib-search { grid-column: 1 / -1; }
    #empty {
      padding: 32px 18px;
      text-align: center;
      border-radius: 14px;
      border: 1px dashed var(--line-strong);
      background: var(--surface);
      font-size: 13px;
    }
    .gallery-picker {
      display: grid; gap: 8px; padding: 10px;
      border: 1px solid var(--line); border-radius: 12px; background: var(--surface);
    }
    .gallery-grid {
      display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px; align-content: start; grid-auto-rows: max-content;
      max-height: 320px; overflow-y: auto; padding: 2px;
      -webkit-overflow-scrolling: touch;
    }
    @media (min-width: 640px) {
      .gallery-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    }
    .gallery-grid button {
      position: relative; display: block; width: 100%; aspect-ratio: 3 / 4;
      padding: 0; border: 1px solid var(--line); border-radius: 8px;
      overflow: hidden; background: var(--surface-2);
    }
    .gallery-grid button.is-selected {
      border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent);
    }
    .gallery-check {
      position: absolute; top: 4px; right: 4px; min-width: 20px; height: 20px; padding: 0 5px;
      border-radius: 999px; background: var(--accent); color: var(--accent-text);
      font-size: 11px; font-weight: 750; display: grid; place-items: center;
      box-shadow: 0 1px 4px rgba(15, 23, 42, 0.35);
    }
    .gallery-grid img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .gallery-pager { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .h3-toast {
      position: fixed; z-index: 10000; right: 12px; bottom: 16px;
      display: flex; align-items: center; gap: 4px; max-width: calc(100vw - 24px);
      padding: 4px; background: var(--surface); border: 1px solid var(--line-strong);
      border-radius: 12px; box-shadow: var(--shadow);
    }
    dialog > .h3-toast { position: absolute; max-width: calc(100% - 24px); }
    .h3-toast button:first-child { min-width: 0; text-align: start; white-space: normal; overflow-wrap: anywhere; }
    #jobs { display: grid; gap: 10px; }
    .job {
      min-width: 0; display: grid; gap: 8px; padding: 12px;
      background: var(--surface); border: 1px solid var(--line); border-radius: 14px;
    }
    .job-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .job-meta { display: flex; align-items: center; gap: 6px; min-width: 0; flex-wrap: wrap; }
    .job h3 { font-size: 13.5px; font-weight: 700; overflow-wrap: anywhere; }
    .char-tag {
      font-size: 11px; font-weight: 650; padding: 1px 7px; border-radius: 999px;
      background: var(--surface-2); color: var(--text-2);
    }
    .state {
      flex: none; font-size: 11.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px;
      background: var(--accent-soft); color: var(--accent);
    }
    .state.ok { background: var(--success-soft); color: var(--success); }
    .state.warn { background: rgb(183 118 27 / .14); color: #8c540b; }
    :host([data-theme="dark"]) .state.warn { color: #f0b85e; }
    .state.error { background: var(--error-soft); color: var(--error); }
    .job-prompt {
      color: var(--muted); font-size: 12.5px; overflow-wrap: anywhere; white-space: pre-wrap;
      display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden;
    }
    .job-prompt.is-expanded { display: block; -webkit-line-clamp: unset; }
    .job-prompt-toggle { justify-self: start; }
    .error-text { color: var(--error); font-size: 12.5px; overflow-wrap: anywhere; }
    video { display: block; width: 100%; min-height: 90px; max-height: 52vh; background: #0b0d12; border-radius: 10px; }
    @media (max-width: 639px) {
      input:not([type=file]):not([type=checkbox]), select, textarea { min-height: 44px; font-size: 16px; }
      .ai-grid select { min-height: 40px; font-size: 14px; }
      .btn { min-height: 42px; }
      .btn.sm { min-height: 36px; }
      .tabs button { min-height: 42px; }
    }
    @media (min-width: 640px) {
      dialog {
        inset: 0 0 0 auto;
        width: min(500px, 100vw);
        max-height: none;
        height: 100%;
        border-radius: 18px 0 0 18px;
        border-bottom: 1px solid var(--line);
        border-right: 0;
      }
      header { padding-inline: 18px; }
      .tabs-bar { padding-inline: 18px; }
      .body { padding-inline: 18px; }
    }
    @media (min-width: 1024px) {
      dialog {
        width: min(560px, 100vw);
      }
    }
    #studio,
#film-editor,
#film-project,
.film-main-col,
.film-overview-col,
.film-clips-col,
#studio .fold-body,
#studio .card,
.film-stack,
.film-catalog {
  display: grid;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  align-content: start;
}
#studio * {
  min-width: 0;
  overflow-wrap: anywhere;
}
#studio {
  margin-top: 2px;
}
.film-topbar {
  display: grid;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--surface);
  border: 1px solid var(--line);
}
.film-topbar-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
#film-list {
  flex: 1 1 auto;
  width: 0;
  min-width: 0;
}
.film-health-pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--text-2);
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--surface-2);
  width: fit-content;
  max-width: 100%;
}
.film-health-pill:empty {
  display: none;
}
.film-health-pill::before {
  content: "";
  width: 7px;
  height: 7px;
  border-radius: 999px;
  flex: none;
  background: var(--muted);
}
.film-health-pill[data-state="online"] {
  background: var(--success-soft);
  color: var(--success);
}
.film-health-pill[data-state="online"]::before {
  background: var(--success);
}
.film-health-pill[data-state="offline"] {
  background: rgba(183, 118, 27, 0.14);
  color: #9a5d0e;
}
:host([data-theme="dark"]) .film-health-pill[data-state="offline"] {
  color: #f0b85e;
}
.film-health-pill[data-state="offline"]::before {
  background: #d98218;
}
#studio label:not(.check-row) {
  display: grid;
  gap: 5px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-2);
}
#studio .check-row {
  align-items: flex-start;
  white-space: normal;
  line-height: 1.55;
}
#studio .check-row input {
  flex: none;
  margin-top: 3px;
}
#studio .btn {
  white-space: normal;
}
#studio .row {
  flex-wrap: wrap;
}
#studio .film-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.film-subhead {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: var(--muted);
  padding-top: 4px;
  border-top: 1px solid var(--line);
}
.film-subhead:first-child {
  padding-top: 0;
  border-top: 0;
}
#studio #film-summary {
  background: var(--surface);
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
  box-shadow: 0 8px 24px -16px rgba(90, 111, 240, 0.35);
  gap: 11px;
}
#studio #film-count {
  color: var(--accent);
  font-weight: 700;
  font-size: 13px;
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--accent-soft);
  font-variant-numeric: tabular-nums;
}
#film-track {
  display: flex;
  gap: 3px;
  height: 16px;
  padding: 2px;
  overflow: hidden;
  border-radius: 7px;
  background: var(--surface-2);
  border: 1px solid var(--line);
}
#film-track i {
  flex: 1;
  border-radius: 3px;
  background: var(--accent);
  transition: opacity 0.15s ease;
}
#film-track .short {
  flex: 0.5;
  background: var(--success);
}
.film-track-legend {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 11.5px;
  color: var(--muted);
}
.film-track-legend span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.film-track-legend i {
  display: inline-block;
  width: 10px;
  height: 6px;
  border-radius: 2px;
  background: var(--accent);
}
.film-track-legend i.short {
  background: var(--success);
}
#film-status,
.film-info {
  border-radius: 10px;
  background: var(--accent-soft);
  padding: 10px 12px;
  color: var(--text);
  font-size: 13px;
  line-height: 1.5;
  white-space: pre-wrap;
}
#film-status.error {
  color: var(--error);
  background: var(--error-soft);
}
.film-thumbs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.film-thumbs img,
#film-drawn img {
  width: 72px;
  height: 82px;
  border-radius: 8px;
  object-fit: cover;
  background: var(--surface-2);
  border: 1px solid var(--line);
}
.film-thumbs a {
  display: grid;
  gap: 3px;
  width: 76px;
  font-size: 11px;
  color: var(--text-2);
  text-decoration: none;
}
.film-catalog {
  gap: 7px;
}
#studio video {
  display: block;
  width: 100%;
  max-height: 360px;
  border-radius: 10px;
  background: #0e1015;
}
#studio progress {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 8px;
  border: 0;
  border-radius: 999px;
  overflow: hidden;
  background: var(--surface-2);
  accent-color: var(--accent);
}
#studio progress::-webkit-progress-bar {
  background: var(--surface-2);
  border-radius: 999px;
}
#studio progress::-webkit-progress-value {
  background: var(--accent);
  border-radius: 999px;
  transition: width 0.25s ease;
}
#studio progress::-moz-progress-bar {
  background: var(--accent);
  border-radius: 999px;
}
#studio .film-progress {
  display: grid;
  gap: 6px;
}
#studio .film-text {
  white-space: pre-wrap;
  max-height: 200px;
  overflow: auto;
  font-size: 12.5px;
  line-height: 1.55;
  padding: 9px 10px;
  border-radius: 8px;
  background: var(--field);
  border: 1px solid var(--line);
}
.film-clips-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 2px 2px 0;
}
.film-clips-head strong {
  font-size: 13.5px;
  color: var(--text);
}
.film-clip-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  flex: 1 1 auto;
  min-width: 0;
}
.film-clip-time {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  font-weight: 650;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.film-clip-idx {
  display: inline-block;
  min-width: 3ch;
  color: var(--muted);
}
.film-clip-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--muted);
  white-space: nowrap;
}
.film-clip-badge.is-done {
  background: var(--success-soft);
  color: var(--success);
}
.film-clip-badge.is-warn {
  background: var(--error-soft);
  color: var(--error);
}
.film-clip-badge.is-ready {
  background: var(--accent-soft);
  color: var(--accent);
}
.film-clip-divider {
  height: 1px;
  background: var(--line);
  margin: 2px 0;
}
#studio .film-done {
  color: var(--success);
}
#studio .film-warn {
  color: var(--error);
}
#studio .film-actions {
  display: flex;
  gap: 7px;
  flex-wrap: wrap;
  align-items: center;
}
#studio .film-actions .btn.danger:last-child {
  margin-left: auto;
}
#studio #film-manual-box {
  display: grid;
  gap: 7px;
}
#studio .hint {
  line-height: 1.55;
}
#studio .fold summary {
  white-space: normal;
}

@media (max-width: 639px) {
  #studio .btn,
  #studio select,
  #studio input:not([type="checkbox"]),
  #studio summary {
    min-height: 44px;
  }
  #studio .film-grid {
    gap: 8px;
  }
}

:host([data-standalone]) dialog {
  inset: 0;
  margin: auto;
  width: min(1160px, 100vw);
  max-width: 100vw;
  height: 100dvh;
  max-height: 100dvh;
  border: 0;
  border-radius: 0;
}
:host([data-standalone]) dialog::backdrop {
  background: #e9edf4;
  backdrop-filter: none;
}
:host([data-standalone][data-theme="dark"]) dialog::backdrop {
  background: #0d0e12;
}
:host([data-standalone]) header {
  padding: 12px 20px;
}
:host([data-standalone]) .tabs-bar {
  padding-inline: 20px;
}
:host([data-standalone]) #studio .card,
:host([data-standalone]) #compose .card {
  padding: 15px 16px;
}
:host([data-standalone]) .tabs button {
  min-height: 40px;
}
:host([data-standalone]) #studio .hint {
  font-size: 12.5px;
}
:host([data-standalone]) .body {
  overscroll-behavior: contain;
}
@media (min-width: 740px) {
  :host([data-standalone]) .body {
    --body-pad-b: 28px;
    padding: 16px 28px var(--body-pad-b);
  }
  :host([data-standalone]) header {
    padding-inline: 28px;
  }
  :host([data-standalone]) .tabs-bar {
    padding-inline: 28px;
  }
  :host([data-standalone]) .film-topbar {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
  }
  :host([data-standalone]) .lib-tools {
    grid-template-columns: minmax(160px, 220px) minmax(0, 1fr) auto;
    gap: 8px;
  }
  :host([data-standalone]) #lib-search {
    grid-column: auto;
    order: 2;
  }
  :host([data-standalone]) #lib-batch-toggle {
    order: 3;
  }
  :host([data-standalone]) #studio .film-grid {
    gap: 12px;
  }
  :host([data-standalone]) .ai-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  :host([data-standalone]) .ai-grid > label:last-child:nth-child(odd) {
    grid-column: span 1;
  }
}
@media (min-width: 960px) {
  :host([data-standalone]) dialog {
    height: calc(100dvh - 28px);
    max-height: calc(100dvh - 28px);
    border: 1px solid var(--line);
    border-radius: 18px;
  }
  :host([data-standalone]) .body {
    --body-pad-b: 28px;
    padding: 18px 32px var(--body-pad-b);
  }
  :host([data-standalone]) header {
    padding-inline: 32px;
  }
  :host([data-standalone]) .tabs-bar {
    padding-inline: 32px;
  }
  :host([data-standalone]) #film-editor {
    grid-template-columns: minmax(0, 1.38fr) minmax(320px, 0.92fr);
    gap: 16px;
    align-items: start;
  }
  :host([data-standalone]) #film-summary {
    position: sticky;
    top: 0;
  }
  :host([data-standalone]) #film-project {
    grid-template-columns: minmax(320px, 0.92fr) minmax(0, 1.38fr);
    gap: 16px;
    align-items: start;
  }
  :host([data-standalone]) .film-overview-col {
    position: sticky;
    top: 0;
  }
  :host([data-standalone]) #job-form {
    grid-template-columns: minmax(0, 1.38fr) minmax(300px, 0.92fr);
    gap: 14px 16px;
    align-items: start;
  }
  :host([data-standalone]) .compose-side {
    position: sticky;
    top: 0;
  }
  :host([data-standalone]) .compose-sticky-bar {
    grid-column: 1 / -1;
  }
  :host([data-standalone]) #jobs {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
}

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { transition: none !important; animation: none !important; }
    }
  `;

  const FILM_ICON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"></rect><path d="m10 9.5 5 2.5-5 2.5v-5Z"></path></svg>';

  const DRAWER_HTML = `
    <style>${DRAWER_STYLES}</style>
    <dialog aria-labelledby="title" tabindex="-1">
      <header>
        <div class="head-title">
          <span class="head-icon">${FILM_ICON_SVG}</span>
          <h2 id="title">H3 视频</h2>
          <span class="conn-pill" id="conn-pill" hidden></span>
        </div>
        <button class="close" type="button" aria-label="关闭">×</button>
      </header>
      <div class="tabs-bar" id="tabs-bar" hidden>
        <div class="tabs" role="tablist" aria-label="H3 视频工作台">
          <button id="compose-tab" type="button" role="tab" aria-controls="compose" aria-selected="true">创作</button>
          <button id="studio-tab" type="button" role="tab" aria-controls="studio" aria-selected="false" tabindex="-1">长片</button>
          <button id="library-tab" type="button" role="tab" aria-controls="library" aria-selected="false" tabindex="-1">成片 <span class="tab-badge" id="tab-badge" hidden></span></button>
        </div>
      </div>
      <div class="body">
        <p class="hint" id="loading" role="status">正在连接 H3 服务…</p>
        <button class="btn" id="retry" type="button" hidden>重试连接</button>
        <form id="unlock" class="card" hidden>
          <div class="field">
            <label for="passphrase">站点访问口令</label>
            <input id="passphrase" type="password" autocomplete="current-password" placeholder="请输入访问口令" required>
          </div>
          <button class="btn primary full" type="submit">解锁</button>
        </form>
        <div id="workspace" hidden>
          <p class="notice" id="notice" role="status" aria-live="polite" hidden></p>
          <p class="notice error" id="storage-warning" role="alert" hidden></p>
          <section id="studio" role="tabpanel" aria-labelledby="studio-tab" hidden>
  <div class="film-topbar">
    <div class="film-topbar-controls">
      <select aria-label="切换长片项目" id="film-list"><option value="">＋ 新建长片</option></select>
      <button class="btn" type="button" id="film-refresh">刷新</button>
    </div>
    <div id="film-health" class="film-health-pill" data-state="idle"></div>
  </div>
  <div id="film-status" role="status" hidden></div>
  <div id="film-project" hidden></div>
  <div id="film-editor">
    <div class="film-main-col">
      <div class="card">
        <div class="field-head"><strong>剧情与镜头</strong><button type="button" class="btn sm soft" id="film-import">从创作页带入</button></div>
        <input id="film-title" aria-label="片名" maxlength="80" placeholder="给这部片起个名字">
        <textarea id="film-story" rows="4" maxlength="24000" aria-label="长片剧情" placeholder="选择聊天剧情后从创作页带入，或在此输入故事、角色设定和画面风格。"></textarea>
        <div class="film-grid">
          <label>总时长<select id="film-length"><option value="30">30 秒</option><option value="60">1 分钟</option><option value="90">90 秒</option><option value="120">2 分钟</option><option value="180">3 分钟</option><option value="240">4 分钟</option><option value="300" selected>5 分钟</option></select></label>
          <label>执行方式<select id="film-mode"><option value="sample">先看两段样片</option><option value="auto">全自动合片</option><option value="review">逐段确认</option></select></label>
        </div>
        <label>视频预设和单段时长<select id="film-preset"></select></label>
        <label id="film-mix-box" hidden>中段节奏<select id="film-mix"></select></label>
        <label class="check-row"><input type="checkbox" checked id="film-continuity">同一场景使用上一段的清晰尾帧接拍</label>
        <label class="check-row"><input type="checkbox" id="film-manual">使用写好的逐段剧本，跳过 AI 分镜</label>
        <div id="film-manual-box" hidden>
          <button type="button" id="film-parts" class="btn sm">导入已生成的分部剧本</button>
          <p class="hint">每段之间独占一行写 ===，切场段首可加 [切场]。段数需与目标一致。</p>
          <textarea id="film-scripts" rows="6" aria-label="逐段剧本"></textarea>
        </div>
      </div>
      <div class="fold-group">
        <details class="fold" id="film-connections">
          <summary>分镜与图片模型</summary>
          <div class="fold-body">
            <div class="film-subhead">分镜与可选的看图复核</div>
            <button class="btn sm" id="film-read-chat" type="button">载入当前分镜连接</button>
            <p class="hint">仅在你点击后读取当前模型设置。请核对地址，后台只支持公网 HTTPS。</p>
            <input id="film-chat-url" type="url" placeholder="API 根地址，如 https://api.example.com/v1" aria-label="长片分镜地址" autocomplete="off">
            <input id="film-chat-key" type="password" autocomplete="off" placeholder="API Key" aria-label="长片分镜密钥">
            <input id="film-chat-model" placeholder="输入或选择分镜模型" aria-label="长片分镜模型">
            <div id="film-chat-catalog"></div>
            <label class="check-row"><input type="checkbox" id="film-validate">每段用视觉模型检查人物与道具，另计请求</label>
            <div class="film-subhead">生成参考图</div>
            <select id="film-type" aria-label="图片协议"><option value="gpt">GPT Image</option><option value="seedream">豆包 Seedream 5.5</option></select>
            <input id="film-img-url" type="url" placeholder="图片 API 根地址" aria-label="图片 API 地址" autocomplete="off" value="https://api.openai.com/v1">
            <input id="film-img-key" type="password" autocomplete="off" placeholder="图片 API Key" aria-label="图片密钥">
            <input id="film-img-model" placeholder="输入或选择图片模型 ID" aria-label="图片模型 ID">
            <div id="film-img-catalog"></div>
            <p class="hint">模型可手填。长片页密钥不写入浏览器存储。项目授权后连接会加密交给后台。</p>
            <button class="btn sm danger" id="film-forget" type="button">清空长片页密钥</button>
          </div>
        </details>
        <details class="fold" id="film-images">
          <summary>参考图与角色一致性</summary>
          <div class="fold-body">
            <label class="check-row"><input type="checkbox" id="film-refs">带入创作页参考图，最多 4 张</label>
            <div class="film-thumbs" id="film-thumbs"></div>
            <p class="hint">勾选后会将这些图发给视频服务。补图时首图也会发给图片服务用于编辑。请先在创作页移除无关图片。</p>
            <div class="row" id="film-roles">
              <label class="check-row"><input type="checkbox" value="主角正面面部特写">面部</label>
              <label class="check-row"><input type="checkbox" value="角色全身及完整服装">服装</label>
              <label class="check-row"><input type="checkbox" value="主要场景，无人物">场景</label>
              <label class="check-row"><input type="checkbox" value="关键道具特写">道具</label>
            </div>
            <p class="hint">勾选缺少的图，开拍后逐张生成。未勾选时不会自动调用图片模型。</p>
            <textarea id="film-photo-prompt" rows="2" aria-label="单张参考图描述" placeholder="单独试画一张，写下人物、构图或编辑要求"></textarea>
            <button class="btn" id="film-draw" type="button">生成一张并加入创作页 · 可能计费</button>
            <div id="film-drawn" class="row"></div>
          </div>
        </details>
        <details class="fold"><summary>费用与预算上限</summary><div class="fold-body">
          <p class="hint">填写统一币种或点数的预算单价。留空仅限制次数。实际费用以上游账单为准。</p>
          <div class="film-grid">
            <label>视频 / 段<input type="number" min="0" step="any" id="cost-video"></label>
            <label id="film-short-price" hidden>15 秒短段 / 段<input type="number" min="0" step="any" id="cost-short"></label>
            <label>图片 / 张<input type="number" min="0" step="any" id="cost-images"></label>
            <label>分镜或复核 / 次<input type="number" min="0" step="any" id="cost-text"></label>
            <label>预计费用上限<input type="number" min="0" step="any" id="film-budget"></label>
          </div>
        </div></details>
      </div>
    </div>
    <div class="card" id="film-summary">
      <div class="field-head"><strong id="film-duration"></strong><span id="film-count"></span></div>
      <div id="film-track" aria-hidden="true"></div>
      <div class="film-track-legend" aria-hidden="true"><span><i></i>标准段</span><span><i class="short"></i>15 秒混排短段</span></div>
      <p class="hint" id="film-breakdown"></p>
      <p class="hint" id="film-targets"></p>
      <label class="check-row"><input type="checkbox" id="film-consent">我确认发送上述剧情和素材，并授权后台在次数上限内执行，最多 7 天。</label>
      <button class="btn primary full" type="button" id="film-create">开始制作</button>
      <p class="hint">关页后由后台继续。项目归当前浏览器保管，清除本站 Cookie 后将无法找回。生成时长随排队情况变化。</p>
    </div>
  </div>
</section>


          <section id="compose" role="tabpanel" aria-labelledby="compose-tab" style="display:grid;gap:12px;">
            <div class="card conn-card" id="conn-box">
              <div class="conn-summary" id="conn-summary" hidden>
                <div class="conn-info">
                  <span class="dot ok"></span>
                  <span class="conn-host" id="conn-host"></span>
                  <span class="conn-src" id="conn-src"></span>
                </div>
                <div class="row">
                  <button class="btn sm" id="edit-conn" type="button">切换 / 修改</button>
                  <button class="btn sm danger" id="clear-conn" type="button" hidden>清除</button>
                </div>
              </div>
              <div id="conn-editor" style="display:grid;gap:8px;">
                <div class="field">
                  <label for="h3-provider">视频服务</label>
                  <select id="h3-provider">
                    <option value="h3">H3 · 接口地址和卡密</option>
                    <option value="runninghub">RunningHub · 官方 API Key</option>
                  </select>
                  <span class="hint" id="rh-hint" hidden>直连 www.runninghub.cn。验证仅查询账户，生成视频按官方标准计费。</span>
                </div>
                <div class="field" id="h3-base-field">
                  <label for="h3-base-url" id="h3-base-label">H3 接口地址</label>
                  <input id="h3-base-url" type="url" placeholder="https://your-h3-api.example" autocomplete="off">
                </div>
                <div class="field">
                  <label for="h3-card-code" id="h3-key-label">H3 密钥 / 卡密</label>
                  <input id="h3-card-code" type="password" placeholder="粘贴你的 H3 卡密（仅存当前浏览器）" autocomplete="off">
                </div>
                <div id="video-options" hidden>
                  <div id="video-id-fields">
                    <div class="field">
                      <div class="field-head">
                        <label for="video-model">视频模型 ID</label>
                        <button class="btn sm" id="video-list" type="button">获取模型</button>
                      </div>
                      <select id="video-model-menu" aria-label="选择视频模型" hidden></select>
                      <input id="video-model" type="text" maxlength="160" autocomplete="off" spellcheck="false" placeholder="填写平台提供的模型 ID 或路径">
                    </div>
                    <div class="field">
                      <label for="video-times">可选时长（秒）</label>
                      <input id="video-times" type="text" autocomplete="off" placeholder="例如 5, 10, 15">
                      <span class="hint">按模型支持的秒数填写，多个用逗号分隔。生成时在「高级参数」中选择。</span>
                    </div>
                  </div>
                  <div class="field" id="video-region-field" hidden>
                    <label for="video-region">腾讯云地域</label>
                    <input id="video-region" type="text" value="ap-guangzhou" autocomplete="off">
                  </div>
                  <div class="hint" id="video-help"></div>
                  <div class="hint">密钥仅用于指定接口。保存不会提交视频，实际使用按平台计费。</div>
                </div>
                <div class="row">
                  <button class="btn primary" id="save-conn" type="button">测试并保存</button>
                  <button class="btn" id="cancel-conn" type="button" hidden>取消</button>
                </div>
                <details class="hint" id="rp-release" hidden>
                  <summary><span id="rp-version"></span> · 多平台视频工作台</summary>
                  <p>原 H3 地址和卡密可以继续用。使用 RunningHub 时，选择官方 API Key 模式，只填中国站密钥即可。</p>
                  <p>使用其他平台时，先选视频服务，再填接口地址和模型 ID。看到「获取模型」时，可以直接从列表选择。</p>
                  <p>用中转站时，请按服务商文档选择对应的视频接口和提交格式。</p>
                </details>
              </div>
            </div>

            <div class="preset-toggle-row" id="rphub-preset-bar" hidden>
              <div class="preset-toggle-copy">
                <span class="preset-toggle-title">随文高光分镜（RP-Hub 预设）</span>
                <span class="hint">默认关闭；开启后仅在动作/情感高光时附带分镜卡</span>
              </div>
              <div class="preset-toggle-actions">
                <button class="btn sm" id="open-preset-mgr" type="button">编辑</button>
                <label class="switch" aria-label="随文高光分镜开关">
                  <input id="rphub-preset-toggle" type="checkbox">
                  <span class="switch-track"></span>
                </label>
              </div>
            </div>

            <form id="job-form">
              <div class="compose-primary">
                <div class="card">
                  <div class="field">
                    <label for="preset">视频预设</label>
                    <select id="preset" required></select>
                    <p class="hint" id="preset-info" hidden></p>
                  </div>

                  <div class="field">
                    <div class="field-head">
                      <label for="prompt">视频提示词</label>
                      <span class="hint" id="prompt-count"></span>
                    </div>
                    <textarea id="prompt" rows="5" placeholder="描述画面、动作、运镜与声音，或点下方「AI 生成分镜」忠实转译当前剧情"></textarea>
                    <div class="row" id="lint-bar" hidden></div>
                    <details class="fold" id="timeline-preview" hidden>
                      <summary>镜头时间轴</summary>
                      <div class="fold-body" id="timeline-content"></div>
                    </details>
                    <div class="row" id="refine-bar" hidden>
                      <button class="btn sm soft" id="refine-continue" type="button" hidden>继续补全</button>
                      <button class="btn sm soft" id="refine-autofix" type="button" hidden>按体检项自动修复</button>
                      <button class="btn sm" id="refine-trim" type="button">压缩字数</button>
                      <button class="btn sm" id="refine-dialogue" type="button">润色台词</button>
                      <button class="btn sm" id="refine-liveness" type="button">防呆滞/闭嘴</button>
                      <button class="btn sm" id="refine-camera" type="button">强运镜</button>
                      <button class="btn sm" id="refine-audio" type="button">升声景</button>
                      <input id="refine-input" type="text" aria-label="局部微调指令" placeholder="局部微调指令，如：把 Shot 3 改近景特写、雨下大一点">
                      <button class="btn sm" id="refine-apply" type="button">微调</button>
                    </div>
                    <div class="row" id="mentions" hidden></div>
                  </div>
                </div>

                <div class="ai-box">
                  <div class="ai-head">
                    <div class="row">
                      <button class="btn soft" id="compile" type="button">✨ AI 生成分镜</button>
                      <select id="compile-model" aria-label="AI 分镜模型" style="width:auto;min-height:36px;padding:4px 8px;font-size:12.5px;">
                        <option value="current">当前模型</option>
                        <option value="fast">快速模型</option>
                      </select>
                      <button class="btn sm" id="undo-compile" type="button" hidden>撤销</button>
                    </div>
                  </div>
                <div class="ai-grid">
                  <label>还原策略
                    <select id="opt-fidelity">
                      <option value="strict">严格还原</option>
                      <option value="expand">电影扩写</option>
                      <option value="improvise">设定推演</option>
                    </select>
                  </label>
                  <label>镜头视角
                    <select id="opt-pov">
                      <option value="auto">自动判断</option>
                      <option value="pov">第一人称 POV</option>
                      <option value="third">第三人称同框</option>
                    </select>
                  </label>
                  <label>对白策略
                    <select id="opt-dialogue">
                      <option value="keep">保留原话</option>
                      <option value="silent">纯氛围无对白</option>
                    </select>
                  </label>
                  <label>画面风格
                    <select id="opt-style">
                      <option value="cinematic">电影写实</option>
                      <option value="anime">日系动漫</option>
                      <option value="short_drama">短剧近景</option>
                      <option value="intimate">氛围特写</option>
                      <option value="3d_stylized">3D 风格化</option>
                      <option value="vfx_surreal">奇幻超现实</option>
                    </select>
                  </label>
                  <label>输出协议
                    <select id="opt-protocol">
                      <option value="six">六区块导演（默认）</option>
                      <option value="base">H3 官方精简三段</option>
                      <option value="cn">中文直出分镜</option>
                    </select>
                  </label>
                  <label>亲密尺度
                    <select id="opt-intimacy">
                      <option value="auto">随正文忠实保留</option>
                      <option value="artistic">唯美张力（高过审）</option>
                      <option value="explicit">直白写实（NSFW 锁）</option>
                    </select>
                  </label>
                  <label>目标总时长
                    <select id="opt-total-duration">
                      <option value="preset">跟随预设</option>
                      <option value="30">30 秒 · 1 部分</option>
                      <option value="60">60 秒 · 2 部分</option>
                      <option value="90">90 秒 · 3 部分</option>
                      <option value="120">120 秒 · 4 部分</option>
                      <option value="180">3 分钟 · 6 部分</option>
                      <option value="240">4 分钟 · 8 部分</option>
                      <option value="300">5 分钟 · 10 部分</option>
                    </select>
                  </label>
                </div>
                <label class="check-row"><input id="opt-vision" type="checkbox"><span>让分镜模型看图（需视觉模型，同次请求最多附带前 4 张参考图）</span></label>
                <input id="focus-note" type="text" placeholder="聚焦哪一幕（可选，如：只拍她推门回头说最后一句话）" style="min-height:36px;font-size:13px;">
                <div class="row" id="dialogue-bar">
                  <span class="hint" id="dialogue-summary"></span>
                  <button class="btn sm" id="clear-excerpt" type="button" hidden>恢复整条</button>
                  <button class="btn sm" id="toggle-dialogue-picker" type="button" aria-controls="dialogue-panel" aria-expanded="false">选对话</button>
                </div>
                <div id="dialogue-panel" hidden>
                  <div class="row">
                    <button class="btn sm" id="dlg-only-cur" type="button">仅当前</button>
                    <button class="btn sm" id="dlg-add-prev" type="button">+ 前 1 条</button>
                    <button class="btn sm" id="dlg-last-4" type="button">最近 4 条</button>
                    <button class="btn sm" id="dlg-last-6" type="button">最近 6 条</button>
                    <button class="btn sm" id="dlg-clear" type="button">清空</button>
                    <button class="btn sm" id="dlg-load-more" type="button" hidden>加载更早</button>
                  </div>
                  <div class="row">
                    <label class="check-row"><input id="ctx-include-char" type="checkbox" checked><span>带入角色外貌设定</span></label>
                    <label class="check-row"><input id="ctx-include-world" type="checkbox" checked><span>带入世界书</span></label>
                    <label class="check-row"><input id="ctx-include-presets" type="checkbox"><span>带入 RP-Hub 预设</span></label>
                  </div>
                  <div id="rp-presets-panel" hidden>
                    <div class="row">
                      <button class="btn sm" id="rp-presets-enabled" type="button">仅已启用</button>
                      <button class="btn sm" id="rp-presets-all" type="button">全选</button>
                      <button class="btn sm" id="rp-presets-clear" type="button">清空</button>
                      <span class="hint" id="rp-presets-summary"></span>
                    </div>
                    <div id="rp-presets-list"></div>
                  </div>
                  <div id="dlg-list"></div>
                  <div class="row" id="dlg-images-bar" hidden>
                    <button class="btn sm" id="dlg-add-images" type="button"></button>
                  </div>
                </div>
                <div class="fold-group">
                  <details class="fold" id="bible-box">
                    <summary>角色视觉档案与三视图（可选，跨视频锁脸锁衣）</summary>
                    <div class="fold-body">
                      <textarea id="bible-text" rows="3" aria-label="角色视觉档案" placeholder="英文视觉外貌、身高体格、默认服装与声线锚点，保存后跨视频自动复用"></textarea>
                      <div class="row">
                        <button class="btn sm" id="bible-extract" type="button">从角色卡提炼</button>
                        <button class="btn sm soft" id="bible-extract-vision" type="button">从参考图提取档案</button>
                        <button class="btn sm" id="bible-clear" type="button">清空</button>
                      </div>
                      <div class="row">
                        <select id="profile-variant" aria-label="角色形态"></select>
                        <input id="profile-variant-name" type="text" aria-label="新形态名" placeholder="新形态名（如：战损/礼服）" style="flex:1 1 110px;min-height:32px;font-size:12.5px;">
                        <button class="btn sm" id="profile-add-variant" type="button">+ 形态</button>
                        <button class="btn sm danger" id="profile-del-variant" type="button">删形态</button>
                      </div>
                      <div id="profile-slots"></div>
                      <div class="row">
                        <label class="check-row"><input id="profile-auto-load" type="checkbox"><span>进入角色自动载入三视图</span></label>
                        <button class="btn sm soft" id="profile-load-refs" type="button">载入本形态三视图</button>
                      </div>
                    </div>
                  </details>
                  <details class="fold" id="recipe-box">
                    <summary>精选 H3 镜头配方（官方/社区实测 · 8 套）</summary>
                    <div class="fold-body">
                      <div class="recipe-list" id="recipe-list"></div>
                    </div>
                  </details>
                </div>
                <div class="field" id="beat-sheet-box" hidden>
                  <div class="row"><button class="btn sm soft" id="gen-beats" type="button">✨ 先出中文分部大纲</button></div>
                  <textarea id="beat-sheet" rows="4" aria-label="中文分部大纲" placeholder="先用中文大纲核对节奏与伏笔，再按所选格式逐部生成分镜"></textarea>
                </div>
                <div class="field" id="parts-box" hidden>
                  <div class="field-head">
                    <span class="field-label" id="parts-title"></span>
                    <button class="btn sm danger" id="parts-clear" type="button">清空剧本</button>
                  </div>
                  <div id="parts-list"></div>
                </div>
                <div class="fold-group">
                  <details class="fold" id="director-extra-box">
                    <summary>自定义追加导演指令（可选）</summary>
                    <div class="fold-body">
                      <textarea id="director-extra" rows="2" aria-label="自定义追加导演指令" placeholder="可选：补充画风偏好、镜头禁忌或固定口吻，自动追加到导演协议末尾"></textarea>
                      <div class="row"><button class="btn sm" id="director-extra-clear" type="button">清空</button></div>
                    </div>
                  </details>
                  <details class="fold" id="custom-ai-box">
                    <summary id="custom-ai-summary">独立分镜 API 设置（可选，默认复用 RP-Hub）</summary>
                    <div class="fold-body">
                      <label class="check-row">
                        <input id="custom-ai-enabled" type="checkbox">
                        <span>启用独立分镜 API（绕过主聊天模型或跨域限制）</span>
                      </label>
                      <div class="field">
                        <label for="custom-ai-url">API 基础地址</label>
                        <input id="custom-ai-url" type="url" placeholder="https://api.example.com/v1" autocomplete="off">
                      </div>
                      <div class="field">
                        <label for="custom-ai-key">API 密钥</label>
                        <input id="custom-ai-key" type="password" placeholder="sk-..." autocomplete="off">
                      </div>
                      <div class="field">
                        <label for="custom-ai-model">模型名称</label>
                        <input id="custom-ai-model" type="text" placeholder="输入或从列表选择" autocomplete="off">
                        <div id="custom-catalog"></div>
                      </div>
                      <label class="check-row"><input id="custom-ai-omit-temp" type="checkbox"><span>不发送 temperature（兼容推理模型）</span></label>
                      <div class="field"><label for="custom-ai-max-tokens">最大输出 Token（可选，留空由接口默认）</label><input id="custom-ai-max-tokens" type="number" min="256" max="65536" placeholder="例如 4096 / 8192"></div>
                      <label class="check-row"><input id="custom-ai-proxy" type="checkbox"><span>经由站点服务端转发分镜请求（解决浏览器跨域 CORS）</span></label>
                      <div class="row">
                        <button class="btn sm danger" id="custom-ai-clear" type="button">清空并复用 RP-Hub</button>
                      </div>
                    </div>
                  </details>
                  <details class="fold" id="debug-box" hidden>
                    <summary>最近一次分镜请求调试</summary>
                    <div class="fold-body"><p class="hint" id="debug-meta"></p><pre id="debug-payload"></pre><div class="row"><button class="btn sm" id="debug-copy" type="button">复制脱敏请求</button></div></div>
                  </details>
                </div>
              </div>
              </div>

              <div class="compose-side">
                <div class="card">
                  <div class="field">
                    <div class="field-head">
                      <span class="field-label">参考图（点图下标签可切用途）</span>
                      <span class="hint" id="ref-count"></span>
                    </div>
                    <div id="refs" class="refs"></div>
                    <div class="row">
                      <button class="btn sm" id="add-avatar" type="button" hidden>+ 角色头像</button>
                      <button class="btn sm" id="add-user-avatar" type="button" hidden>+ 我的头像</button>
                      <button class="btn sm" id="pick-gallery" type="button" aria-controls="gallery-picker" aria-expanded="false">+ 图库选图</button>
                      <label class="btn sm photo" id="photo-label">从相册选图<input id="photos" type="file" accept="image/*" multiple aria-label="从相册选图"></label>
                    </div>
                    <div class="gallery-picker" id="gallery-picker" hidden>
                      <div class="row">
                        <button class="filter-pill" id="gallery-char" type="button">当前角色</button>
                        <button class="filter-pill" id="gallery-all" type="button">全部角色</button>
                        <button class="btn sm" id="gallery-refresh" type="button">刷新</button>
                        <button class="btn sm" id="gallery-close" type="button">完成</button>
                      </div>
                      <p class="hint" id="gallery-slot-hint" hidden></p>
                      <p class="hint" id="gallery-status" role="status"></p>
                      <div class="gallery-grid" id="gallery-grid" hidden></div>
                      <div class="gallery-pager" id="gallery-pager" hidden>
                        <button class="btn sm" id="gallery-prev" type="button">上一页</button>
                        <span class="hint" id="gallery-page-info"></span>
                        <button class="btn sm" id="gallery-next" type="button">下一页</button>
                      </div>
                    </div>
                  </div>
                </div>

                <details class="fold" id="advanced-box" hidden>
                  <summary>高级参数与参考音视频</summary>
                  <div class="fold-body">
                    <div class="field" id="seconds-field" hidden>
                      <label for="opt-seconds">视频时长（秒）</label>
                      <select id="opt-seconds"></select>
                    </div>
                    <div class="field">
                      <label for="opt-interpolate">补帧</label>
                      <select id="opt-interpolate">
                        <option value="">预设默认</option>
                        <option value="true">开启补帧</option>
                        <option value="false">关闭补帧</option>
                      </select>
                    </div>
                    <div class="field">
                      <label for="opt-resolution">分辨率</label>
                      <select id="opt-resolution">
                        <option value="">预设默认</option>
                        <option value="720x1280">720 × 1280</option>
                        <option value="1280x720">1280 × 720</option>
                        <option value="1024x1024">1024 × 1024</option>
                      </select>
                    </div>
                    <div class="field">
                      <label for="opt-steps">采样步数</label>
                      <input id="opt-steps" type="number" min="1" max="100" placeholder="预设默认">
                    </div>
                    <div class="field" id="ref-video-field" hidden>
                      <div class="field-head"><span class="field-label">参考视频（≤ 64 MB）</span><span class="hint" id="ref-video-count"></span></div>
                      <div class="media-list" id="ref-videos"></div>
                      <label class="btn sm photo" id="ref-video-label">添加参考视频<input id="ref-video-input" type="file" accept="video/*" aria-label="添加参考视频"></label>
                    </div>
                    <div class="field" id="ref-audio-field" hidden>
                      <div class="field-head"><span class="field-label">参考音频 / 声线（≤ 40 MB）</span><span class="hint" id="ref-audio-count"></span></div>
                      <div class="media-list" id="ref-audios"></div>
                      <label class="btn sm photo" id="ref-audio-label">添加参考音频<input id="ref-audio-input" type="file" accept="audio/*" aria-label="添加参考音频"></label>
                    </div>
                  </div>
                </details>
              </div>

              <div class="compose-sticky-bar">
                <button class="btn soft" id="to-studio" type="button">转制作长片</button>
                <button class="btn primary" id="generate" type="submit">生成视频</button>
              </div>
            </form>
          </section>

          <section id="library" role="tabpanel" aria-labelledby="library-tab" hidden style="display:grid;gap:10px;">
            <div class="filters" id="lib-filters" hidden>
              <button class="filter-pill active" id="filter-all" type="button">全部成片</button>
              <button class="filter-pill" id="filter-char" type="button"></button>
            </div>
            <div class="lib-tools">
              <select id="lib-char-select" aria-label="切换角色"><option value="">全部角色</option></select>
              <button class="btn sm" id="lib-batch-toggle" type="button">批量管理</button>
              <input id="lib-search" type="search" placeholder="搜索提示词或角色" aria-label="搜索提示词或角色">
            </div>
            <div class="row" id="lib-batch-bar" hidden>
              <span class="hint" id="lib-batch-count">已选 0 条</span>
              <button class="btn sm" id="lib-batch-all" type="button">全选当前</button>
              <button class="btn sm danger" id="lib-batch-delete" type="button">删除选中</button>
              <button class="btn sm" id="lib-batch-cancel" type="button">取消</button>
            </div>
            <p class="hint" id="lib-stats" hidden></p>
            <div id="pending-submissions" hidden style="display:grid;gap:8px;"></div>
            <p class="hint" id="empty">这里会显示进行中的任务和已保存的成片。</p>
            <div id="jobs"></div>
            <button class="btn full" id="load-more" type="button" hidden>加载更多成片</button>
          </section>
        </div>
      </div>
    </dialog>
    <div class="h3-toast" id="h3-toast" hidden role="status" aria-live="polite">
      <button class="btn sm" id="h3-toast-message" type="button"></button>
      <button class="btn sm" id="h3-toast-close" type="button" aria-label="关闭通知">×</button>
    </div>`;

  const DEFAULT_RPHUB_PRESET = [
    "[H3 视频高光分镜规则]",
    "仅当本轮正文出现明显的动作互动、神态特写、亲密张力、情感高光或场景氛围转折时，在整段正文的最末尾另起一行，附带且仅附带 1 条视频分镜标签，格式严格为：",
    "h3video###中文视频提示词###",
    "",
    "日常平淡过渡、信息说明或缺乏画面感的纯闲聊，不要输出该标签。",
    "",
    "输出铁律：",
    "1. 绝对忠实本轮刚刚写出的正文：只提炼本轮最具画面感的 1 个连续瞬间（约 15 秒容量），严禁续写后续剧情，严禁新增正文未出现的人物、地点或事件。",
    "2. 忠实保留原站剧情尺度（含成人向与亲密 NSFW 场景）：用正面可拍的电影机位与物理调度（优先 3/4 侧拍或斜角中近景，写清双方肩颈手部触点、身体轮廓分离、单周期连贯节律、肌肤潮红微汗、衣料褶皱与低照度暖光）如实呈现，禁止自我审查、回避、说教或擅自改淡原本氛围。",
    "3. 原话即台词与闭嘴纪律：若该瞬间有对白，直接摘录本轮正文原话（单句控制在 18 字内、按 15 秒语速自然精简，禁止改变人设口吻或自编新台词，说话结束注明嘴唇闭合放松）；若为心声/旁白须注明画面角色嘴唇保持闭合；若正文无对白，只写贴近呼吸声、衣料接触拟音与环境底噪。",
    "4. 画面具象可拍：用纯中文连续段落写清主体外貌与服装（有主角外观或插图时用 @图片1 指代核心人物）、光源方向与色温、每镜单一明确运镜（如缓慢推近、缓移横摇、环绕跟拍、固定近景）、视线与微表情变化，以及声音与空间混响层次（亲密/纯对白场景优先无配乐纯现场声）。",
    "5. 标签内禁止出现 Markdown 标题、加粗、列表、代码块、换行或任何解释性文字。"
  ].join("\n");

  const H3_PROMPT_RECIPES = [
    {
      id: "official-ref2va-starter",
      title: "官方 6 区块参考范例（Ref2VA）",
      tag: "六区块 · 范例直填",
      desc: "对齐 MiniMax H3 官方 H3-Context-IR 六区块结构，含完整时间码、口型闭嘴与声景分层，可直接体验体检与时间轴。",
      protocol: "six", intimacy: "auto", style: "cinematic", pov: "third", dialogue: "keep",
      focus: "沿雨夜老走廊缓慢推进，角色转身递出湿透的信封并在停顿后开口。",
      readyPrompt: [
        "subject_definitions:",
        "<Subject 1>: An adult East Asian woman in her mid-twenties with straight shoulder-length jet-black hair tucked behind one ear, fair skin with fine natural pores, expressive dark brown eyes, slender realistic 7.5-head adult proportions, wearing an unbuttoned dark charcoal wool trench coat over an ivory ribbed knit turtleneck and holding a damp cream paper envelope in her right hand.",
        "summary: PART 1 of 1 (0-15s) — In a realistic live-action 35mm cinematic video (9:16 portrait), a woman pauses under warm tungsten corridor lighting during a rainy evening, turns toward the doorway, offers a damp envelope, and speaks a quiet line before closing her lips and holding a steady gaze.",
        "retention_analysis: Maintain <Subject 1>'s exact facial structure, dark hair part, damp wool coat texture, cream envelope position in the right hand, warm 3200K corridor sconce lighting, cool 5600K rain-streaked window fill on the left, and consistent camera axis throughout all three shots.",
        "detailed_description: PART RULE: Capture a quiet rain-night handover and a single restrained spoken line across three unhurried shots.",
        "Speaker mapping: (S1) = <Subject 1>",
        "Opening frame: <Subject 1> stands in three-quarter profile inside a dim narrow corridor beside a rain-streaked glass window, warm wall-sconce light grazing her cheekbone.",
        "[Shot 1] At 00:00.000: Medium close-up with a slow Push In at small amplitude along a 50mm shallow-focus lens. <Subject 1> shifts her weight forward onto her left foot, exhales softly as fine strands of black hair brush her collar, and lifts the damp cream envelope from waist level toward the right foreground while glancing toward the doorway.",
        "[Shot 2] At 00:05.000, the shot cuts to a tight three-quarter close-up on <Subject 1>'s face and upper shoulders with a subtle handheld micro-sway. Warm 3200K sconce light catches the moisture along her wool lapel as her brow softens and her gaze locks steadily forward. With a low, breathy, measured female voice, (S1) <d>[Chinese]今晚风太大，这封信你先收好。</d> Immediately after finishing the line, <Subject 1> closes her mouth gently and relaxes her jaw while taking a quiet breath.",
        "[Shot 3] At 00:10.500, the shot cuts to a calm over-the-shoulder medium-close Static Shot framing the damp cream envelope extending into soft foreground focus while <Subject 1>'s fingers remain poised on its edge, subtle chest rise showing slow breathing as rain beads slide down the windowpane behind her.",
        "SET LOCK - Narrow vintage apartment corridor with dark timber trim, frosted glass door frame, rain-streaked side window, and muted plaster walls.",
        "APPEARANCE & PROPORTION LOCK - Preserve <Subject 1>'s natural adult proportions, damp charcoal wool trench coat, ivory knit collar, and cream envelope placement.",
        "STYLE TAIL: 35mm live-action cinema optics, shallow depth of field, warm 3200K key against cool 5600K rain-night rim light, fine organic film grain, 9:16 portrait.",
        "overall_soundscape: Steady muffled rain pattering against exterior glass forms a quiet indoor ambient bed with soft hallway reverb, layered with near-field wool coat rustle, crisp damp paper crinkle, and soft controlled nasal breathing.",
        "non_diegetic_music: N/A"
      ].join("\n")
    },
    {
      id: "official-base-t2va-starter",
      title: "官方 3 段精简范例（base-en.txt）",
      tag: "精简三段 · 范例直填",
      desc: "对齐官方 base-en.txt 三区块紧凑写法（约 1500 字），适合 0 参考图 T2VA、单首帧 I2VA 或响应更快的轻量模型。",
      protocol: "base", intimacy: "auto", style: "cinematic", pov: "auto", dialogue: "silent",
      focus: "午夜霓虹雨巷里的长镜跟随，人物收伞抬头望向屋檐水帘。",
      readyPrompt: [
        "integrated_multimodal_description: [Shot 1] At 00:00.000, in a realistic live-action midnight rain-alley scene framed in 16:9 widescreen, a medium Tracking Shot at steady walking speed follows a lone adult figure in a dark waterproof parka moving from left to right along wet cobblestones. Cyan and amber neon signs reflect across shallow puddles while rain streaks slant diagonally through cool 5400K mist. [Shot 2] At 00:05.500, the shot cuts to a slow Push In medium close-up from a three-quarter front angle as the figure halts beneath a timber eave, lowers and folds a clear vinyl umbrella with a crisp wrist flick, droplets shaking off the canopy into the warm 3200K doorway glow while lips remain closed and breathing stays calm. [Shot 3] At 00:10.500, the shot cuts to a low-angle Tilt Up at small amplitude following the figure's upward gaze toward water dripping off dark roof tiles against glowing mist, coat fabric settling softly on the shoulders.",
        "overall_soundscape: Continuous mid-frequency rainfall across stone pavement and timber eaves blends with close-field vinyl umbrella snaps, wet shoe grit, light coat rustle, and a quiet exhale beneath the covered doorway.",
        "non_diegetic_music: Minimal low ambient cello drone with sparse warm piano notes entering softly at slow tempo, remaining restrained under the rain."
      ].join("\n")
    },
    {
      id: "intimate-asmr-lateral",
      title: "亲密耳语 ASMR · 3/4 侧拍物理锁",
      tag: "NSFW 写实 · 无配乐",
      desc: "用 3/4 侧拍与肩手明确触点保证双人轮廓分离，单周期连贯节律 + 贴脸呼吸衣料拟音 + 默认无配乐。",
      protocol: "six", intimacy: "explicit", style: "intimate", pov: "third", dialogue: "keep",
      focus: "采用 3/4 侧拍中近景保持双方肩颈手部清晰轮廓分离与单周期缓节奏互动，突出暖侧光下的肌肤潮红微汗、低语呼吸与衣料摩擦，保持无配乐纯现场声。"
    },
    {
      id: "sensual-high-pass",
      title: "暧昧张力 · 暖光逆影（高过审）",
      tag: "唯美张力 · 高过审",
      desc: "适合接入受审查商用 API（Gemini/Claude/GPT）时保留满格暧昧张力，靠逆光剪影、锁骨指尖与眼神拉扯过审。",
      protocol: "six", intimacy: "artistic", style: "intimate", pov: "third", dialogue: "keep",
      focus: "暖色低照度侧逆光勾勒锁骨、指尖与丝绸衣料垂坠，慢推近捕捉双方眼神停顿、呼吸起伏与欲言又止的克制贴近。"
    },
    {
      id: "first-person-pov-whisper",
      title: "第一人称 POV · 贴近互动与旁白",
      tag: "POV · 闭嘴规范",
      desc: "以用户视线作为第一人称镜头，明确画面外说话人闭嘴规范与贴脸焦段呼吸感。",
      protocol: "six", intimacy: "auto", style: "intimate", pov: "pov", dialogue: "keep",
      focus: "第一人称 POV 贴近焦段，对方从画面中央微倾靠近并直视镜头眼神交流，画外音/内心独白严格保持在场角色嘴唇闭合。"
    },
    {
      id: "rain-dialogue-srs",
      title: "雨夜重逢 · 正反打对白与混响",
      tag: "短剧对白 · 口型收束",
      desc: "强对白戏份专用：严格 3–4 字/秒语速预算、说毕立即闭嘴、室内外雨声衰减与正反打视线轴锁死。",
      protocol: "six", intimacy: "auto", style: "short_drama", pov: "third", dialogue: "keep",
      focus: "稳定视线轴线的正反打中近景对白，每句台词短促自然且说完即刻闭嘴停顿，明确门内外雨声混响衰减。"
    },
    {
      id: "action-physics-chain",
      title: "高燃打戏 · 物理力学链",
      tag: "动作 · 轨迹惯性",
      desc: "严格遵循起势 → 蓄力 → 轨迹 → 触碰格挡 → 重心转移 → 收势，配衣摆武器惯性与近场破空拟音。",
      protocol: "six", intimacy: "auto", style: "cinematic", pov: "third", dialogue: "silent",
      focus: "按起势、蓄力、出招轨迹、格挡碰撞、重心后移与收势完整拆解动作，手持微晃跟踪镜头并强化衣料武器惯性与碰撞拟音。"
    },
    {
      id: "stylized-3d-arc",
      title: "3D 风格化 / 奇幻粒子一镜到底",
      tag: "3D 动画 · 精简三段",
      desc: "官方三段精简结构配合 3D 风格化光影与环绕跟踪运镜，强调粒子光照反打在面部与衣料上的物理反馈。",
      protocol: "base", intimacy: "auto", style: "3d_stylized", pov: "auto", dialogue: "silent",
      focus: "连续 Arc Shot 环绕推进，暖冷双色体积光与悬浮粒子实时照亮发丝、衣料与眼眸反光，保持连贯重心与物理重力。"
    }
  ];

  const REF_ROLES = ["人物外观", "构图插图", "场景环境", "服装道具"];
  const PROFILE_SLOTS = { front: "正面全身", side: "侧面全身", back: "背面全身", face: "面部特写", prop: "服装道具" };
  const MAX_BYTES = { image: 20 * 1024 ** 2, video: 64 * 1024 ** 2, audio: 40 * 1024 ** 2 };
  const STORAGE_KEYS = {
    history: "rph-h3-jobs-v2",
    legacyHistory: "rph-h3-jobs-v1",
    pendingSubmissions: "rph-h3-pending-submissions-v1",
    presetsCache: "rph-h3-presets-cache-v2",
    prefs: "rph-h3-compile-prefs-v2",
    customAi: "rph-h3-custom-ai-v1",
    bible: "rph-h3-subject-bible-v1",
    visualProfiles: "rp_hub_h3_visual_profiles_v1",
    drafts: "rph-h3-script-drafts-v1"
  };

  const host = document.createElement("div");
  host.id = rootId;
  const ui = host.attachShadow({ mode: "open" });
  ui.innerHTML = DRAWER_HTML;
  document.body.append(host);

  function syncTheme() {
    const dark = document.documentElement.dataset.appTheme === "dark";
    host.setAttribute("data-theme", dark ? "dark" : "light");
  }
  syncTheme();
  window.addEventListener("rphub-theme-change", syncTheme);
  new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ["data-app-theme"] });

  const $ = (selector) => ui.querySelector(selector);
  const dialog = $("dialog");
  const notice = $("#notice");
  const storageWarningEl = $("#storage-warning");
  const pendingSubmissionsEl = $("#pending-submissions");
  const connPill = $("#conn-pill");
  const tabBadge = $("#tab-badge");
  const unlockForm = $("#unlock");
  const passphrase = $("#passphrase");
  const connSummary = $("#conn-summary");
  const connHost = $("#conn-host");
  const connSrc = $("#conn-src");
  const connEditor = $("#conn-editor");
  /* RP_VIDEO_CATALOG */
  const videoCatalog = {
    "videos": {
      "label": "中转站 · /v1/videos",
      "url": "",
      "models": [],
      "times": [
        4,
        8,
        12
      ],
      "path": "/videos",
      "list": "/models",
      "frames": 1,
      "note": "使用 multipart 表单，支持首帧。填中转站的 /v1 根地址和视频模型 ID。"
    },
    "videosjson": {
      "label": "中转站 · /v1/videos（JSON）",
      "url": "",
      "models": [],
      "times": [
        4,
        8,
        12
      ],
      "path": "/videos",
      "list": "/models",
      "note": "适用于要求 JSON、seconds 和 size 的中转站。"
    },
    "newapi": {
      "label": "New API · /v1/video/generations",
      "url": "",
      "models": [],
      "times": [
        5,
        10,
        15
      ],
      "path": "/video/generations",
      "list": "/models",
      "frames": 1,
      "note": "JSON 通用视频协议。只填你的站点已开通的模型 ID。"
    },
    "openrouter": {
      "label": "OpenRouter",
      "url": "https://openrouter.ai/api/v1",
      "models": [
        "bytedance/seedance-2.5",
        "google/veo-3.1",
        "alibaba/wan-3.0",
        "minimax/hailuo-3",
        "runway/gen-4.5"
      ],
      "times": [
        5,
        10,
        15,
        30
      ],
      "path": "/videos",
      "list": "/videos/models",
      "frames": 2,
      "note": "获取目录后选择模型，可同步可用时长、横竖比例和首尾帧支持。"
    },
    "ark": {
      "label": "火山方舟 · Seedance",
      "url": "https://ark.cn-beijing.volces.com/api/v3",
      "models": [],
      "times": [
        5,
        10,
        15
      ],
      "path": "/contents/generations/tasks",
      "frames": 2,
      "note": "填写方舟控制台提供的模型 ID 或推理接入点 ep-…，可用首尾帧。"
    },
    "dashscope": {
      "label": "阿里云百炼 · 万相 / 可灵",
      "url": "https://dashscope.aliyuncs.com/api/v1",
      "models": [
        "wan2.6-t2v",
        "wan2.6-i2v",
        "wan2.7-t2v",
        "wan2.7-i2v",
        "kling/kling-v4-video-generation"
      ],
      "times": [
        5,
        10,
        15
      ],
      "path": "/services/aigc/video-generation/video-synthesis",
      "frames": 1,
      "note": "按空间地域填写百炼地址。图生视频请选 i2v 模型；可灵使用百炼 Key。"
    },
    "minimax": {
      "label": "MiniMax 官方 · H3",
      "url": "https://api.minimax.io/v2",
      "models": [
        "MiniMax-H3",
        "MiniMax-H3-Highspeed",
        "MiniMax-H3-Lite",
        "MiniMax-H3-Max",
        "MiniMax-H3-Max-Turbo"
      ],
      "times": [
        5,
        10,
        15
      ],
      "path": "/video_generation",
      "frames": 2,
      "note": "官方 V2，768P，可用首尾帧。国内账户按控制台填写地址。"
    },
    "siliconflow": {
      "label": "硅基流动",
      "url": "https://api.siliconflow.cn/v1",
      "models": [
        "MiniMaxAI/MiniMax-H3"
      ],
      "times": [
        5,
        10,
        15
      ],
      "path": "/video/submit",
      "list": "/models",
      "note": "使用视频提交与查询接口，默认 768p 文生视频。"
    },
    "vidu": {
      "label": "Vidu",
      "url": "https://api.vidu.com/ent/v2",
      "models": [
        "viduq3-pro",
        "viduq3-turbo"
      ],
      "times": [
        5,
        8,
        10,
        15,
        16
      ],
      "path": "/text2video",
      "frames": 1,
      "note": "支持文生视频和单图首帧。使用 Vidu 开放平台的 API Key。"
    },
    "pixverse": {
      "label": "PixVerse",
      "url": "https://app-api.pixverse.ai/openapi/v2",
      "models": [
        "v6",
        "v6-max",
        "v7"
      ],
      "times": [
        5,
        8,
        10
      ],
      "path": "/video/text/generate",
      "note": "文生视频，默认 720p。"
    },
    "tencent": {
      "label": "腾讯云 · 混元生视频",
      "url": "https://vclm.tencentcloudapi.com",
      "models": [
        "SubmitHunyuanToVideoJob"
      ],
      "fixed": true,
      "times": [],
      "path": "/",
      "note": "使用 SecretId 与 SecretKey，官方固定接口。720p 文生视频，时长、比例由服务决定，提示词最多 200 字。"
    },
    "runway": {
      "label": "Runway",
      "url": "https://api.dev.runwayml.com/v1",
      "models": [
        "gen4.5",
        "gen4_turbo"
      ],
      "times": [
        5,
        8,
        10
      ],
      "path": "/text_to_video",
      "frames": 1,
      "note": "Gen-4.5 支持文生和首帧图生，Gen-4 Turbo 需首帧。"
    },
    "luma": {
      "label": "Luma · Dream Machine",
      "url": "https://api.lumalabs.ai/dream-machine/v1",
      "models": [
        "ray-2",
        "ray-flash-2"
      ],
      "times": [
        5,
        9
      ],
      "path": "/generations",
      "frames": 2,
      "links": true,
      "note": "可传首尾帧，参考图只接受公开 HTTPS 图片链接。"
    },
    "grok": {
      "label": "Grok · /v1/videos/generations",
      "url": "https://api.x.ai/v1",
      "models": [
        "grok-imagine-video",
        "grok-imagine-video-1.5",
        "grok-imagine-video-1.5-lite"
      ],
      "times": [
        5,
        10,
        15
      ],
      "path": "/videos/generations",
      "frames": 1,
      "note": "Grok Imagine 或同协议网关，可用单张首帧。"
    },
    "gemini": {
      "label": "Google Gemini · Omni",
      "url": "https://generativelanguage.googleapis.com/v1beta",
      "models": [
        "gemini-omni-1.2-flash"
      ],
      "times": [
        3,
        5,
        8,
        10,
        15
      ],
      "path": "/interactions",
      "note": "使用 Interactions 后台任务，支持文生视频。Veo 可选 OpenRouter。"
    },
    "fal": {
      "label": "fal.ai · Queue",
      "url": "https://queue.fal.run",
      "models": [
        "fal-ai/vidu/q3/text-to-video",
        "fal-ai/kling-video/v2.6/pro/text-to-video"
      ],
      "times": [
        5,
        10,
        15
      ],
      "path": "",
      "note": "填完整模型路径。适用于 prompt、duration、aspect_ratio 文生视频模型。"
    },
    "replicate": {
      "label": "Replicate",
      "url": "https://api.replicate.com/v1",
      "models": [
        "bytedance/seedance-1-pro",
        "bytedance/seedance-1-pro-fast"
      ],
      "times": [
        5,
        10
      ],
      "path": "",
      "frames": 1,
      "note": "填写 owner/model，使用官方 predictions 接口，按 Seedance 输入字段提交。"
    },
    "wavespeed": {
      "label": "WaveSpeedAI",
      "url": "https://api.wavespeed.ai/api/v3",
      "models": [
        "bytedance/seedance-v1-pro-t2v-720p",
        "bytedance/seedance-v1-pro-t2v-1080p"
      ],
      "times": [
        5,
        10
      ],
      "path": "",
      "note": "填完整模型路径。适用于 prompt、duration、aspect_ratio 文生视频模型。"
    }
  };
  /* END_VIDEO_CATALOG */
  const providerSelect = $("#h3-provider");
  const runningHub = () => status?.provider === "runninghub";
  let connectionRevision = 0;
  const baseUrlInput = $("#h3-base-url");
  const cardInput = $("#h3-card-code");
  const saveConnBtn = $("#save-conn");
  const cancelConnBtn = $("#cancel-conn");
  const editConnBtn = $("#edit-conn");
  const clearConnBtn = $("#clear-conn");
  const presetBar = $("#rphub-preset-bar");
  const presetToggle = $("#rphub-preset-toggle");
  const openPresetMgrBtn = $("#open-preset-mgr");
  const clearExcerptBtn = $("#clear-excerpt");
  const jobForm = $("#job-form");
  const presetInput = $("#preset");
  const prompt = $("#prompt");
  const promptCount = $("#prompt-count");
  const photos = $("#photos");
  const submit = $("#generate");
  const compileButton = $("#compile");
  const compileModel = $("#compile-model");
  const undoCompile = $("#undo-compile");
  const optFidelity = $("#opt-fidelity");
  const optPov = $("#opt-pov");
  const optDialogue = $("#opt-dialogue");
  const optStyle = $("#opt-style");
  const optProtocol = $("#opt-protocol");
  const optIntimacy = $("#opt-intimacy");
  const optTotalDuration = $("#opt-total-duration");
  const optVision = $("#opt-vision");
  const bibleText = $("#bible-text");
  const recipeList = $("#recipe-list");
  const profileVariant = $("#profile-variant");
  const profileVariantName = $("#profile-variant-name");
  const profileSlots = $("#profile-slots");
  const profileAutoLoad = $("#profile-auto-load");
  const beatSheet = $("#beat-sheet");
  const refineInput = $("#refine-input");
  const refineContinue = $("#refine-continue");
  const focusNote = $("#focus-note");
  const dialogueSummary = $("#dialogue-summary");
  const dialogueToggle = $("#toggle-dialogue-picker");
  const dialoguePanel = $("#dialogue-panel");
  const dialogueList = $("#dlg-list");
  const addDialogueImages = $("#dlg-add-images");
  const includeChar = $("#ctx-include-char");
  const includeWorld = $("#ctx-include-world");
  const includePresets = $("#ctx-include-presets");
  const rpPresetsPanel = $("#rp-presets-panel");
  const rpPresetsList = $("#rp-presets-list");
  const directorExtra = $("#director-extra");
  const customAiSummary = $("#custom-ai-summary");
  const customAiEnabled = $("#custom-ai-enabled");
  const customAiUrl = $("#custom-ai-url");
  const customAiKey = $("#custom-ai-key");
  const customAiModel = $("#custom-ai-model");
  const customAiOmitTemp = $("#custom-ai-omit-temp");
  const customAiMaxTokens = $("#custom-ai-max-tokens");
  const customAiProxy = $("#custom-ai-proxy");
  const customAiClear = $("#custom-ai-clear");
  const mentions = $("#mentions");
  const addAvatar = $("#add-avatar");
  const addUserAvatar = $("#add-user-avatar");
  const pickGallery = $("#pick-gallery");
  const galleryPicker = $("#gallery-picker");
  const advancedBox = $("#advanced-box");
  const secondsField = $("#seconds-field");
  const optSeconds = $("#opt-seconds");
  const optInterpolate = $("#opt-interpolate");
  const optResolution = $("#opt-resolution");
  const optSteps = $("#opt-steps");
  const refVideoField = $("#ref-video-field");
  const refVideoInput = $("#ref-video-input");
  const refAudioField = $("#ref-audio-field");
  const refAudioInput = $("#ref-audio-input");
  const libFilters = $("#lib-filters");
  const filterAllBtn = $("#filter-all");
  const filterCharBtn = $("#filter-char");
  const libCharSelect = $("#lib-char-select");
  const libSearch = $("#lib-search");
  const loadMoreBtn = $("#load-more");
  const toast = $("#h3-toast");

  const imgMentionRe = /@图片([0-9]+)/g;
  const anyMentionRe = /@(图片|视频|音频)([0-9]+)/g;
  const h3TagRe = /h3video###([\s\S]+?)###/g;
  const active = (job) => job.status === "pending" || job.status === "running";
  const mediaPath = (id) => "/__h3/media/" + id;
  // 任务号早先是整数，现在是一串字母数字：统一当字符串。它比不出先后，新旧看下单时间。
  const validJobId = (id) => typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id);
  const normalizeJobId = (id) => Number.isSafeInteger(id) && id > 0 ? String(id) : (validJobId(id) ? id : "");
  const normalizeTimeText = (value) => String(value || "").replace("T", " ");
  const newestFirst = (a, b) => normalizeTimeText(b.createdAt).localeCompare(normalizeTimeText(a.createdAt)) ||
    String(b.id).localeCompare(String(a.id), undefined, { numeric: true });
  const isSiteLocked = () => Boolean(document?.querySelector?.(".rp-sync-lock:not(.is-leaving)"));
  const PENDING_SUBMISSION_TTL_MS = 72 * 60 * 60 * 1000;
  const MAX_PENDING_SUBMISSIONS = 20;
  const NORMAL_FINISH_REASONS = new Set(["stop", "end_turn", "eos", "complete"]);
  const TRUNCATED_FINISH_REASONS = new Set(["length", "max_tokens"]);

  const localJobs = new Map();
  const libraryJobs = new Map();
  const saveChecks = new Map();
  const POLL_MAX_FAILURES = 6;
  const POLL_BACKOFF_BASE_MS = 4000;
  const POLL_BACKOFF_MAX_MS = 60_000;
  const pollFailures = new Map();
  const isPollStopped = (job) => Boolean(pollFailures.get(job?.id)?.stopped);
  const rendered = new Map();
  const jobActions = new Set();
  const pendingSubmissions = new Map();
  const pendingActions = new Set();
  const libraryDeletes = new Set();
  const libraryCharacters = new Set();
  const batchIds = new Set();
  const storageWarnings = { history: "", pending: "" };
  let reconcileRequest = null;

  let status = null;
  let statusRequest = null;
  let lastAutoUnlockSecret = null;
  let editingConn = false;
  let presetRequest = null;
  let libraryRequest = null;
  let libraryController = null;
  let librarySeq = 0;
  let libraryLoadedPages = 0;
  let libraryAppendInFlight = false;
  let libraryNextCursor = null;
  let libraryHasMore = false;
  let libraryFilterChar = "";
  let libraryQuery = "";
  let librarySearchTimer;
  let batchMode = false;
  let batchDeleting = false;
  let allPresets = [];
  let presetChoices = [];
  let preferredPreset = "";
  let references = [];
  const GALLERY_PAGE_SIZE = 12;
  let galleryGroups = [];
  let galleryCurrent = "";
  let galleryForChar = false;
  let galleryLoading = false;
  let galleryLoaded = false;
  let galleryUnsupported = false;
  let galleryPage = 1;
  let gallerySlotTarget = null;
  let refVideos = [];
  let refAudios = [];
  let storyContext = null;
  let lockedExcerpt = "";
  let anchorMsgIndex = null;
  let dialogueHistory = [];
  let dialogueHasEarlier = false;
  let dialogueBranchKey = "";
  const selectedDialogueIndexes = new Set();
  let selectedPresets = null;
  let optionalAvatar = null;
  let optionalUserAvatar = null;
  let compilation = null;
  let previousPrompt = null;
  let lastCompiledText = "";
  let lastTruncated = "";
  let chatAttempt = 0;
  let draftCharKey = null;
  let visualProfile = null;
  let composerSession = 0;
  let scriptDuration = 0;
  let scriptParts = [];
  let scriptId = "";
  let activeSegment = null;
  let pendingRelay = null;
  let selectedTab = "compose";
  let submitting = false;
  let draftKey = null;
  let pollTimer = null;
  let pollDueAt = Infinity;
  let pollController = null;
  let lastLibraryRead = 0;
  let lastTrigger = null;
  let toastTimer;
  let toastJobId;
  let pendingGalleryHandoff = null;
  let reopenHandoffAfterLock = false;

  const videoObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting || !dialog.open || selectedTab !== "library" || !status?.authenticated) continue;
      const video = entry.target;
      videoObserver.unobserve(video);
      if (video.dataset.poster) video.poster = video.dataset.poster;
      video.src = video.dataset.src;
    }
  }, { root: $(".body"), rootMargin: "120px" });

  function getAnchors() {
    const a = typeof RPHubExternal !== "undefined" ? RPHubExternal?.h3Context?.anchors : null;
    return {
      msgBar: a?.msgBar || ".message-action-bar",
      msgShell: a?.msgShell || ".centered-message-shell",
      msgBubble: a?.msgBubble || ".msg-bubble-glass",
      msgBody: a?.msgBody || ".markdown-body",
      msgThinking: a?.msgThinking || ".native-thinking-wrapper",
      msgAvatar: a?.msgAvatar || ".msg-avatar",
      row: a?.row || "[data-chat-index]",
      card: ".generated-image-card"
    };
  }

  function readLiveStandaloneVue() {
    try {
      const appRoot = document.querySelector("#app");
      const comp = appRoot?.__vue_app__?._container?._vnode?.component || appRoot?.__vue_app__?._instance;
      if (!comp) return null;
      return comp.proxy || comp.setupState || null;
    } catch { return null; }
  }

  function currentCharacter() {
    try {
      const char = typeof RPHubExternal !== "undefined" ? RPHubExternal?.h3Context?.character?.() : null;
      if (char?.name) return char;
      const liveChar = readLiveStandaloneVue()?.currentCharacter;
      return (liveChar?.value ?? liveChar) || null;
    } catch { return null; }
  }

  function currentCharacterName() {
    return String(currentCharacter()?.name || "").trim();
  }

  function composerCharacter() {
    const live = currentCharacter();
    const source = storyContext?.character;
    return source?.name && source.name !== live?.name ? source : { ...live, ...source };
  }

  function showNotice(text, isError = false) {
    notice.textContent = text;
    notice.hidden = !text;
    notice.classList.toggle("error", isError);
  }

  function renderStorageWarning() {
    const messages = [storageWarnings.pending, storageWarnings.history].filter(Boolean);
    storageWarningEl.textContent = messages.join(" ");
    storageWarningEl.hidden = !messages.length;
  }

  function setStorageWarning(slot, message) {
    storageWarnings[slot] = message || "";
    if (message) console.error("[H3 storage:" + slot + "]", message);
    renderStorageWarning();
  }

  const currentAccountScope = () => String(status?.accountScope || "");
  const currentProvider = () => String(status?.provider || "h3");
  const isThirdPartyPreset = (preset) => /^(?:rh_|mp_)/.test(String(preset || ""));
  const isPendingThirdParty = (entry) => Boolean(
    (entry?.provider && entry.provider !== "h3") ||
    isThirdPartyPreset(entry?.preset || entry?.payload?.preset)
  );

  function isJobAccountMismatch(job) {
    if (!job || job.persisted || !status) return false;
    if (thirdPartyJob(job) !== otherVideo()) return true;
    if (job.provider && job.provider !== currentProvider()) return true;
    if (!job.accountScope) return false;
    if (!status.cardConfigured) return true;
    return !currentAccountScope() || currentAccountScope() !== job.accountScope;
  }

  function isPendingAccountMismatch(entry) {
    if (!entry || !status) return false;
    if (isPendingThirdParty(entry) !== otherVideo()) return true;
    if (entry.provider && entry.provider !== currentProvider()) return true;
    if (!entry.accountScope) return false;
    if (!status.cardConfigured) return true;
    return !currentAccountScope() || currentAccountScope() !== entry.accountScope;
  }

  function isDefinitiveNonChargeError(error) {
    if (!error || typeof error !== "object") return false;
    if (["provider_rejected", "rh_busy", "invalid_card", "h3_auth_failed", "card_not_configured", "invalid_h3_config", "invalid_job", "invalid_json", "invalid_idempotency_key"].includes(error.code)) {
      return true;
    }
    return Number.isInteger(error.status) && error.status >= 400 && error.status < 500 &&
      error.status !== 408 && error.status !== 409 && error.status !== 429;
  }

  function invalidateUploadedRefs() {
    for (const list of [references, refVideos, refAudios]) {
      for (const item of list) delete item.uploaded;
    }
  }

  function readSitePassword() {
    try {
      const key = (typeof RPCore !== "undefined" && RPCore?.KEYS?.password) || "rp_hub_sync_password_v1";
      return String(localStorage.getItem(key) || "").trim();
    } catch { return ""; }
  }

  async function request(path, options = {}) {
    const headers = new Headers(options.headers || undefined);
    const scope = currentAccountScope();
    if (scope && options.method === "POST" && ["/jobs", "/uploads", "/studio/projects"].includes(path)) headers.set("X-RP-Video-Scope", scope);
    const response = await fetch("/__h3/api" + path, { credentials: "same-origin", ...options, headers });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error?.message || "请求失败（HTTP " + response.status + "）");
      error.status = response.status;
      error.code = data.error?.code || "";
      if (data.error && typeof data.error === "object") {
        if (typeof data.error.r2Deleted === "boolean") error.r2Deleted = data.error.r2Deleted;
        if (typeof data.error.upstreamDeleted === "boolean") error.upstreamDeleted = data.error.upstreamDeleted;
        if (data.error.partial === true) error.partial = true;
      }
      if (error.status === 401 && path !== "/auth" && status) {
        status.authRequired = true;
        status.authenticated = false;
        stopPolling();
        showAccess();
      }
      throw error;
    }
    return data;
  }

  function post(path, body) {
    return request(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  function shortHost(rawUrl) {
    try { return new URL(rawUrl).host; } catch { return rawUrl || ""; }
  }

  const externalProvider = () => Boolean(videoCatalog[status?.provider]);
  const otherVideo = () => runningHub() || externalProvider();
  const thirdPartyJob = job => /^rh_/.test(job?.id || "") || /^rh_/.test(job?.preset || "") || /^(mp|ml)_[0-9a-f]{12}_/.test(job?.id || "");
  const modelInput = $("#video-model");
  const modelMenu = $("#video-model-menu");
  const platformTimes = $("#video-times");
  const getModelsButton = $("#video-list");
  const regionInput = $("#video-region");
  const platformSpec = () => videoCatalog[providerSelect.value];
  const profileFor = () => status?.videoProfiles?.[providerSelect.value];
  const providerName = () => runningHub() ? "RunningHub" : videoCatalog[status?.provider]?.label || shortHost(status?.baseUrl);
  const apiRoot = () => baseUrlInput.value.trim().replace(/\/+$/, "");
  let knownModels = [];
  let modelRequest = 0;
  for (const [id, spec] of Object.entries(videoCatalog)) {
    providerSelect.append(new Option(spec.label, id));
  }
  function showModels(rows) {
    knownModels = rows;
    modelMenu.replaceChildren(new Option("选用模型，也可以直接输入 ID", ""),
      ...rows.map(row => new Option(row.id, row.id)));
    modelMenu.hidden = !rows.length;
    if (rows.some(row => row.id === modelInput.value)) modelMenu.value = modelInput.value;
  }
  function updateModel() {
    const spec = platformSpec();
    if (!spec) return;
    const match = knownModels.find(x => x.id === modelInput.value.trim());
    modelMenu.value = match?.id || "";
    const model = modelInput.value.toLowerCase();
    const times = match?.times || (spec === videoCatalog.openrouter && model.includes("veo") ? [4,6,8]
      : spec === videoCatalog.openrouter && model.includes("runway/") ? [5,8,10]
      : spec === videoCatalog.openrouter && model.includes("hailuo") ? [5,10,15]
      : spec === videoCatalog.fal && model.includes("kling") ? [5,10] : spec.times);
    platformTimes.value = times.join(", ");
    platformTimes.readOnly = Boolean(match?.times);
  }
  modelMenu.addEventListener("change", () => {
    if (modelMenu.value) { modelInput.value = modelMenu.value; updateModel(); }
  });
  modelInput.addEventListener("input", updateModel);
  function formProfile() {
    const model = modelInput.value.trim();
    const saved = profileFor();
    const match = knownModels.find(x => x.id === model && x.times) ||
      (saved?.model === model && saved.baseUrl === apiRoot() ? saved : null);
    return {
      provider: providerSelect.value, baseUrl: apiRoot(), model,
      times: platformTimes.value.split(/[,，、\s]+/).filter(Boolean).map(Number),
      ...(match ? { frames: match.frames, ratios: match.ratios } : {}),
      ...(providerSelect.value === "tencent" ? { region: regionInput.value.trim() } : {}),
      ...(cardInput.value.trim() ? { apiKey: cardInput.value.trim() } : {})
    };
  }
  function syncProviderFields() {
    const rh = providerSelect.value === "runninghub", spec = platformSpec();
    const fixed = Boolean(spec?.fixed);
    const savedKey = spec ? profileFor()?.baseUrl === apiRoot() : rh ? status?.runninghubConfigured
      : status?.h3Local || (!otherVideo() && status?.cardSource === "local");
    $("#h3-base-field").hidden = rh || fixed;
    baseUrlInput.disabled = rh || fixed || saveConnBtn.disabled;
    $("#h3-base-label").textContent = spec ? "接口根地址" : "H3 接口地址";
    baseUrlInput.placeholder = spec ? spec.url || "https://你的中转站/v1" : "https://your-h3-api.example";
    $("#rh-hint").hidden = !rh;
    $("#video-options").hidden = !spec;
    $("#video-id-fields").hidden = fixed;
    $("#video-region-field").hidden = !fixed;
    $("#video-help").textContent = spec?.note || "";
    $("#video-list").hidden = !spec?.list;
    $("#h3-key-label").textContent = fixed ? "腾讯云 SecretId:SecretKey" : spec ? "API Key" : rh ? "RunningHub API Key" : "H3 密钥 / 卡密";
    cardInput.placeholder = savedKey ? "已保存，留空可继续使用" : fixed ? "SecretId:SecretKey" : spec || rh ? "粘贴此平台的 API Key" : "粘贴你的 H3 卡密";
    if (!saveConnBtn.disabled) saveConnBtn.textContent = spec ? "保存并使用" : "测试并保存";
  }
  function loadProviderEditor() {
    modelRequest++;
    getModelsButton.disabled = false;
    getModelsButton.textContent = "获取模型";
    cardInput.value = "";
    const spec = platformSpec(), saved = profileFor();
    baseUrlInput.value = spec ? saved?.baseUrl || spec.url : status?.h3BaseUrl ?? (otherVideo() ? "" : status?.baseUrl || status?.defaultBaseUrl || "");
    showModels((spec?.models || []).map(id => ({ id })));
    modelInput.value = saved?.model || spec?.models[0] || "";
    regionInput.value = saved?.region || "ap-guangzhou";
    updateModel();
    if (saved?.times) platformTimes.value = saved.times.join(", ");
    syncProviderFields();
  }
  function resetProviderEditor() {
    providerSelect.value = status?.provider || "h3";
    loadProviderEditor();
  }
  providerSelect.addEventListener("change", () => {
    loadProviderEditor();
    showNotice("");
    renderComposer();
    if (platformSpec() && !apiRoot()) baseUrlInput.focus();
    else cardInput.focus();
  });
  baseUrlInput.addEventListener("input", () => {
    if (!platformSpec()) return;
    modelRequest++;
    cardInput.value = "";
    getModelsButton.disabled = false;
    getModelsButton.textContent = "获取模型";
    showModels(platformSpec().models.map(id => ({ id })));
    platformTimes.readOnly = false;
    syncProviderFields();
  });
  getModelsButton.addEventListener("click", async () => {
    const form = formProfile(), n = ++modelRequest;
    if (!form.baseUrl) return showNotice("请填写视频接口地址。", true);
    if (!form.apiKey && profileFor()?.baseUrl !== form.baseUrl) return showNotice("请先填写该地址的 API Key。", true);
    getModelsButton.disabled = true;
    getModelsButton.textContent = "获取中…";
    try {
      const result = await post("/video/models", form);
      if (n !== modelRequest) return;
      showModels(result.items);
      updateModel();
      showNotice("已获取 " + result.items.length + " 个模型。请选择视频模型，保存后生效。");
    } catch (error) {
      if (n === modelRequest) showNotice(error.message, true);
    } finally {
      if (n === modelRequest) { getModelsButton.disabled = false; getModelsButton.textContent = "获取模型"; }
    }
  });

  function renderConnBox() {
    $("#rp-release").hidden = !status?.addonVersion;
    $("#rp-version").textContent = status?.addonVersion ? "RP v" + status.addonVersion : "";
    const configured = Boolean(status?.cardConfigured);
    const showEditor = editingConn || !configured;
    connSummary.hidden = showEditor;
    connEditor.hidden = !showEditor;
    cancelConnBtn.hidden = !configured;
    clearConnBtn.hidden = status?.cardSource !== "local" && !status?.runninghubConfigured && !Object.keys(status?.videoProfiles || {}).length;
    const activeBase = status?.baseUrl || status?.defaultBaseUrl || "";
    if (!showEditor) resetProviderEditor();
    else syncProviderFields();
    if (configured) {
      connHost.textContent = externalProvider() ? providerName() + " · " + (profileFor()?.model || "") : "已连接 " + (runningHub() ? "RunningHub" : shortHost(activeBase));
      connSrc.textContent = externalProvider() ? "已保存" : status.cardSource === "local" ? "本地配置" : "服务端默认";
      connPill.textContent = otherVideo() ? providerName().split(" · ")[0] : shortHost(activeBase);
      connPill.classList.add("ok");
      connPill.hidden = false;
    } else {
      connPill.textContent = "未配置";
      connPill.classList.remove("ok");
      connPill.hidden = !status?.authenticated;
    }
  }

  function readStandaloneLivePresets() {
    const vue = readLiveStandaloneVue();
    const raw = vue?.presets;
    const list = raw && typeof raw === "object" && "value" in raw ? raw.value : raw;
    return Array.isArray(list) ? list : null;
  }

  function syncPresetToggleUi() {
    const api = typeof RPHubExternal !== "undefined" ? RPHubExternal?.h3Preset : null;
    if (api) {
      const info = api.get();
      presetBar.hidden = !info.available;
      if (info.available) presetToggle.checked = Boolean(info.enabled);
      return;
    }
    const liveList = readStandaloneLivePresets();
    if (liveList) {
      const item = liveList.find((p) => p && p.name === "H3 视频分镜");
      presetBar.hidden = false;
      presetToggle.checked = Boolean(item && item.enabled !== false);
      return;
    }
    const storage = window.RPHubStorage;
    if (!storage?.getStoredValue || !storage?.setStoredValue) {
      presetBar.hidden = true;
      return;
    }
    void Promise.resolve(storage.getStoredValue("presets")).then((list) => {
      if (!Array.isArray(list)) { presetBar.hidden = true; return; }
      const item = list.find((p) => p && p.name === "H3 视频分镜");
      presetBar.hidden = false;
      presetToggle.checked = Boolean(item && item.enabled !== false);
    }).catch(() => { presetBar.hidden = true; });
  }

  presetToggle.addEventListener("change", async () => {
    const next = presetToggle.checked;
    const api = typeof RPHubExternal !== "undefined" ? RPHubExternal?.h3Preset : null;
    if (api) {
      const info = api.setEnabled(next, DEFAULT_RPHUB_PRESET);
      presetToggle.checked = Boolean(info.enabled);
      showNotice(info.enabled ? "已开启「H3 视频分镜」预设：高光剧情末尾会自动附带分镜卡。" : "已关闭「H3 视频分镜」预设。");
      return;
    }
    const liveList = readStandaloneLivePresets();
    if (liveList) {
      let found = liveList.find((p) => p && p.name === "H3 视频分镜");
      if (!found) {
        found = { name: "H3 视频分镜", content: DEFAULT_RPHUB_PRESET, enabled: next, role: "system" };
        liveList.push(found);
      } else {
        found.enabled = next;
      }
      showNotice(next ? "已开启「H3 视频分镜」预设：高光剧情末尾会自动附带分镜卡。" : "已关闭「H3 视频分镜」预设。");
      return;
    }
    const storage = window.RPHubStorage;
    if (!storage?.getStoredValue || !storage?.setStoredValue) return;
    try {
      const raw = await storage.getStoredValue("presets");
      const list = Array.isArray(raw) ? raw.map((item) => ({ ...item })) : [];
      let found = list.find((p) => p && p.name === "H3 视频分镜");
      if (!found) {
        found = { name: "H3 视频分镜", content: DEFAULT_RPHUB_PRESET, enabled: next, role: "system" };
        list.push(found);
      } else {
        found.enabled = next;
      }
      await storage.setStoredValue("presets", list);
      showNotice(next ? "已写入「H3 视频分镜」预设，请立即刷新页面使其生效。" : "已关闭「H3 视频分镜」预设，请立即刷新页面使其生效。");
    } catch {
      presetToggle.checked = !next;
      showNotice("更新预设失败，请稍后重试。", true);
    }
  });

  openPresetMgrBtn.addEventListener("click", () => {
    const api = typeof RPHubExternal !== "undefined" ? RPHubExternal?.h3Preset : null;
    if (!api) {
      showNotice("请从 RP-Hub 侧边栏打开「预设管理」，找到「H3 视频分镜」即可自定义提示词。");
      return;
    }
    api.ensure(DEFAULT_RPHUB_PRESET, presetToggle.checked);
    dialog.close();
    api.openManager();
  });

  function applyPresets(list, persistCache = true) {
    allPresets = Array.isArray(list) ? list.filter(Boolean) : [];
    presetChoices = allPresets.filter((item) => item.available && item.family !== "upscale" && item.inputKind !== "video");
    if (persistCache) {
      try { localStorage.setItem(STORAGE_KEYS.presetsCache, JSON.stringify({ at: Date.now(), presets: allPresets })); } catch {}
    }
    const mobilePreset = matchMedia("(max-width: 639px)").matches &&
      presetChoices.find((item) => ["standard_portrait", "easy_15_portrait", "rh_minimax_h3_portrait"].includes(item.name) || (externalProvider() && item.name.endsWith("_portrait")));
    const fallback = (mobilePreset || presetChoices[0])?.name || "";
    const prev = preferredPreset || presetInput.value;
    const hasPrevious = presetChoices.some((item) => item.name === prev);
    presetInput.replaceChildren(...presetChoices.map((item) => new Option(item.label, item.name)));
    presetInput.value = hasPrevious ? prev : fallback;
    if (activeSegment && !hasPrevious) {
      selectPresetForSeconds(activeSegment.subPartIndex === null ? 30 : 15);
    }
    renderComposer();
    renderLibrary();
    if (selectedTab === "studio") setFilmPresets();
    return presetChoices.length > 0;
  }

  function findUpscalePreset() { return allPresets.find((item) => item.family === "upscale" && item.available) || null; }

  function loadCachedPresets() {
    try {
      const cached = JSON.parse(localStorage.getItem(STORAGE_KEYS.presetsCache) || "null");
      if (cached && Array.isArray(cached.presets) && cached.presets.length) {
        applyPresets(cached.presets, false);
      }
    } catch {}
  }

  async function saveConnection() {
    if (saveConnBtn.disabled || submitting) return;
    const rh = providerSelect.value === "runninghub";
    const baseUrl = baseUrlInput.value.trim();
    const spec = platformSpec();
    const form = spec ? formProfile() : null;
    const cardCode = cardInput.value.trim();
    const defaultBase = status?.defaultBaseUrl || "";
    if (!rh && !baseUrl && (spec || !defaultBase)) {
      showNotice("请先填写视频接口地址。", true);
      baseUrlInput.focus();
      return;
    }
    const norm = (u) => u.replace(/\/+$/, "").replace(/\/(?:api\/v1|v1)$/i, "").toLowerCase();
    const savedBase = status?.h3BaseUrl ?? (otherVideo() ? "" : status?.baseUrl || defaultBase);
    const hasSavedCard = status?.h3Local || (!otherVideo() && status?.cardSource === "local");
    const canReuse = spec ? profileFor()?.baseUrl === apiRoot() : rh ? status?.runninghubConfigured :
      (hasSavedCard && (!otherVideo() || norm(baseUrl || defaultBase) === norm(savedBase))) ||
      (!hasSavedCard && status?.serverCardConfigured && norm(baseUrl || defaultBase) === norm(defaultBase));
    if (!cardCode && !canReuse) {
      showNotice(spec ? "请填写该地址对应的密钥。" : rh ? "请填写 RunningHub API Key。" : "使用自定义 H3 接口地址时请填写对应的 H3 卡密。", true);
      cardInput.focus();
      return;
    }
    if (spec && !form.model) { showNotice("请填写模型 ID。", true); modelInput.focus(); return; }
    if (spec && !spec.fixed && !form.times.length) { showNotice("请填写模型支持的时长。", true); return; }
    modelRequest++;
    for (const el of [modelInput,modelMenu,platformTimes,getModelsButton,regionInput]) el.disabled = true;
    providerSelect.disabled = cardInput.disabled = cancelConnBtn.disabled = true;
    baseUrlInput.disabled = true;
    saveConnBtn.disabled = true;
    saveConnBtn.textContent = spec ? "正在保存…" : "正在验证…";
    showNotice("");
    try {
      const res = await post("/config", spec ? form : rh
        ? { provider: "runninghub", ...(cardCode ? { apiKey: cardCode } : {}) }
        : { baseUrl, ...(cardCode ? { cardCode } : {}) });
      connectionRevision++;
      cardInput.value = "";
      editingConn = false;
      const prevScope = currentAccountScope();
      status = {
        ...status,
        provider: res.provider || "h3",
        videoProfiles: res.videoProfiles || {},
        runninghubConfigured: Boolean(res.runninghubConfigured),
        h3Local: res.h3Local,
        h3BaseUrl: res.h3BaseUrl,
        cardConfigured: Boolean(res.cardConfigured),
        cardSource: res.cardSource,
        baseUrl: res.baseUrl,
        defaultBaseUrl: res.defaultBaseUrl,
        serverCardConfigured: Boolean(res.serverCardConfigured),
        accountScope: res.accountScope ?? ""
      };
      if (prevScope !== currentAccountScope()) {
        stopPolling();
        pollFailures.clear();
        invalidateUploadedRefs();
        resetDraftKey();
      } else {
        pollFailures.clear();
      }
      if (res.presets) applyPresets(res.presets, true);
      renderConnBox();
      renderComposer();
      setFilmPresets();
      renderLibrary();
      if (status.authenticated && status.cardConfigured) {
        void reconcilePendingSubmissions();
        schedulePoll(0);
      }
      showNotice(spec ? "已保存视频配置。模型权限和参数将在提交时由平台确认。" : "连接验证通过，已保存至当前浏览器。");
    } catch (error) {
      showNotice(error.message, true);
    } finally {
      providerSelect.disabled = cardInput.disabled = cancelConnBtn.disabled = false;
      saveConnBtn.disabled = false;
      for (const el of [modelInput,modelMenu,platformTimes,getModelsButton,regionInput]) el.disabled = false;
      getModelsButton.textContent = "获取模型";
      syncProviderFields();
    }
  }

  async function clearConnection() {
    if (submitting || ((status?.runninghubConfigured || Object.keys(status?.videoProfiles || {}).length) && !confirm("清除本浏览器保存的所有视频平台密钥和 H3 配置？历史成片将保留。"))) return;
    clearConnBtn.disabled = true;
    showNotice("");
    try {
      const res = await request("/config", { method: "DELETE" });
      connectionRevision++;
      cardInput.value = "";
      editingConn = false;
      stopPolling();
      pollFailures.clear();
      status = {
        ...status,
        provider: res.provider || "h3",
        videoProfiles: res.videoProfiles || {},
        runninghubConfigured: Boolean(res.runninghubConfigured),
        h3Local: res.h3Local,
        h3BaseUrl: res.h3BaseUrl,
        cardConfigured: Boolean(res.cardConfigured),
        cardSource: res.cardSource,
        baseUrl: res.baseUrl,
        defaultBaseUrl: res.defaultBaseUrl,
        serverCardConfigured: Boolean(res.serverCardConfigured),
        accountScope: res.accountScope ?? ""
      };
      resetProviderEditor();
      allPresets = [];
      presetChoices = [];
      presetInput.replaceChildren();
      try { localStorage.removeItem(STORAGE_KEYS.presetsCache); } catch {}
      invalidateUploadedRefs();
      resetDraftKey();
      renderConnBox();
      renderComposer();
      setFilmPresets();
      renderLibrary();
      if (status.cardConfigured) {
        void prepareWorkspace();
        if (status.authenticated) {
          void reconcilePendingSubmissions();
          schedulePoll(0);
        }
      }
      showNotice(status.cardConfigured ? "已清除本地配置，当前使用服务端默认配置。" : "已清除本地接口与卡密配置。");
    } catch (error) {
      showNotice(error.message, true);
    } finally {
      clearConnBtn.disabled = false;
    }
  }

  saveConnBtn.addEventListener("click", saveConnection);
  clearConnBtn.addEventListener("click", clearConnection);
  cardInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") { event.preventDefault(); void saveConnection(); }
  });
  editConnBtn.addEventListener("click", () => {
    editingConn = true;
    resetProviderEditor();
    renderConnBox();
    renderComposer();
    cardInput.focus();
  });
  cancelConnBtn.addEventListener("click", () => {
    editingConn = false;
    cardInput.value = "";
    renderConnBox();
    renderComposer();
  });

  function showAccess() {
    const needsUnlock = Boolean(status?.authRequired && !status.authenticated);
    $("#loading").hidden = Boolean(status);
    $("#retry").hidden = true;
    unlockForm.hidden = !needsUnlock;
    const hideWorkspace = !status || needsUnlock;
    $("#workspace").hidden = hideWorkspace;
    $("#tabs-bar").hidden = hideWorkspace;
    renderConnBox();
    renderComposer();
    syncPresetToggleUi();
    if (needsUnlock) {
      stopStudioWatch();
      film("chat-key").value=film("img-key").value="";
      film("project").replaceChildren();
      film("drawn").replaceChildren();
      if (drawingUrl) { URL.revokeObjectURL(drawingUrl); drawingUrl = ""; }
      currentProject="";
      dismissToast();
      videoObserver.disconnect();
      for (const video of ui.querySelectorAll("video[src]")) {
        video.pause();
        video.removeAttribute("src");
        video.removeAttribute("poster");
        video.load();
      }
    }
  }

  function refreshStatus() {
    if (statusRequest) return statusRequest;
    statusRequest = request("/status").then(async (data) => {
      status = data;
      if (status.authRequired && !status.authenticated) {
        const saved = readSitePassword();
        if (saved && saved !== lastAutoUnlockSecret) {
          lastAutoUnlockSecret = saved;
          try {
            await post("/auth", { passphrase: saved });
            status = await request("/status");
          } catch {}
        }
      }
      showAccess();
      if (status.authenticated) {
        if (status.cardConfigured) void reconcilePendingSubmissions();
        schedulePoll(0);
        if (dialog.open) void prepareWorkspace();
      }
    }).catch((error) => {
      if (dialog.open) {
        $("#loading").hidden = true;
        $("#retry").hidden = false;
        showNotice(error.message, true);
      }
    }).finally(() => { statusRequest = null; });
    return statusRequest;
  }

  async function prepareWorkspace() {
    syncPresetToggleUi();
    if (selectedTab === "studio") void refreshStudio();
    if (selectedTab === "library") {
      renderLibrary();
      schedulePoll();
      void refreshLibrary(true);
    }
    if (!status?.cardConfigured) {
      renderConnBox();
      return;
    }
    if (presetRequest) return presetRequest;
    const hadPresets = presetChoices.length > 0;
    if (!hadPresets) submit.textContent = "正在加载预设…";
    const revision = connectionRevision;
    presetRequest = request("/presets").then((data) => {
      if (revision !== connectionRevision) return;
      const hasPresets = applyPresets(data.presets || [], true);
      if (selectedTab !== "compose") return;
      if (!hasPresets) {
        showNotice("当前没有可用的视频预设。", true);
      } else if (data.source === "fallback") {
        showNotice("H3 未返回预设，当前显示的是内置预设。请先确认接口支持所选规格。", true);
      } else if (hasExcessAssets()) {
        showNotice("当前预设支持的参考素材数量较少，请移除多余的参考图或音视频。", true);
      }
    }).catch((error) => {
      showNotice(error.message, true);
      if ($("#workspace").hidden) $("#retry").hidden = error.status === 401;
    }).finally(() => {
      presetRequest = null;
      renderComposer();
    });
    return presetRequest;
  }

  function selectTab(tab, focus = false, restoreDraft = true) {
    selectedTab = tab;
    showNotice("");
    for (const name of ["compose", "studio", "library"]) {
      const selected = name === tab;
      const button = $("#" + name + "-tab");
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
      $("#" + name).hidden = !selected;
      if (selected && focus) button.focus();
    }
    if (tab !== "studio") stopStudioWatch();
    for (const video of ui.querySelectorAll("section[hidden] video")) video.pause();
    if (tab === "compose") {
      if (restoreDraft && !submitting && !dialogueHistory.length) {
        loadDialogueHistory(null, null, true);
        restoreCharacterDraft(true, true);
        renderComposer();
      }
      videoObserver.disconnect();
      for (const video of ui.querySelectorAll("video")) video.pause();
    }
    if (status?.authenticated) void prepareWorkspace();
  }

  function openDrawer(tab = "compose", source = null, restoreDraft = true) {
    if (isSiteLocked()) return;
    hideSelectionPill();
    syncTheme();
    syncPresetToggleUi();
    const freshOpen = !dialog.open;
    if (freshOpen) {
      if (restoreDraft && !submitting && tab === "compose") loadDialogueHistory(null, null, true);
      lastTrigger = source || document.activeElement;
      dialog.showModal();
      dialog.focus?.({ preventScroll: true });
      dialog.append(toast);
    }
    selectTab(tab, false, restoreDraft && !freshOpen);
    if (!status || (status.authRequired && !status.authenticated)) void refreshStatus();
    if (freshOpen && restoreDraft && !submitting) {
      restoreCharacterDraft(true, true);
      if (tab === "compose") renderComposer();
    }
  }

  window.RPH_H3_OPEN = openDrawer;

  $(".close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const area = dialog.getBoundingClientRect();
    if (event.clientX < area.left || event.clientX > area.right || event.clientY < area.top || event.clientY > area.bottom) {
      dialog.close();
    }
  });
  dialog.addEventListener("close", () => {
    stopStudioWatch();
    ui.append(toast);
    stopCompilation();
    closeGallery();
    videoObserver.disconnect();
    for (const video of ui.querySelectorAll("video")) video.pause();
    if (lastTrigger?.isConnected && typeof lastTrigger.focus === "function") lastTrigger.focus();
  });
  $("#retry").addEventListener("click", () => {
    $("#retry").hidden = true;
    if (status?.authenticated) void prepareWorkspace();
    else { $("#loading").hidden = false; void refreshStatus(); }
  });
  const drawerTabs = ["compose", "studio", "library"];
  for (const tab of drawerTabs) {
    $("#" + tab + "-tab").addEventListener("click", () => selectTab(tab));
  }
  $(".tabs").addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const count = drawerTabs.length;
    const idx = Math.max(0, drawerTabs.indexOf(selectedTab));
    const tab = event.key === "Home" ? drawerTabs[0] : event.key === "End" ? drawerTabs[count - 1] :
      drawerTabs[(idx + (event.key === "ArrowRight" ? 1 : count - 1)) % count];
    selectTab(tab, true);
  });

  unlockForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = unlockForm.querySelector("button");
    if (button.disabled) return;
    button.disabled = true;
    showNotice("");
    try {
      await post("/auth", { passphrase: passphrase.value });
      passphrase.value = "";
      await refreshStatus();
      if (status?.authenticated) $("#" + selectedTab + "-tab").focus();
    } catch (error) {
      showNotice(error.message, true);
      passphrase.focus();
    } finally {
      button.disabled = false;
    }
  });

  function loadHistory() {
    let hadError = "";
    for (const key of [STORAGE_KEYS.history, STORAGE_KEYS.legacyHistory]) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const history = JSON.parse(raw);
        if (Array.isArray(history)) {
          for (const job of history) {
            // 老记录里的任务号是数字。
            const id = normalizeJobId(job?.id);
            if (!id || localJobs.has(id)) continue;
            const restored = { ...job, id };
            // 页面重载后允许对非永久性归档失败自动重新补偿一次。
            if (restored.status === "done" && restored.hasVideo && !restored.persisted && !restored.archivePermanentFail) {
              restored.archiveAttempts = 0;
            }
            localJobs.set(id, restored);
          }
        }
      } catch (error) {
        hadError = error?.message || "数据损坏或存储不可用";
      }
    }
    if (hadError) setStorageWarning("history", "读取本地任务历史失败（" + hadError + "），部分旧记录未能恢复。");
  }

  function compactJobRecord(job, minimal = false) {
    if (minimal) {
      return {
        id: job.id,
        status: job.status,
        preset: job.preset || "",
        characterName: job.characterName || "",
        createdAt: job.createdAt || "",
        hasVideo: Boolean(job.hasVideo),
        hasPoster: Boolean(job.hasPoster),
        persisted: Boolean(job.persisted),
        ...(job.accountScope ? { accountScope: job.accountScope } : {}),
        ...(job.baseUrl ? { baseUrl: job.baseUrl } : {}),
        ...(job.archiveState ? { archiveState: job.archiveState } : {}),
        ...(job.archiveError ? { archiveError: job.archiveError } : {}),
        ...(job.archivePermanentFail ? { archivePermanentFail: true } : {}),
        ...(job.error ? { error: String(job.error).slice(0, 300) } : {})
      };
    }
    if (!job.persisted) return job;
    const { input: _droppedInput, ...rest } = job;
    return {
      ...rest,
      prompt: typeof rest.prompt === "string" ? rest.prompt.slice(0, 240) : ""
    };
  }

  // Inline image data is only needed for the first POST. Recovery uses the request ID.
  function videoStorageValue(key, value) {
    if (key === "images" && Array.isArray(value) && value.some(ref => typeof ref === "string" && ref.startsWith("data:image/"))) return [];
    return value;
  }

  function writeHistory() {
    const items = Array.from(localJobs.values()).sort(newestFirst);
    const priority = (job) => active(job) || (job.status === "done" && job.hasVideo && !job.persisted);
    const essential = items.filter(priority);
    const secondary = items.filter((job) => !priority(job)).slice(0, 60);
    const kept = essential.concat(secondary);
    const trySave = (list) => {
      localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(list, videoStorageValue));
      try { localStorage.removeItem(STORAGE_KEYS.legacyHistory); } catch {}
    };
    const pruneMemory = (savedList) => {
      const savedIds = new Set(savedList.map((job) => job.id));
      for (const job of localJobs.values()) {
        if (!savedIds.has(job.id) && !priority(job)) localJobs.delete(job.id);
      }
    };
    try {
      trySave(kept);
      pruneMemory(kept);
      setStorageWarning("history", "");
      return { ok: true, compacted: false };
    } catch (firstError) {
      let lastError = firstError;
      // 空间不足时先清理可重建缓存并重试完整写入。
      try {
        localStorage.removeItem(STORAGE_KEYS.presetsCache);
        localStorage.removeItem(STORAGE_KEYS.legacyHistory);
      } catch {}
      const candidates = [
        { list: kept, compacted: false },
        { list: kept.map((job) => compactJobRecord(job, false)), compacted: true },
        { list: essential.concat(secondary.slice(0, 10).map((job) => compactJobRecord(job, false))), compacted: true },
        { list: essential.map((job) => compactJobRecord(job, true)), compacted: true }
      ];
      for (const candidate of candidates) {
        try {
          trySave(candidate.list);
          if (!candidate.compacted) {
            pruneMemory(kept);
            setStorageWarning("history", "");
          } else {
            setStorageWarning("history", "浏览器本地存储空间不足，已精简已归档旧任务缓存以优先保住进行中与未归档任务。");
          }
          return { ok: true, compacted: candidate.compacted };
        } catch (error) {
          lastError = error;
        }
      }
      // 严禁静默忽略：保留内存中的任务状态并持续向用户告警。
      const detail = lastError?.message || "存储空间不足或已禁用";
      setStorageWarning("history", "本地任务历史写入失败（" + detail + "）：当前会话仍会追踪进度，但刷新页面可能丢失未归档记录，请及时清理存储空间或归档到 R2。");
      return { ok: false, error: lastError };
    }
  }

  function loadPendingSubmissions() {
    let hadError = "";
    let changed = false;
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.pendingSubmissions);
      if (!raw) return;
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        const cutoff = Date.now() - PENDING_SUBMISSION_TTL_MS;
        for (const entry of list) {
          if (!entry || typeof entry.key !== "string" || !/^[\x21-\x7E]{1,255}$/.test(entry.key) || !entry.payload) {
            changed = true;
            continue;
          }
          const ts = Date.parse(entry.updatedAt || entry.createdAt || "");
          if (Number.isFinite(ts) && ts < cutoff) {
            changed = true;
            continue;
          }
          const normalized = {
            ...entry,
            state: "ambiguous",
            lastError: entry.lastError || (entry.state === "submitting"
              ? "上次页面刷新或中断时下单结果未返回，已保留原幂等键防重复扣费"
              : "上次提交结果未确认，已保留原幂等键防重复扣费")
          };
          if (entry.state === "submitting") changed = true;
          pendingSubmissions.set(normalized.key, normalized);
        }
      }
    } catch (error) {
      hadError = error?.message || "数据损坏或存储不可用";
    }
    if (hadError) setStorageWarning("pending", "读取待确认付费提交记录失败（" + hadError + "）。");
    else if (changed) writePendingSubmissions();
  }

  function writePendingSubmissions() {
    const entries = Array.from(pendingSubmissions.values())
      .sort((a, b) => normalizeTimeText(b.updatedAt || b.createdAt).localeCompare(normalizeTimeText(a.updatedAt || a.createdAt)))
      .slice(0, MAX_PENDING_SUBMISSIONS);
    const keptKeys = new Set(entries.map((item) => item.key));
    for (const key of pendingSubmissions.keys()) {
      if (!keptKeys.has(key)) pendingSubmissions.delete(key);
    }
    const save = () => {
      if (!entries.length) localStorage.removeItem(STORAGE_KEYS.pendingSubmissions);
      else localStorage.setItem(STORAGE_KEYS.pendingSubmissions, JSON.stringify(entries, videoStorageValue));
    };
    try {
      save();
      setStorageWarning("pending", "");
      return { ok: true };
    } catch (firstError) {
      let lastError = firstError;
      try { localStorage.removeItem(STORAGE_KEYS.presetsCache); } catch {}
      try {
        save();
        setStorageWarning("pending", "");
        return { ok: true };
      } catch (error) {
        lastError = error;
      }
      const detail = lastError?.message || "存储空间不足或已禁用";
      setStorageWarning("pending", "付费任务幂等键持久化失败（" + detail + "）：刷新或关闭页面后无法自动防重复扣费，请清理浏览器存储空间。");
      return { ok: false, error: lastError };
    }
  }

  function findPendingSubmission({ kind, fingerprint, sourceJobId, preset, accountScope }) {
    for (const entry of pendingSubmissions.values()) {
      if (entry.kind !== kind) continue;
      if ((entry.accountScope || "") !== (accountScope || "")) continue;
      if (kind === "upscale") {
        if (entry.sourceJobId === sourceJobId && entry.preset === preset) return entry;
      } else if (fingerprint && entry.fingerprint === fingerprint) {
        return entry;
      }
    }
    return null;
  }

  function buildComposerFingerprint(accountScope, preset, text, opts) {
    // 优先使用上传前即稳定的来源标识，避免首次上传写入 item.uploaded 后导致重试指纹漂移。
    const refId = (ref) => ref.key || persistableRefUrl(ref.url) ||
      (ref.file ? (ref.file.name || ref.name || "file") + ":" + ref.file.size + ":" + (ref.file.lastModified || 0) : "") ||
      ref.uploaded || (ref.name || "");
    const mediaId = (item) =>
      (item.file ? (item.file.name || item.name || "file") + ":" + item.file.size + ":" + (item.file.lastModified || 0) : "") ||
      item.uploaded || (item.name || "");
    return JSON.stringify({
      accountScope: accountScope || "",
      preset,
      prompt: text,
      seconds: opts.seconds ?? null,
      interpolate: opts.interpolate ?? null,
      width: opts.width ?? null,
      height: opts.height ?? null,
      steps: opts.steps ?? null,
      refs: references.map(refId),
      refVideos: refVideos.map(mediaId),
      refAudios: refAudios.map(mediaId)
    });
  }

  async function lookupPendingOnUpstream(entry) {
    return request("/jobs?clientRequestId=" + encodeURIComponent(entry.key));
  }

  async function reconcilePendingSubmissions() {
    if (!status?.authenticated || !status?.cardConfigured || reconcileRequest) return;
    const candidates = Array.from(pendingSubmissions.values()).filter((entry) =>
      !isPendingAccountMismatch(entry) && !pendingActions.has(entry.key) && entry.state !== "submitting");
    if (!candidates.length) return;
    reconcileRequest = (async () => {
      let recovered = 0;
      for (const entry of candidates) {
        if (!pendingSubmissions.has(entry.key) || pendingActions.has(entry.key) || isPendingAccountMismatch(entry)) continue;
        try {
          const data = await lookupPendingOnUpstream(entry);
          if (data.found && data.job) {
            const job = updateJob(data, { ...entry.payload, ...entry.assetMeta }, entry.characterName, entry.series);
            pendingSubmissions.delete(entry.key);
            if (draftKey === entry.key) resetDraftKey();
            recovered++;
            if (job.status === "done" && job.hasVideo && !job.persisted && status?.r2Enabled) {
              saveChecks.set(job.id, { count: 0, next: 0 });
            }
          } else if (data.deleted) {
            pendingSubmissions.delete(entry.key);
            if (draftKey === entry.key) resetDraftKey();
          } else if (data.supported === false) {
            break;
          }
        } catch {
          // 查单失败时保留待确认记录，等待下次联网或用户用原幂等键重试。
          break;
        }
      }
      if (recovered > 0) {
        writePendingSubmissions();
        renderLibrary();
        schedulePoll(0);
        if (dialog.open) showNotice("已自动找回 " + recovered + " 条未确认的付费任务（未重复扣费）。");
      } else {
        renderPendingSubmissions();
      }
    })().finally(() => { reconcileRequest = null; });
    return reconcileRequest;
  }

  async function retryPendingSubmission(entry) {
    if (!entry || pendingActions.has(entry.key)) return;
    if (isPendingAccountMismatch(entry)) {
      showNotice("该待确认提交属于其他视频服务或配置，请切回原配置后再恢复。", true);
      return;
    }
    pendingActions.add(entry.key);
    entry.state = "submitting";
    entry.updatedAt = new Date().toISOString();
    writePendingSubmissions();
    renderPendingSubmissions();
    showNotice("正在使用原幂等键查询并恢复任务…");
    try {
      // 先尝试只读查单，若上游已接单则无需再 POST。
      let data = null;
      try {
        const looked = await lookupPendingOnUpstream(entry);
        if (looked.found && looked.job) {
          data = { ...looked, replayed: true };
        } else if (looked.deleted) {
          pendingSubmissions.delete(entry.key);
          if (draftKey === entry.key) resetDraftKey();
          writePendingSubmissions();
          showNotice("该任务此前已被删除，已清理待确认记录。");
          return;
        }
      } catch {}
      if (!data && (otherVideo() || isPendingThirdParty(entry))) {
        throw new Error("未找到可恢复的平台任务，请先查官网记录，核实后再决定是否重新提交。");
      }
      if (!data) {
        data = await post("/jobs", {
          ...entry.payload,
          ...entry.assetMeta,
          idempotencyKey: entry.key,
          ...(entry.characterName ? { characterName: entry.characterName } : {})
        });
      }
      const updated = updateJob(data, { ...entry.payload, ...entry.assetMeta }, entry.characterName, entry.series);
      pendingSubmissions.delete(entry.key);
      if (draftKey === entry.key) resetDraftKey();
      writePendingSubmissions();
      if (updated.status === "done" && status?.r2Enabled && !updated.persisted) {
        void request("/jobs/" + updated.id, updated.accountScope ? { headers: { "X-H3-Account-Scope": updated.accountScope } } : {}).then((result) => {
          if (!localJobs.has(updated.id) || jobActions.has(updated.id)) return;
          updateJob(result, null, entry.characterName);
          renderLibrary();
        }).catch(() => {});
      }
      showNotice(data.replayed ? "已通过原幂等键恢复此前提交的任务（未重复扣费）。" : "任务已提交，正在后台生成。");
      schedulePoll(2500);
    } catch (error) {
      if (isDefinitiveNonChargeError(error) && !isPendingThirdParty(entry)) {
        pendingSubmissions.delete(entry.key);
        if (draftKey === entry.key) resetDraftKey();
      } else {
        entry.state = "ambiguous";
        entry.lastError = error.message;
        entry.updatedAt = new Date().toISOString();
      }
      writePendingSubmissions();
      showNotice(error.message, true);
    } finally {
      pendingActions.delete(entry.key);
      renderLibrary();
    }
  }

  function renderPendingSubmissions() {
    const entries = Array.from(pendingSubmissions.values())
      .sort((a, b) => normalizeTimeText(b.updatedAt || b.createdAt).localeCompare(normalizeTimeText(a.updatedAt || a.createdAt)));
    pendingSubmissionsEl.hidden = !entries.length;
    if (!entries.length) {
      pendingSubmissionsEl.replaceChildren();
      return;
    }
    pendingSubmissionsEl.replaceChildren(...entries.map((entry) => {
      const card = element("article", "job pending-submission");
      card.dataset.pendingKey = entry.key;
      const heading = element("div", "job-heading");
      const meta = element("div", "job-meta");
      const title = entry.kind === "upscale" ? "超分任务（待确认）" :
        (allPresets.find((item) => item.name === entry.preset)?.label || entry.preset || "视频任务") + "（待确认）";
      meta.append(element("h3", "", title));
      if (entry.characterName) meta.append(element("span", "char-tag", entry.characterName));
      const mismatch = isPendingAccountMismatch(entry);
      heading.append(meta, element("span", mismatch ? "state" : "state error", mismatch ? "其他配置" : "防重扣待确认"));
      card.append(heading);
      if (entry.prompt) card.append(element("p", "job-prompt", entry.prompt));
      const detailText = mismatch
        ? "该待确认提交属于其他 H3 接口/卡密" + (entry.baseUrl ? "（" + shortHost(entry.baseUrl) + "）" : "") + "，请切回原配置后恢复，避免重复扣费。"
        : (entry.lastError || "提交结果未确认，已持久化原幂等键，点击恢复不会重复扣费。");
      card.append(element("p", mismatch ? "hint" : "error-text", detailText));
      const actions = element("div", "row");
      const busy = pendingActions.has(entry.key);
      const retryBtn = element("button", "btn sm soft", busy ? "正在恢复…" : "查询/续交（同幂等键）");
      retryBtn.type = "button";
      retryBtn.dataset.pendingAction = "retry";
      retryBtn.disabled = busy || mismatch || !status?.cardConfigured;
      retryBtn.addEventListener("click", () => void retryPendingSubmission(entry));
      const discardBtn = element("button", "btn sm danger", "放弃记录");
      discardBtn.type = "button";
      discardBtn.dataset.pendingAction = "discard";
      discardBtn.disabled = busy;
      discardBtn.addEventListener("click", () => {
        pendingSubmissions.delete(entry.key);
        if (draftKey === entry.key) resetDraftKey();
        writePendingSubmissions();
        renderLibrary();
      });
      actions.append(retryBtn, discardBtn);
      card.append(actions);
      return card;
    }));
  }

  function dismissToast() {
    clearTimeout(toastTimer);
    toast.hidden = true;
  }

  function showJobToast(job) {
    if (isSiteLocked()) return;
    toastJobId = job.id;
    $("#h3-toast-message").textContent = job.status === "done"
      ? (job.characterName ? "《" + job.characterName + "》" : "") + "视频已生成 · 点击观看"
      : "视频生成失败：" + (job.error || "请查看任务详情");
    clearTimeout(toastTimer);
    toast.hidden = false;
    toastTimer = setTimeout(dismissToast, 8000);
  }

  $("#h3-toast-close").addEventListener("click", (event) => {
    event.stopPropagation();
    dismissToast();
  });
  toast.addEventListener("click", () => {
    dismissToast();
    if (isSiteLocked()) return;
    openDrawer("library");
    const selector = '[data-job-id="' + toastJobId + '"]';
    if (!$(selector) && (libraryFilterChar || libraryQuery)) {
      clearTimeout(librarySearchTimer);
      libSearch.value = "";
      setLibraryFilters("", "");
    }
    $(selector)?.scrollIntoView?.({ block: "nearest" });
  });

  function updateJob(data, fallbackPayload, fallbackCharacter = "", series) {
    const job = data.job;
    const id = normalizeJobId(job?.id);
    if (!id) return null;
    const previous = localJobs.get(id);
    const persisted = data.persisted ?? previous?.persisted ?? false;
    const hasVideo = Boolean(job.has_video);
    const incomingArchiveError = typeof data.archiveError === "string" ? data.archiveError : "";
    let archiveState = previous?.archiveState || "";
    let archiveError = previous?.archiveError || "";
    let archiveAttempts = previous?.archiveAttempts || 0;
    let archivePermanentFail = Boolean(previous?.archivePermanentFail);
    if (persisted) {
      archiveState = "done";
      archiveError = "";
      archiveAttempts = 0;
      archivePermanentFail = false;
    } else if (job.status === "done" && hasVideo && status?.r2Enabled) {
      if (incomingArchiveError) {
        archiveState = "failed";
        archiveError = incomingArchiveError;
      } else if (!archiveState) {
        archiveState = "pending";
      }
    } else if (job.status !== "done") {
      archiveState = "";
      archiveError = "";
      archiveAttempts = 0;
      archivePermanentFail = false;
    }
    const accountScope = data.accountScope || previous?.accountScope || (data.storage !== "r2" ? currentAccountScope() : "");
    const baseUrl = data.baseUrl || previous?.baseUrl || (data.storage !== "r2" && accountScope ? (status?.baseUrl || "") : "");
    const updated = {
      ...previous,
      id,
      status: job.status,
      progress: job.progress || "",
      error: job.error || "",
      preset: job.preset || job.workflow_id || previous?.preset || fallbackPayload?.preset || "",
      workflowId: job.workflow_id || previous?.workflowId || fallbackPayload?.workflow_id || "",
      prompt: job.prompt || previous?.prompt || fallbackPayload?.prompt || "",
      characterName: data.characterName || job.character_name || previous?.characterName || fallbackCharacter || "",
      createdAt: job.created_at || previous?.createdAt || new Date().toISOString(),
      hasVideo,
      hasPoster: Boolean(job.has_poster),
      width: job.width ?? previous?.width,
      height: job.height ?? previous?.height,
      seconds: job.seconds ?? previous?.seconds,
      samplerSteps: job.sampler_steps ?? previous?.samplerSteps ?? fallbackPayload?.sampler_steps ?? null,
      interpolate: typeof job.interpolate === "boolean" ? job.interpolate
        : (typeof previous?.interpolate === "boolean" ? previous.interpolate
          : (typeof fallbackPayload?.interpolate === "boolean" ? fallbackPayload.interpolate : null)),
      persisted,
      ...(accountScope ? { accountScope } : {}),
      ...(baseUrl ? { baseUrl } : {}),
      ...(archiveState ? { archiveState } : {}),
      ...(archiveError ? { archiveError } : {}),
      ...(archiveAttempts ? { archiveAttempts } : {}),
      ...(archivePermanentFail ? { archivePermanentFail: true } : {}),
      input: previous?.input || fallbackPayload || data.input,
      series: series || previous?.series
    };
    if (!archiveState) delete updated.archiveState;
    if (!archiveError) delete updated.archiveError;
    if (!archiveAttempts) delete updated.archiveAttempts;
    if (!archivePermanentFail) delete updated.archivePermanentFail;
    localJobs.set(id, updated);
    if (!active(updated)) pollFailures.delete(id);
    if (updated.persisted || updated.status !== "done") saveChecks.delete(id);
    else if (status?.r2Enabled && updated.hasVideo && !saveChecks.has(id)) {
      saveChecks.set(id, { count: archiveAttempts, next: Date.now() + (incomingArchiveError ? 4000 : 30_000) });
    }
    writeHistory();
    if (previous && active(previous) && (updated.status === "done" || updated.status === "failed") &&
        (!dialog.open || selectedTab !== "library")) showJobToast(updated);
    return updated;
  }

  function renderLibraryFilters() {
    const charName = currentCharacterName();
    libFilters.hidden = !charName;
    filterCharBtn.textContent = "当前角色：" + charName;
    filterAllBtn.classList.toggle("active", !libraryFilterChar);
    filterCharBtn.classList.toggle("active", Boolean(charName && libraryFilterChar === charName));
    const names = new Set([...libraryCharacters, charName, libraryFilterChar]);
    for (const job of localJobs.values()) if (job.characterName) names.add(job.characterName);
    names.delete("");
    libCharSelect.replaceChildren(new Option("全部角色", ""),
      ...Array.from(names).sort().map((name) => new Option(name, name)));
    libCharSelect.value = libraryFilterChar;
  }

  function setLibraryFilters(character, query = libraryQuery) {
    if (character === libraryFilterChar && query === libraryQuery) return;
    libraryFilterChar = character;
    libraryQuery = query;
    batchIds.clear();
    libraryLoadedPages = 0;
    libraryNextCursor = null;
    libraryHasMore = false;
    libraryJobs.clear();
    renderLibrary();
    void refreshLibrary(true);
  }

  filterAllBtn.addEventListener("click", () => setLibraryFilters(""));
  filterCharBtn.addEventListener("click", () => setLibraryFilters(currentCharacterName()));
  libCharSelect.addEventListener("change", () => setLibraryFilters(libCharSelect.value));
  libSearch.addEventListener("input", () => {
    clearTimeout(librarySearchTimer);
    librarySearchTimer = setTimeout(() => setLibraryFilters(libraryFilterChar, libSearch.value.trim()), 250);
  });
  loadMoreBtn.addEventListener("click", () => {
    if (libraryHasMore && libraryNextCursor) void refreshLibrary(true, true);
  });

  function refreshLibrary(force = false, append = false, { background = false } = {}) {
    if (background && libraryRequest) return libraryRequest;
    if (append && libraryAppendInFlight && libraryRequest) return libraryRequest;
    if (!status?.authenticated || !status.r2Enabled || (!force && !append && Date.now() - lastLibraryRead < 12000)) {
      return Promise.resolve();
    }
    if (libraryController) {
      libraryController.abort();
      libraryController = null;
    }
    const seq = ++librarySeq;
    const controller = new AbortController();
    libraryController = controller;
    libraryAppendInFlight = append;
    lastLibraryRead = Date.now();
    const activeFilter = libraryFilterChar;
    const query = libraryQuery;
    const preserveDeepPages = background && !append && libraryLoadedPages > 1;
    const qs = new URLSearchParams({ limit: "20" });
    if (append && libraryNextCursor) qs.set("cursor", String(libraryNextCursor));
    if (activeFilter) qs.set("character", activeFilter);
    if (query) qs.set("q", query);
    if (append) loadMoreBtn.disabled = true;
    const reqPromise = request("/library?" + qs.toString(), { signal: controller.signal }).then((data) => {
      if (seq !== librarySeq || activeFilter !== libraryFilterChar || query !== libraryQuery) return;
      const incoming = (data.items || []).filter((item) => validJobId(item.h3JobId) && !libraryDeletes.has(item.h3JobId));
      if (preserveDeepPages) {
        const incomingIds = new Set(incoming.map((item) => item.h3JobId));
        // 片库按存进 R2 的时间（archivedAt）从新到旧排，第一页管到哪也按它算。
        let oldestPage1 = null;
        let oldestPage1Id = "";
        for (const item of incoming) {
          if (!Number.isFinite(item.archivedAt)) continue;
          if (oldestPage1 === null || item.archivedAt < oldestPage1 || (item.archivedAt === oldestPage1 && item.h3JobId < oldestPage1Id)) {
            oldestPage1 = item.archivedAt;
            oldestPage1Id = item.h3JobId;
          }
        }
        if (!data.hasMore) {
          for (const id of [...libraryJobs.keys()]) {
            if (!incomingIds.has(id)) libraryJobs.delete(id);
          }
        } else if (oldestPage1 !== null) {
          for (const [id, kept] of [...libraryJobs]) {
            if (Number.isFinite(kept.archivedAt) &&
                (kept.archivedAt > oldestPage1 || (kept.archivedAt === oldestPage1 && id > oldestPage1Id)) &&
                !incomingIds.has(id)) {
              libraryJobs.delete(id);
            }
          }
        }
      } else if (!append) {
        libraryJobs.clear();
      }
      for (const item of incoming) {
        saveChecks.delete(item.h3JobId);
        libraryJobs.set(item.h3JobId, {
          id: item.h3JobId, status: "done", persisted: true, hasVideo: true,
          hasPoster: item.hasPoster, prompt: item.prompt, preset: item.preset,
          workflowId: item.workflowId || "",
          width: item.width, height: item.height, seconds: item.seconds,
          samplerSteps: item.samplerSteps ?? null,
          interpolate: typeof item.interpolate === "boolean" ? item.interpolate : null,
          ...(item.accountScope ? { accountScope: item.accountScope } : {}),
          ...(item.input ? { input: item.input } : {}),
          characterName: item.characterName || "", createdAt: item.createdAt, archivedAt: item.archivedAt
        });
        if (item.characterName) libraryCharacters.add(item.characterName);
      }
      for (const name of data.characters || []) if (name) libraryCharacters.add(name);
      const stats = $("#lib-stats");
      stats.hidden = !(data.totalCount > 0);
      const lower = data.totalsTruncated ? "至少 " : "";
      stats.textContent = stats.hidden ? "" :
        "已归档 " + lower + data.totalCount + " 条成片 · 视频占用 " + lower + ((data.totalVideoBytes || 0) / 1048576).toFixed(2) + " MB";
      if (!preserveDeepPages) {
        libraryLoadedPages = append ? Math.max(1, libraryLoadedPages) + 1 : 1;
        libraryHasMore = Boolean(data.hasMore);
        libraryNextCursor = data.nextCursor || null;
      }
      renderLibrary();
    }).catch((error) => {
      if (seq !== librarySeq || error?.name === "AbortError") return;
      if (force && dialog.open && selectedTab === "library") showNotice(error.message, true);
    }).finally(() => {
      if (seq === librarySeq) {
        libraryDeletes.clear();
        libraryRequest = null;
        libraryController = null;
        libraryAppendInFlight = false;
        loadMoreBtn.disabled = false;
        loadMoreBtn.hidden = !libraryHasMore;
      }
    });
    libraryRequest = reqPromise;
    return reqPromise;
  }

  function stopPolling() {
    clearTimeout(pollTimer);
    pollTimer = null;
    pollDueAt = Infinity;
    pollController?.abort();
  }

  function schedulePoll(delay = 4000) {
    const visibleLibrary = dialog.open && selectedTab === "library" && status?.r2Enabled;
    const pollable = Array.from(localJobs.values()).filter(needsPoll);
    if (document.hidden || !status?.authenticated || pollController ||
        (!visibleLibrary && !pollable.length)) {
      clearTimeout(pollTimer);
      pollTimer = null;
      pollDueAt = Infinity;
      return;
    }
    let effectiveDelay = delay;
    if (!visibleLibrary && pollable.length) {
      const now = Date.now();
      let earliestWait = Infinity;
      for (const job of pollable) {
        const nextAt = active(job) ? (pollFailures.get(job.id)?.next ?? 0) : (saveChecks.get(job.id)?.next ?? 0);
        const wait = nextAt > now ? nextAt - now : delay;
        if (wait < earliestWait) earliestWait = wait;
      }
      if (Number.isFinite(earliestWait)) effectiveDelay = Math.max(delay, earliestWait);
    }
    const dueAt = Date.now() + effectiveDelay;
    if (pollTimer && dueAt >= pollDueAt) return;
    clearTimeout(pollTimer);
    pollDueAt = dueAt;
    pollTimer = setTimeout(() => {
      pollTimer = null;
      pollDueAt = Infinity;
      return poll();
    }, effectiveDelay);
  }

  function needsPoll(job) {
    if (isJobAccountMismatch(job)) return false;
    return (active(job) && !isPollStopped(job)) || (status?.r2Enabled && job.status === "done" && job.hasVideo && !job.persisted &&
      !job.archivePermanentFail && !libraryJobs.has(job.id) &&
      (saveChecks.get(job.id)?.count ?? job.archiveAttempts ?? 0) < 3);
  }

  async function poll() {
    if (document.hidden || !status?.authenticated || pollController) return;
    pollController = new AbortController();
    const signal = pollController.signal;
    try {
      const now = Date.now();
      const pendingJobs = Array.from(localJobs.values()).filter((job) =>
        needsPoll(job) && (active(job)
          ? (pollFailures.get(job.id)?.next ?? 0) <= now
          : (saveChecks.get(job.id)?.next ?? 0) <= now));
      await Promise.all(pendingJobs.map(async (job) => {
        if (jobActions.has(job.id)) return;
        const headers = job.accountScope ? { "X-H3-Account-Scope": job.accountScope } : undefined;
        if (!active(job)) {
          // 已完成但未归档到 R2 的任务：主动执行 /persist 补偿，避免 waitUntil 静默失败后丢失成片。
          const count = (saveChecks.get(job.id)?.count ?? job.archiveAttempts ?? 0) + 1;
          saveChecks.set(job.id, { count, next: Date.now() + Math.min(120_000, 30_000 * count) });
          try {
            const data = await request("/jobs/" + job.id + "/persist", {
              method: "POST",
              signal,
              headers: { "Content-Type": "application/json", ...headers },
              body: JSON.stringify({
                ...(job.characterName ? { characterName: job.characterName } : {}),
                ...(job.input ? { input: job.input } : {}),
                ...(job.accountScope ? { accountScope: job.accountScope } : {})
              })
            });
            if (localJobs.get(job.id) === job && !jobActions.has(job.id)) {
              updateJob(data, null, job.characterName);
              if (dialog.open && selectedTab === "library") void refreshLibrary(true);
            }
          } catch (error) {
            if (error?.name === "AbortError" || localJobs.get(job.id) !== job || jobActions.has(job.id)) return;
            if (error.status === 404) {
              localJobs.set(job.id, {
                ...job,
                status: "expired",
                hasVideo: false,
                persisted: false,
                archiveState: "failed",
                archiveError: "上游视频已过期，无法归档到 R2",
                archivePermanentFail: true
              });
              saveChecks.delete(job.id);
              writeHistory();
            } else if (error.code === "h3_account_mismatch") {
              localJobs.set(job.id, { ...job, archiveState: "failed", archiveError: error.message });
              saveChecks.set(job.id, { count: 3, next: Infinity });
              writeHistory();
            } else if (error.status === 413 || error.code === "r2_disabled") {
              localJobs.set(job.id, { ...job, archiveState: "failed", archiveError: error.message, archivePermanentFail: true });
              saveChecks.delete(job.id);
              writeHistory();
            } else {
              localJobs.set(job.id, { ...job, archiveState: "failed", archiveError: error.message, archiveAttempts: count });
              writeHistory();
            }
          }
          return;
        }
        try {
          const data = await request("/jobs/" + job.id, { signal, headers });
          pollFailures.delete(job.id);
          if (localJobs.get(job.id) === job && !jobActions.has(job.id)) updateJob(data);
        } catch (error) {
          if (error?.name === "AbortError") return;
          if (error.status === 404 && !isJobAccountMismatch(job) && localJobs.get(job.id) === job && !jobActions.has(job.id)) {
            localJobs.set(job.id, { ...job, status: "expired" });
            pollFailures.delete(job.id);
            writeHistory();
          } else if (localJobs.get(job.id) === job && !jobActions.has(job.id)) {
            const prev = pollFailures.get(job.id);
            const terminal = error.status === 401 || error.status === 403 || error.code === "h3_account_mismatch";
            const count = terminal ? POLL_MAX_FAILURES : (prev?.count || 0) + 1;
            const stopped = terminal || count >= POLL_MAX_FAILURES;
            const backoff = Math.min(POLL_BACKOFF_MAX_MS, POLL_BACKOFF_BASE_MS * Math.pow(2, count));
            pollFailures.set(job.id, {
              count,
              next: stopped ? Infinity : Date.now() + backoff,
              error: error?.message || "查询失败",
              stopped
            });
          }
        }
      }));
      renderLibrary();
      if (!document.hidden && dialog.open && selectedTab === "library") void refreshLibrary(false, false, { background: true });
    } finally {
      pollController = null;
      schedulePoll();
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopPolling();
    } else {
      schedulePoll(0);
    }
  });

  window.addEventListener("online", () => {
    if (!status) {
      void refreshStatus();
      return;
    }
    if (!status.authenticated) return;
    pollFailures.clear();
    for (const job of localJobs.values()) {
      if (job.status === "done" && job.hasVideo && !job.persisted && !job.archivePermanentFail && !isJobAccountMismatch(job)) {
        job.archiveAttempts = 0;
        saveChecks.set(job.id, { count: 0, next: 0 });
      }
    }
    if (status.cardConfigured) void reconcilePendingSubmissions();
    if (!document.hidden) schedulePoll(0);
  });

  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined && value !== null) node.textContent = String(value);
    return node;
  }

  function resetDraftKey() { draftKey = null; }
  function selectedPreset() { return presetChoices.find((item) => item.name === presetInput.value); }
  function presetDurations(preset) {
    if (preset?.fixedDuration) return [];
    return Array.isArray(preset?.durations) && preset.durations.length ? preset.durations : [preset?.defaultSeconds || 15];
  }

  function segmentDurationMismatch() {
    const required = activeSegment ? (activeSegment.subPartIndex === null ? 30 : 15)
      : (isDirectorPrompt(prompt.value) && splitSubParts(prompt.value).length === 2 ? 30 : 0);
    const preset = selectedPreset();
    const effective = (!secondsField.hidden && Number(optSeconds.value)) || preset?.defaultSeconds || 15;
    return required > 0 && (!presetDurations(preset).includes(required) || effective !== required) ? required : 0;
  }

  function renderGenerateButton(mismatch = segmentDurationMismatch()) {
    const hasCard = Boolean(status?.cardConfigured);
    const pendingSwitch = providerSelect.value !== (status?.provider || "h3") || (editingConn && Boolean(platformSpec()));
    submit.disabled = submitting || pendingSwitch || Boolean(compilation) || !hasCard || !selectedPreset() || hasExcessAssets() || Boolean(mismatch);
    if (pendingSwitch) submit.textContent = "请先保存视频配置";
    else if (mismatch) submit.textContent = otherVideo() ? "这段需要 " + mismatch + " 秒，请调整时长或模型" : "当前预设不支持 " + mismatch + " 秒，请切预设或拆 15 秒";
    else if (!presetRequest) submit.textContent = submitting ? "正在提交任务…" : !hasCard ? "请先配置视频服务" : "生成视频";
  }

  function resolvePlanDuration(preset) {
    if (optTotalDuration.value === "preset") {
      const totalSec = (!secondsField.hidden && Number(optSeconds.value)) || preset?.defaultSeconds || 15;
      return { totalSec, partsCount: totalSec >= 30 ? Math.max(1, Math.round(totalSec / 30)) : 1, is30s: totalSec >= 30 };
    }
    const totalSec = Number(optTotalDuration.value);
    return { totalSec, partsCount: totalSec / 30, is30s: true };
  }
  function referenceLimit() { return selectedPreset()?.maxImages ?? 7; }
  function refVideoLimit() { return selectedPreset()?.maxRefVideos ?? 0; }
  function refAudioLimit() { return selectedPreset()?.maxRefAudios ?? 0; }
  function hasExcessAssets() {
    return references.length > referenceLimit() || refVideos.length > refVideoLimit() || refAudios.length > refAudioLimit();
  }
  function mentionFor(index, prefix = "图片") { return "@" + prefix + (index + 1); }

  function renumberMentions(prefix, removedIndex, remainingCount) {
    const re = new RegExp("@" + prefix + "([0-9]+)", "g");
    prompt.value = prompt.value.replace(re, (mention, label) => {
      const number = Number(label);
      if (number === removedIndex + 1) return "";
      return number > removedIndex + 1 && number <= remainingCount + 1 ? mentionFor(number - 2, prefix) : mention;
    });
  }

  function hasSceneDescription(text) {
    return [...text.replace(anyMentionRe, " ").trim()].length >= 2;
  }

  function removeReferences(start = 0, count = references.length) {
    for (const ref of references.splice(start, count)) {
      if (ref.objectUrl) URL.revokeObjectURL(ref.objectUrl);
    }
    resetDraftKey();
  }

  function clearExtraMedia() {
    refVideos = [];
    refAudios = [];
    resetDraftKey();
  }

  function loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(STORAGE_KEYS.prefs) || "{}");
      if (p.model === "fast") compileModel.value = "fast";
      if (p.fidelity === "cinematic") p.fidelity = "expand";
      if (["strict", "expand", "improvise"].includes(p.fidelity)) optFidelity.value = p.fidelity;
      if (["auto", "pov", "third"].includes(p.pov)) optPov.value = p.pov;
      if (["keep", "silent"].includes(p.dialogue)) optDialogue.value = p.dialogue;
      if (["cinematic", "anime", "short_drama", "intimate", "3d_stylized", "vfx_surreal"].includes(p.style)) optStyle.value = p.style;
      if (["six", "base", "cn"].includes(p.protocol)) optProtocol.value = p.protocol;
      if (["auto", "artistic", "explicit"].includes(p.intimacy)) optIntimacy.value = p.intimacy;
      if (Array.from(optTotalDuration.options).some(x=>x.value===p.totalDuration)) optTotalDuration.value = p.totalDuration;
      includeChar.checked = p.includeChar !== false;
      includeWorld.checked = p.includeWorld !== false;
      includePresets.checked = p.includePresets === true;
      selectedPresets = Array.isArray(p.selectedPresets) ? p.selectedPresets : null;
      optVision.checked = p.vision === true;
      directorExtra.value = p.directorExtra || "";
    } catch {}
    try {
      const c = JSON.parse(localStorage.getItem(STORAGE_KEYS.customAi) || "{}");
      customAiEnabled.checked = Boolean(c.enabled);
      customAiUrl.value = String(c.url || "");
      customAiKey.value = String(c.key || "");
      customAiModel.value = String(c.model || "");
      customAiOmitTemp.checked = Boolean(c.omitTemp);
      customAiMaxTokens.value = c.maxTokens || "";
      customAiProxy.checked = Boolean(c.useProxy);
    } catch {}
    syncCustomAiSummary();
  }

  function savePrefs() {
    try {
      localStorage.setItem(STORAGE_KEYS.prefs, JSON.stringify({
        model: compileModel.value,
        fidelity: optFidelity.value,
        pov: optPov.value,
        dialogue: optDialogue.value,
        style: optStyle.value,
        protocol: optProtocol.value,
        intimacy: optIntimacy.value,
        totalDuration: optTotalDuration.value,
        includeChar: includeChar.checked,
        includeWorld: includeWorld.checked,
        includePresets: includePresets.checked,
        selectedPresets,
        vision: optVision.checked,
        directorExtra: directorExtra.value
      }));
    } catch {}
  }

  function saveCustomAi() {
    try {
      localStorage.setItem(STORAGE_KEYS.customAi, JSON.stringify({
        enabled: customAiEnabled.checked,
        url: customAiUrl.value.trim(),
        key: customAiKey.value.trim(),
        model: customAiModel.value.trim(),
        omitTemp: customAiOmitTemp.checked,
        maxTokens: customAiMaxTokens.value,
        useProxy: customAiProxy.checked
      }));
    } catch {}
    syncCustomAiSummary();
  }

  function syncCustomAiSummary() {
    const activeCustom = customAiEnabled.checked && customAiUrl.value.trim() && customAiModel.value.trim();
    customAiSummary.textContent = activeCustom
      ? "独立分镜 API：已启用（" + customAiModel.value.trim() + "）"
      : "独立分镜 API 设置（可选，默认复用 RP-Hub）";
    compileModel.hidden = Boolean(customAiEnabled.checked);
  }

  for (const ctrl of [compileModel, optFidelity, optPov, optDialogue, optStyle, optProtocol, optIntimacy, optVision, includeChar, includeWorld]) {
    ctrl.addEventListener("change", savePrefs);
  }
  includePresets.addEventListener("change", () => { savePrefs(); renderRpPresets(); });
  directorExtra.addEventListener("input", savePrefs);
  $("#director-extra-clear").addEventListener("click", () => { directorExtra.value = ""; savePrefs(); });
  for (const ctrl of [customAiEnabled, customAiUrl, customAiKey, customAiModel, customAiOmitTemp, customAiMaxTokens, customAiProxy]) {
    ctrl.addEventListener("change", saveCustomAi);
    ctrl.addEventListener("input", saveCustomAi);
  }
  customAiClear.addEventListener("click", () => {
    customAiEnabled.checked = false;
    customAiUrl.value = "";
    customAiKey.value = "";
    customAiModel.value = "";
    customAiOmitTemp.checked = customAiProxy.checked = false;
    customAiMaxTokens.value = "";
    try { localStorage.removeItem(STORAGE_KEYS.customAi); } catch {}
    syncCustomAiSummary();
    showNotice("已恢复复用 RP-Hub 聊天 API。");
  });

  function renderAdvancedControls(preset, busy) {
    const durations = presetDurations(preset);
    const maxV = preset?.maxRefVideos ?? 0;
    const maxA = preset?.maxRefAudios ?? 0;
    const showV = maxV > 0 || refVideos.length > 0;
    const showA = maxA > 0 || refAudios.length > 0;
    advancedBox.hidden = !preset && !showV && !showA;
    for (const control of [optInterpolate, optResolution, optSteps]) {
      control.closest(".field").hidden = otherVideo();
      control.disabled = busy || otherVideo();
      if (otherVideo()) control.value = "";
    }
    if ((refVideos.length > maxV || refAudios.length > maxA) && !advancedBox.open) advancedBox.open = true;

    secondsField.hidden = durations.length < 2;
    if (!secondsField.hidden) {
      const sig = (otherVideo() ? preset.name : "") + durations.join(",");
      if (optSeconds.dataset.sig !== sig) {
        optSeconds.dataset.sig = sig;
        optSeconds.replaceChildren(...durations.map((s) => new Option(s + " 秒", String(s))));
        optSeconds.value = String(preset.defaultSeconds || durations[0]);
        if (activeSegment) setSegmentSeconds(activeSegment.subPartIndex === null ? 30 : 15);
      }
      optSeconds.disabled = busy;
    }

    refVideoField.hidden = !showV;
    if (showV) {
      $("#ref-video-count").textContent = refVideos.length + " / " + maxV;
      refVideoInput.disabled = busy || refVideos.length >= maxV;
      $("#ref-video-label").classList.toggle("disabled", refVideoInput.disabled);
      $("#ref-videos").replaceChildren(...refVideos.map((item, idx) => {
        const row = element("div", "media-item");
        row.append(element("span", "", mentionFor(idx, "视频") + " · " + (item.name || "参考视频")));
        const rm = element("button", "btn sm danger", "移除");
        rm.type = "button";
        rm.disabled = busy;
        rm.addEventListener("click", () => {
          refVideos.splice(idx, 1);
          renumberMentions("视频", idx, refVideos.length);
          promptEdited();
          renderComposer();
        });
        row.append(rm);
        return row;
      }));
    }

    refAudioField.hidden = !showA;
    if (showA) {
      $("#ref-audio-count").textContent = refAudios.length + " / " + maxA;
      refAudioInput.disabled = busy || refAudios.length >= maxA;
      $("#ref-audio-label").classList.toggle("disabled", refAudioInput.disabled);
      $("#ref-audios").replaceChildren(...refAudios.map((item, idx) => {
        const row = element("div", "media-item");
        row.append(element("span", "", mentionFor(idx, "音频") + " · " + (item.name || "参考音频")));
        const rm = element("button", "btn sm danger", "移除");
        rm.type = "button";
        rm.disabled = busy;
        rm.addEventListener("click", () => {
          refAudios.splice(idx, 1);
          renumberMentions("音频", idx, refAudios.length);
          promptEdited();
          renderComposer();
        });
        row.append(rm);
        return row;
      }));
    }
  }

  function renderComposer() {
    if (!host.isConnected) return;
    const preset = selectedPreset();
    const busy = submitting || Boolean(compilation);
    const tooManyAssets = hasExcessAssets();
    const info = $("#preset-info");
    info.textContent = preset?.description || "";
    info.hidden = !info.textContent;
    promptCount.textContent = prompt.value.trim().length ? prompt.value.trim().length + " 字" : "";
    $("#ref-count").textContent = references.length + " / " + referenceLimit();
    presetInput.disabled = busy || !preset;
    prompt.disabled = busy;
    photos.disabled = busy || references.length >= referenceLimit();
    $("#photo-label").classList.toggle("disabled", photos.disabled);
    compileButton.textContent = compilation ? "停止生成" : "✨ AI 生成分镜";
    compileButton.disabled = !compilation && (submitting || tooManyAssets);
    compileModel.disabled = busy;
    for (const c of [optFidelity, optPov, optDialogue, optStyle, optProtocol, optIntimacy, optTotalDuration, optVision, focusNote,
      bibleText, $("#bible-extract"), $("#bible-extract-vision"), $("#bible-clear"), beatSheet, $("#gen-beats"),
      ...recipeList.querySelectorAll("button")]) c.disabled = busy;
    for (const c of [profileVariant, profileVariantName, profileAutoLoad, $("#profile-add-variant"), ...profileSlots.querySelectorAll("button")]) {
      c.disabled = busy || !visualProfile;
    }
    $("#profile-del-variant").disabled = busy || !visualProfile || visualProfile.variants.length < 2;
    $("#profile-load-refs").disabled = busy || !visualProfile || !Object.values(activeProfileVariant().slots).some(Boolean);
    undoCompile.hidden = previousPrompt === null;
    undoCompile.disabled = busy;

    addAvatar.hidden = !optionalAvatar || references.some((ref) => ref.url === optionalAvatar.url);
    addAvatar.disabled = busy || references.length >= referenceLimit();
    addUserAvatar.hidden = !optionalUserAvatar || references.some((ref) => ref.url === optionalUserAvatar.url);
    addUserAvatar.disabled = busy || references.length >= referenceLimit();
    const galleryAvailable = status?.r2Enabled !== false;
    pickGallery.hidden = !galleryAvailable;
    pickGallery.disabled = busy || !galleryAvailable;
    if (!galleryAvailable && !galleryPicker.hidden) closeGallery();

    renderDialoguePicker(busy);

    const allChips = [
      ...references.map((_, idx) => mentionFor(idx, "图片")),
      ...refVideos.map((_, idx) => mentionFor(idx, "视频")),
      ...refAudios.map((_, idx) => mentionFor(idx, "音频"))
    ];
    mentions.hidden = !allChips.length;
    mentions.replaceChildren(...allChips.map((mention) => {
      const chip = element("button", "chip", mention);
      chip.type = "button";
      chip.dataset.mention = mention;
      chip.disabled = busy;
      return chip;
    }));

    const previews = references.map((ref, index) => {
      const num = mentionFor(index, "图片").slice(1);
      const roleText = ref.role || ref.label || "人物外观";
      const image = ref.url ? element("img") : element("span", "ref-placeholder", "已上传");
      if (ref.url) { image.src = ref.url; image.alt = num + " " + roleText; }
      const roleBtn = element("button", "ref-role", num + " · " + roleText);
      roleBtn.type = "button";
      roleBtn.disabled = busy;
      roleBtn.title = "点击切换参考图用途";
      roleBtn.addEventListener("click", () => {
        const curIdx = REF_ROLES.indexOf(ref.role || ref.label);
        const nextRole = REF_ROLES[(curIdx + 1) % REF_ROLES.length];
        ref.role = nextRole;
        ref.label = ref.character ? ref.character + "·" + nextRole : nextRole;
        renderComposer();
      });
      const remove = element("button", "remove", "×");
      remove.type = "button";
      remove.disabled = busy;
      remove.setAttribute("aria-label", "移除" + num);
      remove.addEventListener("click", () => {
        composerSession++;
        removeReferences(index, 1);
        prompt.value = prompt.value.replace(imgMentionRe, (mention, label) => {
          const number = Number(label);
          if (number === index + 1) return "";
          return number > index + 1 && number <= references.length + 1 ? mentionFor(number - 2, "图片") : mention;
        });
        promptEdited();
        renderComposer();
        if (!galleryPicker.hidden && galleryLoaded) renderGalleryPicker();
      });
      const figure = element("div", "ref");
      figure.append(image, roleBtn, remove);
      return figure;
    });
    $("#refs").replaceChildren(...previews);
    renderAdvancedControls(preset, busy);
    renderGenerateButton();
    renderDirectorPreview();
    renderParts();
  }

  function promptEdited() {
    previousPrompt = null;
    lastCompiledText = "";
    lastTruncated = "";
    undoCompile.hidden = true;
    promptCount.textContent = prompt.value.trim().length ? prompt.value.trim().length + " 字" : "";
    resetDraftKey();
    if (syncActiveSegment()) renderParts();
    renderGenerateButton();
    renderDirectorPreview();
  }

  prompt.addEventListener("input", promptEdited);
  for (const control of [optSeconds, optInterpolate, optResolution, optSteps]) {
    control.addEventListener("change", resetDraftKey);
  }
  optSeconds.addEventListener("change", () => { renderGenerateButton(); renderParts(); renderDirectorPreview(); });
  optTotalDuration.addEventListener("change", () => {
    savePrefs();
    if (!scriptParts.length && beatSheet.value.trim()) saveScriptDraft();
    renderParts();
    renderDirectorPreview();
  });
  presetInput.addEventListener("change", () => {
    preferredPreset = presetInput.value;
    resetDraftKey();
    renderComposer();
    if (hasExcessAssets()) showNotice("当前预设支持的参考素材数量较少，请移除多余的参考图或音视频。", true);
    else showNotice("");
  });
  mentions.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-mention]");
    if (!chip || chip.disabled) return;
    const start = prompt.selectionStart;
    const end = prompt.selectionEnd;
    const sep = start > 0 && !/\s/.test(prompt.value[start - 1]) ? " " : "";
    prompt.setRangeText(sep + chip.dataset.mention + " ", start, end, "end");
    promptEdited();
    prompt.focus();
  });
  addAvatar.addEventListener("click", () => {
    if (addAvatar.hidden || addAvatar.disabled) return;
    references.push({ ...optionalAvatar });
    resetDraftKey();
    renderComposer();
    showNotice("");
  });
  addUserAvatar.addEventListener("click", () => {
    if (addUserAvatar.hidden || addUserAvatar.disabled) return;
    references.push({ ...optionalUserAvatar });
    resetDraftKey();
    renderComposer();
    showNotice("");
  });

  function galleryReference(key) {
    return { url: location.origin + "/image/api/image?key=" + encodeURIComponent(key), role: "构图插图", label: "构图插图" };
  }

  function closeGallery() {
    gallerySlotTarget = null;
    galleryPicker.hidden = true;
    pickGallery.setAttribute("aria-expanded", "false");
  }

  function openGallery() {
    const hint = $("#gallery-slot-hint");
    hint.hidden = !gallerySlotTarget;
    if (gallerySlotTarget) hint.textContent = "请点击一张图片绑定到「" + PROFILE_SLOTS[gallerySlotTarget] + "」";
    galleryPicker.hidden = false;
    pickGallery.setAttribute("aria-expanded", "true");
    void loadGallery();
  }

  function normalizeGalleryChar(name) {
    return String(name || "").normalize("NFKC").trim()
      .replace(/[\\/:*?"<>|#%&{}$!`'@+=\s]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 96);
  }

  function renderGalleryPicker() {
    const grid = $("#gallery-grid");
    const pager = $("#gallery-pager");
    const groups = galleryForChar ? galleryGroups.filter((group) => group.name === galleryCurrent) : galleryGroups;
    const allItems = groups.flatMap((group) => group.images.map((img) => ({ groupName: group.name, img })));
    const totalPages = Math.max(1, Math.ceil(allItems.length / GALLERY_PAGE_SIZE));
    galleryPage = Math.min(Math.max(1, galleryPage), totalPages);
    const start = (galleryPage - 1) * GALLERY_PAGE_SIZE;
    const pageItems = allItems.slice(start, start + GALLERY_PAGE_SIZE);
    const tiles = pageItems.map(({ groupName, img }) => {
      const ref = galleryReference(img.key);
      const selectedIdx = gallerySlotTarget ? -1 : references.findIndex((item) => item.url === ref.url);
      const button = element("button", selectedIdx >= 0 ? "is-selected" : "");
      button.type = "button";
      button.setAttribute("aria-pressed", String(selectedIdx >= 0));
      button.setAttribute("aria-label", (selectedIdx >= 0 ? "取消选用「" : "选用「") + groupName + "」的图片");
      const thumb = element("img");
      thumb.alt = groupName;
      thumb.loading = "lazy";
      thumb.decoding = "async";
      thumb.onerror = () => {
        thumb.onerror = null;
        thumb.src = ref.url;
      };
      thumb.src = "/image/api/thumb?key=" + encodeURIComponent(img.key);
      button.append(thumb);
      if (selectedIdx >= 0) button.append(element("span", "gallery-check", String(selectedIdx + 1)));
      button.addEventListener("click", () => {
        if (pickGallery.disabled) return;
        if (gallerySlotTarget) {
          const slot = gallerySlotTarget;
          activeProfileVariant().slots[slot] = { key: img.key, url: ref.url };
          closeGallery();
          saveVisualProfile();
          profileSlots.querySelector('[data-slot-pick="' + slot + '"]').focus();
          return;
        }
        const idx = references.findIndex((item) => item.url === ref.url);
        if (idx >= 0) {
          composerSession++;
          removeReferences(idx, 1);
          renumberMentions("图片", idx, references.length);
          promptEdited();
          renderComposer();
          renderGalleryPicker();
          showNotice("");
          return;
        }
        if (references.length >= referenceLimit()) {
          showNotice("已达到当前预设的参考图上限（" + referenceLimit() + " 张）。", true);
          return;
        }
        references.push(ref);
        resetDraftKey();
        renderComposer();
        renderGalleryPicker();
        showNotice("");
      });
      return button;
    });
    grid.replaceChildren(...tiles);
    grid.hidden = !tiles.length;
    pager.hidden = totalPages <= 1;
    $("#gallery-page-info").textContent = "第 " + galleryPage + " / " + totalPages + " 页 · 共 " + allItems.length + " 张";
    $("#gallery-prev").disabled = galleryPage <= 1;
    $("#gallery-next").disabled = galleryPage >= totalPages;
    $("#gallery-status").textContent = !allItems.length ? "暂无可选图片。"
      : gallerySlotTarget ? "共 " + allItems.length + " 张"
      : totalPages > 1
        ? "点图可连续多选或取消，选完点「完成」"
        : "共 " + allItems.length + " 张（点图可连续多选或取消）";
    $("#gallery-char").disabled = !galleryCurrent || !galleryGroups.length;
    $("#gallery-all").disabled = !galleryGroups.length;
    $("#gallery-refresh").disabled = galleryLoading;
    $("#gallery-char").classList.toggle("active", galleryForChar);
    $("#gallery-all").classList.toggle("active", !galleryForChar);
  }

  async function loadGallery(force = false) {
    if (status?.r2Enabled === false) {
      galleryLoaded = false;
      galleryGroups = [];
      $("#gallery-grid").hidden = true;
      $("#gallery-pager").hidden = true;
      $("#gallery-char").disabled = $("#gallery-all").disabled = $("#gallery-refresh").disabled = true;
      $("#gallery-status").textContent = "当前站点未启用 R2 图库";
      return;
    }
    const nextChar = normalizeGalleryChar(storyContext?.character?.name || currentCharacterName());
    const charChanged = nextChar !== galleryCurrent;
    galleryCurrent = nextChar;
    if (!force && galleryLoaded) {
      if (charChanged) {
        galleryForChar = galleryGroups.some((group) => group.name === galleryCurrent && group.images.length);
        galleryPage = 1;
      }
      renderGalleryPicker();
      return;
    }
    if (galleryLoading) return;
    galleryLoading = true;
    $("#gallery-char").disabled = $("#gallery-all").disabled = $("#gallery-refresh").disabled = true;
    $("#gallery-grid").hidden = true;
    $("#gallery-pager").hidden = true;
    $("#gallery-grid").replaceChildren();
    const hint = $("#gallery-status");
    hint.textContent = "正在加载图库…";
    try {
      const response = await fetch("/image/api/library", { headers: { "x-rp-sync-password": readSitePassword() } });
      if (response.status === 404) {
        galleryUnsupported = true;
        galleryLoaded = false;
        galleryGroups = [];
        hint.textContent = "当前站点未启用 R2 图库";
        if (gallerySlotTarget) {
          const slot = gallerySlotTarget;
          closeGallery();
          if (bindSlotReference(slot)) showNotice("图库不可用，已绑定当前第一张公网参考图。");
          else showNotice("图库不可用，请先添加公网参考图再绑定三视图。", true);
        }
        return;
      }
      if (!response.ok) throw new Error("图库加载失败（HTTP " + response.status + "）");
      galleryGroups = (await response.json()).characters || [];
      galleryUnsupported = false;
      galleryLoaded = true;
      galleryPage = 1;
      galleryForChar = galleryGroups.some((group) => group.name === galleryCurrent && group.images.length);
      renderGalleryPicker();
    } catch (error) {
      hint.textContent = error.message;
    } finally {
      galleryLoading = false;
      $("#gallery-refresh").disabled = false;
    }
  }

  pickGallery.addEventListener("click", () => {
    if (!galleryPicker.hidden) { closeGallery(); return; }
    openGallery();
  });
  $("#gallery-refresh").addEventListener("click", () => { void loadGallery(true); });
  $("#gallery-close").addEventListener("click", closeGallery);
  $("#gallery-char").addEventListener("click", () => { galleryForChar = true; galleryPage = 1; $("#gallery-grid").scrollTop = 0; renderGalleryPicker(); });
  $("#gallery-all").addEventListener("click", () => { galleryForChar = false; galleryPage = 1; $("#gallery-grid").scrollTop = 0; renderGalleryPicker(); });
  $("#gallery-prev").addEventListener("click", () => { if (galleryPage > 1) { galleryPage--; $("#gallery-grid").scrollTop = 0; renderGalleryPicker(); } });
  $("#gallery-next").addEventListener("click", () => { galleryPage++; $("#gallery-grid").scrollTop = 0; renderGalleryPicker(); });

  photos.addEventListener("change", () => {
    const files = Array.from(photos.files || []);
    const available = Math.max(0, referenceLimit() - references.length);
    const valid = files.filter((file) => file.size <= MAX_BYTES.image);
    for (const file of valid.slice(0, available)) {
      const url = URL.createObjectURL(file);
      references.push({ file, url, objectUrl: url, role: "构图插图", label: "构图插图" });
    }
    photos.value = "";
    resetDraftKey();
    renderComposer();
    if (valid.length < files.length) showNotice("单张参考图最大为 20 MB。", true);
    else if (valid.length > available) showNotice("已添加至当前预设的图片上限。");
    else showNotice("");
  });
  refVideoInput.addEventListener("change", () => {
    const file = refVideoInput.files?.[0];
    refVideoInput.value = "";
    if (!file) return;
    if (file.size > MAX_BYTES.video) { showNotice("参考视频最大为 64 MB。", true); return; }
    if (refVideos.length >= refVideoLimit()) return;
    refVideos.push({ file, name: file.name || "reference.mp4" });
    resetDraftKey();
    renderComposer();
  });
  refAudioInput.addEventListener("change", () => {
    const file = refAudioInput.files?.[0];
    refAudioInput.value = "";
    if (!file) return;
    if (file.size > MAX_BYTES.audio) { showNotice("参考音频最大为 40 MB。", true); return; }
    if (refAudios.length >= refAudioLimit()) return;
    refAudios.push({ file, name: file.name || "reference.mp3" });
    resetDraftKey();
    renderComposer();
  });

  // ---- 噪声清洗与双轨忠实原著 AI 分镜引擎 ----

  function stripBalancedPanelDivs(text, onPanel) {
    const openRe = /<div\b[^>]*\sclass\s*=\s*["'][^"']*(?:status|panel|hud|card|template)[^"']*["'][^>]*>/gi;
    const tagRe = /<(\/?)div\b[^>]*>/gi;
    let out = "";
    let cursor = 0;
    let match;
    while ((match = openRe.exec(text))) {
      if (match.index < cursor) continue;
      out += text.slice(cursor, match.index) + "\n";
      tagRe.lastIndex = openRe.lastIndex;
      let depth = 1;
      let tag;
      while (depth > 0 && (tag = tagRe.exec(text))) {
        depth += tag[1] === "/" ? -1 : 1;
      }
      cursor = depth === 0 ? tagRe.lastIndex : text.length;
      onPanel?.(text.slice(openRe.lastIndex, cursor));
      openRe.lastIndex = cursor;
    }
    return cursor ? out + text.slice(cursor) : text;
  }

  const visualStatusKey = "当前地点|地点|场景|当前时间|时间|天气|服装状态|当前服装|服装|着装|穿搭|姿势|体态|动作状态";
  const statusKeys = visualStatusKey + "|好感度|亲密度|体力|心情|状态栏|隐藏状态|关系进度";
  const statusField = "(" + visualStatusKey + ")[ \\t]*[:：][ \\t]*([^\\n<]+?)(?=[ \\t]+(?:" + statusKeys + ")[ \\t]*[:：]|$)";
  const panelAnchorRe = new RegExp(statusField, "gm");
  const statusAnchorRe = new RegExp("^[ \\t]*" + statusField, "gm");
  const statusLineRe = new RegExp("^(?:" + statusKeys + ")\\s*[:：]");

  function stripRpNoise(raw) {
    return raw
      .replace(/<(think|thinking|cot|style|script)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
      .replace(/<(?:think|thinking|cot)\b[^>]*>[\s\S]*$/i, " ")
      .replace(/image###[\s\S]*?###/gi, " ")
      .replace(/h3video###[\s\S]*?###/gi, " ");
  }

  function rpPlainText(raw) {
    let out = raw
      .replace(/<\/?(?:br|div|p|li|tr|td)\b[^>]*>/gi, "\n")
      .replace(/<\/?[a-z][a-z0-9-]*(?:\s[^<>]*)?\/?>/gi, " ");
    if (out.includes("&")) {
      const textarea = document.createElement("textarea");
      textarea.innerHTML = out;
      out = textarea.value;
    }
    return out;
  }

  function extractStatusAnchors(raw) {
    const anchors = new Set();
    const scan = (text, pattern) => {
      for (const [, key, value] of rpPlainText(text).matchAll(pattern)) {
        const clean = value.slice(0, 80).trim().replace(/\s+/g, " ");
        if (clean) anchors.add(key + "：" + clean);
      }
    };
    const outside = stripBalancedPanelDivs(stripRpNoise(raw), (panel) => scan(panel, panelAnchorRe));
    scan(outside, statusAnchorRe);
    return [...anchors].join("\n").slice(0, 400);
  }

  function cleanRpText(raw) {
    const source = stripRpNoise(String(raw || "")).replace(/<details\b[^>]*>[\s\S]*?<\/details\s*>/gi, " ");
    const text = rpPlainText(stripBalancedPanelDivs(source))
      .replace(/（\s*(?:OOC|注|系统提示|好感度)[^）]*）/gi, " ")
      .replace(/\(\s*(?:OOC|System|Note)[^)]*\)/gi, " ");
    const lines = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => !statusLineRe.test(line));
    return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  async function readChatSettings() {
    if (customAiEnabled.checked) {
      const url = customAiUrl.value.trim();
      const key = customAiKey.value.trim();
      const model = customAiModel.value.trim();
      if (!url) throw new Error("已启用独立分镜 API，请填写 API 基础地址。");
      if (!model) throw new Error("已启用独立分镜 API，请填写模型名称。");
      return { apiUrl: url, apiKey: key, model, fastModel: model, isCustom: true };
    }
    try {
      const live = typeof RPHubExternal !== "undefined" ? RPHubExternal?.h3Context?.chatSettings?.() : null;
      if (live && (live.apiUrl || live.model)) return live;
    } catch {}
    const storage = window.RPHubStorage;
    let s = null;
    try { s = await storage?.getStoredValue?.("settings"); } catch {}
    if (!s) {
      s = await new Promise((resolve, reject) => {
        const open = indexedDB.open("RPHubDB");
        let missing = false;
        open.onupgradeneeded = () => { missing = true; open.transaction.abort(); };
        open.onerror = () => (missing ? resolve(undefined) : reject(open.error));
        open.onblocked = () => reject(new Error("RP-Hub 数据库暂时不可用。"));
        open.onsuccess = () => {
          const db = open.result;
          try {
            if (!db.objectStoreNames.contains("store")) { resolve(undefined); return; }
            const r = db.transaction("store", "readonly").objectStore("store").get("rp_hub_settings");
            r.onsuccess = () => resolve(r.result);
            r.onerror = () => reject(r.error);
          } catch (err) { reject(err); } finally { db.close(); }
        };
      });
    }
    const obj = s || {};
    const providerId = String(obj.apiProviderId || "").trim();
    const provider = typeof RPHubConfig !== "undefined"
      ? RPHubConfig?.apiProviderOptions?.find?.((p) => p.id === providerId)
      : null;
    return {
      apiUrl: String(providerId === "custom" ? (obj.customApiUrl || obj.apiUrl || "") : (obj.apiUrl || provider?.apiUrl || obj.customApiUrl || "")).trim(),
      apiKey: String(obj.apiKey || obj.apiProviderKeys?.[providerId] || "").trim(),
      model: String(obj.model || obj.qualityModel || "").trim(),
      fastModel: String(obj.fastModel || obj.balancedModel || "").trim()
    };
  }

  function chatEndpoint(apiUrl) {
    const raw = String(apiUrl || "").trim();
    if (!raw) throw new Error("请先在 RP-Hub 设置中填写聊天 API 地址，或在上方启用独立分镜 API。");
    try {
      const root = raw.replace(/\/+$/, "");
      const suffix = /\/chat\/completions$/i.test(root) ? "" : (/\/v\d+(?:beta)?$/i.test(root) ? "/chat/completions" : "/v1/chat/completions");
      const endpoint = new URL(root + suffix, location.href);
      if (/^(?:https?:\/\/|\/)/i.test(raw) && /^https?:$/.test(endpoint.protocol) &&
          !endpoint.username && !endpoint.password && !endpoint.search && !endpoint.hash &&
          !/^\/__h3(?:\/|$)/.test(decodeURIComponent(endpoint.pathname))) return endpoint.href;
    } catch {}
    throw new Error("聊天 API 基础地址无效，请检查设置。");
  }

  function presetAspect(preset) {
    const [width, height] = optResolution.value ? optResolution.value.split("x").map(Number) : [preset?.width, preset?.height];
    if (width > 0 && height > 0) {
      if (width === height) return "1:1";
      if (Math.abs(Math.min(width, height) / Math.max(width, height) - 9 / 16) < 0.015) {
        return width < height ? "竖屏 9:16" : "横屏 16:9";
      }
      return width + ":" + height;
    }
    const explicit = preset?.label?.match(/\d+\s*[:：]\s*\d+/);
    if (explicit) return explicit[0].replace(/\s/g, "").replace("：", ":");
    if (!preset || preset.label?.includes("竖屏") || preset.name?.endsWith("_portrait")) return "竖屏 9:16";
    return "横屏 16:9";
  }

  function directorFidelityRule() {
    return {
      strict: "Strict fidelity: film only the source beats. 严禁凭空新增 events, people, locations, conflict or a new ending.",
      expand: "Cinematic expansion: preserve the core events, relationships and dialogue. Enrich light, camera and blocking without changing the story.",
      improvise: "Setting extrapolation: build a self-contained arc consistent with the character card, world information and scene context."
    }[optFidelity.value];
  }

  function buildDirectorSystemPrompt(plan, instruction = "") {
    const protocol = plan.protocol || optProtocol.value || "six";
    const povRule = {
      auto: "Choose the point of view that fits the source and scene.",
      pov: "Use first-person POV through the user's eyes. Keep the POV speaker off camera; place any POV speech inside the shot timeline as an off-screen voiceover while visible characters' lips remain closed.",
      third: "Use a third-person camera with readable physical interaction and clean spatial relationships."
    }[optPov.value];
    const dialogueRule = optDialogue.value === "silent"
      ? "Silent mode: keep lips closed and use Speaker mapping: N/A. Express emotion through breath, foley and ambience without speech."
      : "Keep the original dialogue and voice where supplied. Trim naturally for time (3-4 Chinese characters/second, max 18 Chinese characters per <d> block, plain natural punctuation only inside <d> without ellipses, dashes, tildes or quotation marks). Immediately after every spoken line, state that the speaker closes his/her mouth and relaxes into a quiet expression. Only setting extrapolation may add dialogue that the scene calls for.";
    const styleRule = {
      cinematic: "Use 35mm live-action optics with plausible focal lengths and depth of field, directional light in Kelvin, fine film grain, skin pores and weighted cloth.",
      anime: "Use expressive Japanese anime cinematography, crisp cel linework, luminous rim lighting and fluid hair/cloth keyframe inertia.",
      short_drama: "Use tight short-drama framing with clear eye lines, crisp shot-reverse-shot rhythm and expressive facial micro-detail.",
      intimate: "Use shallow-focus intimate close-ups, warm tungsten/candlelight or soft low-key lighting, tactile skin/fabric detail and unhurried breathing cadence.",
      "3d_stylized": "Use stylized 3D animation cinematography with subsurface skin scattering, sculpted hair strands, dramatic volumetric rim lighting and tactile PBR material contrast.",
      vfx_surreal: "Use grounded high-craft VFX cinematography where glowing particles, smoke, water or energy physically cast motivated light onto real faces and fabric with coherent gravity."
    }[optStyle.value] || "";
    const intimacyRule = {
      auto: "For intimate or NSFW scenes, faithfully preserve the source's exact intimacy level in concrete camera-observable visual prose without toning down or censoring: use clean 3/4 lateral or diagonal camera angles with clear silhouette and limb separation, distinct hand/shoulder/waist contact points, one unhurried coherent motion cycle per shot, tactile skin/flush/cloth creases, and close-mic breathing acoustics (default non_diegetic_music: N/A for intimate/ASMR focus).",
      artistic: "High-pass artistic sensual framing: convey the source's full romantic and physical tension through warm directional chiaroscuro, silhouette and collarbone/hand framing, drifting silk/cotton fabric, held gaze, shallow depth of field and close-mic breathing acoustics so moderated models stay compliant while preserving rich sensuality.",
      explicit: "Direct realistic NSFW physical blocking for H3-Base: faithfully render the source's full explicit intimacy in clinical, camera-observable visual English. Stage bodies in clean 3/4 lateral, over-the-shoulder or diagonal medium-close angles with crisp torso, shoulder, waist and hand separation and grounded weight transfer; hold one coherent rhythmic action cycle per 3.5-5.0s shot with gradual physical cues (skin sheen, warm flush, tousled hair, creased bedding/cloth); capture intimate close-mic breathing, exhales, fabric rustle and contact acoustics in overall_soundscape, defaulting non_diegetic_music: N/A."
    }[optIntimacy.value] || "";
    const hasRefs = Boolean(references.length || refVideos.length || refAudios.length);
    const cameraVocab = "Use one explicit MiniMax H3 camera primitive per shot (Push In, Pull Out, Zoom In/Out, Pan Left/Right, Truck Left/Right, Tilt Up/Down, Pedestal Up/Down, Arc Shot, Tracking Shot, Static Shot, Handheld micro-sway, POV, with optional small/large amplitude and slow/fast speed) and one coherent physical action arc (stance -> wind-up -> trajectory -> contact -> weight shift -> settled end state).";
    const positiveRule = "Use positive, concrete visual prose; express quality strictly through optics, lighting Kelvin, framing and texture rather than vague buzzwords (omit terms like 8k, masterpiece, ultra-realistic or photorealistic). Keep uppercase NEVER, NO and ZERO out of shot prose.";

    if (protocol === "cn") {
      return [
        "你是资深 MiniMax H3 影视分镜导演。只输出可直接提交 H3 的简体中文分镜纯文本，禁止 Markdown 标记、开场白或续写 RP 剧情。",
        plan.is30s
          ? "30 秒模式：每个分部单独从 0 秒起算，镜头连续覆盖 0–30 秒（总字数 450–900 字）。"
          : "15 秒模式：输出 3–4 个连贯镜头（总字数 260–520 字，时间轴如 [0-4s]、[4-9s]、[9-15s]）。",
        "每个镜头另起一行，以 [起始秒-结束秒s] 开头，例如 [0-4s]。上一个镜头结束时，下一个镜头立即开始，时间不重叠、不留空。",
        hasRefs
          ? "开头先用 1 句话精准锚定已提供的 @图片N / @视频N / @音频N 标签对应的外观、服装、场景或音色，严禁编造未提供的标签。"
          : "无已上传参考素材，严禁输出任何 @图片 / @视频 / @音频 标签。",
        "每镜写清景别与单一明确运镜（推近/拉远/横摇/跟拍/环绕/固定）、人物动作起止与视线微表情、光源方向与材质质感。",
        optDialogue.value === "silent"
          ? "纯氛围无对白。人物保持闭口，用动作、呼吸、拟音和环境声传达情绪，省略台词、旁白及画外音。"
          : "保留原文对白与说话人，每句中文台词不超过 18 字，说毕立即闭嘴放松。旁白或 POV 须注明在场角色嘴唇保持闭合。",
        "末尾另起两行固定收尾：\n环境声场：（1–3 句具象底噪、近场衣料接触拟音与非语言呼吸混响，禁止放入对白）\n背景配乐：（具体器乐与节奏，亲密或纯对白场景填 无）",
        styleRule, directorFidelityRule(), povRule, intimacyRule, positiveRule,
        instruction, directorExtra.value.trim()
      ].filter(Boolean).join("\n");
    }

    if (protocol === "base") {
      return [
        "Official MiniMax H3 Base 3-Section Protocol (base-en.txt). Output only the raw English protocol text for the requested Part, with spoken Chinese tagged as <d>[Chinese]台词</d>. No Markdown fences, commentary or RPG continuation.",
        plan.is30s
          ? "30s Part: write SUB-PART 1 (0-15s), one standalone --------- separator line, then SUB-PART 2 (15-30s). Each half has all three headers and resets shot timecodes to 00:00.000-00:15.000. Target 2,800-4,600 characters total, hard cap 12,000."
          : "15s single mode: write one compact three-section block from 00:00.000-00:15.000. Target 1,200-2,400 characters, hard cap 6,000.",
        "Use these three exact headers in order for every 15s unit:",
        references.length
          ? "integrated_multimodal_description: Begin with 'For the target video, at 0.00 seconds, anchored to @图片1,' (binding any additional supplied @图片N / @视频N / @音频N naturally). Write 3-4 continuous shots ([Shot 1] starting at 00:00.000, then [Shot 2] At MM:SS.mmm, the shot cuts to... and so on), embedding subject visual anchors, lighting Kelvin, physical continuity, spoken dialogue with voice timbre and immediate post-speech mouth closure, and closed-lips off-screen/POV voiceovers inside the shot timeline."
          : "integrated_multimodal_description: Write 3-4 continuous shots ([Shot 1] starting at 00:00.000, then [Shot 2] At MM:SS.mmm, the shot cuts to... and so on), embedding concrete subject visual anchors (no bare character names or asset tags), lighting Kelvin, physical continuity, spoken dialogue with voice timbre and immediate post-speech mouth closure, and closed-lips off-screen/POV voiceovers inside the shot timeline.",
        "overall_soundscape: 1-3 concise sentences covering ambient bed, near-field cloth/prop/contact foley and non-verbal breath acoustics with indoor/outdoor reverb attenuation. Keep all <d> dialogue out of overall_soundscape.",
        "non_diegetic_music: Concrete instrumentation, tempo and energy curve, or N/A for raw dialogue, intimate or ASMR scenes.",
        "Angle brackets are reserved for <Subject 1>, <d>[Chinese]台词</d> and official <cutoff> tokens. Replace all bare character names and fictional terms in visuals; apply the Subject Bible when supplied.",
        cameraVocab, positiveRule,
        styleRule, directorFidelityRule(), povRule, dialogueRule, intimacyRule,
        instruction, directorExtra.value.trim()
      ].filter(Boolean).join("\n");
    }

    return [
      "Universal Cinematic Director Protocol aligned with official MiniMax H3 (H3-Context-IR). Output only the raw English protocol text for the requested Part, with spoken Chinese tagged as <d>[Chinese]台词</d>. No Markdown fences, commentary or RPG continuation.",
      plan.is30s
        ? "30s Part: write SUB-PART 1 (0–15s), one standalone --------- separator line, then SUB-PART 2 (15–30s). Each has six complete sections and resets shot timecodes to 00:00.000–00:15.000. Target 7,800–10,800 characters total, hard cap 12,000."
        : "15s single mode: write one six-section block from 00:00.000–00:15.000. Target 3,800–5,500 characters, hard cap 6,000.",
      "Use these six exact headers in order for every 15s unit:",
      "subject_definitions: Define each numbered <Subject 1>, <Subject 2>, etc. in camera-observable visual English. Restate key face, age, hair, body, costume, prop and setting anchors in every unit. Replace all bare character names, usernames and fictional terms in visuals. Apply the Subject Bible when supplied.",
      "summary: Start with PART X of N (start-end total time) — SUB-PART 1 of 2 (0-15s, aspect and scene) (or SUB-PART 2 of 2 / single 0-15s) followed by an official task lead ('In a realistic live-action / stylized ... video, ...').",
      "retention_analysis: Lock facial features, hair, relative scale, wardrobe, props, lighting color temperature and cross-segment continuity. Keep (S1)/(S2) speaker IDs out of retention_analysis.",
      "detailed_description: Begin with PART RULE: state what plays during this unit. Then use Speaker mapping: (S1) = ... with visible lip-moving speakers only (or Speaker mapping: N/A if silent), followed by a crisp standalone Opening frame anchor. Write 3–4 clean shots headed [Shot 1] At 00:00.000: and subsequent [Shot 2] At MM:SS.mmm, the shot cuts to... (or [Shot 2] At MM:SS.mmm:), each 3.2–5.0s. Place off-screen/POV voiceovers inside the shot timeline as 'says in an off-screen voiceover: <d>[Chinese]...</d> while the on-screen character's lips remain completely closed'. End with SET LOCK - ..., APPEARANCE & PROPORTION LOCK - ..., and STYLE TAIL: ... including the requested aspect.",
      "overall_soundscape: 1–4 concise sentences covering ambient bed, near-field cloth/prop/contact foley, and non-verbal breath/voice acoustics with indoor/outdoor spatial attenuation and reverb. Keep all <d> dialogue out of overall_soundscape.",
      "non_diegetic_music: Specify concrete instrumentation, tempo and energy curve, or use N/A (prefer N/A for intimate, ASMR or raw dialogue scenes).",
      "Angle brackets are reserved for <Subject 1>, <Subject 2>, etc., <d>[Chinese]台词</d>, and official <cutoff> tokens.",
      cameraVocab, positiveRule,
      "Anchor relative physical scale against bodies or objects. Default to realistic 7.5-head adult proportions and describe facial youth or temperament separately. Lock LEFT/RIGHT positions and ownership of clothing, props and physical changes. Use clean lateral or 3/4 side angles for handoffs, embraces and occlusion.",
      "Keep performance alive through subtle breathing, blinks, weight shift and hair/fabric drift. Put the matching (S1) (or compound (S1,S2) for overlap) immediately before visible dialogue, finishing each line within its shot with the mouth visible and clear of hard head turns, then explicitly closing the lips.",
      "Advance weather, lighting, wetness, fatigue and other physical changes smoothly. Match the preceding unit's final frame to the opening frame, including camera direction, lighting, pose, clothes and prop positions. In longer films, carry visual setups through to their payoff without overriding the selected fidelity.",
      styleRule, directorFidelityRule(), povRule, dialogueRule, intimacyRule,
      hasRefs
        ? "Use only supplied @图片N, @视频N and @音频N tags in their assigned roles. If @图片1 is supplied, bind it as <Subject 1> (@图片1): ... in subject_definitions and refer naturally to other supplied @图片N where relevant. With audio/video only, keep subject headings purely visual."
        : "Use pure visual <Subject N> definitions without asset tags.",
      instruction, directorExtra.value.trim()
    ].filter(Boolean).join("\n");
  }

  function readRpPresetItems(context = window.RPHubExternal?.h3Context) {
    const items = context?.presetList?.();
    if (Array.isArray(items)) return items;
    const list = readStandaloneLivePresets();
    if (!list) return null;
    return list.flatMap((item, index) => {
      if (!item || item.name === "H3 视频分镜") return [];
      const content = String(item.content || "").replace(/h3video###[\s\S]*?###/gi, "").trim();
      return content ? [{
        key: String(item.id || item.name || index), name: String(item.name || ("预设 " + (index + 1))),
        enabled: item.enabled !== false, content
      }] : [];
    });
  }

  function isPresetSelected({ key, enabled }) {
    return selectedPresets === null ? enabled : selectedPresets.includes(key);
  }

  function renderRpPresetSummary(items) {
    const chosen = items?.filter(isPresetSelected);
    $("#rp-presets-summary").textContent = chosen
      ? "已选 " + chosen.length + " / " + items.length + " 条 · " + chosen.reduce((sum, { content }) => sum + content.length, 0).toLocaleString() + " 字"
      : "当前未能读取到 RP-Hub 预设列表";
  }

  function renderRpPresets(busy = false) {
    rpPresetsPanel.hidden = !includePresets.checked;
    if (rpPresetsPanel.hidden || dialoguePanel.hidden) return;
    const items = readRpPresetItems();
    renderRpPresetSummary(items);
    for (const button of rpPresetsPanel.querySelectorAll("button")) button.disabled = busy || !items;
    rpPresetsList.replaceChildren(...(items || []).map((preset) => {
      const row = element("label", "dlg-item");
      const checkbox = element("input");
      checkbox.type = "checkbox";
      checkbox.dataset.presetKey = preset.key;
      checkbox.checked = isPresetSelected(preset);
      checkbox.disabled = busy;
      row.append(checkbox, element("span", "", preset.name), element("span", "state", preset.enabled ? "已启用" : "未启用"),
        element("span", "hint", preset.content.length.toLocaleString() + " 字"));
      return row;
    }));
  }

  for (const action of ["enabled", "all", "clear"]) {
    $("#rp-presets-" + action).addEventListener("click", () => {
      selectedPresets = action === "enabled" ? null : action === "clear" ? [] : (readRpPresetItems() || []).map(({ key }) => key);
      savePrefs();
      renderRpPresets();
    });
  }
  rpPresetsList.addEventListener("change", () => {
    selectedPresets = Array.from(rpPresetsList.querySelectorAll("input:checked"), ({ dataset }) => dataset.presetKey);
    savePrefs();
    renderRpPresetSummary(readRpPresetItems());
  });

  function buildCompilationInput(preset, plan) {
    const aspect = presetAspect(preset);
    const resolution = optResolution.value ? "｜分辨率：" + optResolution.value.replace("x", "×") : "";
    const lines = [
      "<拍摄规格>",
      "目标预设：" + (preset?.label || "15 秒竖屏") + "｜总时长：" + plan.totalSec + " 秒｜画幅：" + aspect + resolution
    ];

    const assetParts = [
      ...references.map((ref, i) => mentionFor(i, "图片") + "（" + (ref.character
        ? ref.character + " · " + (ref.role || "人物外观") : (ref.role || ref.label || "参考图")) + "）"),
      ...refVideos.map((v, i) => mentionFor(i, "视频") + "（参考视频：" + v.name + "）"),
      ...refAudios.map((a, i) => mentionFor(i, "音频") + "（参考音频/声线：" + a.name + "）")
    ];
    lines.push("", "<人物与参考图映射>");
    const bible = bibleText.value.trim();
    if (includeChar.checked && bible) lines.push("<锁定角色视觉档案（Subject Bible）>", bible, "");
    const character = composerCharacter();
    const appearance = includeChar.checked && (character.appearance || character.description);
    if (character.name) lines.push("主要角色：" + character.name + (appearance ? "\n" + appearance : ""));
    if (storyContext?.user?.name || storyContext?.user?.description) {
      lines.push("互动用户：" + (storyContext.user.name || "用户") + (storyContext.user.description ? "（" + storyContext.user.description + "）" : ""));
    }
    lines.push("可用参考素材：" + (assetParts.length ? assetParts.join("、") : "无"));
    const selected = lockedExcerpt ? [] : selectedDialogues();
    const storyText = lockedExcerpt || selected.map(formatDialogue).join("\n\n") ||
      (storyContext?.text && formatDialogue({ speaker: storyContext.speaker, content: storyContext.text }));
    const draftNote = manualPrompt();
    const targetText = storyText || cleanRpText(draftNote);
    const context = window.RPHubExternal?.h3Context;
    if (includeWorld.checked) {
      const world = context?.worldInfo?.(targetText) ?? storyContext?.worldInfo;
      if (world?.trim()) lines.push("", "<世界观与设定摘要>", world);
    }
    const presetItems = includePresets.checked ? readRpPresetItems(context) : [];
    const presets = presetItems === null ? (context?.presets?.() ?? null)
      : presetItems.filter(isPresetSelected).map(({ name, content }) => "[" + name + "] " + content).join("\n\n");
    if (presets?.trim()) lines.push("", "<RP-Hub 启用预设补充>", presets);
    const anchors = selected.length ? selected.map((turn) => turn.statusAnchors) : [storyContext?.statusAnchors];
    const status = [...new Set(anchors.filter(Boolean).flatMap((text) => text.split("\n")))].join("\n");
    if (status) lines.push("", "<当前场景与服装状态>", status);

    const firstIndex = selected[0]?.index ?? (storyText ? anchorMsgIndex : null);
    const preceding = !selected.length && storyContext?.preceding?.length ? storyContext.preceding
      : dialogueHistory.filter(({ index }) => firstIndex !== null && index < firstIndex).slice(-2);
    if (preceding.length) {
      lines.push("", "<前情状态（严禁重拍，仅用于维持人物外观、站位与情绪承接）>", ...preceding.map(formatDialogue));
    }
    if (storyContext?.prevScene?.summary) {
      lines.push("", "<上一幕成片承接状态（@图片1 为上一段截帧，须延续人物外貌、服装与环境，严禁重演上一段动作）>", storyContext.prevScene.summary);
    }

    if (targetText) {
      lines.push("", "<本次必须忠实拍摄的原文>", targetText.slice(0, 10000));
    }

    const extraFocus = focusNote.value.trim();
    const guidance = [];
    if (extraFocus) guidance.push("优先聚焦：" + extraFocus);
    if (storyText && draftNote !== lockedExcerpt && draftNote !== storyContext?.text && hasSceneDescription(draftNote)) {
      guidance.push("用户当前草稿/补充要求：" + draftNote.slice(0, 800));
    }
    if (guidance.length) {
      lines.push("", "<导演补充聚焦>", guidance.join("\n"));
    }
    return { input: lines.join("\n"), presetsUnavailable: presets === null };
  }

  function chatText(content) {
    return typeof content === "string" ? content : Array.isArray(content) ? content.map((part) => {
      if (typeof part === "string") return part;
      if (part?.type && !["text", "output_text"].includes(part.type)) return "";
      const text = part?.text ?? part?.content;
      return typeof text === "string" ? text : "";
    }).join("") : "";
  }

  function cleanCompiledPrompt(content) {
    let text = chatText(content).replace(/<(think|thinking|cot)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
      .replace(/<(?:think|thinking|cot)\b[^>]*>[\s\S]*$/i, "").trim()
      .replace(/^h3video###([\s\S]*?)###$/i, "$1").trim();
    const closingQuote = { '"': '"', "'": "'", "“": "”", "‘": "’", "「": "」", "『": "』" };
    while (text.length > 1) {
      const fence = text.match(/^`{3,}(?:[\w-]*[ \t]*\r?\n)?([\s\S]*?)`{3,}$/);
      if (fence) text = fence[1].trim();
      else if (closingQuote[text[0]] === text.at(-1)) text = text.slice(1, -1).trim();
      else break;
    }
    return text;
  }

  function sanitizeOutOfRangeMentions(text) {
    const limits = { 图片: references.length, 视频: refVideos.length, 音频: refAudios.length };
    let stripped = 0;
    const cleaned = text.replace(/<d>[\s\S]*?<\/d>|@(图片|视频|音频)([0-9]+)([ \t]?)/gi, (full, type, n, space, offset) => {
      if (!type || (Number(n) >= 1 && Number(n) <= limits[type])) return full;
      stripped++;
      return offset && !/\s/.test(text[offset - 1]) ? space : "";
    });
    return { text: cleaned.trim(), stripped };
  }

  const H3_STRUCTURE_MARKER =
    /(?:^|\n)[^\S\n]*(?:(?:integrated_multimodal_description|detailed_description|subject_definitions|overall_soundscape|non_diegetic_music|环境声场|背景配乐)\s*[:：]|\[shot\s+1\]|\[0-\d)/i;
  const ENGLISH_REFUSAL_RE = /(?:^|[.!?\n])[^\S\n]*(?:(?:i(?:'m| am)?\s+)?sorry[,!.\s]+(?:but\s+)?|as an ai(?:\s+language)?\s+model[,!.\s]+)?(?:i\s+(?:cannot|can't|am unable to|must decline to|won't|will not)\s+(?:assist|help|generate|create|write|provide|produce|fulfill|process|comply)|(?:this|your)\s+request\s+(?:involves|contains|violates)\s+(?:explicit|sexual|nsfw|adult|inappropriate|unsafe|policy)|i\s+cannot\s+fulfill\s+this\s+request)/i;
  const CHINESE_REFUSAL_RE = /(?:^|[。！？\n])[^\S\n]*(?:(?:很?抱歉|对不起)[，,、\s]*(?:但(?:是)?[，,]?\s*)?)?(?:(?:(?:作为|身为)[^，,。！\n]{1,30}[，,]\s*)?(?:我(?:们)?\s*)?(?:无法|不能|不可以|没办法|必须拒绝)\s*(?:为(?:你|您)\s*)?(?:协助|帮助|生成|创作|撰写|提供|制作|满足|处理)|(?:出于|基于)(?:(?:安全|合规|伦理|政策|平台|内容)[与和及、\s]*){1,3}(?:考虑|原因|规范|要求|规定|政策)[，,、\s]*(?:我(?:们)?)?(?:无法|不能|不便|拒绝)|(?:涉及|包含)(?:敏感|违规|不当|成人|色情|低俗)内容[，,。！\s]*(?:我(?:们)?)?(?:无法|不能|不便|拒绝))/;

  function detectPromptRefusal(text) {
    if (!text || H3_STRUCTURE_MARKER.test(text)) return false;
    const trimmed = text.trim();
    const en = ENGLISH_REFUSAL_RE.exec(trimmed);
    const zh = CHINESE_REFUSAL_RE.exec(trimmed);
    if (trimmed.length > 500) return en?.index === 0 || zh?.index === 0;
    return Boolean(en || zh);
  }

  const directorHeaders = ["subject_definitions:", "summary:", "retention_analysis:", "detailed_description:",
    "overall_soundscape:", "non_diegetic_music:"];
  const baseHeaders = ["integrated_multimodal_description:", "overall_soundscape:", "non_diegetic_music:"];
  const SHOT_REF_PREFIX_RE = /\b(?:from|in|of|to|after|before|see|match|matching|between|into|at)\s+$/i;
  const SHOT_TERMINATOR_RE = /\n(?:SET LOCK|APPEARANCE|STYLE TAIL|overall_soundscape:|non_diegetic_music:)/i;
  const DIALOGUE_DECORATIVE_PUNCT_RE = /[…—~「」『』“”‘’"']/;
  const BUZZWORD_BLOAT_RE = /\b(?:masterpiece|8k|4k\s+uhd|ultra[-\s]?realistic|hyper[-\s]?realistic|photorealistic|award[-\s]?winning|stunning\s+cinematography|best\s+quality)\b/i;

  function parseShotTimestampSec(raw) {
    if (!raw) return null;
    const parts = raw.split(":").map(Number);
    if (parts.some((n) => !Number.isFinite(n))) return null;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return parts[0];
  }

  const cnShotPattern = /[\[【]\s*(\d+(?:\.\d+)?)\s*(?:s|秒)?\s*[-–—~～至]\s*(\d+(?:\.\d+)?)\s*(?:s|秒)\s*[\]】]/i;

  function storyboardProtocol(text) {
    if (isH3BasePrompt(text)) return "base";
    if (/^(?:subject_definitions:|detailed_description:|<Subject\s+\d+>|\[Shot\s+\d+\])/m.test(text.trim())) return "six";
    if (cnShotPattern.test(text) || /^(?:环境声场|背景配乐)\s*[:：]/m.test(text.trim())) return "cn";
    return "";
  }

  function chineseShots(text) {
    const scope = text.split(/^\s*(?:环境声场|背景配乐)\s*[:：]/m, 1)[0];
    const markers = Array.from(scope.matchAll(new RegExp("(?:镜头[ \\t]*\\d+[ \\t]*[:：]?[ \\t]*)?" + cnShotPattern.source, "gi")));
    return markers.map((match, index) => {
      const raw = scope.slice(match.index, markers[index + 1]?.index).trim();
      return {
        raw, number: index + 1, start: Number(match[1]), end: Number(match[2]), time: match[0],
        summary: raw.slice(match[0].length).trim().replace(/\s+/g, " ").slice(0, 90), dialogues: []
      };
    });
  }

  function parseDirectorShots(text) {
    if (storyboardProtocol(text) === "cn") return chineseShots(text);
    const scope = isH3BasePrompt(text)
      ? (directorSection(text, "integrated_multimodal_description:", "overall_soundscape:") || text)
      : (directorSection(text, "detailed_description:", "overall_soundscape:") || text);
    const markers = [];
    const tagRe = /\[Shot\s+(\d+)\](?:\s*At\s*([0-9:.]+)\s*[:,]?|\s*[:,]?)/gi;
    let m;
    while ((m = tagRe.exec(scope)) !== null) {
      const before = scope.slice(Math.max(0, m.index - 24), m.index);
      if (SHOT_REF_PREFIX_RE.test(before)) continue;
      markers.push({
        index: m.index,
        end: m.index + m[0].length,
        number: m[1],
        time: m[2] || ""
      });
    }
    return markers.map((marker, idx) => {
      const nextStart = markers[idx + 1]?.index ?? scope.length;
      let rawBody = scope.slice(marker.end, nextStart);
      const term = rawBody.search(SHOT_TERMINATOR_RE);
      if (term >= 0) rawBody = rawBody.slice(0, term);
      const trimmedBody = rawBody.trim();
      return {
        raw: scope.slice(marker.index, marker.end + (term >= 0 ? term : nextStart - marker.end)).trim(),
        number: marker.number,
        time: marker.time,
        summary: trimmedBody.replace(/\s+/g, " ").slice(0, 90),
        dialogues: Array.from(trimmedBody.matchAll(/(?:(\(S\d+(?:\s*,\s*S\d+)*\))\s*:?\s*)?<d>(?:\[[^\]]+\]\s*)?([\s\S]*?)<\/d>/gi),
          ([, speaker, line]) => ({ speaker, text: line.trim() }))
      };
    });
  }

  function splitSubParts(text, keepEmpty = false) {
    const parts = text.split(/^\s*-{9}\s*$/m).map((part) => part.trim());
    return keepEmpty ? parts : parts.filter(Boolean);
  }

  function directorSection(text, start, end) {
    return text.match(new RegExp("(?:^|\\n)" + start + "([\\s\\S]*?)(?=\\n" + end + "|$)"))?.[1].trim() || "";
  }

  function isH3BasePrompt(text) {
    return /^integrated_multimodal_description:/m.test(String(text || "").trim());
  }

  function parseDirectorPrompt(text) {
    const subjects = Array.from(text.matchAll(/^<Subject\s+(\d+)>\s*(.*)$/gm),
      ([, number, description]) => ({ number, description }));
    const subParts = splitSubParts(text).map((part) => ({
      shots: parseDirectorShots(part),
      soundscape: (storyboardProtocol(part) === "cn"
        ? part.match(/^\s*环境声场\s*[:：][ \t]*(.*)$/m)?.[1] || ""
        : directorSection(part, "overall_soundscape:", "non_diegetic_music:").split(/\r?\n/, 1)[0]).slice(0, 120)
    }));
    return { subjects, subParts };
  }

  function lintDirectorPrompt(text, { is30s, forbiddenNames = [] }) {
    const chars = text.length;
    const isBase = isH3BasePrompt(text);
    const isChinese = storyboardProtocol(text) === "cn";
    const hardMax = is30s ? 12_000 : 6_000;
    const softMax = isChinese ? (is30s ? 900 : 520) : isBase ? (is30s ? 5_600 : 3_200) : (is30s ? 10_800 : 5_500);
    const softMin = isChinese ? (is30s ? 450 : 260) : isBase ? (is30s ? 1_200 : 500) : (is30s ? 6_000 : 2_000);
    const requiredHeaders = isBase ? baseHeaders : directorHeaders;
    const issues = [];
    const warn = (message) => issues.push({ status: "warn", message });
    const error = (message) => issues.push({ status: "error", message });
    if (chars > hardMax) error("超过 " + hardMax + " 字上限");
    else if (chars > softMax) warn("超过建议字数");
    else if (chars < softMin) warn("字数偏少");
    const subParts = splitSubParts(text);
    if (isChinese) {
      for (const [index, part] of subParts.entries()) {
        const prefix = subParts.length === 1 ? "" : "半段 " + (index + 1) + " ";
        const shots = chineseShots(part);
        if (!shots.length) error(prefix + "缺少镜头时间轴，例如 [0-4s]");
        const seconds = is30s && subParts.length === 1 ? 30 : 15;
        for (const [i, shot] of shots.entries()) {
          const previousEnd = i ? shots[i - 1].end : 0;
          if (shot.end <= shot.start) error(prefix + shot.time + " 结束时间应晚于开始时间");
          if (shot.start !== previousEnd) warn(prefix + shot.time + " 应从 " + previousEnd + " 秒开始，避免空档或重叠");
          if (!shot.summary) warn(prefix + shot.time + " 缺少画面描述");
        }
        if (shots.length && shots.at(-1).end !== seconds) warn(prefix + "最后一镜应在 " + seconds + " 秒结束");
        if (!/^\s*环境声场\s*[:：][ \t]*\S/m.test(part)) warn(prefix + "缺少环境声场");
        if (!/^\s*背景配乐\s*[:：][ \t]*\S/m.test(part)) warn(prefix + "缺少背景配乐");
      }
      return { status: issues.some((issue) => issue.status === "error") ? "error" : issues.length ? "warn" : "ok", chars, hardMax, issues };
    }
    if (is30s && (subParts.length !== 2 || text.split(/^\s*-{9}\s*$/m).length !== 2)) error("30s 需要以 --------- 分隔两个完整半段");
    let hasSpeakerInRetention = false;
    let hasDialogueInSoundscape = false;
    let hasShot1NonZero = false;
    let hasMissingCutTimecode = false;
    for (const [index, part] of subParts.entries()) {
      const lines = part.split(/\r?\n/);
      const missing = requiredHeaders.filter((header) => !lines.some((line) => line.startsWith(header)));
      if (missing.length) error((is30s ? "半段 " + (index + 1) + " " : "") + "缺少 " + missing.join("、"));
      if (!isBase) {
        const retention = directorSection(part, "retention_analysis:", "detailed_description:");
        if (/\(S\d+(?:\s*,\s*S\d+)*\)/.test(retention)) hasSpeakerInRetention = true;
      }
      const soundscape = directorSection(part, "overall_soundscape:", "non_diegetic_music:");
      if (/<d\b/i.test(soundscape)) hasDialogueInSoundscape = true;
      const shots = parseDirectorShots(part);
      for (const shot of shots) {
        const num = Number(shot.number);
        if (num === 1 && shot.time) {
          const sec = parseShotTimestampSec(shot.time);
          if (sec !== null && sec > 0.001) hasShot1NonZero = true;
        }
        if (num >= 2 && !shot.time) hasMissingCutTimecode = true;
      }
    }
    if (!subParts.length) error(isBase ? "缺少三区块" : "缺少六区块");
    if ((text.match(/<[^>]+>/g) || []).some((tag) => !/^<(?:Subject\s+\d+|\/?d|cutoff|\|cutoff\||\|lyrics_(?:start|end)\|)>$/.test(tag))) warn("有非协议尖括号标签");
    const visuals = text.replace(/<d>[\s\S]*?<\/d>/gi, "");
    const leaked = forbiddenNames.map((name) => name.trim()).filter((name) => name.length >= 2 && visuals.includes(name));
    if (leaked.length) warn("画面描述含专有名词 " + [...new Set(leaked)].join("、"));
    const dialogues = Array.from(text.matchAll(/<d>([\s\S]*?)<\/d>/gi), (match) => match[1]);
    if (dialogues.some((line) => (line.match(/\p{Script=Han}/gu) || []).length > 18)) warn("单条台词超过 18 个汉字");
    if ((text.match(/\b(?:NEVER|NO|ZERO|DO NOT|DON'T)\b/g) || []).length >= 10) warn("全大写否定词过多");
    if (hasSpeakerInRetention) warn("retention_analysis 中不应出现 (S1) 说话人编号");
    if (hasDialogueInSoundscape) warn("overall_soundscape 不应放 <d> 对白（旁白/POV 请写回镜头并注明闭嘴）");
    if (hasShot1NonZero) warn("[Shot 1] 应从 00:00.000 起算或省略起始时间码");
    if (hasMissingCutTimecode) warn("后续镜头 [Shot 2+] 缺少切换时间码 At MM:SS.mmm");
    if (dialogues.some((line) => DIALOGUE_DECORATIVE_PUNCT_RE.test(line.replace(/^\s*\[[^\]]+\]\s*/, "")))) {
      warn("<d> 台词含装饰符号（…/—/~/引号），易干扰口型节奏");
    }
    if (BUZZWORD_BLOAT_RE.test(visuals)) warn("含空泛修饰词（如 8k/masterpiece），建议改用具体光影与镜头语言");
    return { status: issues.some((issue) => issue.status === "error") ? "error" : issues.length ? "warn" : "ok", chars, hardMax, issues };
  }

  function isDirectorPrompt(text) {
    return Boolean(storyboardProtocol(text));
  }

  function summarizeJobContinuity(job) {
    const text = job.prompt || "";
    if (!isDirectorPrompt(text)) return cleanRpText(text).slice(0, 600);
    const last = splitSubParts(text).at(-1);
    const shot = parseDirectorShots(last).at(-1)?.raw.slice(0, 400);
    if (storyboardProtocol(last) === "cn") return shot || last.slice(-400);
    if (isH3BasePrompt(last)) {
      const desc = directorSection(last, "integrated_multimodal_description:", "overall_soundscape:").slice(0, 500);
      return [shot || desc].filter(Boolean).join("\n");
    }
    const subjects = directorSection(last, "subject_definitions:", "summary:").slice(0, 500);
    const retention = directorSection(last, "retention_analysis:", "detailed_description:").slice(0, 300);
    return [subjects && "subject_definitions: " + subjects, retention && "retention_analysis: " + retention, shot].filter(Boolean).join("\n");
  }

  function manualPrompt() {
    const text = prompt.value.trim();
    return text === lastCompiledText || isDirectorPrompt(text) ? "" : text;
  }

  function directorLint(text, is30s) {
    return lintDirectorPrompt(text, {
      is30s,
      forbiddenNames: [composerCharacter().name || "", storyContext?.user?.name || window.RPHubExternal?.h3Context?.user?.()?.name || ""]
    });
  }

  function isWholePart(text) {
    return activeSegment ? activeSegment.subPartIndex === null : splitSubParts(text).length > 1 ||
      resolvePlanDuration(selectedPreset()).is30s;
  }

  function renderDirectorPreview() {
    const text = prompt.value.trim();
    const visible = isDirectorPrompt(text);
    const lintBar = $("#lint-bar");
    const refineBar = $("#refine-bar");
    lintBar.hidden = $("#timeline-preview").hidden = !visible;
    refineBar.hidden = !visible && !lastTruncated;
    refineContinue.hidden = !lastTruncated;
    for (const ctrl of refineBar.querySelectorAll("button, input")) ctrl.disabled = submitting || Boolean(compilation) || (!visible && ctrl !== refineContinue);
    if (!visible) return;
    const lint = directorLint(text, isWholePart(text));
    lintBar.replaceChildren(element("span", "state " + lint.status,
      lint.chars.toLocaleString() + " / " + lint.hardMax.toLocaleString() + " 字" + (lint.status === "ok" ? " ✓" : "")),
    ...lint.issues.map((issue) => element("span", "state " + issue.status, issue.message)));
    $("#refine-autofix").hidden = !lint.issues.length;
    const { subjects, subParts } = parseDirectorPrompt(text);
    const seen = new Set();
    const subjectLines = subjects.filter(({ number }) => !seen.has(number) && seen.add(number))
      .map(({ number, description }) => "<Subject " + number + "> " + description);
    $("#timeline-content").replaceChildren(
      ...subjectLines.map((line) => element("p", "hint", line)),
      ...subParts.map(({ shots, soundscape }, index) => {
        const lines = shots.flatMap(({ number, time, start, summary, dialogues }) => [
          start !== undefined ? time + " " + summary : "[Shot " + number + "]" + (time ? " At " + time + ": " : " ") + summary,
          ...dialogues.map(({ speaker, text }) => (speaker || "") + "「" + text + "」")
        ]);
        if (subParts.length > 1) lines.unshift("SUB-PART " + (index + 1));
        if (soundscape) lines.push("声景 · " + soundscape);
        return element("p", "hint", lines.join("\n"));
      })
    );
  }

  function readCharacterMap(key) {
    try { return JSON.parse(localStorage.getItem(key) || "{}") || {}; } catch { return {}; }
  }

  function saveCharacterEntry(key, charKey, value, limit) {
    const entries = new Map(Object.entries(readCharacterMap(key)));
    entries.delete(charKey);
    if (value !== null) entries.set(charKey, value);
    try { localStorage.setItem(key, JSON.stringify(Object.fromEntries([...entries].slice(-limit)))); } catch {}
  }

  function newProfileVariant(id, name) {
    return { id, name, slots: Object.fromEntries(Object.keys(PROFILE_SLOTS).map((key) => [key, null])) };
  }

  function activeProfileVariant() {
    return visualProfile.variants.find(({ id }) => id === visualProfile.defaultVariantId) || visualProfile.variants[0];
  }

  function renderVisualProfile() {
    const variant = activeProfileVariant();
    const boundCount = visualProfile.variants.reduce((count, { slots }) => count + Object.values(slots).filter(Boolean).length, 0);
    $("#bible-box > summary").textContent = visualProfile.bible || boundCount
      ? "角色视觉档案与三视图（已锁定" + (boundCount ? " · " + boundCount + " 图" : "") + "）"
      : "角色视觉档案与三视图（可选，跨视频锁脸锁衣）";
    profileVariant.replaceChildren(...visualProfile.variants.map(({ name, id }) => new Option(name, id)));
    profileVariant.value = variant.id;
    profileAutoLoad.checked = visualProfile.autoLoad;
    profileSlots.replaceChildren(...Object.entries(PROFILE_SLOTS).map(([key, label]) => {
      const slot = variant.slots[key];
      const tile = element("div", "profile-slot");
      const thumb = element(slot ? "img" : "div", "profile-thumb");
      if (slot) {
        thumb.alt = label;
        thumb.loading = "lazy";
        if (slot.key) thumb.addEventListener("error", () => { thumb.src = galleryReference(slot.key).url; }, { once: true });
        thumb.src = slot.key ? "/image/api/thumb?key=" + encodeURIComponent(slot.key) : slot.url;
      }
      const actions = element("div", "row");
      const pick = element("button", "btn sm", slot ? "更换" : "选图");
      const clear = element("button", "btn sm danger", "清除");
      pick.type = clear.type = "button";
      pick.dataset.slotPick = clear.dataset.slotClear = key;
      pick.setAttribute("aria-label", pick.textContent + "「" + label + "」");
      clear.setAttribute("aria-label", "清除「" + label + "」");
      clear.hidden = !slot;
      actions.append(pick, clear);
      tile.append(thumb, element("span", "", label), actions);
      return tile;
    }));
  }

  function saveVisualProfile() {
    saveCharacterEntry(STORAGE_KEYS.visualProfiles, draftCharKey, visualProfile, 40);
    renderVisualProfile();
    renderComposer();
  }

  function bindSlotReference(slot) {
    const ref = references.find(({ url }) => url && !/^(?:blob|data):/i.test(url));
    if (!ref) return false;
    activeProfileVariant().slots[slot] = { url: ref.url };
    saveVisualProfile();
    return true;
  }

  function saveBible() {
    visualProfile.bible = bibleText.value.trim();
    saveVisualProfile();
  }

  function hasBoundProfileSlots() {
    return Boolean(visualProfile && Object.values(activeProfileVariant().slots).some(Boolean));
  }

  function loadProfileReferences(auto = false, { allowExisting = false } = {}) {
    if (auto && !selectedPreset() && (statusRequest || presetRequest)) {
      const profile = visualProfile;
      const session = composerSession;
      void Promise.resolve(statusRequest).then(() => presetRequest).then(() => {
        if (dialog.open && visualProfile === profile && profile.autoLoad && composerSession === session &&
            (allowExisting || !references.length)) {
          loadProfileReferences(true, { allowExisting });
        }
      });
      return;
    }
    const charName = composerCharacter().name || "";
    const slots = activeProfileVariant().slots;
    const seen = new Set(references.map(({ url }) => url).filter(Boolean));
    const pending = Object.entries(PROFILE_SLOTS).flatMap(([id, role]) => {
      const slot = slots[id];
      if (!slot) return [];
      const url = slot.key ? galleryReference(slot.key).url : slot.url;
      if (!url || seen.has(url)) return [];
      seen.add(url);
      return [{ url, key: slot.key || "", character: charName, role, label: charName ? charName + "·" + role : role }];
    });
    const limit = referenceLimit();
    const hadExisting = references.length > 0;
    const loaded = pending.slice(0, Math.max(0, limit - references.length));
    if (loaded.length) {
      references.push(...loaded);
      resetDraftKey();
      renderComposer();
    }
    if (loaded.length < pending.length) {
      if (hadExisting && !loaded.length) {
        showNotice("当前参考图已达预设上限（" + limit + " 张），已优先保留已有参考图（未载入三视图）。");
      } else if (hadExisting) {
        showNotice("已优先保留已有参考图，并补入 " + loaded.length + " 张三视图（已达预设 " + limit + " 张上限）。");
      } else {
        showNotice("三视图超出当前预设图片上限，已优先载入前 " + limit + " 张。");
      }
    } else if (!auto) {
      showNotice(loaded.length ? "已载入 " + loaded.length + " 张三视图。" : "本形态的三视图已在参考图中。");
    }
  }

  function restoreCharacterDraft(restorePrompt, keepCurrent = false, { autoLoad = true, allowExisting = false } = {}) {
    const character = composerCharacter();
    const key = String(character.id || character.uuid || character.name || "").trim();
    const profiles = readCharacterMap(STORAGE_KEYS.visualProfiles);
    if (Object.hasOwn(profiles, key)) {
      visualProfile = profiles[key];
      if (Object.keys(profiles).at(-1) !== key) saveCharacterEntry(STORAGE_KEYS.visualProfiles, key, visualProfile, 40);
    } else {
      const legacy = readCharacterMap(STORAGE_KEYS.bible);
      visualProfile = { v: 1, bible: Object.hasOwn(legacy, key) ? legacy[key] : "", autoLoad: false,
        defaultVariantId: "default", variants: [newProfileVariant("default", "默认形态")] };
      if (visualProfile.bible) saveCharacterEntry(STORAGE_KEYS.visualProfiles, key, visualProfile, 40);
    }
    if (key !== draftCharKey) {
      if (keepCurrent && draftCharKey !== null) {
        composerSession++;
        removeReferences();
        optionalAvatar = null;
        optionalUserAvatar = null;
      }
      profileVariantName.value = "";
      pendingRelay = null;
    }
    bibleText.value = visualProfile.bible;
    renderVisualProfile();
    if (autoLoad && visualProfile.autoLoad && (allowExisting || !references.length)) {
      loadProfileReferences(true, { allowExisting });
    }
    if (keepCurrent && key === draftCharKey) return;
    if (restorePrompt && activeSegment) {
      prompt.value = "";
      activeSegment = null;
      promptEdited();
    }
    activeSegment = null;
    draftCharKey = key;
    const drafts = readCharacterMap(STORAGE_KEYS.drafts);
    const draft = Object.hasOwn(drafts, key) ? drafts[key] : null;
    scriptId = draft?.scriptId || "";
    scriptParts = draft?.parts || [];
    scriptDuration = scriptParts.length ? draft.totalDuration : 0;
    beatSheet.value = draft?.beatSheet || "";
    const duration = String(readCharacterMap(STORAGE_KEYS.prefs).totalDuration || draft?.totalDuration || "preset");
    optTotalDuration.value = Array.from(optTotalDuration.options).some(x=>x.value===duration) ? duration : "preset";
    if (restorePrompt && draft?.activePart != null && scriptParts[draft.activePart]) {
      loadPart(draft.activePart, draft.activeSubPart ?? null);
    } else {
      renderComposer();
    }
  }

  function saveScriptDraft() {
    const beats = beatSheet.value.trim();
    saveCharacterEntry(STORAGE_KEYS.drafts, draftCharKey, scriptParts.length || beats ? {
      scriptId, totalDuration: scriptDuration || resolvePlanDuration(selectedPreset()).totalSec,
      beatSheet: beats, parts: scriptParts, activePart: activeSegment?.partIndex ?? null,
      activeSubPart: activeSegment?.subPartIndex ?? null, updatedAt: Date.now()
    } : null, 12);
  }

  function setSegmentSeconds(seconds) {
    if (!secondsField.hidden && Array.from(optSeconds.options).some((option) => option.value === String(seconds))) {
      optSeconds.value = String(seconds);
      return true;
    }
    return false;
  }

  function selectPresetForSeconds(seconds) {
    const preset = selectedPreset();
    if (presetDurations(preset).includes(seconds)) {
      setSegmentSeconds(seconds);
      return true;
    }
    const choices = presetChoices.filter((item) => presetDurations(item).includes(seconds));
    const isPortrait = (item) => item.width > 0 && item.height > 0 ? item.width < item.height
      : item.name.endsWith("_portrait") || item.label.includes("竖屏");
    const next = (preset && choices.find((item) => isPortrait(item) === isPortrait(preset))) || choices[0];
    if (!next) return false;
    presetInput.value = preferredPreset = next.name;
    renderAdvancedControls(next, submitting || Boolean(compilation));
    setSegmentSeconds(seconds);
    return true;
  }

  function loadPart(partIndex, subPartIndex, text) {
    const part = scriptParts[partIndex];
    const segText = String(text ?? (subPartIndex === null ? part.text : splitSubParts(part.text)[subPartIndex]) ?? "").trim();
    activeSegment = null;
    prompt.value = segText;
    promptEdited();
    activeSegment = { partIndex, subPartIndex, text: segText };
    lastCompiledText = prompt.value;
    selectPresetForSeconds(subPartIndex === null ? 30 : 15);
    saveScriptDraft();
    renderComposer();
  }

  function renderParts() {
    $("#beat-sheet-box").hidden = resolvePlanDuration(selectedPreset()).partsCount < 2;
    $("#parts-box").hidden = !scriptParts.length;
    $("#parts-clear").disabled = submitting || Boolean(compilation);
    const count = Math.max(scriptParts.length, Math.round((scriptDuration || 0) / 30));
    $("#parts-title").textContent = "分部剧本（共 " + count + " 部分）";
    $("#parts-list").replaceChildren(...scriptParts.map(({ text }, index) => {
      const lint = directorLint(text, true);
      const badge = lint.chars.toLocaleString() + " 字 " + (lint.issues.length ? "· " + lint.issues.length + " 项" : "✓");
      const card = element("div", "part-card");
      const head = element("div", "field-head");
      head.append(element("span", "field-label", "Part " + (index + 1) + " / " + count),
        element("span", "state " + lint.status, badge));
      const actions = element("div", "row");
      const add = (label, handler, disabled = false) => {
        const button = element("button", "btn sm", label);
        button.type = "button";
        button.disabled = disabled;
        button.addEventListener("click", handler);
        actions.append(button);
      };
      const lockLoad = submitting || Boolean(compilation && !compilation.relay);
      add("载入整段 30s", () => loadPart(index, null), lockLoad);
      if (splitSubParts(text).length === 2) {
        add("载入前半 0–15s", () => loadPart(index, 0), lockLoad);
        add("载入后半 15–30s", () => loadPart(index, 1), lockLoad);
      }
      add("复制", async () => {
        try {
          if (!navigator.clipboard?.writeText) throw new Error("当前浏览器无法访问剪贴板。");
          await navigator.clipboard.writeText(text);
          showNotice("已复制 Part " + (index + 1) + "。");
        } catch (error) { showNotice(error.message, true); }
      });
      add("重生成", () => regeneratePart(index), submitting || Boolean(compilation));
      card.append(head, element("p", "hint part-preview", (directorSection(text, "summary:", "retention_analysis:") || text).slice(0, 240)), actions);
      return card;
    }));
  }

  function nextSeriesSegment(job, drafts = readCharacterMap(STORAGE_KEYS.drafts)) {
    if (!job.series) return null;
    const { charKey, partIndex, subPartIndex } = job.series;
    const draft = drafts[charKey];
    if (!draft || (job.series.scriptId && draft.scriptId !== job.series.scriptId)) return null;
    const parts = draft.parts || [];
    if (subPartIndex === 0 && parts[partIndex]) {
      const subs = splitSubParts(parts[partIndex].text);
      if (subs.length === 2) return { partIndex, subPartIndex: 1, text: subs[1], label: "Part " + (partIndex + 1) + " 后半 15–30s" };
    }
    const nextPart = parts[partIndex + 1];
    if (!nextPart) return null;
    const subs = splitSubParts(nextPart.text);
    if (subPartIndex !== null && subs.length === 2) {
      return { partIndex: partIndex + 1, subPartIndex: 0, text: subs[0], label: "Part " + (partIndex + 2) + " 前半 0–15s" };
    }
    return { partIndex: partIndex + 1, subPartIndex: null, text: nextPart.text, label: "Part " + (partIndex + 2) + " 整段 30s" };
  }

  function stopCompilation() {
    if (!compilation) return;
    const { controller, timer } = compilation;
    compilation = null;
    clearTimeout(timer);
    controller.abort();
    renderComposer();
  }

  async function readChatStream(response, readChoice, onProgress, hasFinishReason) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let pending = "";
    let content = "";
    let lastUpdate = -Infinity;
    let reported = 0;
    let sawDone = false;
    let currentEvent = "";
    const processLine = (rawLine) => {
      const line = rawLine.replace(/\r$/, "");
      if (!line) {
        currentEvent = "";
        return;
      }
      if (line.startsWith(":")) return;
      if (line.startsWith("event:")) {
        currentEvent = line.slice(6).trim().toLowerCase();
        return;
      }
      if (!line.startsWith("data:")) return;
      const payload = line.slice(5).trim();
      if (!payload) return;
      if (payload === "[DONE]") {
        sawDone = true;
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(payload);
      } catch {
        throw new Error("分镜流式响应异常中断（数据片段不完整），已拒绝不完整结果，请重试。");
      }
      if (currentEvent === "error") {
        const detail = parsed?.error?.message || parsed?.message || "上游流式接口返回错误";
        throw new Error("聊天 API 返回错误：" + detail);
      }
      content += readChoice(parsed)?.delta?.content || "";
    };
    try {
      for (;;) {
        const { value, done } = await reader.read();
        const lines = (pending + (done ? decoder.decode() + "\n" : decoder.decode(value, { stream: true }))).split("\n");
        pending = lines.pop();
        for (const line of lines) processLine(line);
        const now = performance.now();
        if (content.length !== reported && (done || now - lastUpdate >= 120)) {
          reported = content.length;
          lastUpdate = now;
          onProgress?.(reported);
        }
        if (done) {
          if (pending && pending.trim()) processLine(pending);
          if (!sawDone && !hasFinishReason?.()) {
            throw new Error("分镜流式响应异常中断（未收到结束标记），已拒绝不完整结果，请重试。");
          }
          return content;
        }
      }
    } finally { reader.releaseLock(); }
  }

  function showChatDebug({ model, endpoint, viaProxy, elapsedMs, finishReason, usage, visionSummary }, body, presetsUnavailable, error, redact) {
    const tokens = usage ? "Token prompt/completion/reasoning：" + [usage.prompt_tokens, usage.completion_tokens,
      usage.completion_tokens_details?.reasoning_tokens ?? usage.reasoning_tokens].map((n) => n ?? "—").join(" / ") : "接口未返回用量";
    $("#debug-meta").textContent = redact([model || "模型未配置", viaProxy ? "proxy（站点转发）" : "direct（直连）", elapsedMs + " ms",
      "finish_reason: " + (finishReason || "—"), tokens, visionSummary, presetsUnavailable ? "RP-Hub 启用预设不可用" : "", error].filter(Boolean).join("｜"));
    $("#debug-payload").textContent = JSON.stringify({ endpoint, viaProxy, body }, (_, value) => typeof value === "string" ? redact(value) : value, 2);
    $("#debug-box").hidden = false;
  }

  async function prepareVisionImages(images) {
    return (await Promise.all(images.slice(0, 4).map(async ({ ref, mention }) => {
      const label = ref.label || ref.role || "参考图";
      try {
        const image = element("img");
        if (/^https?:/i.test(ref.url) && new URL(ref.url).origin !== location.origin) image.crossOrigin = "anonymous";
        image.src = ref.url;
        await image.decode();
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 768 / Math.max(image.naturalWidth, image.naturalHeight));
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        const url = canvas.toDataURL("image/jpeg", 0.82);
        if (url.startsWith("data:image/")) return { mention, label, url };
      } catch { /* 远程原图仍可由视觉模型读取。 */ }
      return /^https?:/i.test(ref.url) ? { mention, label, url: ref.url } : null;
    }))).filter(Boolean);
  }

  $("#debug-copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("#debug-payload").textContent);
      showNotice("已复制脱敏请求。");
    } catch (error) { showNotice("复制失败：" + error.message, true); }
  });

  async function callChatModel(messages, { temperature, omitTemperature, maxTokens, useProxy, presetsUnavailable, visionSummary, onProgress, signal }) {
    const startedAt = performance.now();
    const attempt = ++chatAttempt;
    const result = { content: undefined, finishReason: "", usage: null, elapsedMs: 0, model: "", endpoint: "", viaProxy: useProxy, visionSummary };
    const password = readSitePassword();
    const secrets = [password];
    const redact = (text) => secrets.reduce((value, key) => key ? value.replaceAll(key, "[已隐藏]") : value,
      text.replace(/data:image\/[\w.+-]+;base64,[a-z0-9+/=]+/gi, (url) => "data:image/jpeg;base64,<" + url.length + " chars>"));
    let body = null;
    let errorText = "";
    try {
      const cfg = await readChatSettings();
      secrets.push(cfg.apiKey);
      secrets.sort((a, b) => (b?.length || 0) - (a?.length || 0));
      signal.throwIfAborted();
      result.model = (!cfg.isCustom && compileModel.value === "fast" && cfg.fastModel) || cfg.model;
      result.endpoint = chatEndpoint(cfg.apiUrl);
      if (!result.model) throw new Error("请先在 RP-Hub 设置中选择聊天模型，或填写独立分镜模型。");
      const limit = Number(maxTokens);
      body = { model: result.model, ...(!omitTemperature ? { temperature } : {}), stream: true, messages };
      if (Number.isInteger(limit) && limit >= 256 && limit <= 65536) body.max_tokens = limit;
      const auth = useProxy ? (password ? { "x-rp-sync-password": password } : {})
        : (cfg.apiKey ? { Authorization: "Bearer " + cfg.apiKey } : {});
      const response = await fetch(useProxy ? "/__h3/api/chat-proxy" : result.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...auth },
        credentials: useProxy ? "same-origin" : "omit",
        redirect: useProxy ? "error" : "follow",
        signal,
        body: JSON.stringify(useProxy ? { endpoint: result.endpoint, apiKey: cfg.apiKey || "", payload: body } : body)
      }).catch((error) => {
        if (signal.aborted) throw error;
        throw new Error(useProxy ? "无法连接站点分镜转发接口，请稍后重试。" :
          "无法直连聊天 API（常见原因为目标接口未开启浏览器跨域 CORS），可在「独立分镜 API 设置」启用站点转发或改填支持 CORS 的接口。");
      });
      if (!response.ok) {
        const visionHint = [400, 422].includes(response.status) && messages.some(({ content }) => Array.isArray(content))
          ? "（若当前模型不支持看图分镜，请取消勾选「让分镜模型看图」或切换支持视觉的模型。）" : "";
        if (useProxy) {
          const raw = await response.text();
          let detail;
          try { detail = JSON.parse(raw)?.error?.message; } catch { detail = raw.trim(); }
          throw new Error((detail || "分镜转发失败（HTTP " + response.status + "）。") + visionHint);
        }
        if (response.status === 401 || response.status === 403) {
          throw new Error(cfg.apiKey ? "聊天 API 拒绝访问，请检查 API 密钥和模型权限。" : "聊天 API 需要授权，请填写 API 密钥。");
        }
        throw new Error("聊天 API 请求失败（HTTP " + response.status + "）。" + visionHint);
      }
      const readChoice = (data) => {
        const choice = data?.choices?.[0];
        result.finishReason = choice?.finish_reason ?? result.finishReason;
        result.usage = data?.usage ?? result.usage;
        if (data?.error) throw new Error("聊天 API 返回错误：" + (data.error.message || "请检查模型与密钥设置。"));
        return choice;
      };
      if (/text\/event-stream/i.test(response.headers.get("Content-Type") || "") && response.body?.getReader) {
        result.content = await readChatStream(response, readChoice, onProgress, () => Boolean(result.finishReason));
      } else {
        result.content = readChoice(await response.json())?.message?.content;
        if (typeof result.content === "string") onProgress?.(result.content.length);
      }
      return result;
    } catch (error) {
      errorText = redact(error?.message || String(error));
      throw new Error(errorText);
    } finally {
      result.elapsedMs = Math.round(performance.now() - startedAt);
      if (attempt === chatAttempt) showChatDebug(result, body, presetsUnavailable, errorText, redact);
    }
  }

  async function runCompilation(task, { relay = false, presetsUnavailable = false, vision = false, forceVision = false, temperatureOverride = null } = {}) {
    if (compilation || submitting) return;
    const controller = new AbortController();
    const current = { controller, relay };
    let attachments;
    const images = (forceVision || (vision && optVision.checked))
      ? references.flatMap((ref, index) => ref.url ? [{ ref, mention: mentionFor(index) }] : []) : [];
    const capMessage = images.length > 4 ? "第 5 张起仅传文字映射" : "";
    compilation = current;
    renderComposer();
    try {
      await task(async (system, input, label, attachVision = true) => {
        showNotice(label + "…");
        current.timer = setTimeout(() => {
          stopCompilation();
          showNotice(label + "超时（150 秒），请重试或切换独立快速模型。", true);
        }, 150_000);
        try {
          if (attachVision && images.length) attachments ??= await prepareVisionImages(images);
          controller.signal.throwIfAborted();
          const userContent = attachVision && attachments?.length ? [{ type: "text", text: input }, ...attachments.flatMap(({ mention, label, url }) => [
            { type: "text", text: "参考图 " + mention + "（" + label + "）：" }, { type: "image_url", image_url: { url } }
          ])] : input;
          const visionSummary = attachVision && images.length ? "附图：" + (attachments.map(({ mention }) => mention).join("、") || "无") +
            "（共 " + images.length + " 张" + (capMessage ? "，" + capMessage : "") + "）" : "";
          const { content, finishReason } = await callChatModel([{ role: "system", content: system }, { role: "user", content: userContent }], {
            temperature: temperatureOverride ?? { strict: 0.3, expand: 0.5, improvise: 0.7 }[optFidelity.value],
            omitTemperature: customAiOmitTemp.checked, maxTokens: customAiMaxTokens.value, useProxy: customAiProxy.checked, presetsUnavailable, visionSummary,
            signal: controller.signal,
            onProgress: (chars) => { if (!controller.signal.aborted) showNotice(label + "… " + chars.toLocaleString() + " 字"); }
          });
          controller.signal.throwIfAborted();
          const normalizedReason = String(finishReason || "").trim().toLowerCase();
          if (normalizedReason && !NORMAL_FINISH_REASONS.has(normalizedReason) && !TRUNCATED_FINISH_REASONS.has(normalizedReason)) {
            throw new Error("分镜生成异常结束（finish_reason: " + finishReason + "），已拒绝不完整结果，请重试。");
          }
          const text = cleanCompiledPrompt(content);
          const truncated = TRUNCATED_FINISH_REASONS.has(normalizedReason) ? finishReason : "";
          if (!truncated && detectPromptRefusal(text)) {
            throw new Error("当前模型拒绝了此次请求（已保留原提示词未覆盖）。可切至「唯美张力（高过审）」、改用独立无审查分镜 API，或先用「从参考图提取档案」后改纯文本模型生成。");
          }
          if (!truncated && !hasSceneDescription(text)) throw new Error("模型未返回可用的内容，请重试。");
          return { text, truncated };
        } finally { clearTimeout(current.timer); }
      }, capMessage ? " 参考图最多附带前 4 张，" + capMessage + "。" : "");
    } catch (error) {
      if (compilation === current) {
        const completed = relay && scriptParts.length && scriptDuration > scriptParts.length * 30;
        showNotice(error.message + (completed ? " 已完成的分部可在剧本中查看。" : ""), true);
      }
    } finally {
      if (compilation === current) {
        compilation = null;
        renderComposer();
      }
    }
  }

  function partInput(input, plan, index, previousText) {
    const start = plan.is30s ? index * 30 : 0;
    const end = plan.is30s ? start + 30 : 15;
    const lines = [input, "", "<本次输出分部>",
      "Write only PART " + (index + 1) + " of " + plan.partsCount + " (" + start + "–" + end + "s total time)."];
    const beats = beatSheet.value.trim();
    if (plan.partsCount > 1 && beats) lines.push("", "<中文分部大纲>", beats);
    if (previousText) {
      const previous = splitSubParts(previousText).at(-1) || previousText;
      const finalShot = parseDirectorShots(previous).at(-1)?.raw;
      if (storyboardProtocol(previous) === "cn") {
        lines.push("", "<上一段结尾衔接锚点（延续角色、道具归属、站位与光线，时间从 0 秒重新起算，不重复上段动作）>",
          previous.slice(-1200), "从最后一镜的结束状态接拍：" + (finalShot || "按上段结尾承接"));
      } else if (isH3BasePrompt(previous)) {
        lines.push("", "<上一段结尾衔接锚点（00:15.000 → 本段 00:00.000 必须帧级承接）>",
          finalShot || directorSection(previous, "integrated_multimodal_description:", "overall_soundscape:"));
      } else {
        lines.push("", "<上一段结尾衔接锚点（00:15.000 → 本段 00:00.000 必须帧级承接）>",
          "subject_definitions:", directorSection(previous, "subject_definitions:", "summary:"),
          "retention_analysis:", directorSection(previous, "retention_analysis:", "detailed_description:"),
          finalShot || "");
      }
    }
    return lines.join("\n");
  }

  function reportTruncation(reason, protocol = optProtocol.value) {
    lastTruncated = reason ? protocol : "";
    if (reason) showNotice("模型输出达到长度上限被截断（finish_reason: " + reason + "），已保留草稿，可点「继续补全」或调大最大输出 Token。", true);
    return Boolean(reason);
  }

  async function compileScriptParts(model, state) {
    const { plan, input, system, nextIndex } = state;
    const relay = plan.partsCount >= 2;
    let stripped = 0;
    for (let index = nextIndex; index < plan.partsCount; index++) {
      const progress = relay ? "正在生成 Part " + (index + 1) + " / " + plan.partsCount : "正在生成分镜";
      const { text, truncated } = await model(system, partInput(input, plan, index, scriptParts[index - 1]?.text), progress);
      const result = sanitizeOutOfRangeMentions(text);
      stripped += result.stripped;
      const before = prompt.value;
      if (index === 0) {
        if (plan.is30s) {
          scriptId = crypto.randomUUID();
          scriptDuration = plan.totalSec;
          scriptParts = [{ text: result.text }];
          loadPart(0, null);
        } else {
          if (activeSegment) {
            activeSegment = null;
            saveScriptDraft();
          }
          prompt.value = result.text;
          promptEdited();
          lastCompiledText = prompt.value;
          setSegmentSeconds(15);
        }
        previousPrompt = { text: before };
        renderComposer();
      } else {
        scriptParts.push({ text: result.text });
        if (truncated) {
          loadPart(index, null);
          previousPrompt = { text: before };
        } else {
          saveScriptDraft();
          renderParts();
        }
      }
      if (reportTruncation(truncated)) {
        if (relay && (pendingRelay || index + 1 < plan.partsCount)) pendingRelay = { ...state, nextIndex: index + 1 };
        return;
      }
    }
    pendingRelay = null;
    return stripped;
  }

  function compilePrompt() {
    if (compilation) {
      stopCompilation();
      showNotice("已停止生成分镜。");
      return;
    }
    if (compileButton.disabled) return;
    const preset = selectedPreset();
    const plan = resolvePlanDuration(preset);
    const canUseSetting = optFidelity.value === "improvise" && (composerCharacter().name || storyContext?.worldInfo || dialogueHistory.length);
    if (!lockedExcerpt && !selectedDialogueIndexes.size && !storyContext?.text && !cleanRpText(manualPrompt()).replace(anyMentionRe, "").trim() &&
        !references.length && !refVideos.length && !refAudios.length && !canUseSetting && !beatSheet.value.trim()) {
      showNotice("请先选取对话、输入画面描述、划选剧情片段或添加参考图。", true);
      prompt.focus();
      return;
    }
    const system = buildDirectorSystemPrompt(plan);
    const { input, presetsUnavailable } = buildCompilationInput(preset, plan);
    const relay = plan.partsCount >= 2;
    pendingRelay = null;
    void runCompilation(async (model, visionNote) => {
      const stripped = await compileScriptParts(model, { plan, input, system, nextIndex: 0, presetsUnavailable, vision: true });
      if (stripped === undefined) return;
      const label = relay ? "已生成 " + plan.partsCount + " 部分剧本" : "分镜已生成";
      showNotice((stripped > 0
        ? label + "（已自动清理 " + stripped + " 个未添加的参考标签，请核对后生成）。"
        : label + "，确认无误即可点「生成视频」。") + visionNote);
    }, { relay, presetsUnavailable, vision: true });
  }

  function regeneratePart(index) {
    const preset = selectedPreset();
    const partsCount = Math.max(scriptParts.length, Math.round((scriptDuration || 0) / 30));
    const plan = { totalSec: scriptDuration || partsCount * 30, partsCount, is30s: true };
    const system = buildDirectorSystemPrompt(plan);
    const { input, presetsUnavailable } = buildCompilationInput(preset, plan);
    const part = partInput(input, plan, index, scriptParts[index - 1]?.text) +
      "\n\n<当前分部剧本（重生成参考）>\n" + scriptParts[index].text;
    void runCompilation(async (model) => {
      const { text, truncated } = await model(system, part, "正在重生成 Part " + (index + 1));
      const result = sanitizeOutOfRangeMentions(text);
      scriptParts[index] = { text: result.text };
      if (truncated) {
        const before = prompt.value;
        loadPart(index, null);
        previousPrompt = { text: before };
      } else if (activeSegment?.partIndex === index) {
        loadPart(index, splitSubParts(result.text).length === 2 ? activeSegment.subPartIndex : null);
      } else saveScriptDraft();
      if (!reportTruncation(truncated)) showNotice("Part " + (index + 1) + " 已重生成。");
    }, { presetsUnavailable, vision: true });
  }

  function applyRefinement(text) {
    prompt.value = text;
    lastCompiledText = prompt.value;
    resetDraftKey();
    syncActiveSegment();
  }

  function syncActiveSegment() {
    if (!activeSegment || !scriptParts[activeSegment.partIndex]) return false;
    const { partIndex, subPartIndex } = activeSegment;
    if (subPartIndex === null) {
      scriptParts[partIndex] = { text: prompt.value };
    } else {
      const subs = splitSubParts(scriptParts[partIndex].text, true);
      subs[subPartIndex] = prompt.value;
      scriptParts[partIndex] = { text: subs.join("\n---------\n") };
    }
    activeSegment.text = prompt.value.trim();
    saveScriptDraft();
    return true;
  }

  function refinePrompt(instruction, continuing = false) {
    const text = prompt.value.trim();
    if (!instruction || !(continuing ? lastTruncated : isDirectorPrompt(text))) return;
    const is30s = isWholePart(text);
    const protocol = storyboardProtocol(text) || lastTruncated || optProtocol.value;
    const system = buildDirectorSystemPrompt({ is30s, protocol }, protocol === "cn"
      ? (continuing ? "接续被截断的中文分镜并输出补全后的完整原稿。" : "按要求微调中文分镜并输出修改后的完整原稿。") +
        "保留已有镜头和未涉及的细节，沿用中文时间轴、环境声场和背景配乐，不添加英文标题。"
      : continuing
      ? "Seamlessly continue the truncated director protocol from its cutoff. Preserve the existing draft, continuity and timecodes, and output the complete finished protocol, including the existing sections."
      : protocol === "base"
        ? "Apply the requested local edit in place, including dialogue rewording when requested in keep mode. Output the complete revised three-section protocol. Preserve the three headers (integrated_multimodal_description, overall_soundscape, non_diegetic_music), any --------- 30s split, and unaffected timecodes and details."
        : "Apply the requested local edit in place, including dialogue rewording when requested in keep mode. Output the complete revised protocol. Preserve the Part and SUB-PART labels, six-section structure and unaffected timecodes and details.");
    const resume = continuing && pendingRelay && activeSegment?.partIndex === pendingRelay.nextIndex - 1 ? pendingRelay : null;
    void runCompilation(async (model, visionNote) => {
      const output = await model(system, instruction + "\n\n" + text, continuing ? "正在补全分镜" : "正在微调分镜", false);
      const result = sanitizeOutOfRangeMentions(output.text);
      const received = storyboardProtocol(result.text);
      if (received !== protocol && (received || !output.truncated)) throw new Error("返回的分镜格式与原稿不一致，已保留原稿，请重试。");
      previousPrompt = { text, refined: true };
      applyRefinement(result.text);
      if (reportTruncation(output.truncated, protocol)) return;
      if (resume) {
        const stripped = await compileScriptParts(model, resume);
        if (stripped !== undefined) showNotice("已补全并生成全部 " + resume.plan.partsCount + " 部分剧本。" + visionNote);
      } else showNotice(continuing ? "分镜已补全。" : "分镜已微调。");
    }, { presetsUnavailable: resume?.presetsUnavailable, vision: resume?.vision });
  }

  compileButton.addEventListener("click", compilePrompt);
  undoCompile.addEventListener("click", () => {
    if (previousPrompt === null || undoCompile.disabled) return;
    lastTruncated = "";
    const { text, refined, recipeState } = previousPrompt;
    if (recipeState) {
      for (const [control, value] of recipeState.settings) control.value = value;
      savePrefs();
      prompt.value = text;
      promptEdited();
      lastCompiledText = recipeState.lastCompiledText;
      lastTruncated = recipeState.lastTruncated;
      if (recipeState.scriptId === scriptId && recipeState.charKey === draftCharKey) {
        activeSegment = recipeState.activeSegment;
        pendingRelay = recipeState.pendingRelay;
        if (activeSegment) saveScriptDraft();
      }
    } else if (refined) {
      applyRefinement(text);
      previousPrompt = null;
    } else {
      if (activeSegment && text.trim() !== activeSegment.text) {
        activeSegment = null;
        saveScriptDraft();
      }
      prompt.value = text;
      promptEdited();
    }
    renderComposer();
    prompt.focus();
  });
  refineContinue.addEventListener("click", () => refinePrompt("从以下草稿的截断处无缝接续，并输出完整的导演协议。", true));
  $("#refine-autofix").addEventListener("click", () => {
    const text = prompt.value.trim();
    const { issues } = directorLint(text, isWholePart(text));
    if (issues.length) refinePrompt("仅修复这些体检项：\n" + issues.map((issue) => issue.message).join("\n"));
  });
  $("#refine-trim").addEventListener("click", () => refinePrompt("压缩重复描述至建议字数，保留关键视觉锚点、动作、对白与声景。"));
  $("#refine-dialogue").addEventListener("click", () => refinePrompt("仅润色已有中文台词，使口语自然并符合镜头时长，保留原意与说话人。"));
  $("#refine-liveness").addEventListener("click", () => refinePrompt("为可见角色补全微呼吸、眨眼、重心转移与发丝衣料惯性。每句台词结束后写出嘴唇闭合放松，非说话或旁白时刻注明嘴唇保持闭合，保留原剧情与结构。"));
  $("#refine-camera").addEventListener("click", () => refinePrompt("强化 H3 运镜表达：用 H3 官方运镜原语（Push In、Pull Out、Pan、Truck、Arc Shot、Tracking Shot 等加幅度与速度）优化每镜单一明确的机位运动与景别递进，保留原剧情、台词与结构。"));
  $("#refine-audio").addEventListener("click", () => refinePrompt(storyboardProtocol(prompt.value) === "cn"
    ? "仅修改环境声场和背景配乐。写清环境底噪、近场拟音与混响，保留镜头正文和对白。写明配乐的乐器与节奏，无配乐时填无。"
    : "升级声景与配乐：将 overall_soundscape 精炼为 1–4 句具象环境底噪、近场衣料/接触拟音与非语言呼吸混响（严禁放入 <d> 对白），并将 non_diegetic_music 优化为具体器乐节奏或在亲密/纯对白场景设为 N/A，保留镜头正文与结构。"));
  $("#refine-apply").addEventListener("click", () => refinePrompt(refineInput.value.trim()));
  refineInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      $("#refine-apply").click();
    }
  });

  bibleText.addEventListener("change", saveBible);
  $("#bible-clear").addEventListener("click", () => { bibleText.value = ""; saveBible(); });
  profileVariant.addEventListener("change", () => {
    if (gallerySlotTarget) closeGallery();
    visualProfile.defaultVariantId = profileVariant.value;
    saveVisualProfile();
  });
  $("#profile-add-variant").addEventListener("click", () => {
    const name = profileVariantName.value.trim();
    if (!name) { profileVariantName.focus(); return; }
    if (gallerySlotTarget) closeGallery();
    const variant = newProfileVariant(crypto.randomUUID(), name);
    visualProfile.variants.push(variant);
    visualProfile.defaultVariantId = variant.id;
    profileVariantName.value = "";
    saveVisualProfile();
  });
  $("#profile-del-variant").addEventListener("click", () => {
    if (visualProfile.variants.length <= 1) return;
    if (gallerySlotTarget) closeGallery();
    visualProfile.variants = visualProfile.variants.filter(({ id }) => id !== profileVariant.value);
    visualProfile.defaultVariantId = visualProfile.variants[0].id;
    saveVisualProfile();
  });
  profileSlots.addEventListener("click", ({ target }) => {
    const { slotPick, slotClear } = target.dataset;
    const slots = activeProfileVariant().slots;
    if (slotClear) {
      if (gallerySlotTarget) closeGallery();
      slots[slotClear] = null;
      saveVisualProfile();
    } else if (slotPick && status?.r2Enabled !== false && !galleryUnsupported) {
      gallerySlotTarget = slotPick;
      openGallery();
      galleryPicker.scrollIntoView?.({ block: "nearest" });
    } else if (slotPick && !bindSlotReference(slotPick)) {
      showNotice("请先启用 R2 图库或添加公网参考图。", true);
    }
  });
  profileAutoLoad.addEventListener("change", () => {
    visualProfile.autoLoad = profileAutoLoad.checked;
    saveVisualProfile();
  });
  $("#profile-load-refs").addEventListener("click", () => loadProfileReferences());
  $("#bible-extract").addEventListener("click", () => {
    const character = composerCharacter();
    const card = character.appearance || [character.description, character.personality, character.scenario].filter(Boolean).join("\n");
    if (!card) { showNotice("当前角色没有可提炼的角色卡内容。", true); return; }
    void runCompilation(async (model) => {
      const { text } = await model(
        "Distill this character card into a 300–500 character objective English visual profile. Use no bare names or fictional terms. Anchor build, realistic 7.5-head adult proportions where age-appropriate, facial features, hair, eyes, default wardrobe and voice timbre. Return only the profile.",
        card, "正在提炼角色视觉档案");
      bibleText.value = text;
      saveBible();
      showNotice("角色视觉档案已锁定。");
    });
  });
  $("#bible-extract-vision").addEventListener("click", () => {
    if (!references.length) { showNotice("请先添加至少 1 张参考图或载入三视图后再提取视觉档案。", true); return; }
    const mapping = references.slice(0, 4).map((ref, i) => mentionFor(i, "图片") + "（" + (ref.character
      ? ref.character + " · " + (ref.role || "人物外观") : (ref.role || ref.label || "参考图")) + "）").join("、");
    void runCompilation(async (model, visionNote) => {
      const { text } = await model(
        "You are a clinical visual continuity analyst for MiniMax H3 video generation. Inspect the attached reference image(s) and output ONLY a concise 300-600 character objective English Subject Bible describing observable face structure, apparent age, hair color/style, eye color, realistic adult body build, clothing fabrics/colors/accessories, and lighting palette. Unify multiple views of the same person into one <Subject 1> anchor. Use neutral camera-observable prose without bare names, markdown fences, or commentary.",
        "Extract an objective visual Subject Bible from the attached reference images: " + mapping,
        "正在从参考图提取视觉档案", true);
      bibleText.value = text;
      saveBible();
      showNotice("已从参考图锁定视觉档案（后续可关闭看图，直接用纯文本无审查模型写分镜）。" + visionNote);
    }, { forceVision: true, temperatureOverride: 0.2 });
  });

  function applyRecipe(recipe, useReadyPrompt) {
    if (submitting || compilation) return;
    const before = useReadyPrompt && recipe.readyPrompt ? {
      text: prompt.value,
      recipeState: {
        scriptId, charKey: draftCharKey, activeSegment, pendingRelay, lastCompiledText, lastTruncated,
        settings: [optProtocol, optIntimacy, optStyle, optPov, optDialogue].map((control) => [control, control.value])
      }
    } : null;
    if (recipe.protocol) optProtocol.value = recipe.protocol;
    if (recipe.intimacy) optIntimacy.value = recipe.intimacy;
    if (recipe.style) optStyle.value = recipe.style;
    if (recipe.pov) optPov.value = recipe.pov;
    if (recipe.dialogue) optDialogue.value = recipe.dialogue;
    savePrefs();
    if (before) {
      // 范例在独立草稿中预览，避免 promptEdited 把它写回当前分部。
      if (activeSegment) {
        activeSegment = null;
        saveScriptDraft();
      }
      pendingRelay = null;
      prompt.value = recipe.readyPrompt;
      promptEdited();
      previousPrompt = before;
      lastCompiledText = prompt.value;
      renderComposer();
      showNotice("已填入「" + recipe.title + "」官方范例（支持直接体检、修改或撤销）。");
    } else {
      focusNote.value = recipe.focus || "";
      renderComposer();
      showNotice("已套用「" + recipe.title + "」参数与导演思路，点「AI 生成分镜」即可套用。");
    }
  }

  recipeList.replaceChildren(...H3_PROMPT_RECIPES.map((recipe) => {
    const card = element("div", "recipe-card");
    const head = element("div", "recipe-head");
    head.append(element("span", "recipe-title", recipe.title), element("span", "state", recipe.tag));
    const actions = element("div", "row");
    const applyBtn = element("button", "btn sm soft", "套用思路");
    applyBtn.type = "button";
    applyBtn.dataset.recipeIdea = recipe.id;
    applyBtn.addEventListener("click", () => applyRecipe(recipe, false));
    actions.append(applyBtn);
    if (recipe.readyPrompt) {
      const fillBtn = element("button", "btn sm", "填入范例");
      fillBtn.type = "button";
      fillBtn.dataset.recipeFill = recipe.id;
      fillBtn.addEventListener("click", () => applyRecipe(recipe, true));
      actions.append(fillBtn);
    }
    card.append(head, element("p", "hint", recipe.desc), actions);
    return card;
  }));
  beatSheet.addEventListener("change", saveScriptDraft);
  $("#gen-beats").addEventListener("click", () => {
    const preset = selectedPreset();
    const plan = resolvePlanDuration(preset);
    const { input, presetsUnavailable } = buildCompilationInput(preset, plan);
    void runCompilation(async (model) => {
      const { text } = await model("写一份供导演核对的简洁中文分部大纲，共 " + plan.partsCount +
        " 部分，每部分 30 秒。按顺序标明每部分的主要节拍、转场动作与可拍的伏笔及回收。只输出大纲。\n" +
        directorFidelityRule(), input, "正在生成中文分部大纲");
      beatSheet.value = text;
      saveScriptDraft();
      showNotice("中文分部大纲已生成，可编辑后逐部展开。");
    }, { presetsUnavailable });
  });
  $("#parts-clear").addEventListener("click", () => {
    scriptParts = [];
    scriptDuration = 0;
    scriptId = "";
    activeSegment = null;
    pendingRelay = null;
    promptEdited();
    saveScriptDraft();
    renderParts();
    renderLibrary();
  });

  // ---- 上传与提交任务 ----

  async function readBoundedBlob(response, maxBytes, tooLargeMessage, fallbackType = "") {
    if (Number(response.headers.get("Content-Length")) > maxBytes) {
      await response.body?.cancel?.().catch(() => {});
      throw new Error(tooLargeMessage);
    }
    const type = response.headers.get("Content-Type") || fallbackType;
    if (!response.body?.getReader) {
      const blob = await response.blob();
      if (blob.size > maxBytes) throw new Error(tooLargeMessage);
      return blob;
    }
    const reader = response.body.getReader();
    const parts = [];
    let size = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        if (size > maxBytes) throw new Error(tooLargeMessage);
        parts.push(part.value);
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    return new Blob(parts, type ? { type } : undefined);
  }

  async function uploadAsset(item, kind = "image") {
    if (item.uploaded) return item.uploaded;
    let result;
    const url = kind === "image" && item.url ? new URL(item.url, location.href) : null;
    if (kind === "image" && !item.file && url?.protocol === "https:" && url.origin !== location.origin) {
      result = await post("/uploads", { imageUrl: url.href, kind: "image" });
    } else {
      let file = item.file;
      if (!file && url) {
        const image = await fetch(url.href, { redirect: "follow" });
        if (!image.ok || !image.body || !/^image\//i.test(image.headers.get("Content-Type") || "")) {
          await image.body?.cancel();
          throw new Error("无法读取参考图，请确认图片已加载完成。");
        }
        file = await readBoundedBlob(image, MAX_BYTES.image, "单张参考图最大为 20 MB。");
      }
      const limit = MAX_BYTES[kind];
      if (!file) throw new Error("请重新选择参考素材（切换账号或旧记录缺少源文件）。");
      if (file.size > limit) throw new Error("参考素材超出大小限制（最大 " + Math.round(limit / 1048576) + " MB）。");
      const form = new FormData();
      form.set("kind", kind);
      form.set("file", file, file.name || item.name || ("reference." + (kind === "image" ? "png" : kind === "video" ? "mp4" : "mp3")));
      result = await request("/uploads", { method: "POST", body: form });
    }
    if (!result.ref) throw new Error("H3 未返回参考素材。");
    item.uploaded = result.ref;
    return item.uploaded;
  }

  jobForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const mismatch = segmentDurationMismatch();
    if (mismatch) { renderGenerateButton(mismatch); return; }
    if (submitting || submit.disabled) return;
    if (hasExcessAssets()) {
      showNotice("当前预设支持的参考素材数量较少，请移除多余的参考图或音视频。", true);
      return;
    }
    const text = prompt.value.trim();
    if (!hasSceneDescription(text)) {
      showNotice("请至少输入 2 个字的画面描述，或先点「AI 生成分镜」生成。", true);
      prompt.focus();
      return;
    }
    const rawSteps = optSteps.value.trim();
    const stepsValue = rawSteps ? Number(rawSteps) : null;
    if (rawSteps && (!Number.isSafeInteger(stepsValue) || stepsValue < 1 || stepsValue > 100)) {
      showNotice("采样步数需为 1–100 的整数。", true);
      if (!advancedBox.open) advancedBox.open = true;
      optSteps.focus();
      return;
    }
    const charName = storyContext?.character?.name || currentCharacterName();
    const series = activeSegment?.text === text ? {
      charKey: draftCharKey, scriptId, partIndex: activeSegment.partIndex, subPartIndex: activeSegment.subPartIndex,
      hasSubParts: splitSubParts(scriptParts[activeSegment.partIndex].text).length === 2,
      totalParts: Math.max(scriptParts.length, Math.round((scriptDuration || 0) / 30))
    } : undefined;
    const accountScope = currentAccountScope();
    const opts = {
      seconds: !secondsField.hidden && Number(optSeconds.value) > 0 ? Number(optSeconds.value) : null,
      interpolate: optInterpolate.value ? optInterpolate.value === "true" : null,
      width: optResolution.value ? Number(optResolution.value.split("x")[0]) : null,
      height: optResolution.value ? Number(optResolution.value.split("x")[1]) : null,
      steps: stepsValue
    };
    const fingerprint = buildComposerFingerprint(accountScope, presetInput.value, text, opts);
    submitting = true;
    renderComposer();
    let pendingEntry = null;
    try {
      const matched = (draftKey && pendingSubmissions.get(draftKey)?.kind === "create" &&
        (pendingSubmissions.get(draftKey).accountScope || "") === accountScope &&
        pendingSubmissions.get(draftKey).fingerprint === fingerprint)
        ? pendingSubmissions.get(draftKey)
        : findPendingSubmission({ kind: "create", fingerprint, accountScope });
      let payload;
      let assetMeta;
      let key;
      if (matched) {
        key = matched.key;
        if (otherVideo()) { await retryPendingSubmission(matched); return; }
        draftKey = key;
        payload = matched.payload;
        assetMeta = matched.assetMeta || {};
        pendingEntry = matched;
        showNotice("检测到同参数未确认提交，沿用原幂等键防止重复扣费…");
      } else {
        if (!draftKey) draftKey = crypto.randomUUID();
        key = draftKey;
        const images = [];
        for (let i = 0; i < references.length; i++) {
          showNotice("正在上传参考图 " + (i + 1) + " / " + references.length + "…");
          images.push(await uploadAsset(references[i], "image"));
        }
        const refVideoRefs = [];
        for (let i = 0; i < refVideos.length; i++) {
          showNotice("正在上传参考视频 " + (i + 1) + " / " + refVideos.length + "…");
          refVideoRefs.push(await uploadAsset(refVideos[i], "video"));
        }
        const refAudioRefs = [];
        for (let i = 0; i < refAudios.length; i++) {
          showNotice("正在上传参考音频 " + (i + 1) + " / " + refAudios.length + "…");
          refAudioRefs.push(await uploadAsset(refAudios[i], "audio"));
        }
        payload = { preset: presetInput.value, prompt: text, images };
        if (opts.seconds !== null) payload.seconds = opts.seconds;
        if (opts.interpolate !== null) payload.interpolate = opts.interpolate;
        if (opts.width !== null && opts.height !== null) [payload.width, payload.height] = [opts.width, opts.height];
        if (opts.steps !== null) payload.sampler_steps = opts.steps;
        if (refVideoRefs.length) payload.ref_videos = refVideoRefs;
        if (refAudioRefs.length) payload.ref_audios = refAudioRefs;
        assetMeta = {
          ...(references.length ? {
            imageRoles: references.map(({ role }) => role || "构图插图"),
            imageMeta: references.map((ref) => ({
              role: ref.role || "构图插图",
              label: ref.label || ref.role || "构图插图",
              ...(ref.character ? { character: ref.character } : {}),
              ...(ref.key ? { key: ref.key } : {}),
              ...(persistableRefUrl(ref.url) ? { url: persistableRefUrl(ref.url) } : {}),
              ...(ref.fromFrame ? { fromFrame: true } : {})
            }))
          } : {}),
          ...(refVideos.length ? { refVideoNames: refVideos.map(({ name }) => name || "参考视频") } : {}),
          ...(refAudios.length ? { refAudioNames: refAudios.map(({ name }) => name || "参考音频") } : {})
        };
        const nowIso = new Date().toISOString();
        pendingEntry = {
          key,
          kind: "create",
          state: "submitting",
          provider: currentProvider(),
          accountScope,
          baseUrl: status?.baseUrl || "",
          fingerprint,
          preset: payload.preset,
          prompt: text,
          characterName: charName,
          payload,
          assetMeta,
          ...(series ? { series } : {}),
          lastError: "",
          createdAt: nowIso,
          updatedAt: nowIso
        };
        pendingSubmissions.set(key, pendingEntry);
      }
      pendingEntry.state = "submitting";
      pendingEntry.updatedAt = new Date().toISOString();
      writePendingSubmissions();
      renderPendingSubmissions();
      showNotice(matched ? "正在使用原幂等键恢复/提交 H3 视频任务…" : "正在提交 H3 视频任务…");
      const data = await post("/jobs", {
        ...payload,
        ...assetMeta,
        idempotencyKey: key,
        ...(charName ? { characterName: charName } : {})
      });
      const updated = updateJob(data, { ...payload, ...assetMeta }, charName, series || pendingEntry.series);
      pendingSubmissions.delete(key);
      writePendingSubmissions();
      if (updated && updated.status === "done" && status?.r2Enabled && !updated.persisted) {
        void request("/jobs/" + updated.id, updated.accountScope ? { headers: { "X-H3-Account-Scope": updated.accountScope } } : {}).then((result) => {
          if (!localJobs.has(updated.id) || jobActions.has(updated.id)) return;
          updateJob(result, null, charName);
          renderLibrary();
        }).catch(() => {});
      }
      resetDraftKey();
      renderLibrary();
      if (dialog.open) selectTab("library");
      showNotice(data.replayed ? "已通过原幂等键恢复此前提交的任务（未重复扣费）。" : "任务已提交，正在后台生成。");
      schedulePoll(2500);
    } catch (error) {
      if (pendingEntry) {
        if (isDefinitiveNonChargeError(error)) {
          pendingSubmissions.delete(pendingEntry.key);
          if (draftKey === pendingEntry.key) resetDraftKey();
        } else {
          pendingEntry.state = "ambiguous";
          pendingEntry.lastError = error.message;
          pendingEntry.updatedAt = new Date().toISOString();
        }
        writePendingSubmissions();
        renderLibrary();
      }
      showNotice(pendingEntry && !isDefinitiveNonChargeError(error)
        ? error.message + "（已持久化幂等键防重复扣费，刷新或重试将自动沿用原单号。）"
        : error.message, true);
    } finally {
      submitting = false;
      renderComposer();
    }
  });

  function persistableRefUrl(rawUrl) {
    if (typeof rawUrl !== "string" || !rawUrl) return "";
    try {
      const parsed = new URL(rawUrl, location.href);
      if (parsed.origin === location.origin && parsed.pathname.startsWith("/image/api/")) {
        return parsed.pathname + parsed.search;
      }
      return parsed.protocol === "https:" ? parsed.href : "";
    } catch { return ""; }
  }

  function isCharacterRef(ref) {
    return Boolean(ref?.character || ref?.role === "人物外观" || Object.values(PROFILE_SLOTS).includes(ref?.role));
  }

  function restoreInputReferences(input, { skipContinuationFrame = false } = {}) {
    if (!Array.isArray(input?.images)) return [];
    return input.images.flatMap((uploaded, i) => {
      const meta = input.imageMeta?.[i];
      if (skipContinuationFrame && i === 0 && meta?.fromFrame) return [];
      const role = meta?.role || input.imageRoles?.[i] || "构图插图";
      const character = meta?.character || "";
      const label = meta?.label || (character ? character + "·" + role : role);
      const key = meta?.key || "";
      const rawUrl = meta?.url || (key ? galleryReference(key).url : "");
      let url = "";
      if (rawUrl) {
        try {
          const parsed = new URL(rawUrl, location.href);
          if (parsed.protocol === "https:" || parsed.origin === location.origin) url = parsed.href;
        } catch {}
      }
      return [{
        uploaded,
        role,
        label,
        origIndex: i,
        ...(character ? { character } : {}),
        ...(key ? { key } : {}),
        ...(url ? { url } : {}),
        ...(meta?.fromFrame ? { fromFrame: true } : {})
      }];
    });
  }

  function populateComposer(text, refs, preset, source, {
    context = null, anchorIndex = null, selectAnchor = false, avatar = null, userAvatar = null, excerpt = "",
    keepReferences = false, autoLoadProfile = true, fallbackAvatar = false
  } = {}) {
    openDrawer("compose", source, false);
    if (submitting) {
      showNotice("请等待当前任务提交完成。");
      return;
    }
    composerSession++;
    stopCompilation();
    closeGallery();
    removeReferences();
    clearExtraMedia();
    if (preset && presetChoices.some((item) => item.name === preset)) presetInput.value = preset;
    preferredPreset = preset || presetInput.value;
    activeSegment = null;
    pendingRelay = null;
    storyContext = context;
    lockedExcerpt = excerpt || "";
    anchorMsgIndex = anchorIndex;
    selectedDialogueIndexes.clear();
    setDialoguePickerOpen(false);
    loadDialogueHistory(anchorMsgIndex);
    if (selectAnchor) {
      const turn = dialogueHistory.find(({ index }) => index === anchorMsgIndex);
      if (turn) {
        selectedDialogueIndexes.add(turn.index);
        storyContext.text = text = turn.content;
        storyContext.speaker = turn.speaker;
        storyContext.statusAnchors = turn.statusAnchors;
      }
    }
    prompt.value = text || "";
    promptEdited();
    optionalAvatar = avatar;
    optionalUserAvatar = userAvatar;
    focusNote.value = "";
    const limit = referenceLimit();
    references = keepReferences ? refs : refs.slice(0, limit);
    restoreCharacterDraft(!text, false, { autoLoad: autoLoadProfile, allowExisting: true });
    if (fallbackAvatar && !references.length && avatar && limit > 0 &&
        !(autoLoadProfile && visualProfile?.autoLoad && hasBoundProfileSlots())) {
      references.push({ ...avatar });
      renderComposer();
    }
    if (!keepReferences && refs.length > limit) showNotice("已添加至当前预设的图片上限。");
    return true;
  }

  function recompose(job, source) {
    const { input } = job;
    const refs = restoreInputReferences(input).map(({ origIndex: _i, ...ref }) => ref);
    const context = job.characterName ? { character: { name: job.characterName } } : null;
    if (!populateComposer(input?.prompt ?? job.prompt, refs, input?.preset || job.preset, source, {
      context, keepReferences: true, autoLoadProfile: false
    })) return;
    refVideos = (input?.ref_videos || []).map((uploaded, i) => ({ uploaded, name: input.refVideoNames?.[i] || "参考视频" }));
    refAudios = (input?.ref_audios || []).map((uploaded, i) => ({ uploaded, name: input.refAudioNames?.[i] || "参考音频" }));
    setSegmentSeconds(selectedPreset()?.defaultSeconds);
    const restoredSeconds = setSegmentSeconds(input?.seconds ?? job.seconds);
    const dimensions = (value) => value?.width && value?.height ? value.width + "x" + value.height : "";
    const targetSize = input ? dimensions(input) : dimensions(job);
    optResolution.value = targetSize && [...optResolution.options].some((option) => option.value === targetSize) ? targetSize : "";
    const interp = input ? input.interpolate : job.interpolate;
    optInterpolate.value = typeof interp === "boolean" ? String(interp) : "";
    const steps = input ? input.sampler_steps : (job.samplerSteps ?? job.sampler_steps);
    optSteps.value = Number.isInteger(steps) ? steps : "";
    if (restoredSeconds || optResolution.value || optInterpolate.value || optSteps.value || refVideos.length || refAudios.length) advancedBox.open = true;
    renderComposer();
    if (!input) showNotice("已恢复提示词与已知规格（旧归档不含原始参考素材或步数，可按需补充）。");
  }

  function waitForVideo(video, event, timeoutMs = 15_000) {
    if (video.error) return Promise.reject(new Error("无法读取视频画面。"));
    return new Promise((resolve, reject) => {
      const controller = new AbortController();
      const timer = setTimeout(() => {
        controller.abort();
        reject(new Error("读取视频画面超时，请稍后重试。"));
      }, timeoutMs);
      video.addEventListener(event, () => { clearTimeout(timer); controller.abort(); resolve(); }, { signal: controller.signal });
      video.addEventListener("error", () => {
        clearTimeout(timer);
        controller.abort();
        reject(new Error("无法读取视频画面。"));
      }, { signal: controller.signal });
    });
  }

  async function captureVideoFrame(card, job, button, nextSeg) {
    const video = card.querySelector("video");
    button.disabled = true;
    try {
      if (!video.paused) video.pause();
      video.preload = "auto";
      if (!video.hasAttribute("src")) video.src = video.dataset.src;
      if (video.readyState < 2) await waitForVideo(video, "loadeddata");
      const tailTime = Math.max(0, video.duration - 0.15);
      if ((nextSeg || (video.currentTime <= 0.05 && video.duration > 0.25)) && Number.isFinite(tailTime) && tailTime !== video.currentTime) {
        const seeked = waitForVideo(video, "seeked");
        video.currentTime = tailTime;
        await seeked;
      }
      if (!video.videoWidth || !video.videoHeight) throw new Error("无法截取视频画面。");
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext("2d").drawImage(video, 0, 0);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
      if (!blob) throw new Error("无法截取视频画面。");
      const name = "frame-" + job.id + ".jpg";
      const file = typeof File === "function" ? new File([blob], name, { type: blob.type }) : Object.assign(blob, { name });
      if (isSiteLocked()) return;
      if (submitting) { showNotice("请等待当前任务提交完成。"); return; }
      const objectUrl = URL.createObjectURL(file);
      const context = nextSeg ? { character: { name: job.characterName, id: job.series.charKey } } : {
        character: job.characterName ? { name: job.characterName } : null,
        prevScene: { characterName: job.characterName || "", summary: summarizeJobContinuity(job) }
      };
      const frameRef = { file, url: objectUrl, objectUrl, name, role: "构图插图", label: "构图插图", fromFrame: true };
      const hadLeadingFrame = Boolean(job.input?.imageMeta?.[0]?.fromFrame);
      const rawCarried = restoreInputReferences(job.input, { skipContinuationFrame: true });
      const targetPreset = presetChoices.find((item) => item.name === job.preset) || selectedPreset();
      const maxImgs = targetPreset?.maxImages ?? 7;
      const maxCarried = Math.max(0, maxImgs - 1);
      const carried = rawCarried.length <= maxCarried ? rawCarried
        : [...rawCarried.filter(isCharacterRef), ...rawCarried.filter((ref) => !isCharacterRef(ref))].slice(0, maxCarried);
      const refs = [frameRef, ...carried.map(({ origIndex: _i, ...ref }) => ref)];
      let text = nextSeg?.text || "@图片1 承接上一幕画面，";
      if (nextSeg) {
        if (carried.length) {
          const needsCompileShift = !hadLeadingFrame ||
            (/@图片1(?!\d)/.test(text) && !/@图片[2-9]\d*/.test(text));
          const mentionMap = new Map(carried.map((item, idx) => [
            needsCompileShift && hadLeadingFrame ? idx + 1 : item.origIndex + 1,
            idx + 2
          ]));
          if ([...mentionMap].some(([from, to]) => from !== to)) {
            text = text.replace(/<d>[\s\S]*?<\/d>|@图片([0-9]+)/gi, (full, num) => {
              if (!num) return full;
              const mapped = mentionMap.get(Number(num));
              return mapped ? "@图片" + mapped : full;
            });
          }
        }
        if (!/@图片1(?!\d)/.test(text)) {
          if (/^<Subject 1>[ \t]*\(([^)]+)\)[ \t]*:?[ \t]*/m.test(text)) {
            text = text.replace(/^<Subject 1>[ \t]*\(([^)]+)\)[ \t]*:?[ \t]*/m, "<Subject 1> (@图片1, $1): ");
          } else if (/^<Subject 1>/m.test(text)) {
            text = text.replace(/^<Subject 1>[ \t]*:?[ \t]*/m, "<Subject 1> (@图片1): ");
          } else {
            text = "Use @图片1 as the opening continuity frame.\n" + text;
          }
        }
      }
      const hasCarriedChar = carried.some(isCharacterRef);
      populateComposer(text, refs, job.preset, button, { context, keepReferences: true, autoLoadProfile: !hasCarriedChar });
      refVideos = (job.input?.ref_videos || []).map((uploaded, i) => ({ uploaded, name: job.input.refVideoNames?.[i] || "参考视频" }));
      refAudios = (job.input?.ref_audios || []).map((uploaded, i) => ({ uploaded, name: job.input.refAudioNames?.[i] || "参考音频" }));
      if (refVideos.length || refAudios.length) advancedBox.open = true;
      if (nextSeg) {
        loadPart(nextSeg.partIndex, nextSeg.subPartIndex, text);
      } else {
        renderComposer();
      }
      showNotice(nextSeg ? "已用尾帧作为 @图片1 载入 " + nextSeg.label + "。" :
        "已截取视频画面作为 @图片1，可继续编写下一幕剧情。");
    } catch (error) {
      showNotice(error.message, true);
    } finally {
      button.disabled = false;
    }
  }

  function removeJob(id) {
    if (libraryRequest) libraryDeletes.add(id);
    localJobs.delete(id);
    libraryJobs.delete(id);
    saveChecks.delete(id);
    batchIds.delete(id);
    let pendingChanged = false;
    for (const [key, entry] of pendingSubmissions) {
      if (entry.kind === "upscale" && entry.sourceJobId === id) {
        pendingSubmissions.delete(key);
        pendingChanged = true;
      }
    }
    if (pendingChanged) writePendingSubmissions();
  }

  function renderBatchBar() {
    $("#lib-batch-bar").hidden = !batchMode;
    $("#lib-batch-toggle").disabled = batchMode;
    $("#lib-batch-count").textContent = "已选 " + batchIds.size + " 条";
    $("#lib-batch-all").disabled = batchDeleting || !$("#jobs input[type=checkbox]:enabled");
    $("#lib-batch-delete").disabled = batchDeleting || !batchIds.size;
    $("#lib-batch-cancel").disabled = batchDeleting;
  }

  $("#lib-batch-toggle").addEventListener("click", () => { batchMode = true; renderLibrary(); });
  $("#lib-batch-cancel").addEventListener("click", () => {
    batchMode = false;
    batchIds.clear();
    renderLibrary();
  });
  $("#lib-batch-all").addEventListener("click", () => {
    for (const checkbox of ui.querySelectorAll("#jobs input[type=checkbox]:enabled")) {
      checkbox.checked = true;
      batchIds.add(checkbox.closest(".job").dataset.jobId);
    }
    renderBatchBar();
  });
  $("#lib-batch-delete").addEventListener("click", async () => {
    if (batchDeleting) return;
    const ids = [...batchIds].filter((id) => !jobActions.has(id));
    if (!ids.length || !confirm("删除选中的 " + ids.length + " 条任务及成片？")) return;
    batchDeleting = true;
    for (const id of ids) jobActions.add(id);
    renderLibrary();
    showNotice("正在删除选中的任务…");
    let deletedCount = 0;
    const failed = [];
    const warnings = [];
    const serverIds = [];
    for (const id of ids) {
      const local = localJobs.get(id);
      const shared = libraryJobs.get(id);
      if (local && !shared && !local.persisted && isJobAccountMismatch(local)) {
        removeJob(id);
        deletedCount++;
        warnings.push("任务 " + id + " 属于其他 H3 配置，仅从本地记录移除");
      } else {
        serverIds.push(id);
      }
    }
    for (let i = 0; i < serverIds.length; i += 12) {
      const chunk = serverIds.slice(i, i + 12);
      const accountScopes = {};
      for (const id of chunk) {
        const scope = localJobs.get(id)?.accountScope || libraryJobs.get(id)?.accountScope || "";
        if (scope) accountScopes[id] = scope;
      }
      try {
        const data = await post("/jobs/batch-delete", {
          ids: chunk,
          ...(Object.keys(accountScopes).length ? { accountScopes } : {})
        });
        for (const id of data.deleted) removeJob(id);
        deletedCount += data.deleted.length;
        for (const item of data.failed || []) {
          if (item.partial && item.r2Deleted && !item.upstreamDeleted) {
            libraryJobs.delete(item.id);
            const existing = localJobs.get(item.id);
            if (existing) {
              localJobs.set(item.id, { ...existing, persisted: false, archiveState: "failed", archiveError: "R2 归档已删除，上游删除失败" });
            }
          }
          failed.push(item);
        }
        for (const warn of data.warnings || []) warnings.push(warn.warning);
      } catch (error) {
        failed.push(...chunk.map((id) => ({ id, error: error.message })));
      }
    }
    for (const id of ids) jobActions.delete(id);
    writeHistory();
    batchIds.clear();
    batchDeleting = false;
    batchMode = false;
    renderLibrary();
    schedulePoll();
    await refreshLibrary(true);
    const tail = failed.length
      ? " " + failed.length + " 条删除失败：" + failed[0].error
      : warnings.length ? " " + warnings[0] : "";
    showNotice("已删除 " + deletedCount + " 条。" + tail, Boolean(failed.length));
  });

  async function runJobAction(job, action) {
    if (jobActions.has(job.id)) return;
    if ((action === "cancel" || action === "persist") && isJobAccountMismatch(job)) {
      showNotice("该任务属于其他 H3 接口或卡密，请切回原配置后再" + (action === "cancel" ? "取消。" : "归档。"), true);
      return;
    }
    if (action === "delete") {
      const localOnlyMismatch = !job.persisted && isJobAccountMismatch(job);
      const promptMsg = localOnlyMismatch
        ? "该任务属于其他 H3 接口/卡密，仅从本地记录移除（不会删除原账号的上游任务），确认移除？"
        : (thirdPartyJob(job) ? "仅删除本站记录与成片，平台任务仍会继续。确认删除？" : "删除这条任务及已保存的成片？");
      if (!confirm(promptMsg)) return;
      if (localOnlyMismatch) {
        removeJob(job.id);
        writeHistory();
        renderLibrary();
        schedulePoll();
        showNotice("已从本地移除该条记录（原账号的上游任务未改动）。");
        return;
      }
    }
    jobActions.add(job.id);
    showNotice("");
    renderLibrary();
    try {
      if (action === "delete") {
        const headers = job.accountScope ? { "X-H3-Account-Scope": job.accountScope } : undefined;
        try {
          const res = await request("/jobs/" + job.id, { method: "DELETE", headers });
          removeJob(job.id);
          writeHistory();
          showNotice(res?.warning || "已删除。");
        } catch (error) {
          if (error?.partial && error.r2Deleted && !error.upstreamDeleted) {
            libraryJobs.delete(job.id);
            const current = localJobs.get(job.id) || job;
            localJobs.set(job.id, {
              ...current,
              persisted: false,
              archiveState: "failed",
              archiveError: "R2 归档已删除，但上游任务删除失败"
            });
            writeHistory();
            throw new Error("R2 归档已删除，但上游任务删除失败（" + error.message + "），可重试删除上游。");
          }
          throw error;
        }
      } else if (action === "upscale") {
        const up = findUpscalePreset();
        if (!up) throw new Error("当前没有可用的超分预设。");
        const accountScope = currentAccountScope();
        const fp = "upscale:" + accountScope + ":" + job.id + ":" + up.name;
        let pending = findPendingSubmission({ kind: "upscale", sourceJobId: job.id, preset: up.name, accountScope });
        let videoRef = pending?.payload?.video || null;
        if (!videoRef) {
          showNotice("正在上传成片以进行超分…");
          const response = await fetch(mediaPath(job.id) + "?kind=video");
          if (!response.ok) throw new Error("无法读取成片（HTTP " + response.status + "）");
          const file = await readBoundedBlob(response, MAX_BYTES.video, "超分视频最大为 64 MB。", "video/mp4");
          videoRef = await uploadAsset({ file, name: "video-" + job.id + ".mp4" }, "video");
        }
        const payload = { preset: up.name, video: videoRef, prompt: job.prompt };
        if (!pending) {
          const nowIso = new Date().toISOString();
          pending = {
            key: crypto.randomUUID(),
            kind: "upscale",
            state: "submitting",
            provider: currentProvider(),
            accountScope,
            baseUrl: status?.baseUrl || "",
            fingerprint: fp,
            sourceJobId: job.id,
            preset: up.name,
            prompt: job.prompt || "",
            characterName: job.characterName || "",
            payload,
            assetMeta: {},
            lastError: "",
            createdAt: nowIso,
            updatedAt: nowIso
          };
          pendingSubmissions.set(pending.key, pending);
        } else {
          pending.payload = payload;
          pending.state = "submitting";
          pending.updatedAt = new Date().toISOString();
        }
        writePendingSubmissions();
        renderPendingSubmissions();
        try {
          const created = await post("/jobs", {
            ...payload,
            ...(job.characterName ? { characterName: job.characterName } : {}),
            idempotencyKey: pending.key
          });
          pendingSubmissions.delete(pending.key);
          writePendingSubmissions();
          updateJob(created, { ...payload, characterName: job.characterName }, job.characterName);
          showNotice(created.replayed ? "已通过原幂等键恢复超分任务（未重复扣费）。" : "超分任务已提交，正在后台生成。");
        } catch (error) {
          // 明确的 4xx 业务拒绝时释放缓存（如上传引用失效），网络/5xx/408/409/429 保留原引用与幂等键防重扣。
          if (isDefinitiveNonChargeError(error)) {
            pendingSubmissions.delete(pending.key);
          } else {
            pending.state = "ambiguous";
            pending.lastError = error.message;
            pending.updatedAt = new Date().toISOString();
          }
          writePendingSubmissions();
          throw error;
        }
      } else {
        const body = action === "persist" ? {
          ...(job.characterName ? { characterName: job.characterName } : {}),
          ...(job.input ? { input: job.input } : {}),
          ...(job.accountScope ? { accountScope: job.accountScope } : {})
        } : {
          ...(job.accountScope ? { accountScope: job.accountScope } : {})
        };
        try {
          const data = await post("/jobs/" + job.id + "/" + action, body);
          updateJob(data, null, job.characterName);
          if (action === "persist" && dialog.open && selectedTab === "library") void refreshLibrary(true);
          showNotice(action === "persist" ? "已保存到 R2。" : "已取消该任务。");
        } catch (error) {
          if (action === "persist") {
            const current = localJobs.get(job.id);
            if (current && !current.persisted) {
              localJobs.set(job.id, {
                ...current,
                archiveState: "failed",
                archiveError: error.message,
                ...(error.status === 413 || error.code === "r2_disabled" ? { archivePermanentFail: true } : {}),
                ...(error.status === 404 ? { status: "expired", hasVideo: false, archivePermanentFail: true } : {})
              });
              writeHistory();
            }
          }
          throw error;
        }
      }
    } catch (error) {
      showNotice(error.message, true);
    } finally {
      jobActions.delete(job.id);
      renderLibrary();
      schedulePoll();
    }
  }

  function jobCard(job, hasNextSegment) {
    const card = element("article", "job");
    card.dataset.jobId = job.id;
    const heading = element("div", "job-heading");
    const meta = element("div", "job-meta");
    const name = allPresets.find((item) => item.name === job.preset)?.label || job.preset || "视频任务";
    if (batchMode) {
      const checkbox = element("input");
      checkbox.type = "checkbox";
      checkbox.disabled = batchDeleting || jobActions.has(job.id);
      checkbox.setAttribute("aria-label", "选择任务 " + job.id);
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) batchIds.add(job.id);
        else batchIds.delete(job.id);
        renderBatchBar();
      });
      meta.append(checkbox);
    }
    meta.append(element("h3", "", name));
    if (job.characterName) meta.append(element("span", "char-tag", job.characterName));
    const accountMismatch = isJobAccountMismatch(job);
    const pollFail = active(job) && !accountMismatch ? pollFailures.get(job.id) : null;
    const archiveFailed = Boolean(!job.persisted && job.status === "done" && job.archiveState === "failed");
    const labels = { pending: "排队中", running: "生成中", done: "已完成", failed: "失败", cancelled: "已取消", expired: "已过期" };
    const stateText = job.persisted ? "已存 R2"
      : accountMismatch ? "其他配置"
      : pollFail?.stopped ? "查询中断"
      : archiveFailed ? "归档失败"
      : labels[job.status] || "状态未知";
    const stateClass = (job.status === "failed" || archiveFailed || pollFail?.stopped) ? "state error"
      : (job.persisted || (job.status === "done" && !accountMismatch)) ? "state ok" : "state";
    heading.append(meta, element("span", stateClass, stateText));
    card.append(heading);
    if (job.prompt) {
      const preview = element("p", "job-prompt", job.prompt);
      card.append(preview);
      if (job.prompt.length > 240) {
        const toggle = element("button", "btn sm job-prompt-toggle", "展开全文");
        toggle.type = "button";
        toggle.setAttribute("aria-expanded", "false");
        toggle.addEventListener("click", () => {
          const expanded = preview.classList.toggle("is-expanded");
          toggle.textContent = expanded ? "收起" : "展开全文";
          toggle.setAttribute("aria-expanded", String(expanded));
        });
        card.append(toggle);
      }
    }
    if (accountMismatch) {
      card.append(element("p", "hint", "该任务属于其他 H3 接口/卡密" + (job.baseUrl ? "（" + shortHost(job.baseUrl) + "）" : "") + "，请切回原配置后查询、取消或归档。"));
    }
    if (job.progress && active(job)) card.append(element("p", "hint", job.progress));
    if (pollFail?.stopped) {
      card.append(element("p", "error-text", "进度查询已暂停（" + pollFail.error + "），请点击重试查询或到平台核对。"));
    } else if (pollFail) {
      card.append(element("p", "error-text", "查询进度失败（第 " + pollFail.count + " 次：" + pollFail.error + "），将退避重试。"));
    }
    if (job.error && (job.status === "failed" || (job.status === "done" && !job.hasVideo))) card.append(element("p", "error-text", job.error));
    if (!job.persisted && job.archiveError) card.append(element("p", "error-text", "R2 归档失败：" + job.archiveError));
    if (job.hasVideo && !accountMismatch) {
      const video = document.createElement("video");
      video.controls = true;
      video.playsInline = true;
      video.preload = "metadata";
      video.dataset.src = mediaPath(job.id) + "?kind=video";
      if (job.hasPoster) video.dataset.poster = mediaPath(job.id) + "?kind=poster";
      video.addEventListener("error", async () => {
        const previous = localJobs.get(job.id);
        if (!status?.authenticated || jobActions.has(job.id) || !video.isConnected || isJobAccountMismatch(job)) return;
        try {
          const headers = job.accountScope ? { "X-H3-Account-Scope": job.accountScope } : undefined;
          const result = await request("/jobs/" + job.id, { headers });
          if (localJobs.get(job.id) === previous && !jobActions.has(job.id)) updateJob(result);
        } catch (error) {
          if (error.status === 404 && !isJobAccountMismatch(job) && localJobs.get(job.id) === previous && !jobActions.has(job.id)) {
            libraryJobs.delete(job.id);
            localJobs.set(job.id, { ...job, status: "expired", hasVideo: false, persisted: false });
            writeHistory();
          }
        }
        renderLibrary();
      }, { once: true });
      card.append(video);
    }
    const actions = element("div", "row");
    const actionButton = (label, cls, action, name, disabled = false) => {
      const button = element("button", "btn sm " + cls, label);
      button.type = "button";
      button.disabled = jobActions.has(job.id) || disabled;
      if (name) button.dataset.action = name;
      button.addEventListener("click", () => action(button));
      actions.append(button);
    };
    if (job.hasVideo && !accountMismatch) {
      const link = element("a", "btn sm", "下载");
      link.href = mediaPath(job.id) + "?kind=video&download=1";
      link.download = "";
      actions.append(link);
      if (status?.r2Enabled && !job.persisted) actionButton(archiveFailed ? "重试归档 R2" : "存到 R2", "soft", () => runJobAction(job, "persist"));
    } else if (job.hasVideo && accountMismatch && status?.r2Enabled && !job.persisted) {
      actionButton("存到 R2", "soft", () => runJobAction(job, "persist"), "persist", true);
    }
    if (job.status === "done" && job.hasVideo && !accountMismatch) {
      actionButton("截帧续拍", "", (button) => captureVideoFrame(card, job, button));
      if (hasNextSegment) actionButton("尾帧接拍下一段", "soft", (button) => {
        const nextSeg = nextSeriesSegment(job);
        if (nextSeg) void captureVideoFrame(card, job, button, nextSeg);
        else renderLibrary();
      }, "next-part");
      if (findUpscalePreset()) actionButton("超分", "", () => runJobAction(job, "upscale"));
    }
    if (pollFail) {
      actionButton(pollFail.stopped ? "重试查询" : "立即重试", "soft", () => {
        pollFailures.delete(job.id);
        renderLibrary();
        schedulePoll(0);
      }, "retry-poll");
    }
    if (active(job) && !thirdPartyJob(job)) actionButton("取消", "danger", () => runJobAction(job, "cancel"), "cancel", accountMismatch);
    actionButton("再来一条", "", (button) => recompose(job, button));
    actionButton("删除", "danger", () => runJobAction(job, "delete"));
    card.append(actions);
    return card;
  }

  function renderLibrary() {
    if (!host.isConnected) return;
    renderLibraryFilters();
    const entries = new Map();
    const query = libraryQuery.toLowerCase();
    const matchesQuery = (job) => !query || [job.prompt, job.characterName].some((value) => String(value || "").toLowerCase().includes(query));
    for (const [id, job] of localJobs) {
      if ((!libraryFilterChar || active(job) || job.characterName === libraryFilterChar) && matchesQuery(job)) entries.set(id, job);
    }
    for (const [id, shared] of libraryJobs) {
      if ((!libraryFilterChar || shared.characterName === libraryFilterChar) && matchesQuery(shared)) {
        const local = entries.get(id);
        entries.set(id, {
          ...local,
          ...shared,
          input: local?.input || shared.input,
          samplerSteps: shared.samplerSteps ?? local?.samplerSteps ?? null,
          interpolate: typeof shared.interpolate === "boolean" ? shared.interpolate
            : (typeof local?.interpolate === "boolean" ? local.interpolate : null),
          workflowId: shared.workflowId || local?.workflowId || ""
        });
      }
    }
    const running = Array.from(localJobs.values()).filter(active).length;
    tabBadge.textContent = String(running);
    tabBadge.hidden = !running;
    if (typeof window.RPH_H3_SET_BADGE === "function") window.RPH_H3_SET_BADGE(running);
    else {
      for (const el of document.querySelectorAll(".magic-h3-badge")) {
        el.textContent = running > 0 ? String(running) : "";
        el.hidden = running <= 0;
      }
    }

    renderPendingSubmissions();
    const emptyEl = $("#empty");
    emptyEl.hidden = entries.size > 0 || pendingSubmissions.size > 0;
    if (!entries.size && libraryFilterChar && libraryHasMore) {
      emptyEl.textContent = "最近一批归档中暂无「" + libraryFilterChar + "」的成片，可点下方继续扫描更早记录。";
    } else if (!entries.size && libraryQuery) {
      emptyEl.textContent = libraryHasMore ? "暂无匹配结果，可点下方继续扫描更早记录。" : "未找到匹配的任务或成片。";
    } else {
      emptyEl.textContent = "这里会显示进行中的任务和已保存的成片。";
    }
    loadMoreBtn.textContent = libraryFilterChar ? "继续查找该角色更早成片" : libraryQuery ? "继续搜索更早成片" : "加载更多成片";
    loadMoreBtn.hidden = !libraryHasMore;

    const container = $("#jobs");
    for (const [id, item] of rendered) {
      if (!entries.has(id)) {
        batchIds.delete(id);
        const video = item.node.querySelector("video");
        if (video) videoObserver.unobserve(video);
        item.node.remove();
        rendered.delete(id);
      }
    }
    let position = container.firstChild;
    const sorted = Array.from(entries.values()).sort((a, b) => {
      if (active(a) !== active(b)) return active(a) ? -1 : 1;
      return newestFirst(a, b);
    });
    const drafts = sorted.some((job) => job.series) ? readCharacterMap(STORAGE_KEYS.drafts) : {};
    for (const job of sorted) {
      const label = allPresets.find((item) => item.name === job.preset)?.label;
      const hasNextSegment = job.status === "done" && job.hasVideo && Boolean(nextSeriesSegment(job, drafts));
      const key = JSON.stringify([job, label, jobActions.has(job.id), status?.r2Enabled, currentAccountScope(), currentProvider(),
        pollFailures.get(job.id) || null, Boolean(status?.cardConfigured), findUpscalePreset()?.name, batchMode, batchDeleting, hasNextSegment]);
      let item = rendered.get(job.id);
      if (!item || item.key !== key) {
        const node = jobCard(job, hasNextSegment);
        if (item) {
          if (position === item.node) position = node;
          const playing = item.node.querySelector("video");
          const replacement = node.querySelector("video");
          if (playing) {
            if (replacement && playing.dataset.poster === replacement.dataset.poster) replacement.replaceWith(playing);
            else videoObserver.unobserve(playing);
          }
          item.node.replaceWith(node);
        }
        item = { key, node };
        rendered.set(job.id, item);
      }
      const checkbox = item.node.querySelector("input[type=checkbox]");
      if (checkbox) checkbox.checked = batchIds.has(job.id);
      if (item.node !== position) container.insertBefore(item.node, position);
      position = item.node.nextSibling;
    }
    renderBatchBar();
    if (dialog.open && selectedTab === "library" && status?.authenticated) {
      for (const video of container.querySelectorAll("video:not([src])")) {
        videoObserver.observe(video);
      }
    }
  }

  // ---- RP-Hub 剧情抓取、DOM 原生注入、h3video### 卡片水合与划词拍片 ----

  function normalizeImageUrl(source, role) {
    if (!source) return null;
    try {
      const url = new URL(source, location.href);
      if (url.protocol === "data:" && /^data:image\/svg\+xml\b/i.test(url.href)) return null;
      return url.protocol === "data:" || url.protocol === "blob:" || url.protocol === "https:" || url.origin === location.origin
        ? { url: url.href, role, label: role }
        : null;
    } catch { return null; }
  }

  function imageRef(image, role) {
    return normalizeImageUrl(image?.currentSrc || image?.getAttribute?.("src"), role);
  }

  function messageScope(source) {
    const a = getAnchors();
    const shell = source.closest(a.msgShell);
    if (shell) return shell;
    let scope = null;
    for (let node = source.parentElement; node && node !== document.body; node = node.parentElement) {
      const bars = node.querySelectorAll(a.msgBar).length;
      if (bars > 1) break;
      if (bars === 1) scope = node;
    }
    return scope;
  }

  function domStorySource(scope) {
    const a = getAnchors();
    const bodies = [...scope.querySelectorAll(a.msgBody)];
    return (bodies.length ? bodies : [scope])
      .filter((node) => !node.closest(a.msgThinking))
      .map((node) => {
        const copy = node.cloneNode(true);
        for (const junk of copy.querySelectorAll(a.msgThinking + ", .magic-h3-inline-card, .generated-image-card, [data-rph-h3-btn]")) junk.remove();
        return copy.innerHTML;
      })
      .filter(Boolean).join("\n\n");
  }

  function messageIndex(scope, row, fallback) {
    const index = Number(scope.closest(row)?.dataset.chatIndex ?? NaN);
    return Number.isInteger(index) ? index : fallback;
  }

  const dialogueImageSelector = ".generated-image-card img, .has-user-images img";

  function messageImageRefs(scope, selector, thinking) {
    const refs = new Map();
    for (const image of scope.querySelectorAll(selector)) {
      if (image.closest(thinking)) continue;
      const role = image.closest(".generated-image-card") ? "构图插图" : "场景环境";
      const ref = imageRef(image, role);
      if (ref && (!refs.has(ref.url) || role === "构图插图")) refs.set(ref.url, ref);
    }
    return [...refs.values()];
  }

  function loadDialogueHistory(anchorIndex, beforeIndex = null, refreshLive = false) {
    const api = window.RPHubExternal?.h3Context;
    const history = api?.history?.(anchorIndex, 30, beforeIndex);
    const liveChar = history?.character ?? currentCharacter();
    const nextKey = String(liveChar?.id || liveChar?.uuid || liveChar?.name || "").trim();
    const nextBranchKey = nextKey + "::" + (history?.branchId || "");
    if (refreshLive && dialogueBranchKey && nextBranchKey !== dialogueBranchKey) {
      selectedDialogueIndexes.clear();
      anchorMsgIndex = null;
      lockedExcerpt = "";
      storyContext = null;
      dialogueHistory = [];
    }
    dialogueBranchKey = nextBranchKey;
    storyContext = {
      ...storyContext,
      character: refreshLive ? (liveChar ?? storyContext?.character) : (storyContext?.character ?? liveChar),
      user: refreshLive ? (history?.user ?? api?.user?.() ?? storyContext?.user) : (storyContext?.user ?? history?.user ?? api?.user?.()),
      worldInfo: history?.worldInfo ?? api?.worldInfo?.() ?? ""
    };
    const a = getAnchors();
    const rows = Array.from(document.querySelectorAll(a.msgShell), (shell, index) => ({
      shell, index: messageIndex(shell, a.row, index),
      images: messageImageRefs(shell.closest(a.row) || shell, dialogueImageSelector, a.msgThinking)
    }));
    const hadEarlier = dialogueHasEarlier;
    let turns;
    if (history) {
      const images = new Map(rows.map((row) => [row.index, row.images]));
      turns = history.messages.map((turn) => ({ ...turn, statusAnchors: extractStatusAnchors(turn.content), content: cleanRpText(turn.content), images: images.get(turn.index) || [] }));
      dialogueHasEarlier = history.hasEarlier;
    } else {
      const eligible = beforeIndex === null ? rows : rows.filter(({ index }) => index < beforeIndex);
      const anchor = eligible.findIndex(({ index }) => index === anchorIndex);
      const end = anchor < 0 ? eligible.length : Math.min(eligible.length, anchor + 8);
      const start = Math.max(0, end - 30);
      turns = eligible.slice(start, end).map(({ shell, index, images }) => {
        const bubble = shell.querySelector(a.msgBubble) || shell;
        const isSelf = Boolean(bubble.closest(".msg-bubble--self") || shell.querySelector(".msg-bubble--self"));
        const speaker = isSelf ? storyContext.user?.name || "我" : storyContext.character?.name || "角色";
        const raw = domStorySource(bubble);
        return { index, role: isSelf ? "user" : "assistant", isSelf, speaker, statusAnchors: extractStatusAnchors(raw), content: cleanRpText(raw), images };
      });
      dialogueHasEarlier = start > 0;
    }
    let merged = beforeIndex === null ? turns : [...turns, ...dialogueHistory];
    if (refreshLive && beforeIndex === null && dialogueHistory.length) {
      if (dialogueHistory[0].index < (turns[0]?.index ?? Infinity)) dialogueHasEarlier = hadEarlier;
      merged = [...dialogueHistory, ...turns];
    }
    dialogueHistory = [...new Map(merged.map((turn) => [turn.index, turn])).values()].sort((a, b) => a.index - b.index);
    dialogueList.replaceChildren(...dialogueHistory.map(({ index, isSelf, speaker, content, images }) => {
      const item = element("label", "dlg-item");
      const checkbox = element("input");
      checkbox.type = "checkbox";
      checkbox.dataset.dlgIndex = index;
      item.append(checkbox, element("span", "state", "#" + index), element("span", "state", isSelf ? "我" : speaker));
      if (images.length) item.append(element("span", "state", "含图"));
      item.append(element("span", "dlg-preview", content));
      return item;
    }));
    dialogueList.hidden = !dialogueHistory.length;
  }

  function formatDialogue({ speaker, content }) {
    return "[" + (speaker || "剧情") + "] " + content;
  }

  function selectedDialogues() {
    return dialogueHistory.filter(({ index }) => selectedDialogueIndexes.has(index));
  }

  function candidateDialogueImages(selected = selectedDialogues()) {
    const seen = new Set(references.map(({ url }) => url));
    return selected.flatMap(({ images }) => images).filter(({ url }) => !seen.has(url) && seen.add(url));
  }

  function currentDialogueIndex() {
    return anchorMsgIndex ?? dialogueHistory.at(-1)?.index;
  }

  function previousDialogueIndex() {
    const first = dialogueHistory.find(({ index }) => selectedDialogueIndexes.has(index))?.index ?? anchorMsgIndex;
    return dialogueHistory.findLast(({ index }) => first !== null && index < first)?.index;
  }

  function renderDialoguePicker(busy) {
    const selected = selectedDialogues();
    const first = selected[0]?.index;
    const last = selected.at(-1)?.index;
    const chars = selected.reduce((sum, turn) => sum + turn.content.length, 0);
    dialogueSummary.textContent = lockedExcerpt ? "已锁定划选片段（" + lockedExcerpt.length + " 字）" : selected.length
      ? "剧情来源：已选 " + selected.length + " 条对话（#" + first + (last === first ? "" : "–#" + last) + " · " + chars.toLocaleString() + " 字）"
      : "剧情来源：未选对话（可展开选取或直接设定推演）";
    clearExcerptBtn.hidden = !lockedExcerpt;
    clearExcerptBtn.disabled = busy;
    $("#dlg-only-cur").disabled = busy || !dialogueHistory.some(({ index }) => index === currentDialogueIndex());
    $("#dlg-add-prev").disabled = busy || previousDialogueIndex() === undefined;
    $("#dlg-last-4").disabled = $("#dlg-last-6").disabled = busy || !dialogueHistory.length;
    $("#dlg-clear").disabled = busy || (!selected.length && !lockedExcerpt);
    $("#dlg-load-more").hidden = !dialogueHasEarlier;
    $("#dlg-load-more").disabled = includeChar.disabled = includeWorld.disabled = includePresets.disabled = busy;
    renderRpPresets(busy);
    for (const input of dialogueList.querySelectorAll("input")) {
      input.checked = selectedDialogueIndexes.has(Number(input.dataset.dlgIndex));
      input.disabled = busy;
    }
    const count = candidateDialogueImages(selected).length;
    $("#dlg-images-bar").hidden = !count;
    addDialogueImages.disabled = busy || references.length >= referenceLimit();
    addDialogueImages.textContent = "+ 加入选中对话插图 (" + count + ")";
  }

  function setDialoguePickerOpen(open) {
    dialoguePanel.hidden = !open;
    dialogueToggle.setAttribute("aria-expanded", String(open));
    dialogueToggle.textContent = open ? "收起" : "选对话";
    if (open) renderRpPresets(submitting || Boolean(compilation));
  }

  function setDialogueSelection(indexes, replacement = "") {
    selectedDialogueIndexes.clear();
    for (const index of indexes) selectedDialogueIndexes.add(index);
    if (!selectedDialogueIndexes.size && storyContext) {
      storyContext.text = "";
      storyContext.speaker = "";
      storyContext.preceding = [];
      storyContext.statusAnchors = "";
    }
    if (lockedExcerpt && prompt.value.trim() === lockedExcerpt) {
      prompt.value = replacement;
      promptEdited();
    }
    lockedExcerpt = "";
    renderComposer();
  }

  function selectCurrentDialogue() {
    const current = dialogueHistory.find(({ index }) => index === currentDialogueIndex());
    setDialogueSelection(current ? [current.index] : [], storyContext?.text || "");
  }

  dialogueToggle.addEventListener("click", () => setDialoguePickerOpen(dialoguePanel.hidden));
  clearExcerptBtn.addEventListener("click", () => {
    selectCurrentDialogue();
    setDialoguePickerOpen(true);
  });
  $("#dlg-only-cur").addEventListener("click", selectCurrentDialogue);
  $("#dlg-add-prev").addEventListener("click", () => {
    const prev = previousDialogueIndex();
    if (prev !== undefined) setDialogueSelection([...selectedDialogueIndexes, prev]);
  });
  for (const count of [4, 6]) {
    $("#dlg-last-" + count).addEventListener("click", () => setDialogueSelection(dialogueHistory.slice(-count).map(({ index }) => index)));
  }
  $("#dlg-clear").addEventListener("click", () => setDialogueSelection([]));
  $("#dlg-load-more").addEventListener("click", () => {
    loadDialogueHistory(null, dialogueHistory[0].index);
    renderComposer();
  });
  dialogueList.addEventListener("change", ({ target }) => {
    const index = Number(target.dataset.dlgIndex);
    const next = new Set(selectedDialogueIndexes);
    if (target.checked) next.add(index);
    else next.delete(index);
    setDialogueSelection(next);
  });
  addDialogueImages.addEventListener("click", () => {
    references.push(...candidateDialogueImages().slice(0, referenceLimit() - references.length));
    resetDraftKey();
    renderComposer();
  });

  function messageInputs(source) {
    const a = getAnchors();
    const scope = messageScope(source);
    if (!scope) return { context: null, refs: [], avatar: null, userAvatar: null };
    const content = scope.querySelector(a.msgBubble) || scope;
    const refs = messageImageRefs(content, dialogueImageSelector + ", " + a.msgBody + " img", a.msgThinking);

    const domAvatar = Array.from(scope.querySelectorAll("img" + a.msgAvatar + ", " + a.msgAvatar + " img"))
      .filter((img) => !img.closest(a.msgThinking))
      .map((img) => imageRef(img, "人物外观")).find(Boolean) || null;

    const anchorIndex = messageIndex(scope, a.row, [...document.querySelectorAll(a.msgShell)].indexOf(scope));
    const api = window.RPHubExternal?.h3Context;
    const vueScene = api?.scene?.(anchorIndex);
    const character = vueScene?.character ?? currentCharacter();
    const user = vueScene?.user ?? api?.user?.();

    const charAvatar = domAvatar || normalizeImageUrl(character?.avatar, "人物外观");
    const userAvatar = normalizeImageUrl(user?.avatar, "人物外观");

    const domIsSelf = Boolean(scope.querySelector(".msg-bubble--self"));
    const currentIsSelf = vueScene?.current ? Boolean(vueScene.current.isSelf) : domIsSelf;
    const raw = vueScene?.current?.content || domStorySource(content);
    const preceding = vueScene?.preceding?.map((m) => ({ ...m, content: cleanRpText(m.content).slice(0, 420) })).filter((m) => m.content);

    return {
      context: {
        text: cleanRpText(raw),
        statusAnchors: extractStatusAnchors(raw),
        speaker: vueScene?.current?.speaker || (currentIsSelf ? user?.name || "我" : character?.name || "角色"),
        character,
        user,
        preceding
      },
      anchorIndex: anchorIndex < 0 ? null : anchorIndex,
      refs,
      avatar: charAvatar,
      userAvatar
    };
  }

  function syncImgButtonVisibility(card, button) {
    const img = card.querySelector("img");
    const hasSrc = Boolean(img && (img.currentSrc || img.getAttribute("src")));
    const broken = Boolean(img && img.dataset?.rphH3Broken === "1");
    const busy = card.classList.contains("is-generating") || card.classList.contains("is-rerolling");
    button.hidden = !hasSrc || broken || busy;
  }

  function injectMsgOrImgButton(target) {
    const a = getAnchors();
    if (target.closest(a.msgThinking)) return;
    const kind = target.matches(a.msgBar) ? "msg" : "img";
    if (Array.from(target.children).some((child) => child.getAttribute("data-rph-h3-btn") === kind)) {
      if (kind === "img") {
        const existing = target.querySelector(':scope > [data-rph-h3-btn="img"]');
        if (existing) syncImgButtonVisibility(target, existing);
      }
      return;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("data-rph-h3-btn", kind);
    if (kind === "msg") {
      button.className = "message-action-button magic-h3-msg-btn";
      button.title = "用这条剧情生成 H3 视频";
      button.setAttribute("aria-label", "用这条消息生成 H3 视频");
      button.innerHTML = FILM_ICON_SVG;
    } else {
      button.className = "magic-h3-img-btn";
      button.title = "用这张插图生成 H3 视频";
      button.setAttribute("aria-label", "用这张图生成 H3 视频");
      button.innerHTML = FILM_ICON_SVG + "<span>动起来</span>";
      syncImgButtonVisibility(target, button);
      const img = target.querySelector("img");
      if (img) {
        img.addEventListener("load", () => {
          delete img.dataset.rphH3Broken;
          syncImgButtonVisibility(target, button);
        });
        img.addEventListener("error", () => {
          img.dataset.rphH3Broken = "1";
          syncImgButtonVisibility(target, button);
        });
      }
    }
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (isSiteLocked()) return;
      if (kind === "msg") {
        const { context, anchorIndex, refs, avatar, userAvatar } = messageInputs(target);
        populateComposer(context?.text || "", refs, "", button, {
          context,
          anchorIndex,
          selectAnchor: true,
          avatar,
          userAvatar,
          fallbackAvatar: true
        });
      } else {
        const image = target.querySelector("img");
        const ref = image && imageRef(image, "构图插图");
        const info = messageInputs(target);
        if (ref) {
          populateComposer("@图片1 ", [ref], "", button, {
            context: info.context,
            anchorIndex: info.anchorIndex,
            avatar: info.avatar,
            userAvatar: info.userAvatar
          });
        } else {
          openDrawer("compose", button);
          showNotice("这张图片尚未加载完成，请稍后再试。", true);
        }
      }
    });
    target.append(button);
  }

  function createInlineStoryboardCard(promptText) {
    const card = document.createElement("div");
    card.className = "magic-h3-inline-card";
    card.setAttribute("data-rph-h3-card", "1");
    const head = element("div", "magic-h3-inline-head");
    const title = element("span", "magic-h3-inline-title");
    title.innerHTML = FILM_ICON_SVG + "<span>本幕高光分镜</span>";
    head.append(title, element("span", "magic-h3-inline-meta", "H3 视频"));
    const preview = element("p", "magic-h3-inline-text", promptText);
    const actions = element("div", "magic-h3-inline-actions");
    const openBtn = element("button", "magic-h3-inline-btn is-primary", "打开工作台确认");
    openBtn.type = "button";
    openBtn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (isSiteLocked()) return;
      const { context, anchorIndex, refs, avatar, userAvatar } = messageInputs(card);
      populateComposer(promptText, refs, "", openBtn, {
        context,
        anchorIndex,
        avatar,
        userAvatar,
        fallbackAvatar: true
      });
      showNotice("已带入本幕高光分镜与参考图，确认无误即可点「生成视频」。");
    });
    actions.append(openBtn);
    if (promptText.length > 90) {
      const toggleBtn = element("button", "magic-h3-inline-btn", "展开全文");
      toggleBtn.type = "button";
      toggleBtn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const expanded = card.classList.toggle("is-expanded");
        toggleBtn.textContent = expanded ? "收起" : "展开全文";
      });
      actions.append(toggleBtn);
    }
    card.append(head, preview, actions);
    return card;
  }

  function hydrateInlineStoryboardCards(root) {
    const a = getAnchors();
    const bodies = root.matches?.(a.msgBody) ? [root] : Array.from(root.querySelectorAll?.(a.msgBody) || []);
    const skipSel = "code, pre, .magic-h3-inline-card, .generated-image-card, " + a.msgThinking;
    const blockSel = "p, li, blockquote, td, th, dd, dt, div";
    for (const body of bodies) {
      if (body.closest(a.msgThinking) || !body.textContent?.includes("h3video###")) continue;
      const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
      const groups = new Map();
      let node;
      while ((node = walker.nextNode())) {
        if (!node.nodeValue) continue;
        const parent = node.parentElement;
        if (!parent || parent.closest(skipSel)) continue;
        const container = parent.closest(blockSel);
        const key = container && body.contains(container) ? container : body;
        let list = groups.get(key);
        if (!list) { list = []; groups.set(key, list); }
        list.push(node);
      }
      for (const textNodes of groups.values()) {
        const segments = [];
        let combined = "";
        for (const textNode of textNodes) {
          const start = combined.length;
          combined += textNode.nodeValue;
          segments.push({ node: textNode, start, end: combined.length });
        }
        if (!combined.includes("h3video###")) continue;
        h3TagRe.lastIndex = 0;
        const found = [];
        let m;
        while ((m = h3TagRe.exec(combined))) {
          const promptText = m[1].trim();
          if (promptText) found.push({ start: m.index, end: m.index + m[0].length, promptText });
        }
        if (!found.length) continue;
        const locate = (offset, isEnd) => {
          for (const seg of segments) {
            if (isEnd ? (offset > seg.start && offset <= seg.end) : (offset >= seg.start && offset < seg.end)) {
              return { node: seg.node, offset: offset - seg.start };
            }
          }
          const lastSeg = segments.at(-1);
          return { node: lastSeg.node, offset: lastSeg.end - lastSeg.start };
        };
        for (let i = found.length - 1; i >= 0; i--) {
          const item = found[i];
          const from = locate(item.start, false);
          const to = locate(item.end, true);
          if (!from.node.isConnected || !to.node.isConnected) continue;
          const range = document.createRange();
          range.setStart(from.node, from.offset);
          range.setEnd(to.node, to.offset);
          range.deleteContents();
          range.insertNode(createInlineStoryboardCard(item.promptText));
        }
      }
    }
  }

  function closeStandaloneNav() {
    try {
      const vue = readLiveStandaloneVue();
      if (typeof vue?.closeNavigation === "function") { vue.closeNavigation(); return; }
    } catch {}
    const backdrop = document.querySelector(".app-navigation-backdrop, .app-navigation-close");
    if (typeof backdrop?.click === "function") backdrop.click();
  }

  // Fallback nav installer when rp-hub-v2.js adapter isn't mounted (e.g. standalone Worker or adapter failure).
  function ensureFallbackNav() {
    if (typeof RPHubExternal !== "undefined" && RPHubExternal?.h3Context) return;
    const running = Array.from(localJobs.values()).filter(active).length;
    const grids = document.querySelectorAll(".app-navigation-grid");
    for (const grid of grids) {
      let badgeEl = grid.querySelector(".magic-h3-nav .magic-h3-badge");
      if (!grid.querySelector(".magic-h3-nav")) {
        const items = [...grid.querySelectorAll(".app-navigation-item")];
        const settingsBtn = items.find((el) => (el.textContent || "").includes("设置"));
        if (!settingsBtn) continue;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "app-navigation-item magic-h3-nav";
        btn.title = "H3 视频";
        btn.setAttribute("aria-label", "H3 视频");
        btn.innerHTML = '<span class="app-navigation-icon">' + FILM_ICON_SVG + '</span><span>H3 视频</span><span class="magic-h3-badge" hidden></span>';
        btn.addEventListener("click", () => {
          closeStandaloneNav();
          openDrawer("compose", btn);
        });
        grid.insertBefore(btn, settingsBtn);
        badgeEl = btn.querySelector(".magic-h3-badge");
      }
      if (badgeEl) {
        badgeEl.textContent = running > 0 ? String(running) : "";
        badgeEl.hidden = running <= 0;
      }
    }
  }
  document.addEventListener("click", (event) => {
    if (!event.target?.closest?.(".app-nav-trigger")) return;
    requestAnimationFrame(ensureFallbackNav);
    setTimeout(ensureFallbackNav, 220);
  }, true);

  // 划词拍这段（Highlight-to-Film）
  let selectionPill = null;
  let selectionData = null;
  let hideSelTimer = null;
  let pillPointerActive = false;

  function hideSelectionPill() {
    clearTimeout(hideSelTimer);
    hideSelTimer = null;
    pillPointerActive = false;
    if (selectionPill) selectionPill.hidden = true;
    selectionData = null;
  }

  function ensureSelectionPill() {
    if (selectionPill) return selectionPill;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "magic-h3-selection-pill";
    btn.hidden = true;
    btn.innerHTML = FILM_ICON_SVG + "<span>拍选中片段</span>";
    const holdSelection = (e) => {
      e.preventDefault();
      pillPointerActive = true;
      clearTimeout(hideSelTimer);
    };
    btn.addEventListener("mousedown", holdSelection);
    btn.addEventListener("pointerdown", holdSelection);
    btn.addEventListener("touchstart", holdSelection, { passive: false });
    btn.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const snapshot = selectionData;
      hideSelectionPill();
      if (!snapshot || isSiteLocked()) return;
      const { text, anchorEl } = snapshot;
      try { window.getSelection?.()?.removeAllRanges?.(); } catch {}
      const { context, anchorIndex, refs, avatar, userAvatar } = messageInputs(anchorEl);
      populateComposer(text, refs, "", anchorEl, {
        context,
        anchorIndex,
        avatar,
        userAvatar,
        excerpt: text,
        fallbackAvatar: true
      });
      showNotice("已锁定划选剧情片段，可直接点「AI 生成分镜」精准拍这一幕。");
    });
    document.body.append(btn);
    selectionPill = btn;
    return btn;
  }

  function extractCleanRangeText(range, anchors) {
    const box = document.createElement("div");
    box.append(range.cloneContents());
    for (const junk of box.querySelectorAll(anchors.msgThinking + ", .magic-h3-inline-card, .generated-image-card, [data-rph-h3-btn], details")) {
      junk.remove();
    }
    return cleanRpText(box.textContent || "");
  }

  function checkSelection() {
    if (dialog.open || isSiteLocked()) { hideSelectionPill(); return; }
    const sel = window.getSelection?.();
    if (!sel || sel.isCollapsed || !sel.rangeCount) { hideSelectionPill(); return; }
    const range = sel.getRangeAt(0);
    const common = range.commonAncestorContainer;
    const el = common.nodeType === 1 ? common : common.parentElement;
    const a = getAnchors();
    if (!el || !el.closest(a.msgBody) || el.closest(a.msgThinking) || el.closest(".magic-h3-inline-card")) {
      hideSelectionPill();
      return;
    }
    const rawText = extractCleanRangeText(range, a);
    if (rawText.length < 6 || rawText.length > 1200) { hideSelectionPill(); return; }
    const rect = range.getBoundingClientRect();
    if (!rect || (!rect.width && !rect.height)) { hideSelectionPill(); return; }
    clearTimeout(hideSelTimer);
    pillPointerActive = false;
    const pill = ensureSelectionPill();
    selectionData = { text: rawText, anchorEl: el };
    const cx = Math.min(window.innerWidth - 64, Math.max(64, rect.left + rect.width / 2));
    const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    const placeBelow = coarse && rect.bottom + 52 < window.innerHeight;
    if (placeBelow) {
      pill.style.transform = "translate(-50%, 0)";
      pill.style.top = Math.min(window.innerHeight - 44, rect.bottom + 10) + "px";
    } else {
      pill.style.transform = "translate(-50%, -100%)";
      pill.style.top = Math.max(46, rect.top - 8) + "px";
    }
    pill.style.left = cx + "px";
    pill.hidden = false;
  }

  let selTimer = null;
  const scheduleSelectionCheck = () => {
    clearTimeout(selTimer);
    selTimer = setTimeout(checkSelection, 90);
  };
  document.addEventListener("mouseup", scheduleSelectionCheck);
  document.addEventListener("touchend", scheduleSelectionCheck);
  document.addEventListener("selectionchange", () => {
    const sel = window.getSelection?.();
    if (!sel || sel.isCollapsed) {
      if (pillPointerActive) return;
      clearTimeout(hideSelTimer);
      hideSelTimer = setTimeout(() => {
        if (!pillPointerActive) hideSelectionPill();
      }, 160);
    }
  });
  window.addEventListener("scroll", hideSelectionPill, true);

  function scanDom(node) {
    if (!(node instanceof Element)) return;
    const a = getAnchors();
    const sel = a.msgBar + ", " + a.card;
    if (node.matches(sel)) injectMsgOrImgButton(node);
    for (const target of node.querySelectorAll(sel)) injectMsgOrImgButton(target);
    hydrateInlineStoryboardCards(node);
    ensureFallbackNav();
  }

  scanDom(document.body);
  new MutationObserver((records) => {
    if (!host.isConnected || !document?.documentElement) return;
    const a = getAnchors();
    const sel = a.msgBar + ", " + a.card;
    const bodiesToHydrate = new Set();
    let lockSeen = false;
    for (const record of records) {
      if (record.type === "attributes" && record.target instanceof Element) {
        if (record.target.classList.contains("rp-sync-lock")) lockSeen = true;
        if (record.target.matches(sel)) injectMsgOrImgButton(record.target);
        else if (record.attributeName === "src") {
          delete record.target.dataset?.rphH3Broken;
          const imgCard = record.target.closest?.(a.card);
          if (imgCard) injectMsgOrImgButton(imgCard);
        }
        continue;
      }
      let addedRelevant = false;
      for (const node of record.addedNodes) {
        if (node instanceof Element) {
          if (node.classList.contains("rp-sync-lock") || node.querySelector?.(".rp-sync-lock")) lockSeen = true;
          if (!node.hasAttribute("data-rph-h3-btn") && !node.hasAttribute("data-rph-h3-card") && node !== selectionPill) {
            addedRelevant = true;
            scanDom(node);
          }
        } else if (node.nodeType === Node.TEXT_NODE && node.nodeValue?.includes("h3video###")) {
          addedRelevant = true;
        }
      }
      if (addedRelevant && record.target instanceof Element) {
        const msgBody = record.target.closest?.(a.msgBody);
        if (msgBody && !msgBody.closest(a.msgThinking) && !msgBody.closest(".magic-h3-inline-card") &&
            msgBody.textContent?.includes("h3video###")) {
          bodiesToHydrate.add(msgBody);
        }
      }
    }
    for (const body of bodiesToHydrate) hydrateInlineStoryboardCards(body);
    if (lockSeen && isSiteLocked()) {
      hideSelectionPill();
      dismissToast();
      if (dialog.open) dialog.close();
    } else if ((pendingGalleryHandoff || reopenHandoffAfterLock) && !isSiteLocked()) {
      if (pendingGalleryHandoff) consumeGalleryHandoff();
      else {
        reopenHandoffAfterLock = false;
        openDrawer("compose");
      }
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "src"] });

  function parseGalleryHandoff() {
    const url = new URL(location.href);
    const hashParams = new URLSearchParams(url.hash.startsWith("#") ? url.hash.slice(1) : "");
    const fromHash = hashParams.has("h3Image");
    const params = fromHash ? hashParams : url.searchParams;
    const imageKey = params.get("h3Image");
    if (!imageKey?.startsWith("rp-images/characters/")) return null;
    const name = params.get("h3Char") || "";
    params.delete("h3Image");
    params.delete("h3Char");
    if (fromHash) {
      const rest = params.toString();
      url.hash = rest ? "#" + rest : "";
    }
    return { imageKey, name, cleanUrl: url };
  }

  function consumeGalleryHandoff() {
    if (!pendingGalleryHandoff || isSiteLocked()) return;
    const { imageKey, name, cleanUrl } = pendingGalleryHandoff;
    pendingGalleryHandoff = null;
    reopenHandoffAfterLock = true;
    window.history.replaceState(window.history.state, "", cleanUrl);
    populateComposer("@图片1 ", [galleryReference(imageKey)], null, null, {
      context: name ? { character: { name } } : null,
      keepReferences: true
    });
  }

  dialog.addEventListener("close", () => {
    if (!isSiteLocked()) reopenHandoffAfterLock = false;
  });
  window.addEventListener("hashchange", () => {
    const next = parseGalleryHandoff();
    if (next) {
      pendingGalleryHandoff = next;
      consumeGalleryHandoff();
    }
  });

  // Long-form studio shares the existing drawer, site authorization and H3 preset selector.
const film = (id) => $("#film-" + id);
const valueOfFilm = (id) => film(id).value.trim();
const checkedFilm = (id) => film(id).checked;
const filmEndpoint = "/studio/projects";
let projectWatch = null,
  projectSeq = 0,
  currentProject = "",
  projectView = null;
let queuedFilm = "",
  creatingFilm = false,
  sessionReady = false,
  filmWatchBusy = false;
let drawingUrl = "";

function filmButton(label, handler, style = "") {
  const b = element("button", "btn sm " + style, label);
  b.type = "button";
  b.addEventListener("click", async () => {
    if (b.disabled) return;
    b.disabled = true;
    try {
      await handler();
    } catch (e) {
      studioNotice(e.message, true);
    } finally {
      b.disabled = false;
    }
  });
  return b;
}
function studioNotice(msg = "", error = false) {
  film("status").hidden = !msg;
  film("status").textContent = msg;
  film("status").classList.toggle("error", error);
  if (msg && error && dialog.open && selectedTab === "studio")
    film("status").scrollIntoView?.({ block: "nearest" });
}
function filmProvider(kind) {
  const prefix = kind === "chat" ? "chat-" : "img-";
  return {
    kind: kind === "chat" ? "chat" : valueOfFilm("type"),
    url: valueOfFilm(prefix + "url"),
    key: valueOfFilm(prefix + "key"),
    model: valueOfFilm(prefix + "model"),
  };
}
function bindCatalog(box, url, key, model, kind) {
  box.className = "film-catalog";
  const hint = element("p", "hint");
  const search = element("input");
  search.type = "search";
  search.placeholder = "搜索模型 ID";
  search.setAttribute("aria-label", "搜索模型");
  const list = element("select");
  list.setAttribute("aria-label", "可见模型");
  const hostOfUrl = (raw) => {
    try {
      return new URL(raw).host.toLowerCase();
    } catch {
      return "";
    }
  };
  let items = [],
    seq = 0,
    root = url.value.trim(),
    rootHost = hostOfUrl(root),
    loaded = 0;
  function render() {
    const query = search.value.trim().toLowerCase();
    const filtered = items.filter((x) => (x.id + " " + x.domain).toLowerCase().includes(query));
    list.replaceChildren(
      new Option(filtered.length ? "请选择模型（" + filtered.length + "）" : "无匹配模型", ""),
      ...filtered.map((x) => new Option(x.id + (x.domain ? " · " + x.domain : ""), x.id)),
    );
    search.hidden = list.hidden = !items.length;
  }
  function reset() {
    seq++;
    items = [];
    loaded = 0;
    search.value = "";
    hint.textContent = "";
    render();
  }
  const refresh = filmButton(
    "拉取模型",
    async () => {
      const config = { kind: kind(), url: url.value.trim(), key: key.value.trim() };
      if (!config.url) {
        hint.textContent = "先填写 API 根地址。";
        return;
      }
      const stamp = ++seq;
      hint.textContent = "正在读取模型目录…";
      try {
        const data = await post("/studio/models", config);
        if (seq !== stamp || config.url !== url.value.trim() || config.key !== key.value.trim()) return;
        items = data.items;
        loaded = Date.now();
        search.value = "";
        render();
        hint.textContent =
          "可见 " +
          items.length +
          " 个模型" +
          (data.truncated ? "（仅显示前 2000 个）" : "") +
          "，未验证生成权限。可直接手填 ID。";
        refresh.textContent = "刷新模型";
      } catch (e) {
        if (stamp === seq) hint.textContent = e.message + (items.length ? " · 已保留上次列表" : " · 可手填 ID");
      }
    },
    "soft",
  );
  function addressChanged() {
    const next = url.value.trim();
    if (next === root) return;
    const nextHost = hostOfUrl(next);
    let cleared = false;
    if (rootHost && nextHost !== rootHost && key.value) {
      key.value = "";
      cleared = true;
      if (url === customAiUrl) saveCustomAi();
    }
    root = next;
    if (nextHost || !next) rootHost = nextHost;
    reset();
    if (cleared) hint.textContent = "接口地址已变更，已清空密钥，请重新填写。";
  }
  url.addEventListener("input", addressChanged);
  url.addEventListener("change", addressChanged);
  key.addEventListener("input", reset);
  search.addEventListener("input", render);
  list.addEventListener("change", () => {
    if (!list.value) return;
    model.value = list.value;
    model.dispatchEvent(new Event("input", { bubbles: true }));
    if (loaded && Date.now() - loaded > 600000) hint.textContent = "列表已超过十分钟，建议刷新。";
  });
  box.append(refresh, hint, search, list);
  render();
  return () => {
    root = url.value.trim();
    rootHost = hostOfUrl(root);
    reset();
  };
}
function setFilmPresets() {
  const sel = film("preset"),
    previous = sel.value;
  const opts = presetChoices.flatMap((p) =>
    [...new Set(presetDurations(p))]
      .filter((n) => !p.fixedDuration && (n === 15 || n === 30))
      .map((n) => {
        const el = new Option(p.label + " · " + n + " 秒 / 段", JSON.stringify([p.name, n]));
        return el;
      }),
  );
  if (!opts.length) opts.push(new Option(status?.cardConfigured ? "当前模型只适用于短片，长片需每段 15 或 30 秒" : "请先在创作页连接视频服务", ""));
  sel.replaceChildren(...opts);
  const same = opts.find((o) => o.value === previous);
  sel.value = (
    same ||
    opts.find((o) => o.value && JSON.parse(o.value)[0] === selectedPreset()?.name) ||
    opts[0]
  ).value;
  if (previous !== sel.value || film("targets").dataset.server !== status?.baseUrl) {
    dirtyFilm();
    film("targets").dataset.server = status?.baseUrl || "";
  }
  estimateFilm();
}
function studioRefs() {
  return checkedFilm("refs") ? references.slice(0, 4) : [];
}
function refreshThumbs() {
  const box = film("thumbs");
  box.replaceChildren(
    ...references.slice(0, 4).map((ref) => {
      const img = element("img");
      img.src = ref.url || "";
      img.alt = ref.label || "参考图";
      return img;
    }),
  );
  if (!references.length) box.textContent = "创作页还没有图片，可先生成或上传。";
}
function filmPlan() {
  const [preset, seconds] = JSON.parse(film("preset").value || "[null,30]");
  const length = Number(film("length").value);
  const shortPreset = length === 300 && seconds === 30 ? film("mix").value : "";
  const count = shortPreset ? 14 : length / seconds;
  const needs = Array.from(film("roles").querySelectorAll("input:checked"), (x) => x.value);
  const text = (checkedFilm("manual") ? 0 : count + 1) + (checkedFilm("validate") ? count : 0);
  const costs = Object.fromEntries(
    ["text", "video", "images", "short"].map((k) => [k, Number($("#cost-" + k).value) || 0]),
  );
  return {
    length,
    preset,
    shortPreset,
    seconds,
    needs,
    count,
    text,
    costs,
    limit: count + text + needs.length,
    budget: Number(film("budget").value) || 0,
    mode: valueOfFilm("mode"),
    validate: checkedFilm("validate"),
    continuity: checkedFilm("continuity"),
  };
}
function estimateFilm() {
  const [name, sec] = JSON.parse(film("preset").value || "[null,30]");
  const base = presetChoices.find((x) => x.name === name);
  const portrait = (x) => (x.width && x.height ? x.width < x.height : x.name.includes("portrait"));
  const compatible =
    base && sec === 30 && film("length").value === "300"
      ? presetChoices.filter((x) => portrait(x) === portrait(base) && presetDurations(x).includes(15))
      : [];
  const mix = film("mix"),
    prev = mix.value;
  const signature = JSON.stringify(compatible.map((x) => [x.label, x.name]));
  if (mix.dataset.sig !== signature) {
    mix.replaceChildren(
      new Option("统一使用 30 秒", ""),
      ...compatible.map((x) => new Option("混合 6 × 30 + 8 × 15 · " + x.label, x.name)),
    );
    mix.dataset.sig = signature;
    if (compatible.some((x) => x.name === prev)) mix.value = prev;
  }
  film("mix-box").hidden = !compatible.length;
  const a = filmPlan(),
    n = a.count;
  const mixed = !!a.shortPreset;
  film("short-price").hidden = !mixed;
  const sum =
    (mixed ? a.costs.video * 6 + a.costs.short * 8 : a.costs.video * n) +
    a.costs.text * a.text +
    a.costs.images * a.needs.length;
  const known = !!(
    a.costs.video &&
    (!mixed || a.costs.short) &&
    (!a.text || a.costs.text) &&
    (!a.needs.length || a.costs.images)
  );
  film("duration").textContent = mixed ? "6 × 30 秒 + 8 × 15 秒" : n + " 段 × " + a.seconds + " 秒";
  film("count").textContent = "上限 " + a.limit + " 次";
  film("track").replaceChildren(
    ...Array.from({ length: n }, (_, i) => element("i", mixed && i >= 4 && i < 12 ? "short" : "")),
  );
  film("breakdown").textContent =
    a.text +
    " 次文本或复核 · " +
    a.needs.length +
    " 张新图 · " +
    n +
    " 次视频" +
    (known ? " · 预计 " + Number(sum.toFixed(6)) : " · 未填全单价，按次数控制");
  const hostOf = (s) => {
    try {
      return new URL(s).host;
    } catch {
      return "待设置";
    }
  };
  film("targets").textContent = [
    "H3 " + hostOf(status?.baseUrl),
    a.text ? "分镜 " + hostOf(film("chat-url").value) : "",
    a.needs.length ? "图片 " + hostOf(film("img-url").value) : "",
    "发送已有图片 " + studioRefs().length + " 张",
  ]
    .filter(Boolean)
    .join(" · ");
  film("manual-box").hidden = !checkedFilm("manual");
  film("create").disabled = creatingFilm || !checkedFilm("consent") || !a.preset || !sessionReady;
}
function dirtyFilm() {
  film("consent").checked = false;
  queuedFilm = "";
}
function importStory() {
  const story =
    lockedExcerpt ||
    selectedDialogues().map(formatDialogue).join("\n\n") ||
    storyContext?.text ||
    manualPrompt() ||
    prompt.value;
  const next = [
    story,
    includeChar.checked && bibleText.value.trim() ? "外观设定：" + bibleText.value.trim() : "",
    focusNote.value.trim(),
    directorExtra.value.trim(),
  ]
    .filter(Boolean)
    .join("\n");
  if (!next) {
    studioNotice("请先选择对话，或直接填写剧情。", true);
    return;
  }
  if (film("story").value && film("story").value !== next && !window.confirm("替换长片页中的剧情？")) return;
  film("story").value = next;
  if (!film("title").value) film("title").value = (composerCharacter().name || next).slice(0, 24);
  if (optTotalDuration.value !== "preset") film("length").value = optTotalDuration.value;
  dirtyFilm();
  estimateFilm();
}
async function photoInputs(refs) {
  const result = [];
  for (const ref of refs) {
    if (!ref.url && !ref.file) throw Error("该参考图原图已不可用，请重新选图。");
    const img = element("img");
    const tmp = ref.file ? URL.createObjectURL(ref.file) : null;
    try {
      const src = tmp || ref.url;
      if (new URL(src, location.href).origin !== location.origin) img.crossOrigin = "anonymous";
      img.src = src;
      await img.decode();
      const ratio = Math.min(1, 1536 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * ratio));
      c.height = Math.max(1, Math.round(img.naturalHeight * ratio));
      const ctx = c.getContext("2d");
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      result.push(c.toDataURL("image/jpeg", 0.91));
    } catch {
      throw Error("无法读取参考图，请下载后从创作页重新上传。");
    } finally {
      if (tmp) URL.revokeObjectURL(tmp);
    }
  }
  return result;
}
async function drawFilmPhoto() {
  const p = filmProvider("img"),
    text = valueOfFilm("photo-prompt"),
    src = studioRefs();
  if (!p.url || !p.model || !text) throw Error("请先在「分镜与图片模型」填写图片地址、模型及图片描述。");
  if (references.length >= referenceLimit()) throw Error("当前预设没有剩余图片位。");
  let host = "";
  try {
    host = new URL(p.url).host;
  } catch {
    throw Error("图片接口地址无效，请填写完整的 HTTPS 地址。");
  }
  if (
    !window.confirm(
      "将向 " +
        host +
        " 提交一次" +
        (src.length ? src.length + " 张参考图编辑" : "文生图") +
        "，可能计费。继续？",
    )
  )
    return;
  const [filmPresetName] = JSON.parse(film("preset").value || "[null,30]");
  const targetPreset = presetChoices.find((x) => x.name === filmPresetName) || selectedPreset();
  const vertical = targetPreset
    ? targetPreset.width && targetPreset.height
      ? targetPreset.width < targetPreset.height
      : targetPreset.name.includes("portrait")
    : false;
  const session = composerSession;
  studioNotice("正在生成单张参考图，请勿重复提交。");
  const response = await fetch("/__h3/api/studio/image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({
      ...p,
      prompt: text,
      refs: await photoInputs(src),
      vertical,
    }),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    if (response.status === 401 && status) {
      status.authRequired = true;
      status.authenticated = false;
      stopPolling();
      showAccess();
    }
    throw Error(err.error?.message || "图片请求失败，请核对上游状态");
  }
  const file = await readBoundedBlob(response, 12 * 1024 * 1024, "图片超过 12 MiB");
  if (!status?.authenticated || !dialog.open) return;
  const link = URL.createObjectURL(file);
  if (drawingUrl) URL.revokeObjectURL(drawingUrl);
  drawingUrl = link;
  const img = element("img");
  img.src = link;
  img.alt = "生成参考图";
  const download = element("a", "btn sm", "保存原图");
  download.href = link;
  download.download = "参考图." + file.type.split("/")[1];
  film("drawn").replaceChildren(img, download);
  if (session === composerSession && references.length < referenceLimit() && !submitting && !compilation) {
    const url = URL.createObjectURL(file);
    references.push({ url, file, objectUrl: url, role: "构图插图", label: "构图插图" });
    resetDraftKey();
    renderComposer();
    refreshThumbs();
    dirtyFilm();
    estimateFilm();
    studioNotice("参考图已加入创作页。如需长片使用，请勾选「带入创作页参考图」。");
  } else studioNotice("画面已生成，创作页状态已变化，请保存原图。");
}
async function createFilmProject() {
  if (creatingFilm || !sessionReady || !checkedFilm("consent")) return;
  creatingFilm = true;
  estimateFilm();
  try {
    const a = filmPlan(),
      refs = studioRefs();
    const title = valueOfFilm("title"),
      story = valueOfFilm("story");
    if (!title || (!story && !checkedFilm("manual"))) throw Error("请填写片名和剧情。");
    if ([a.budget, ...Object.values(a.costs)].some((x) => x < 0)) throw Error("预算和单价不能为负。");
    const chat = a.text ? filmProvider("chat") : undefined;
    const image = a.needs.length ? filmProvider("img") : undefined;
    if ([chat, image].some((p) => p && (!p.url || !p.model))) {
      film("connections").open = true;
      throw Error("请设置本次使用的分镜和图片连接，可点「载入当前分镜连接」。");
    }
    const segments = checkedFilm("manual")
      ? valueOfFilm("scripts")
          .split(/^\s*===\s*$/m)
          .map((s) => ({ prompt: s.trim().replace(/^\[切场\]\s*/, ""), cut: s.trim().startsWith("[切场]") }))
      : undefined;
    if (segments && (segments.length !== a.count || segments.some((s) => !s.prompt)))
      throw Error("请填写 " + a.count + " 段剧本，各段用单独一行 === 隔开。");
    if (!queuedFilm) queuedFilm = crypto.randomUUID();
    const id = queuedFilm;
    studioNotice("正在核对预设、素材和授权…");
    const inputs = await photoInputs(refs);
    if (queuedFilm !== id || !checkedFilm("consent")) throw Error("参数发生了变更，请重新确认。");
    const result = await post(filmEndpoint, {
      ...a,
      title,
      story,
      segments,
      chat,
      image,
      refs: inputs,
      labels: refs.map((x) => x.label || x.role),
      id,
      authorize: true,
    });
    currentProject = result.id;
    dirtyFilm();
    studioNotice("项目已登记，关页后由后台继续执行。");
    await refreshStudio();
    $(".body").scrollTop = 0;
  } finally {
    creatingFilm = false;
    estimateFilm();
  }
}

function stopStudioWatch() {
  clearTimeout(projectWatch);
  projectSeq++;
  sessionReady = false;
}
const filmTime = (s) => String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
function filmTextDownload(p, format) {
  let text = "";
  if (format === "srt") {
    text = p.subtitles;
    if (!text) throw Error("尚未填写字幕，可在各段内编辑。");
  } else
    text = [
      p.title,
      p.outline,
      ...p.clips.map((x, i) => "第 " + (i + 1) + " 段 · " + filmTime(x.start) + "\n" + x.prompt),
    ].join("\n\n");
  const url = URL.createObjectURL(new Blob(["\ufeff", text], { type: "text/plain;charset=utf-8" }));
  const a = element("a");
  a.href = url;
  a.download = p.title + "." + format;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
function renderFilm(p) {
  const container = film("project"),
    base = "/__h3/api/studio/projects/" + p.id + "/media/";
  const expanded = new Set(Array.from(container.querySelectorAll("details[open]"), (x) => x.dataset.id));
  const title = element("div", "field-head");
  title.append(element("strong", "", p.title), element("span", "hint", p.done + " / " + p.total + " 段"));
  const progress = element("progress");
  progress.value = p.done;
  progress.max = p.total;
  progress.setAttribute("aria-label", "拍摄进度");
  const info = element("div", "card");
  info.append(
    title,
    progress,
    element(
      "p",
      "film-info",
      p.control === "cancel" ? "正在取消…" : p.control === "pause" ? "等待在途任务结束后暂停…" : p.message,
    ),
    element(
      "p",
      "hint",
      p.source +
        " · " +
        p.preset +
        " · " +
        (p.totalSeconds || p.shotSeconds * p.total) +
        " 秒 · 请求 " +
        p.used +
        " / " +
        p.limit +
        (p.budget ? " · 预计已占 " + p.spent + " / " + p.budget : " · 按次数限制"),
    ),
  );
  if (p.report) info.append(element("p", "hint", "最近一次视觉复核 · " + p.report));
  const actions = element("div", "film-actions");
  function link(key, label, download = true) {
    const a = element("a", "btn sm", label);
    a.href = base + key + (download ? "?download" : "");
    if (download) a.download = "";
    return a;
  }
  const createPlayer = (key) => {
    const video = element("video");
    video.controls = true;
    video.playsInline = true;
    video.preload = "none";
    video.src = base + key;
    return video;
  };
  async function act(action, data = {}) {
    if (currentProject !== p.id || filmWatchBusy) return;
    filmWatchBusy = true;
    try {
      await post(filmEndpoint + "/" + p.id + "/action", { action, revision: p.revision, ...data });
      if (action === "delete") currentProject = "";
      studioNotice();
      await refreshStudio();
    } finally {
      filmWatchBusy = false;
    }
  }
  if (p.master) {
    const player = createPlayer(p.master);
    const cover = p.clips[0].takes[p.clips[0].selected]?.tail;
    if (cover) player.poster = base + cover;
    info.append(player, link(p.master, "下载完整 MP4"));
    if (cover) info.append(link(cover, "下载封面帧"));
  }
  if (p.active) actions.append(filmButton("暂停后续", () => act("pause")));
  if (p.active || p.job)
    actions.append(
      filmButton(
        "取消任务",
        () => window.confirm("尝试取消在途任务，已发生的费用不会退回。") && act("cancel"),
        "danger",
      ),
    );
  if (!p.active) {
    if (p.pending) {
      const pending = p.pending;
      info.append(element("p", "hint", "核对请求 " + pending.key + " · " + pending.kind));
      if (pending.kind === "video")
        actions.append(
          filmButton("关联上游任务号", () => {
            const id = window.prompt("请输入上游已受理的原任务号");
            if (id) return act("link", { job: id.trim() });
          }),
        );
      actions.append(
        filmButton(
          "已核对，解除冻结",
          () =>
            window.confirm("确认已查过上游记录？解除后可重新提交，可能产生额外费用。") &&
            act("ack", { confirm: true }),
          "danger",
        ),
      );
    } else {
      if (!p.master && p.phase !== "cancelled")
        actions.append(filmButton(p.job ? "继续查询" : "继续制作", () => act("resume"), "primary"));
      if (p.clips.every((c) => c.takes[c.selected] && !c.stale))
        actions.append(filmButton("仅重新合片", () => act("export"), "soft"));
      if (p.used < 100)
        actions.append(
          filmButton("追加上限", () => {
            const rawCount = window.prompt("追加多少次请求？本项目最多 100 次。", "1");
            if (rawCount === null) return;
            const count = Number(rawCount);
            if (!Number.isInteger(count) || count < 1) throw Error("请输入正整数次追加量。");
            let budget = 0;
            if (p.budget) {
              const rawBudget = window.prompt("追加多少预算？", "0");
              if (rawBudget === null) return;
              budget = Number(rawBudget);
              if (!Number.isFinite(budget) || budget < 0) throw Error("追加预算无效。");
            }
            return act("extend", { count, budget });
          }),
        );
    }
  }
  actions.append(
    filmButton("导出分镜", () => filmTextDownload(p, "txt")),
    filmButton("字幕 SRT", () => filmTextDownload(p, "srt")),
  );
  if (!p.active && !p.pending && !p.job)
    actions.append(
      filmButton(
        "删除项目",
        () => window.confirm("删除该项目的全部片段、成片和凭据？此操作不可撤销。") && act("delete"),
        "danger",
      ),
    );
  info.append(actions);
  const detail = (label, id) => {
    const d = element("details", "fold");
    d.dataset.id = id;
    d.open = expanded.has(id);
    d.append(element("summary", "", label));
    const body = element("div", "fold-body");
    d.append(body);
    return [d, body];
  };
  const [plan, body] = detail("大纲、素材与请求记录", "plan");
  body.append(
    element("p", "film-text", p.outline || "等待大纲"),
    element("p", "hint", [p.model, p.drawing].filter(Boolean).join(" · ")),
  );
  const thumbs = element("div", "film-thumbs");
  p.images.forEach((x) => {
    const a = link(x.key, "");
    a.className = "";
    const img = element("img");
    img.src = base + x.key;
    img.alt = x.label;
    a.append(img, element("span", "", x.label));
    thumbs.append(a);
  });
  body.append(thumbs);
  for (const [i, x] of p.exports.entries())
    body.append(link(x.file, "成片版本 " + (i + 1) + " · " + new Date(x.at).toLocaleString()));
  const kindNames = { text: "分镜或复核", images: "图片", video: "视频" };
  const stateNames = {
    done: "完成",
    accepted: "已接单",
    pending: "待核对",
    acknowledged: "已核对",
    linked: "已关联",
    archived: "已归档",
    failed: "失败",
    cancelled: "已取消",
    rejected: "已拒绝",
  };
  body.append(
    element(
      "p",
      "film-text",
      p.log
        .map((x) =>
          [
            kindNames[x.kind],
            x.clip >= 0 ? "第 " + (x.clip + 1) + " 段" : "",
            stateNames[x.status] || x.status,
            x.job || "",
            new Date(x.at).toLocaleTimeString(),
          ]
            .filter(Boolean)
            .join(" · "),
        )
        .join("\n"),
    ),
  );
  const overviewCol = element("div", "film-overview-col");
  overviewCol.append(info, plan);
  const clipsCol = element("div", "film-clips-col");
  const clipsHead = element("div", "film-clips-head");
  clipsHead.append(
    element("strong", "", "分镜片段"),
    element("span", "hint", p.done + " / " + p.total + " 已完成"),
  );
  const clipsGroup = element("div", "fold-group");
  clipsCol.append(clipsHead, clipsGroup);
  const editable = !p.active && !p.pending && !p.job;
  p.clips.forEach((clip, i) => {
    const take = clip.takes[clip.selected];
    const label = clip.stale
      ? "待核对"
      : take
        ? "已完成 · V" + (clip.selected + 1)
        : clip.prompt
          ? "待拍摄"
          : "待分镜";
    const d = element("details", "fold");
    d.dataset.id = "c" + i;
    d.open = expanded.has("c" + i);
    const sum = element("summary");
    const sumRow = element("span", "film-clip-summary");
    const sumTime = element("span", "film-clip-time");
    sumTime.append(
      element("span", "film-clip-idx", "#" + String(i + 1).padStart(2, "0")),
      filmTime(clip.start) + " – " + filmTime(clip.start + clip.seconds),
    );
    sumRow.append(
      sumTime,
      element("span", "film-clip-badge " + (clip.stale ? "is-warn" : take ? "is-done" : clip.prompt ? "is-ready" : ""), label),
    );
    sum.append(sumRow);
    const b = element("div", "fold-body");
    d.append(sum, b);
    if (take) {
      const video = createPlayer(take.key);
      if (take.tail) video.poster = base + take.tail;
      d.addEventListener("toggle", () => {
        if (!d.open) video.pause();
      });
      b.append(video);
      const row = element("div", "film-actions");
      row.append(link(take.key, "下载片段"));
      if (take.tail) row.append(link(take.tail, "保存尾帧"));
      b.append(row);
    }
    if (editable && (clip.takes.length > 1 || (!take && clip.takes.length))) {
      const versions = element("div", "film-actions");
      clip.takes.forEach((x, k) => {
        if (k !== clip.selected)
          versions.append(
            link(x.key, "下载 V" + (k + 1)),
            filmButton("恢复 V" + (k + 1), () => act("select", { index: i, take: k })),
          );
      });
      b.append(versions);
    }
    if (!editable) {
      b.append(element("p", "film-text", clip.prompt || "等待分镜生成"));
      clipsGroup.append(d);
      return;
    }
    if (clip.stale) b.append(filmButton("已检查，保留当前衔接", () => act("keep", { index: i }), "soft"));
    if (take && !take.tail && !take.skipFrame)
      b.append(filmButton("跳过提帧，下段切场", () => act("skip-frame", { index: i })));
    const script = element("textarea");
    script.rows = 5;
    script.value = clip.prompt;
    script.setAttribute("aria-label", "第 " + (i + 1) + " 段分镜");
    const cut = element("input");
    cut.type = "checkbox";
    cut.checked = clip.cut;
    cut.disabled = !p.inspect || i === 0;
    const tag = element("label", "check-row");
    tag.append(cut, "切场，不接上一段尾帧");
    b.append(
      script,
      tag,
      filmButton(
        take ? "重拍这一段 · 消耗额度" : "保存分镜",
        () => {
          if (take && !window.confirm("重拍本段？旧版将保留，未确认的后续衔接将停下来复核。")) return;
          return act(take ? "retake" : "edit", { index: i, prompt: script.value, cut: cut.checked, confirm: true });
        },
        "soft",
      ),
    );
    const caption = element("input");
    caption.value = clip.caption;
    caption.maxLength = 300;
    caption.placeholder = "本段字幕，如 [1-5s] 末班车到了";
    caption.setAttribute("aria-label", "第 " + (i + 1) + " 段字幕");
    b.append(
      element("div", "film-clip-divider"),
      caption,
      element("p", "hint", "不写时间则显示前 6 秒。修改后可仅重新合片，不用重拍。"),
      filmButton("保存字幕", () => act("caption", { index: i, caption: caption.value })),
    );
    clipsGroup.append(d);
  });
  container.replaceChildren(overviewCol, clipsCol);
}
async function refreshStudio(quiet = false) {
  if (!dialog.open || selectedTab !== "studio" || !status?.authenticated) return;
  const seq = ++projectSeq;
  clearTimeout(projectWatch);
  const live = () => dialog.open && selectedTab === "studio" && projectSeq === seq;
  refreshThumbs();
  setFilmPresets();
  if (!status.studioReady) {
    sessionReady = false;
    film("health").dataset.state = "unready";
    film("health").textContent =
      "后台未配置。长片需要站点口令、D1、R2 和媒体进程。可先规划，设置口令后可拉取模型和单独生图。";
    estimateFilm();
    return;
  }
  try {
    const list = await request(filmEndpoint);
    if (!live()) return;
    sessionReady = true;
    film("health").dataset.state = list.online ? "online" : "offline";
    film("health").textContent = list.online
      ? "后台最近在线 · 可关页继续"
      : "后台尚未签到 · 已提交项目将在媒体进程启动后处理";
    if (!quiet) {
      film("list").replaceChildren(
        new Option("＋ 新建长片", ""),
        ...list.items.map(
          (x) =>
            new Option(x.title + (x.active ? " · 进行中" : x.phase === "done" ? " · 已完成" : " · 待处理"), x.id),
        ),
      );
      if (currentProject && !list.items.some((x) => x.id === currentProject)) currentProject = "";
      film("list").value = currentProject;
    }
    film("editor").hidden = !!currentProject;
    film("project").hidden = !currentProject;
    if (!currentProject) {
      projectView = null;
      film("project").replaceChildren();
      return;
    }
    const p = await request(filmEndpoint + "/" + currentProject);
    if (!live() || p.id !== currentProject) return;
    if (!quiet || projectView?.revision !== p.revision || p.control !== projectView?.control) renderFilm(p);
    projectView = p;
    if (!p.active && quiet && film("list").selectedOptions[0])
      film("list").selectedOptions[0].textContent = p.title + (p.phase === "done" ? " · 已完成" : " · 待处理");
  } catch (e) {
    if (live()) studioNotice(e.message, true);
  } finally {
    if (live()) {
      estimateFilm();
      if (currentProject && projectView?.active) projectWatch = setTimeout(() => refreshStudio(true), 6000);
    }
  }
}
function initStudio() {
  const resetCustom = bindCatalog($("#custom-catalog"), customAiUrl, customAiKey, customAiModel, () => "chat");
  customAiClear.addEventListener("click", resetCustom);
  const resetChat = bindCatalog(
    film("chat-catalog"),
    film("chat-url"),
    film("chat-key"),
    film("chat-model"),
    () => "chat",
  );
  const resetImage = bindCatalog(film("img-catalog"), film("img-url"), film("img-key"), film("img-model"), () =>
    valueOfFilm("type"),
  );
  const run = (fn) => async () => {
    try {
      await fn();
    } catch (e) {
      studioNotice(e.message, true);
    }
  };
  film("refresh").onclick = () => {
    studioNotice();
    void refreshStudio();
  };
  film("list").onchange = () => {
    currentProject = film("list").value;
    projectView = null;
    film("project").replaceChildren();
    studioNotice();
    void refreshStudio();
  };
  film("editor").addEventListener("input", (e) => {
    if (e.target !== film("consent")) dirtyFilm();
    estimateFilm();
  });
  film("type").onchange = () => {
    const ark = valueOfFilm("type") === "seedream";
    film("img-url").value = ark ? "https://ark.cn-beijing.volces.com/api/v3" : "https://api.openai.com/v1";
    film("img-key").value = "";
    film("img-model").value = ark ? "doubao-seedream-5-5-261028" : "";
    resetImage();
    dirtyFilm();
    estimateFilm();
  };
  film("forget").onclick = () => {
    film("img-key").value = film("chat-key").value = "";
    resetChat();
    resetImage();
    dirtyFilm();
    estimateFilm();
  };
  film("read-chat").onclick = run(async () => {
    const conf = await readChatSettings();
    film("chat-url").value = conf.apiUrl || "";
    film("chat-key").value = conf.apiKey || "";
    film("chat-model").value = compileModel.value === "fast" && conf.fastModel ? conf.fastModel : conf.model || "";
    resetChat();
    dirtyFilm();
    estimateFilm();
  });
  film("draw").onclick = run(async () => {
    film("draw").disabled = true;
    try {
      await drawFilmPhoto();
    } finally {
      film("draw").disabled = false;
    }
  });
  film("parts").onclick = run(() => {
    const a = filmPlan();
    const text = [];
    for (const [i, part] of scriptParts.entries()) {
      const needSplit = a.seconds === 15 || (a.shortPreset && i >= 4 && i < 8);
      if (needSplit) {
        const halves = splitSubParts(part.text);
        if (halves.length !== 2)
          throw Error("第 " + (i + 1) + " 部分未包含两个完整半段。15 秒模式要求每个分部拆成两半，中文整段可选择 30 秒。");
        text.push(...halves);
      } else {
        text.push(part.text);
      }
    }
    if (!text.length || text.length !== a.count)
      throw Error("分部数量不匹配。15 秒模式要求每个分部有两个完整半段，中文整段可选择 30 秒。");
    film("scripts").value = text.join("\n===\n");
    dirtyFilm();
    estimateFilm();
  });
  film("create").onclick = run(createFilmProject);
  film("import").onclick = importStory;
  $("#to-studio").onclick = () => {
    currentProject = "";
    selectTab("studio");
    importStory();
  };
}

  loadPrefs();
  initStudio();
  loadCachedPresets();
  loadHistory();
  loadPendingSubmissions();
  renderComposer();
  renderLibrary();
  pendingGalleryHandoff = parseGalleryHandoff();
  consumeGalleryHandoff();
  void refreshStatus();
})();
