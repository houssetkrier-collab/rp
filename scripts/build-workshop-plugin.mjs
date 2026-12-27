// Build a standalone, readable (unminified, unobfuscated) RP-Hub Workshop plugin
// from houssetkrier-collab/rp v4.0.0 + bug fixes for https://update.rph.mornye.uk
import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const studioSrc = resolve(process.argv[2] || join(root, "../rph-h3-worker"));
const req = createRequire(join(studioSrc, "package.json"));
const { build } = createRequire(req.resolve("wrangler"))("esbuild");

const PLUGIN_ID = "rp-video-studio";
const PLUGIN_NAME = "RP 多平台视频工作台";
const PLUGIN_VERSION = "4.0.2";
const REQUIRES_API = 11;

const readUtf8 = (rel) => readFile(join(root, rel), "utf8").then((s) => s.replace(/\r\n/g, "\n"));

function sliceBetween(source, from, to, label) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start + from.length);
  if (start < 0 || end < 0) throw new Error("Missing source slice anchor: " + label);
  return source.slice(start, end);
}

function applyPatches(source, list) {
  let out = source;
  for (const [find, replace, expected = 1] of list) {
    const pattern = typeof find === "string" ? null : new RegExp(find.source, find.flags.replace("g", "") + "g");
    const count = pattern ? [...out.matchAll(pattern)].length : out.split(find).length - 1;
    if (count !== expected) {
      throw new Error(`Patch mismatch (found ${count}, expected ${expected}): ${String(find).slice(0, 90)}`);
    }
    out = pattern ? out.replace(pattern, () => replace) : out.split(find).join(replace);
  }
  return out;
}

// 1. Compile scripts/workshop-runtime.ts (plus runninghub.ts, video-platforms.ts, video-catalog.mjs,
//    and H3ApiError/assertSafeExternalImageUrl/isMediaType/body helpers) into readable ES2022 JS.
const runtimeBuild = await build({
  plugins: [{
    name: "rp-workshop-runtime",
    setup(builder) {
      builder.onResolve({ filter: /^rp-runninghub$/ }, () => ({ path: join(root, "scripts/runninghub.ts") }));
      builder.onResolve({ filter: /^rp-platforms$/ }, () => ({ path: join(root, "scripts/video-platforms.ts") }));
      builder.onResolve({ filter: /^rp-catalog$/ }, () => ({ path: join(root, "scripts/video-catalog.mjs") }));
      builder.onResolve({ filter: /^\.\/(h3-client|body|types)\.ts$/ }, (args) => ({
        path: join(studioSrc, "src", args.path.slice(2)),
      }));
    },
  }],
  entryPoints: [join(root, "scripts/workshop-runtime.ts")],
  absWorkingDir: root,
  platform: "browser",
  target: "es2022",
  charset: "utf8",
  format: "iife",
  globalName: "RPWorkshopRuntime",
  bundle: true,
  minify: false,
  keepNames: true,
  write: false,
});
const compiledRuntime = runtimeBuild.outputFiles[0].text.trimEnd();

// 2. Extract RP-Hub context readers and H3 preset toggle from page/adapter/rp-hub-v2.js.
const adapterSource = await readUtf8("page/adapter/rp-hub-v2.js");
const readers = sliceBetween(
  adapterSource,
  "    const H3_PRESET_NAME = ",
  "    const h3Context = {",
  "adapter H3 readers & h3Preset"
);

// 3. Patch page/h3-video.js for RP-Hub Workshop SDK environment while keeping every AI prompt function identical.
const rawDrawer = await readUtf8("page/h3-video.js");
const studioHtmlStart = '          <section id="studio" role="tabpanel" aria-labelledby="studio-tab" hidden>';
const studioHtmlEnd = '\n          <section id="compose"';
const studioHtmlChunk = sliceBetween(rawDrawer, studioHtmlStart, studioHtmlEnd, "studio HTML section");
const studioJsStart = "  // Long-form studio shares the existing drawer, site authorization and H3 preset selector.";
const studioJsEnd = "\n  loadPrefs();";
const studioJsChunk = sliceBetween(rawDrawer, studioJsStart, studioJsEnd, "studio JS block");

const drawerPatches = [
  // Isolate Shadow DOM host ID & inline style ID so installing alongside legacy h3-video will not collide.
  ['  const rootId = "rph-h3-addon-root";\n', '  const rootId = "rp-video-studio-root";\n'],
  ['"rph-h3-inline-style"', '"rp-video-studio-inline-style"', 2],
  ['<h2 id="title">H3 视频</h2>', '<h2 id="title">多平台视频工作台</h2>'],
  ['aria-label="H3 视频工作台"', 'aria-label="多平台视频工作台"'],

  // Remove server-only long-form studio tab (requires dedicated D1 + FFmpeg media-runner not present on Workshop shells).
  ['          <button id="studio-tab" type="button" role="tab" aria-controls="studio" aria-selected="false" tabindex="-1">长片</button>\n', ""],
  [studioHtmlChunk, ""],
  ['                <button class="btn soft" id="to-studio" type="button">转制作长片</button>\n', ""],
  ['["compose", "studio", "library"]', '["compose", "library"]', 2],
  ['    if (selectedTab === "studio") setFilmPresets();\n', ""],
  ['      setFilmPresets();\n', "", 2],
  ['    stopStudioWatch();\n', "", 2],
  ['    if (selectedTab === "studio") void refreshStudio();\n', ""],
  ['    if (tab !== "studio") stopStudioWatch();\n', ""],
  [
    `      film("chat-key").value=film("img-key").value="";
      film("project").replaceChildren();
      film("drawn").replaceChildren();
      if (drawingUrl) { URL.revokeObjectURL(drawingUrl); drawingUrl = ""; }
      currentProject="";\n`,
    "",
  ],
  [studioJsChunk, ""],
  ["  initStudio();\n", ""],

  // Accurate Workshop storage & version wording: third-party keys live in ctx.storage (synced with RP-Hub cloud sync),
  // whereas native H3 card stays in host browser cookie.
  [
    '<span class="hint" id="rh-hint" hidden>直连 www.runninghub.cn。验证仅查询账户，生成视频按官方标准计费。</span>',
    '<span class="hint" id="rh-hint" hidden>经站点转发或直连 www.runninghub.cn。API Key 存入本插件存储并随 RP-Hub 云同步保存；验证仅查询账户，生成视频按官方标准计费。</span>',
  ],
  [
    '<input id="h3-card-code" type="password" placeholder="粘贴你的 H3 卡密（仅存当前浏览器）" autocomplete="off">',
    '<input id="h3-card-code" type="password" placeholder="粘贴你的 H3 卡密（原生 H3 仅存当前浏览器）" autocomplete="off">',
  ],
  [
    '<div class="hint">密钥仅用于指定接口。保存不会提交视频，实际使用按平台计费。</div>',
    '<div class="hint">密钥仅用于指定接口，存入本插件存储并随 RP-Hub 云同步保存（清除或卸载时移除）。保存不会提交视频，实际使用按平台计费。</div>',
  ],
  [
    `<p>用中转站时，请按服务商文档选择对应的视频接口和提交格式。</p>
                </details>`,
    `<p>用中转站时，请按服务商文档选择对应的视频接口和提交格式。</p>
                  <p>运行环境：原生 H3 需测试版 2026.11.30+；RunningHub 与多平台转发需测试版 2026.12.01.2+ 且登录云同步。第三方平台密钥会随 RP-Hub 云同步保存，原生 H3 卡密仍仅存当前浏览器。</p>
                </details>`,
  ],
  [
    'cardInput.placeholder = savedKey ? "已保存，留空可继续使用" : fixed ? "SecretId:SecretKey" : spec || rh ? "粘贴此平台的 API Key" : "粘贴你的 H3 卡密";',
    'cardInput.placeholder = savedKey ? "已保存，留空可继续使用" : fixed ? "SecretId:SecretKey（随云同步保存）" : spec || rh ? "粘贴此平台的 API Key（随云同步保存）" : "粘贴你的 H3 卡密（仅存当前浏览器）";',
  ],
  [
    'showNotice(spec ? "已保存视频配置。模型权限和参数将在提交时由平台确认。" : "连接验证通过，已保存至当前浏览器。");',
    'showNotice(spec ? "已保存视频配置（密钥随云同步保存）。模型权限和参数将在提交时由平台确认。" : rh ? "连接验证通过，RunningHub 密钥已保存（随云同步保存）。" : "连接验证通过，H3 配置已保存至当前浏览器。");',
  ],
  [
    'showNotice(status.cardConfigured ? "已清除本地配置，当前使用服务端默认配置。" : "已清除本地接口与卡密配置。");',
    'showNotice(status.cardConfigured ? "已清除已保存配置，当前使用服务端默认配置。" : "已清除已保存的接口与密钥配置。");',
  ],

  // Style Shadow DOM selects and modal confirmation dialogs to match RP-Hub theme.
  ["  document.body.append(host);\n", "  document.body.append(host);\n  styleControls(ui);\n"],

  // Route settings & history storage through Workshop ctx.storage / ctx.data (synced & cleaned on uninstall),
  // except reading the site's own sync password for same-origin proxy/gallery auth.
  [/localStorage\./, "store.", 20],
  ['return String(store.getItem(key) || "").trim();', 'return String(localStorage.getItem(key) || "").trim();'],

  // Bind adapter & nav entry to local Workshop SDK closures instead of window globals.
  ["window.RPHubExternal", "RPHubExternal", 5],
  ["  window.RPH_H3_OPEN = openDrawer;\n", "  h3.open = openDrawer;\n"],
  ['if (typeof window.RPH_H3_SET_BADGE === "function") window.RPH_H3_SET_BADGE(running);', 'if (typeof h3.setBadge === "function") h3.setBadge(running);'],

  // Recognize both official .generated-image-card and Workshop shell .rp-generated-image-frame; avoid text node pollution.
  ['      card: ".generated-image-card"\n', '      card: ".generated-image-card, .rp-generated-image-frame"\n'],
  [", .magic-h3-inline-card, .generated-image-card, [data-rph-h3-btn]", ", .magic-h3-inline-card, .generated-image-card, .rp-generated-image-frame, [data-rph-h3-btn]", 2],
  ['const dialogueImageSelector = ".generated-image-card img, .has-user-images img";', 'const dialogueImageSelector = ".generated-image-card img, .rp-generated-image-frame img, .has-user-images img";'],
  ['image.closest(".generated-image-card") ? "构图插图" : "场景环境"', 'image.closest(".generated-image-card, .rp-generated-image-frame") ? "构图插图" : "场景环境"'],
  ['      button.innerHTML = FILM_ICON_SVG + "<span>动起来</span>";\n', "      button.innerHTML = FILM_ICON_SVG;\n"],
  ['    .magic-h3-img-btn svg{width:13px;height:13px;flex:none}\n', '    .magic-h3-img-btn svg{width:13px;height:13px;flex:none}\n    .magic-h3-img-btn::after{content:"生成视频"}\n'],
  ['    .magic-h3-selection-pill svg{width:13px;height:13px;flex:none}\n', '    .magic-h3-selection-pill svg{width:13px;height:13px;flex:none}\n    .magic-h3-selection-pill[hidden]{display:none}\n'],
  ['const hasSrc = Boolean(img && (img.currentSrc || img.getAttribute("src")));', 'const hasSrc = Boolean(img && (img.currentSrc || img.getAttribute("src")) && img.complete && img.naturalWidth > 0);'],

  // Gallery auth cookie pre-flight & character normalization on RP-Hub Workshop shells.
  ["  async function prepareWorkspace() {\n    syncPresetToggleUi();\n", "  async function prepareWorkspace() {\n    syncPresetToggleUi();\n    void galleryAccess();\n"],
  ['      const response = await fetch("/image/api/library", { headers: { "x-rp-sync-password": readSitePassword() } });\n',
    '      await galleryAccess();\n      const response = await fetch("/image/api/library", { headers: { "x-rp-sync-password": readSitePassword() } });\n'],
  ['      if (!file && url) {\n        const image = await fetch(url.href, { redirect: "follow" });\n',
    '      if (!file && url) {\n        if (url.pathname.startsWith("/image/api/")) await galleryAccess();\n        const image = await fetch(url.href, { redirect: "follow" });\n'],
  ["galleryGroups.filter((group) => group.name === galleryCurrent)", "galleryGroups.filter((group) => normalizeGalleryChar(group.name) === galleryCurrent)"],
  ["galleryGroups.some((group) => group.name === galleryCurrent && group.images.length)", "galleryGroups.some((group) => normalizeGalleryChar(group.name) === galleryCurrent && group.images.length)", 2],

  // Replace full-page MutationObserver with throttled SDK chat-mutation event (fail-soft).
  [/  scanDom\(document\.body\);\n  new MutationObserver\(\(records\) => \{[\s\S]*?\n  \}\)\.observe\(document\.body, \{ childList: true, subtree: true, attributes: true, attributeFilter: \["class", "src"\] \}\);\n/,
    '  scanDom(document.body);\n  ctx.events.on("chat-mutation", ({ dirtyRows } = {}) => { try { for (const row of dirtyRows || []) scanDom(row); } catch (e) { ctx.log("扫描聊天节点失败", e); } });\n'],

  // Replace all browser confirm() calls with in-drawer modal ask().
  [
    '    if (submitting || ((status?.runninghubConfigured || Object.keys(status?.videoProfiles || {}).length) && !confirm("清除本浏览器保存的所有视频平台密钥和 H3 配置？历史成片将保留。"))) return;\n',
    '    if (submitting) return;\n    if ((status?.runninghubConfigured || Object.keys(status?.videoProfiles || {}).length) && !await ask(ui, "清除视频配置", "清除本插件保存的所有视频平台密钥（云同步副本会一并清除）和 H3 配置？历史成片记录将保留。")) return;\n',
  ],
  [
    '    if (!ids.length || !confirm("删除选中的 " + ids.length + " 条任务及成片？")) return;',
    '    if (!ids.length || !await ask(ui, "删除视频", "将删除选中的 " + ids.length + " 条任务记录及站点归档，删除后无法恢复。")) return;',
  ],
  [
    '      if (!confirm(promptMsg)) return;\n',
    '      if (!await ask(ui, "删除视频", promptMsg)) return;\n',
  ],

  // Strip ephemeral blob: URLs when persisting history; preserve resolved third-party direct video URLs on updates.
  [
    '  function videoStorageValue(key, value) {\n    if (key === "images" && Array.isArray(value) && value.some(ref => typeof ref === "string" && ref.startsWith("data:image/"))) return [];\n    return value;\n  }',
    '  function videoStorageValue(key, value) {\n    if (key === "images" && Array.isArray(value) && value.some(ref => typeof ref === "string" && ref.startsWith("data:image/"))) return [];\n    if ((key === "videoUrl" || key === "downloadUrl") && typeof value === "string" && value.startsWith("blob:")) return undefined;\n    return value;\n  }',
  ],
  [
    "      hasVideo,\n      hasPoster: Boolean(job.has_poster),\n",
    '      hasVideo,\n      hasPoster: Boolean(job.has_poster),\n      ...(data.videoUrl ? { videoUrl: data.videoUrl } : previous?.videoUrl ? { videoUrl: previous.videoUrl } : {}),\n      ...(data.downloadUrl ? { downloadUrl: data.downloadUrl } : previous?.downloadUrl ? { downloadUrl: previous.downloadUrl } : {}),\n',
  ],

  // Skip automatic R2 /persist polling for third-party jobs (direct playback/download in Workshop mode).
  [
    '    else if (status?.r2Enabled && updated.hasVideo && !saveChecks.has(id)) {',
    '    else if (status?.r2Enabled && updated.hasVideo && !thirdPartyJob(updated) && !saveChecks.has(id)) {',
  ],
  [
    '    return (active(job) && !isPollStopped(job)) || (status?.r2Enabled && job.status === "done" && job.hasVideo && !job.persisted &&',
    '    return (active(job) && !isPollStopped(job)) || (!thirdPartyJob(job) && status?.r2Enabled && job.status === "done" && job.hasVideo && !job.persisted &&',
  ],

  // Play & download third-party completed videos via resolved direct/blob URLs, with automatic hydration on reload.
  [
    `    if (job.hasVideo && !accountMismatch) {
      const video = document.createElement("video");
      video.controls = true;
      video.playsInline = true;
      video.preload = "metadata";
      video.dataset.src = mediaPath(job.id) + "?kind=video";
      if (job.hasPoster) video.dataset.poster = mediaPath(job.id) + "?kind=poster";`,
    `    const isThird = thirdPartyJob(job);
    const resolvedVideoUrl = isThird ? (job.videoUrl || "") : (mediaPath(job.id) + "?kind=video");
    const resolvedDownloadUrl = isThird ? (job.downloadUrl || job.videoUrl || "") : (mediaPath(job.id) + "?kind=video&download=1");
    if (job.hasVideo && !accountMismatch && isThird && !resolvedVideoUrl) {
      card.append(element("p", "hint", "正在获取该平台视频播放地址…"));
      if (!hydratedThirdParty.has(job.id)) {
        hydratedThirdParty.add(job.id);
        const headers = job.accountScope ? { "X-H3-Account-Scope": job.accountScope } : undefined;
        void request("/jobs/" + job.id, { headers }).then((result) => {
          if (localJobs.get(job.id) && !jobActions.has(job.id)) { updateJob(result); renderLibrary(); }
        }).catch(() => {}).finally(() => { setTimeout(() => hydratedThirdParty.delete(job.id), 15_000); });
      }
    }
    if (job.hasVideo && !accountMismatch && resolvedVideoUrl) {
      const video = document.createElement("video");
      video.controls = true;
      video.playsInline = true;
      video.preload = "metadata";
      video.dataset.src = resolvedVideoUrl;
      if (job.hasPoster && !isThird) video.dataset.poster = mediaPath(job.id) + "?kind=poster";`,
  ],
  [
    `    if (job.hasVideo && !accountMismatch) {
      const link = element("a", "btn sm", "下载");
      link.href = mediaPath(job.id) + "?kind=video&download=1";
      link.download = "";
      actions.append(link);
      if (status?.r2Enabled && !job.persisted) actionButton(archiveFailed ? "重试归档 R2" : "存到 R2", "soft", () => runJobAction(job, "persist"));
    } else if (job.hasVideo && accountMismatch && status?.r2Enabled && !job.persisted) {
      actionButton("存到 R2", "soft", () => runJobAction(job, "persist"), "persist", true);
    }`,
    `    if (job.hasVideo && !accountMismatch && resolvedDownloadUrl) {
      const link = element("a", "btn sm", "下载");
      link.href = resolvedDownloadUrl;
      link.download = "";
      if (/^https:\\/\\//i.test(resolvedDownloadUrl)) { link.target = "_blank"; link.rel = "noopener noreferrer"; }
      actions.append(link);
      if (status?.r2Enabled && !job.persisted && !isThird) actionButton(archiveFailed ? "重试归档 R2" : "存到 R2", "soft", () => runJobAction(job, "persist"));
    } else if (job.hasVideo && accountMismatch && status?.r2Enabled && !job.persisted && !isThird) {
      actionButton("存到 R2", "soft", () => runJobAction(job, "persist"), "persist", true);
    }`,
  ],

  // Surface a clear message when cross-origin third-party CDN blocks canvas frame capture.
  [
    '      canvas.getContext("2d").drawImage(video, 0, 0);\n      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));',
    `      let blob;
      try {
        canvas.getContext("2d").drawImage(video, 0, 0);
        blob = await new Promise((resolve, reject) => {
          try { canvas.toBlob(resolve, "image/jpeg", 0.92); } catch (err) { reject(err); }
        });
      } catch {
        throw new Error("该平台视频直链未开放跨域截帧，请先下载视频或手工截取画面后作为参考图上传。");
      }`,
  ],

  // Remove legacy raw RPHubDB/rp_hub_settings IndexedDB fallback (Workshop SDK provides ctx.app.get('settings') via RPHubExternal).
  [
    `    if (!s) {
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
    }`,
    ""
  ],

  // Add hydratedThirdParty tracker next to saveChecks and enforce idle zero-network startup.
  [
    "  const saveChecks = new Map();\n",
    "  const saveChecks = new Map();\n  const hydratedThirdParty = new Set();\n",
  ],
  [
    "  void refreshStatus();\n})();",
    "  if (Array.from(localJobs.values()).some(active)) void refreshStatus();\n})();",
  ],
];

const patchedDrawer = applyPatches(rawDrawer, drawerPatches);

// 4. Verify zero native confirm/prompt/alert calls remain in the patched drawer.
if (/\b(?:window\.)?(?:confirm|prompt|alert)\s*\(/.test(patchedDrawer)) {
  const hit = patchedDrawer.match(/.{0,60}\b(?:window\.)?(?:confirm|prompt|alert)\s*\(.{0,60}/);
  throw new Error("Unexpected native dialog call remains: " + hit?.[0]);
}

// 5. Verify all AI prompt compilation functions, preset text, and recipe contents match page/h3-video.js byte-for-byte.
const SAME_FUNCTIONS = [
  "resolvePlanDuration", "mentionFor", "hasSceneDescription", "stripBalancedPanelDivs", "stripRpNoise", "rpPlainText",
  "extractStatusAnchors", "cleanRpText", "presetAspect", "directorFidelityRule", "buildDirectorSystemPrompt", "buildCompilationInput",
  "cleanCompiledPrompt", "sanitizeOutOfRangeMentions", "splitSubParts", "directorSection", "parseDirectorPrompt", "lintDirectorPrompt",
  "isDirectorPrompt", "summarizeJobContinuity", "prepareVisionImages", "partInput", "formatDialogue",
  "detectPromptRefusal", "isH3BasePrompt", "parseDirectorShots", "parseShotTimestampSec",
];
function extractFn(source, name) {
  const start = source.search(new RegExp("\\n  (?:async )?function " + name + "\\("));
  if (start < 0) throw new Error("Missing function: " + name);
  const firstLine = source.slice(start, source.indexOf("\n", start + 1));
  return firstLine.trimEnd().endsWith("}") ? firstLine : source.slice(start, source.indexOf("\n  }\n", start) + 5);
}
const comparableOriginal = rawDrawer.split("window.RPHubExternal").join("RPHubExternal");
for (const name of SAME_FUNCTIONS) {
  if (extractFn(comparableOriginal, name) !== extractFn(patchedDrawer, name)) {
    throw new Error("Prompt logic diverged from upstream in function: " + name);
  }
}
const presetOrig = sliceBetween(comparableOriginal, "  const DEFAULT_RPHUB_PRESET = [", '].join("\\n");', "preset orig");
const presetOut = sliceBetween(patchedDrawer, "  const DEFAULT_RPHUB_PRESET = [", '].join("\\n");', "preset out");
if (presetOrig !== presetOut) throw new Error("DEFAULT_RPHUB_PRESET diverged from upstream");

// 6. Assemble the final self-contained, readable RP-Hub Workshop single-file plugin.
const head = `// ${PLUGIN_NAME} v${PLUGIN_VERSION}（RP-Hub 创意工坊插件）
// 来源与协议：改编自 houssetkrier-collab/rp v4.0.0（CC BY-NC 4.0，署名-非商业性使用，严禁商用），
// 原版 RP-Hub 前端版权归 STA1N156 所有。
//
// 功能概览：
// - 运行环境：原生 H3 模式需 RP-Hub 测试版 2026.11.30+；RunningHub 与多平台转发（/api/rp-userscript-proxy）需测试版 2026.12.01.2+ 且登录云同步。
// - 存储说明：第三方视频平台配置与密钥保存于本插件存储（ctx.storage，随 RP-Hub 云同步保存，清除或卸载时移除）；原生 H3 卡密仍仅存当前浏览器。
// - 保留原生 H3 卡密模式（复用测试版外壳 /__h3 接口与 R2 归档、角色片库、高光分镜卡、划词拍这段与双轨导演分镜）。
// - 新增 RunningHub 官方 API Key 模式（6 款模型，支持多模态参考）及 18 个视频服务与中转站接入
//   （OpenRouter、火山方舟、阿里云百炼、MiniMax、硅基流动、Vidu、PixVerse、腾讯云混元、Runway、Luma、
//    Grok/xAI、Google Gemini Omni、fal.ai、Replicate、WaveSpeedAI、/v1/videos、/v1/video/generations）。
// - 跨域请求智能走站点 /api/rp-userscript-proxy，付费下单单发防重复扣费；防重收据与长任务号映射持久存入 ctx.data。
// - 若同时安装旧版「H3 视频」插件，建议在模块管理中停用旧版以避免侧边栏与图片按钮重复。

(() => {
'use strict';
RPHubSDK.register({
    id: '${PLUGIN_ID}',
    name: '${PLUGIN_NAME}',
    version: '${PLUGIN_VERSION}',
    requiresApi: ${REQUIRES_API},
    async init(ctx) {
        const get = (name) => ctx.app.get(name);
        const rawFetch = (input, init) => ctx.requests.own(() => globalThis.fetch(input, init));
        const readSyncPassword = () => {
            try { return String(localStorage.getItem('rp_hub_sync_password_v1') || '').trim(); } catch (_) { return ''; }
        };

        // 将大体积视频历史、分镜草稿与角色视觉档案存入 ctx.data（IndexedDB，随云同步，卸载自动清理），小型配置存入 ctx.storage。
        const bigValues = new Map(await Promise.all(
            ['rph-h3-jobs-v2', 'rph-h3-script-drafts-v1', 'rp_hub_h3_visual_profiles_v1', 'rph-h3-subject-bible-v1']
                .map(async (key) => [key, await ctx.data.get(key).catch(() => null)])
        ));
        const store = {
            getItem: (key) => (bigValues.has(key) ? bigValues.get(key) ?? null : ctx.storage.get(key)),
            setItem(key, value) {
                const serialized = String(value);
                if (!bigValues.has(key)) return ctx.storage.set(key, serialized);
                if (bigValues.get(key) === serialized) return;
                bigValues.set(key, serialized);
                try {
                    Promise.resolve(ctx.data.set(key, serialized)).catch((error) => ctx.log('保存失败', key, error));
                } catch (error) {
                    ctx.log('保存失败', key, error);
                }
            },
            removeItem(key) {
                if (!bigValues.has(key)) return ctx.storage.remove(key);
                if (bigValues.get(key) == null) return;
                bigValues.set(key, null);
                try {
                    Promise.resolve(ctx.data.remove(key)).catch((error) => ctx.log('保存失败', key, error));
                } catch (error) {
                    ctx.log('保存失败', key, error);
                }
            }
        };

        // 内置多平台视频引擎（RunningHub + 18 平台协议 + 防重收据 + 客户端 /__h3 虚拟路由）。
        // 通过闭包注入受控 externalFetch，所有外部请求自动走单发防重扣费的 CORS 安全转发层。
        function buildWorkshopRuntime(fetch) {
${compiledRuntime}
            return RPWorkshopRuntime;
        }
        let activeExternalFetch = rawFetch;
        const runtime = buildWorkshopRuntime((...args) => activeExternalFetch(...args));
        activeExternalFetch = runtime.createExternalTransport(rawFetch, readSyncPassword, location.origin);
        const fetch = await runtime.createWorkshopRouter({
            rawFetch,
            store,
            data: ctx.data,
            readSyncPassword,
            addonVersion: '${PLUGIN_VERSION}',
            siteOrigin: location.origin,
            log: (...args) => ctx.log(...args)
        });

        const state = {
            closeNavigation: () => get('closeNavigation')?.(),
            currentView: { get value() { return get('currentView'); }, set value(view) { ctx.app.set('currentView', view); } }
        };

        const RPHubExternal = {
            get h3Preset() { return h3Preset; },
            h3Context: {
                character: () => readCharacterProfile(),
                user: () => readUserProfile(),
                scene: (index) => readScene(index),
                history: (anchor, limit, before) => readHistory(anchor, limit, before),
                worldInfo: (text) => readWorldInfo(text),
                presets: () => readEnabledPresets(),
                presetList: (fallbackName) => readPresetList(fallbackName),
                chatSettings() {
                    const live = readLiveChatSettings();
                    const endpoint = live?.apiUrl && globalThis.RPHubApiUtils?.buildApiEndpoint?.(live.apiUrl, 'chat/completions');
                    return endpoint ? { ...live, apiUrl: endpoint } : live;
                }
            }
        };

        const h3 = {};
        const nav = ctx.ui.addNavEntry({
            label: '视频工作台',
            iconPaths: ['M5.5 5h13A2.5 2.5 0 0121 7.5v9a2.5 2.5 0 01-2.5 2.5h-13A2.5 2.5 0 013 16.5v-9A2.5 2.5 0 015.5 5z', 'M10 9.5l5 2.5-5 2.5v-5z'],
            onClick: () => h3.open?.('compose')
        });
        h3.setBadge = (running) => nav.setLabel(running ? \`视频工作台（\${running}）\` : '视频工作台');

        let galleryAccessRequest = null;
        function galleryAccess() {
            galleryAccessRequest ||= rawFetch('/image/api/auth-status', { headers: { 'x-rp-sync-password': readSyncPassword() } })
                .catch(() => { galleryAccessRequest = null; });
            return galleryAccessRequest;
        }

        // Shadow DOM 内自绘下拉框与抽屉内确认框（匹配 RPH 深浅主题，不使用浏览器原生 confirm/alert）。
        const CONTROL_STYLES = \`
            select { display: none !important; }
            .pick {
                position: relative; min-height: 40px; width: 100%; min-width: 0; padding: 8px 28px 8px 10px; text-align: left;
                border: 1px solid var(--line-strong); border-radius: 10px; background: var(--field); color: var(--text); font-size: 14px; font-weight: 400;
                overflow: hidden; text-overflow: ellipsis; white-space: nowrap; transition: border-color .15s ease, box-shadow .15s ease;
            }
            .pick::after {
                content: ""; position: absolute; right: 11px; top: 50%; width: 6px; height: 6px;
                border-right: 1.6px solid var(--muted); border-bottom: 1.6px solid var(--muted); transform: translateY(-70%) rotate(45deg);
            }
            .pick[aria-expanded="true"] { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
            .ai-grid .pick { min-height: 34px; padding: 4px 26px 4px 8px; font-size: 12.5px; border-radius: 8px; }
            .pick[data-for="compile-model"], .pick[data-for="profile-variant"] { width: auto; max-width: 100%; min-height: 32px; padding: 4px 26px 4px 8px; font-size: 12.5px; }
            .pick-menu {
                position: absolute; z-index: 5; display: grid; padding: 4px; overflow-y: auto; overscroll-behavior: contain;
                border: 1px solid var(--line); border-radius: 12px; background: var(--surface); box-shadow: var(--shadow);
            }
            .pick-menu button {
                min-height: 34px; padding: 6px 10px; border: 0; border-radius: 8px; background: transparent;
                color: var(--text); font-size: 13px; text-align: left; white-space: nowrap;
            }
            .pick-menu button:hover, .pick-menu button:focus-visible { background: var(--surface-2); outline: none; }
            .pick-menu [aria-selected="true"] { background: var(--accent-soft); color: var(--accent); font-weight: 650; }
            .check-row input[type=checkbox] {
                appearance: none; -webkit-appearance: none; position: relative; flex: none; width: 34px; height: 20px; margin: 0;
                border-radius: 999px; background: var(--line-strong); cursor: pointer; transition: background .16s ease;
            }
            .check-row input[type=checkbox]::after {
                content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%;
                background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, .24); transition: transform .16s ease;
            }
            .check-row input[type=checkbox]:checked { background: var(--accent); }
            .check-row input[type=checkbox]:checked::after { transform: translateX(14px); }
            .dlg-item input[type=checkbox], .job input[type=checkbox] {
                appearance: none; -webkit-appearance: none; display: grid; place-items: center; flex: none; width: 18px; height: 18px; margin: 0;
                border: 1.5px solid var(--line-strong); border-radius: 6px; background: var(--field); cursor: pointer;
            }
            .dlg-item input[type=checkbox]:checked, .job input[type=checkbox]:checked { border-color: var(--accent); background: var(--accent); }
            .dlg-item input[type=checkbox]:checked::after, .job input[type=checkbox]:checked::after {
                content: ""; width: 9px; height: 5px; border-left: 2px solid #fff; border-bottom: 2px solid #fff; transform: translateY(-1px) rotate(-45deg);
            }
            input[type=checkbox]:disabled { opacity: .5; cursor: default; }
            .dlg-item .dlg-preview { font-weight: 400; }
            dialog.ask {
                inset: 0; margin: auto; width: min(320px, calc(100vw - 48px)); height: fit-content; max-height: none; padding: 18px;
                border: 1px solid var(--line); border-radius: 16px; gap: 10px;
            }
            dialog.ask[open] { display: grid; }
            dialog.ask h3 { font-size: 15.5px; }
            dialog.ask p { color: var(--text-2); font-size: 13px; }
            dialog.ask .row { justify-content: flex-end; margin-top: 4px; }
            dialog.ask .btn.primary { background: var(--error); color: #fff; }
            @media (max-width: 639px) {
                .pick { min-height: 44px; font-size: 16px; }
                .ai-grid .pick, .pick[data-for="compile-model"], .pick[data-for="profile-variant"] { min-height: 40px; font-size: 14px; }
                .pick-menu button { min-height: 40px; font-size: 14px; }
            }
        \`;
        let closeMenu = null;

        function openMenu(select, button, drawer) {
            const reopen = closeMenu?.owner !== select;
            closeMenu?.();
            if (!reopen) return;
            const menu = document.createElement('div');
            menu.className = 'pick-menu';
            menu.setAttribute('role', 'listbox');
            for (const option of select.options) {
                const item = document.createElement('button');
                item.type = 'button';
                item.setAttribute('role', 'option');
                item.setAttribute('aria-selected', String(option.selected));
                item.textContent = option.textContent;
                item.addEventListener('click', () => {
                    closeMenu();
                    button.focus();
                    if (select.value === option.value) return;
                    select.value = option.value;
                    select.dispatchEvent(new Event('input', { bubbles: true }));
                    select.dispatchEvent(new Event('change', { bubbles: true }));
                });
                menu.append(item);
            }
            drawer.append(menu);
            const at = button.getBoundingClientRect();
            const box = drawer.getBoundingClientRect();
            const below = box.bottom - at.bottom;
            const above = at.top - box.top;
            const up = below < Math.min(menu.scrollHeight, 280) + 12 && above > below;
            menu.style.left = at.left - box.left - drawer.clientLeft + 'px';
            menu.style.minWidth = at.width + 'px';
            menu.style.maxWidth = box.right - at.left - 8 + 'px';
            menu.style.maxHeight = Math.max(120, Math.min(280, (up ? above : below) - 12)) + 'px';
            menu.style[up ? 'bottom' : 'top'] = (up ? box.bottom - at.top : at.bottom - box.top) - drawer.clientTop + 4 + 'px';
            button.setAttribute('aria-expanded', 'true');
            (menu.querySelector('[aria-selected="true"]') || menu.firstElementChild)?.focus();
            const outside = (event) => {
                const path = event.composedPath();
                if (!path.includes(menu) && !path.includes(button)) closeMenu();
            };
            const onKey = (event) => {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    closeMenu();
                    button.focus();
                } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault();
                    const items = [...menu.children];
                    const next = items.indexOf(drawer.getRootNode().activeElement) + (event.key === 'ArrowDown' ? 1 : -1);
                    items[(next + items.length) % items.length]?.focus();
                }
            };
            const body = drawer.querySelector('.body');
            const moved = () => {
                if (Math.abs(button.getBoundingClientRect().top - at.top) > 1) closeMenu();
            };
            closeMenu = Object.assign(() => {
                menu.remove();
                button.setAttribute('aria-expanded', 'false');
                drawer.removeEventListener('pointerdown', outside, true);
                drawer.removeEventListener('keydown', onKey, true);
                body.removeEventListener('scroll', moved);
                closeMenu = null;
            }, { owner: select });
            drawer.addEventListener('pointerdown', outside, true);
            drawer.addEventListener('keydown', onKey, true);
            body.addEventListener('scroll', moved, { passive: true });
        }

        const canHookSelect = (() => {
            try {
                const probe = document.createElement('select');
                const desc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
                Object.defineProperty(probe, 'value', { configurable: true, get: () => desc.get.call(probe), set(v) { desc.set.call(probe, v); } });
                probe.value = '';
                return true;
            } catch (_) { return false; }
        })();

        function styleSelect(select, drawer) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'pick';
            button.dataset.for = select.id;
            button.setAttribute('aria-haspopup', 'listbox');
            button.setAttribute('aria-expanded', 'false');
            if (select.getAttribute('aria-label')) button.setAttribute('aria-label', select.getAttribute('aria-label'));
            const sync = () => {
                button.textContent = select.selectedOptions[0]?.textContent || '';
                button.disabled = select.disabled;
                button.hidden = select.hidden;
            };
            if (canHookSelect) {
                for (const name of ['value', 'selectedIndex']) {
                    const native = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, name);
                    Object.defineProperty(select, name, {
                        configurable: true,
                        get: () => native.get.call(select),
                        set(value) { native.set.call(select, value); sync(); }
                    });
                }
            }
            new MutationObserver(sync).observe(select, { childList: true, attributes: true, attributeFilter: ['disabled', 'hidden'] });
            select.addEventListener('change', sync);
            button.addEventListener('click', () => openMenu(select, button, drawer));
            select.before(button);
            sync();
        }

        function styleControls(root) {
            const drawer = root.querySelector('dialog');
            const style = document.createElement('style');
            style.textContent = CONTROL_STYLES;
            root.append(style);
            drawer.insertAdjacentHTML('afterend', '<dialog class="ask"><h3></h3><p></p><form method="dialog" class="row">'
                + '<button class="btn" value="">取消</button><button class="btn primary" value="ok">确认</button></form></dialog>');
            for (const select of root.querySelectorAll('select')) styleSelect(select, drawer);
            drawer.addEventListener('close', () => closeMenu?.());
        }

        function ask(root, title, text) {
            const box = root.querySelector('dialog.ask');
            box.querySelector('h3').textContent = title;
            box.querySelector('p').textContent = text;
            box.returnValue = '';
            box.showModal();
            return new Promise((resolve) => box.addEventListener('close', () => resolve(box.returnValue === 'ok'), { once: true }));
        }

${readers}
${patchedDrawer}
    }
});
})();
`;

const outDir = join(root, "dist");
await mkdir(outDir, { recursive: true });
const outFile = join(outDir, `${PLUGIN_ID}.js`);
await writeFile(outFile, head, "utf8");
const bytes = Buffer.byteLength(head, "utf8");
if (bytes > 2 * 1024 * 1024) throw new Error(`Plugin exceeds 2MB Workshop limit: ${bytes} bytes`);
console.log(`Built ${outFile} (${(bytes / 1024).toFixed(1)} KiB, ${head.split("\n").length} lines)`);
