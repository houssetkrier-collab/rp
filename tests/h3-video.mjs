import assert from "node:assert/strict";
import { timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { JSDOM } from "jsdom";

import worker from "../page/_worker.js";
import { Bucket, FixedLengthStream, HTMLRewriter } from "./platform.mjs";

const ADDON_JS = await readFile(new URL("../page/h3-video.js", import.meta.url), "utf8");
const VISUAL_PROFILES_KEY = "rp_hub_h3_visual_profiles_v1";
const { version: ADDON_VERSION } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const AUTH_COOKIE_NAME = "__h3_auth";
const MAX_IMAGE_BYTES = 20 * 1024 ** 2;
const MAX_VIDEO_BYTES = 64 * 1024 ** 2;
const PART_BYTES = 12 * 1024 ** 2;
const r2VideoKey = (id) => "rp-h3/jobs/" + id + "/video.mp4";
const r2PosterKey = (id) => "rp-h3/jobs/" + id + "/poster.webp";
const r2MetaKey = (id) => "rp-h3/jobs/" + id + "/meta.json";

crypto.subtle.timingSafeEqual = (a, b) => timingSafeEqual(new Uint8Array(a), new Uint8Array(b));
globalThis.FixedLengthStream = FixedLengthStream;
globalThis.HTMLRewriter = HTMLRewriter;

const origin = "https://worker.example";
const api = "/__h3/api";
const env = {
  H3_ACCESS_TOKEN: "pass + phrase",
  RP_SYNC_PASSWORD: "sync-only-pass",
  H3_CARD_CODE: "card-secret-123",
  H3_BASE_URL: "https://h3.example"
};
// 任务号一律是字符串；老数据里的数字任务号（见各处的数字 id）读出来也会变成字符串。
const id = "42";
const mediaPath = "/__h3/media/" + id;
const bytes = new TextEncoder().encode("0123456789");

function req(path, init) {
  return new Request(origin + path, init);
}

function jsonBody(value) {
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) };
}

const chatEndpoint = "https://chat.example/gateway/v1/chat/completions";
const chatKey = "browser-chat-key-123";
const chatSettings = {
  apiUrl: " https://chat.example/gateway/// ",
  apiKey: chatKey,
  model: "current-chat",
  fastModel: "fast-chat"
};
const portrait = {
  name: "standard_portrait",
  label: "15 秒竖屏",
  defaultSeconds: 15,
  durations: [15],
  width: 768,
  height: 1344,
  available: true,
  inputKind: "text",
  maxImages: 7,
  maxRefVideos: 2,
  maxRefAudios: 2
};
const landscape = {
  ...portrait,
  name: "plus_30",
  label: "30 秒横屏",
  defaultSeconds: 30,
  durations: [15, 30],
  width: 1184,
  height: 672
};

function message(content, { avatar = "", className = "centered-message-shell" } = {}) {
  return '<div class="' + className + '">' + avatar + '<div class="bubble-column"><div class="msg-bubble-glass">' +
    content + '</div><div class="message-action-bar"></div></div></div>';
}

function chatReply(content) {
  return Response.json({ choices: [{ message: { content } }] });
}

function directorUnit(summary, subject, tail, dialogue = "请等一下。") {
  return [
    "subject_definitions:", "<Subject 1>: " + subject,
    "summary: " + summary,
    "retention_analysis: Keep the coat and camera axis fixed.",
    "detailed_description: PART RULE: Hold the doorway.",
    "Speaker mapping: (S1) = <Subject 1>",
    "[Shot 1] At 00:00.000: The camera tracks toward the doorway. (S1) <d>[Chinese]" + dialogue + "</d>",
    "[Shot 4] At 00:11.000: " + tail,
    "overall_soundscape: A low breeze brushes the glass.",
    "non_diegetic_music: N/A"
  ].join("\n");
}

const settleAddon = () => new Promise((resolve) => setImmediate(resolve));

async function openAddon(t, {
  html = "",
  url = origin,
  initialTab = "compose",
  settings = chatSettings,
  fetchChat,
  setup,
  requireAuth = false,
  acceptPassphrase,
  cardConfigured = true,
  r2Enabled = true,
  externalMock = null
} = {}) {
  const dom = new JSDOM(html, { url, runScripts: "outside-only" });
  const { window } = dom;
  t.after(() => window.close());
  const calls = [];
  const storageReads = [];
  if (settings !== null) {
    window.RPHubStorage = {
      async getStoredValue(key) {
        storageReads.push(key);
        return settings;
      }
    };
  }
  if (externalMock) {
    window.RPHubExternal = externalMock;
  }
  window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.matchMedia = () => ({ matches: true });
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new window.Event("close"));
  };
  let unlocked = !requireAuth;
  let hasCard = cardConfigured;
  let activeBase = "https://h3.example";
  window.fetch = async (url, init = {}) => {
    const path = new URL(url, origin).pathname;
    calls.push({ url, path, init });
    if (path === api + "/status") {
      return Response.json({
        authRequired: requireAuth,
        authenticated: unlocked,
        cardConfigured: hasCard,
        cardSource: hasCard ? "local" : "none",
        baseUrl: activeBase,
        defaultBaseUrl: "https://h3.example",
        serverCardConfigured: false,
        r2Enabled,
        addonVersion: ADDON_VERSION
      });
    }
    if (path === api + "/auth") {
      if (JSON.parse(init.body).passphrase !== acceptPassphrase) {
        return Response.json({ error: { message: "口令不正确" } }, { status: 401 });
      }
      unlocked = true;
      return Response.json({ authenticated: true });
    }
    if (path === api + "/config") {
      if (init.method === "DELETE") {
        hasCard = false;
        activeBase = "https://h3.example";
        return Response.json({ ok: true, cardConfigured: false, cardSource: "none", baseUrl: activeBase, defaultBaseUrl: activeBase, serverCardConfigured: false });
      }
      const b = JSON.parse(init.body);
      hasCard = true;
      if (b.baseUrl) activeBase = b.baseUrl;
      return Response.json({
        ok: true, cardConfigured: true, cardSource: "local",
        baseUrl: activeBase, defaultBaseUrl: "https://h3.example",
        serverCardConfigured: false, presets: [portrait, landscape], source: "live"
      });
    }
    if (path === api + "/library") return Response.json({ r2Enabled: true, items: [], nextCursor: null, hasMore: false, totalCount: 0 });
    if (path === "/api/rp-image") return new Response(bytes, { headers: { "Content-Type": "image/png" } });
    if (path === api + "/presets") return Response.json({ presets: [portrait, landscape] });
    if (path === api + "/uploads") return Response.json({ ref: "uploaded-asset" });
    if (path === api + "/jobs") return Response.json({ job: { id, status: "done" } });
    return fetchChat(url, init);
  };
  setup?.(window);
  window.eval(ADDON_JS);
  const host = window.document.getElementById("rph-h3-addon-root");
  const ui = host.shadowRoot;
  const $ = (selector) => ui.querySelector(selector);
  if (initialTab) window.RPH_H3_OPEN(initialTab);
  await settleAddon();
  return {
    $, ui, host, window, calls, storageReads,
    clickMessage(selector) {
      window.document.querySelector(selector + " [data-rph-h3-btn]").click();
    }
  };
}

function withAuth(init = {}, secret = env.H3_ACCESS_TOKEN) {
  const headers = new Headers(init.headers);
  headers.set("x-rp-sync-password", secret);
  return { ...init, headers };
}

function makeContext() {
  return {
    pending: [],
    waitUntil(promise) { this.pending.push(promise); }
  };
}

function makeBucket() {
  return new class extends Bucket {
    parts = [];

    async createMultipartUpload(key, options) {
      const chunks = [];
      return {
        uploadPart: async (partNumber, chunk) => {
          chunks.push(chunk.slice());
          this.parts.push(chunk.length);
          return { partNumber, etag: String(partNumber) };
        },
        complete: async () => this.put(key, Buffer.concat(chunks), options),
        abort: async () => { chunks.length = 0; }
      };
    }
  }();
}

// 片库按 meta.json 存进 R2 的时间从新到旧排；测试里把这个时间固定下来，默认和任务号的大小一致。
const archiveTime = (jobId) => Date.UTC(2026, 9, 1, 0, 1) + Number(jobId) * 1000;
const libraryCursor = (jobId, time = archiveTime(jobId)) => time + "." + jobId;
function setArchiveTime(bucket, jobId, time = archiveTime(jobId)) {
  bucket.objects.get(r2MetaKey(jobId)).uploaded = new Date(time);
}

async function seedBucket(bucket, jobId = id, characterName = "", archivedAt) {
  const meta = {
    h3JobId: jobId,
    preset: "standard_portrait",
    prompt: "海边日落 " + jobId,
    characterName,
    width: 768,
    height: 1344,
    seconds: 15,
    hasPoster: false,
    videoKey: r2VideoKey(jobId),
    posterKey: null,
    createdAt: "2026-10-01T00:00:00Z",
    persistedAt: "2026-10-01T00:01:00Z"
  };
  await bucket.put(r2VideoKey(jobId), bytes, { httpMetadata: { contentType: "video/mp4" } });
  await bucket.put(r2MetaKey(jobId), JSON.stringify(meta));
  setArchiveTime(bucket, jobId, archivedAt);
  return meta;
}

test("the v2 addon is valid classic JS, has zero floating trigger, syncs light/dark theme, and respects site lock", async (t) => {
  assert.doesNotThrow(() => new Function(ADDON_JS));
  const { $, ui, host, window } = await openAddon(t, {
    html: '<div class="rp-sync-lock"></div>'
  });
  // Locked on initial open attempt -> dialog stays closed.
  assert.equal(ui.querySelector(".trigger"), null);
  assert.equal($("dialog").open, false);

  // Unlock site -> opens normally and syncs RP-Hub dark/light theme.
  window.document.querySelector(".rp-sync-lock").remove();
  window.RPH_H3_OPEN("compose");
  await settleAddon();
  assert.equal($("dialog").open, true);
  assert.equal(host.getAttribute("data-theme"), "light");
  window.document.documentElement.dataset.appTheme = "dark";
  window.dispatchEvent(new window.CustomEvent("rphub-theme-change", { detail: "dark" }));
  assert.equal(host.getAttribute("data-theme"), "dark");
});

test("native message button, image card button, h3video### inline card, and RP-Hub preset toggle", async (t) => {
  const presetStore = [];
  const externalMock = {
    version: 2,
    h3Preset: {
      name: "H3 视频分镜",
      get() {
        const item = presetStore.find((p) => p.name === "H3 视频分镜");
        return { available: true, exists: Boolean(item), enabled: Boolean(item && item.enabled), content: item?.content || "" };
      },
      ensure(content, enable = false) {
        let item = presetStore.find((p) => p.name === "H3 视频分镜");
        if (!item) { item = { name: "H3 视频分镜", content, enabled: enable }; presetStore.push(item); }
        return { available: true, exists: true, enabled: item.enabled, content: item.content };
      },
      setEnabled(next, content) {
        const info = this.ensure(content, next);
        const item = presetStore.find((p) => p.name === "H3 视频分镜");
        item.enabled = next;
        return { ...info, enabled: next };
      },
      openManager() { return true; }
    },
    h3Context: {
      anchors: { msgBar: ".message-action-bar", msgShell: ".centered-message-shell", msgBubble: ".msg-bubble-glass", msgBody: ".markdown-body", msgThinking: ".native-thinking-wrapper", msgAvatar: ".msg-avatar", row: "[data-chat-index]" },
      character: () => ({ id: "c1", name: "林晚", avatar: "/avatar.png", appearance: "外貌/设定：黑长直发，白衬衫。" }),
      user: () => ({ name: "阿明", description: "温和少年", avatar: "/user.png", person: "second" }),
      chatSettings: () => ({ apiUrl: chatSettings.apiUrl, apiKey: chatKey, model: "current-chat", fastModel: "fast-chat" }),
      scene: () => ({
        character: { id: "c1", name: "林晚", avatar: "/avatar.png", appearance: "外貌/设定：黑长直发，白衬衫。" },
        user: { name: "阿明", description: "温和少年", avatar: "/user.png", person: "second" },
        current: { role: "assistant", isSelf: false, speaker: "林晚", content: "<think>内部推理</think>她轻声说：别走。\n好感度：85\nh3video###@图片1 暖黄走廊里她伸手拉住衣角，低声说别走，缓慢推近她的眉眼。###" },
        preceding: [{ role: "user", isSelf: true, speaker: "阿明", content: "我转身准备离开房间。" }]
      })
    }
  };
  const html = '<div data-chat-index="1">' + message(
    '<div class="markdown-body">她轻声说：别走。\nh3video###@图片1 暖黄走廊里她伸手拉住衣角，低声说别走，缓慢推近她的眉眼。###' +
    '<div class="generated-image-card"><img src="/scene.png"></div></div>',
    { avatar: '<div class="msg-avatar"><img src="/avatar.png"></div>' }
  ) + "</div>";

  const { $, window, calls } = await openAddon(t, { html, externalMock });
  // Preset toggle defaults to OFF and registers NSFW-compatible preset when toggled ON.
  assert.equal($("#rphub-preset-bar").hidden, false);
  assert.equal($("#rphub-preset-toggle").checked, false);
  $("#rphub-preset-toggle").click();
  assert.equal(presetStore.length, 1);
  assert.equal(presetStore[0].enabled, true);
  assert.match(presetStore[0].content, /NSFW/);
  assert.match(presetStore[0].content, /h3video###/);

  // Native message bar button uses RP-Hub's own class without shadow wrapper.
  const msgBtn = window.document.querySelector(".message-action-bar [data-rph-h3-btn='msg']");
  assert.ok(msgBtn.classList.contains("message-action-button"));
  assert.equal(msgBtn.shadowRoot, null);

  // Inline h3video### card hydrated and primary button opens workbench for confirmation (does NOT submit).
  const inlineCard = window.document.querySelector(".magic-h3-inline-card");
  assert.ok(inlineCard);
  const confirmBtn = inlineCard.querySelector(".magic-h3-inline-btn.is-primary");
  assert.equal(confirmBtn.textContent, "打开工作台确认");
  confirmBtn.click();
  await settleAddon();
  assert.equal($("#prompt").value, "@图片1 暖黄走廊里她伸手拉住衣角，低声说别走，缓慢推近她的眉眼。");
  assert.equal(calls.some((c) => c.path.endsWith("/jobs")), false);
});

test("faithful AI compiler cleans noise, includes character/speaker context, sanitizes stray mentions, and supports custom standalone API", async (t) => {
  const html = '<div data-chat-index="1">' + message(
    '<div class="markdown-body"><div class="native-thinking-wrapper">私密推理</div>' +
    '<details><summary>状态栏</summary>好感度 99</details>' +
    '雨停了。她抬头望向天台，低声说：“陪我待一会儿。”' +
    '<div class="generated-image-card"><img src="/api/rp-image?key=rp-images%2Fcharacters%2Ftest%2Faaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"></div></div>',
    { avatar: '<img class="msg-avatar" src="/avatar.png">' }
  ) + "</div>";
  const outputs = [
    chatReply("@图片1 @图片9 雨后微风轻拂，暖光勾勒她抬头望向天台的侧脸，轻声说：“陪我待一会儿。”"),
    chatReply("@图片1 独立模型输出的忠实镜头。")
  ];
  const { $, window, clickMessage, calls } = await openAddon(t, {
    html,
    fetchChat(_url) { return outputs.shift(); }
  });
  clickMessage(".centered-message-shell .message-action-bar");
  await settleAddon();
  assert.doesNotMatch($("#prompt").value, /私密推理|好感度/);
  $("#compile").click();
  await settleAddon();

  // Stray @图片9 stripped gracefully without discarding the compiled prompt!
  assert.equal($("#prompt").value, "@图片1 雨后微风轻拂，暖光勾勒她抬头望向天台的侧脸，轻声说：“陪我待一会儿。”");
  assert.match($("#notice").textContent, /已自动清理 1 个未添加的参考标签/);
  const firstChat = calls.find((c) => c.url === chatEndpoint);
  const reqBody = JSON.parse(firstChat.init.body);
  assert.equal(reqBody.temperature, 0.3);
  assert.equal(reqBody.stream, true);
  assert.equal(firstChat.init.redirect, "follow");
  for (const rule of ["subject_definitions:", "<d>[Chinese]", "NSFW", "严禁凭空新增"]) {
    assert.ok(reqBody.messages[0].content.includes(rule), rule);
  }
  assert.match(reqBody.messages[1].content, /<本次必须忠实拍摄的原文>\n\[角色\] 雨停了/);
  assert.doesNotMatch(reqBody.messages[1].content, /私密推理|好感度/);

  // Enable independent custom storyboard API override -> hits custom URL/key/model instead of RP-Hub chat API.
  $("#custom-ai-enabled").checked = true;
  $("#custom-ai-url").value = "https://fast-custom.example/v1";
  $("#custom-ai-key").value = "custom-sk-999";
  $("#custom-ai-model").value = "gemini-2.5-flash";
  $("#custom-ai-enabled").dispatchEvent(new window.Event("change"));
  $("#compile").click();
  await settleAddon();
  assert.equal($("#prompt").value, "@图片1 独立模型输出的忠实镜头。");
  const customCall = calls.at(-1);
  assert.equal(customCall.url, "https://fast-custom.example/v1/chat/completions");
  assert.equal(new Headers(customCall.init.headers).get("Authorization"), "Bearer custom-sk-999");
  assert.equal(JSON.parse(customCall.init.body).model, "gemini-2.5-flash");
});

test("director compilation streams split UTF-8 deltas with live progress and accepts JSON responses", async (t) => {
  let stream;
  const sse = new Response(new ReadableStream({ start(controller) { stream = controller; } }), {
    headers: { "Content-Type": "text/event-stream; charset=utf-8" }
  });
  const fallback = "JSON 回退分镜：暖灯照亮窗沿。";
  const outputs = [sse, chatReply(fallback)];
  const { $, calls } = await openAddon(t, {
    setup(win) { win.TextDecoder = TextDecoder; },
    fetchChat() { return outputs.shift(); }
  });
  const original = "她打开窗户，风从门外吹进来。";
  $("#prompt").value = original;
  $("#compile").click();
  await settleAddon();

  const first = "subject_definitions:\n<Subject 1>: A woman turns.\n<d>[Chinese]风来了";
  const second = "。</d>";
  const encoder = new TextEncoder();
  const event = (content) => encoder.encode("data: " + JSON.stringify({ choices: [{ delta: { content } }] }) + "\r\n\r\n");
  const chunk = event(first);
  const cut = chunk.findIndex((byte) => byte >= 0x80) + 1;
  stream.enqueue(chunk.slice(0, cut));
  await settleAddon();
  stream.enqueue(chunk.slice(cut));
  await settleAddon();
  assert.equal($("#notice").textContent, "正在生成分镜… " + first.length + " 字");
  assert.equal($("#prompt").value, original);
  stream.enqueue(event(second));
  stream.enqueue(encoder.encode('data: {"choices":[{"finish_reason":"stop"}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":21,"completion_tokens":9}}\n\n'));
  stream.enqueue(encoder.encode("data: [DONE]\n\n"));
  stream.close();
  await settleAddon();
  assert.equal($("#prompt").value, first + second);
  assert.match($("#debug-meta").textContent, /finish_reason: stop.*21 \/ 9/);

  $("#undo-compile").click();
  assert.equal($("#prompt").value, original);
  $("#compile").click();
  await settleAddon();
  assert.equal($("#prompt").value, fallback);
  assert.deepEqual(calls.filter((call) => call.url === chatEndpoint).map(({ init }) => JSON.parse(init.body).stream), [true, true]);
});

test("B09 keeps a short truncated draft, continues the full protocol, and preserves undo", async (t) => {
  const original = "她从窗前转过身来。";
  const partial = "subj";
  const complete = directorUnit("Arrival", "A woman at the window.", "She turns from the light.");
  const truncated = (finish_reason) => Response.json({ choices: [{ message: { content: partial }, finish_reason }] });
  const outputs = [truncated("length"), chatReply(complete), truncated("max_tokens"), truncated("length")];
  const { $, window, calls } = await openAddon(t, { fetchChat: () => outputs.shift() });
  $("#prompt").value = original;
  $("#compile").click();
  await settleAddon();
  assert.equal($("#prompt").value, partial);
  assert.match($("#notice").textContent, /finish_reason: length.*已保留草稿/);
  assert.equal($("#refine-bar").hidden, false);
  assert.equal($("#refine-continue").hidden, false);
  $("#refine-continue").click();
  await settleAddon();
  const { messages } = JSON.parse(calls.at(-1).init.body);
  assert.match(messages[0].content, /continue the truncated director protocol.*complete finished protocol/);
  assert.ok(messages[1].content.endsWith("\n\n" + partial));
  assert.equal($("#prompt").value, complete);
  assert.equal($("#refine-continue").hidden, true);
  assert.equal($("#undo-compile").hidden, false);
  $("#undo-compile").click();
  assert.equal($("#prompt").value, partial);
  assert.equal($("#refine-continue").hidden, true);
  $("#prompt").value = original;
  $("#prompt").dispatchEvent(new window.Event("input"));
  $("#compile").click();
  await settleAddon();
  assert.match($("#notice").textContent, /finish_reason: max_tokens/);
  $("#undo-compile").click();
  assert.equal($("#refine-continue").hidden, true);
  $("#compile").click();
  await settleAddon();
  $("#prompt").value = original;
  $("#prompt").dispatchEvent(new window.Event("input"));
  assert.equal($("#refine-continue").hidden, true);
});

test("B08 extracts visual status from Vue and DOM turns without sending game stats as story", async (t) => {
  const raw = '<think><div class="status">当前地点：私密推理</div></think>' +
    '<div class="quest-hud"><b>状态栏</b> 当前地点：雨夜码头 服装状态：湿透的外套 好感度：99' +
    '<div>隐藏状态：private variable</div></div>\n天气：小雨\n天气: 小雨\n体力：85\n她在 R&amp;D 码头解开缆绳。';
  for (const live of [true, false]) {
    const turn = { index: 1, role: "assistant", speaker: "角色", content: raw };
    const { $, clickMessage, calls } = await openAddon(t, {
      html: '<div data-chat-index="1">' + message('<div class="markdown-body">' + raw + '</div>') + '</div>',
      externalMock: live ? { h3Context: { history: () => ({ messages: [turn] }) } } : null,
      fetchChat: () => chatReply("她在雨夜解开缆绳。")
    });
    clickMessage(".message-action-bar");
    await settleAddon();
    assert.equal($("#prompt").value, "她在 R&D 码头解开缆绳。");
    $("#compile").click();
    await settleAddon();
    const input = JSON.parse(calls.at(-1).init.body).messages[1].content;
    assert.match(input, /<当前场景与服装状态>\n当前地点：雨夜码头\n服装状态：湿透的外套\n天气：小雨\n\n/);
    assert.match(input, /<本次必须忠实拍摄的原文>\n\[角色\] 她在 R&D 码头解开缆绳。\n\n/);
    assert.doesNotMatch(input, /好感度|隐藏状态|private variable|体力|私密推理/);
  }
});

test("B01/B04/B12/B23/B24 use selected context, override portrait, and debug the redacted final request", async (t) => {
  const prefsKey = "rph-h3-compile-prefs-v2", customKey = "rph-h3-custom-ai-v1";
  const sitePass = "site-only-secret";
  const directorExtra = "Use tungsten light and avoid overhead shots.";
  const content = "她沿着码头走向灯塔，说话时回头。";
  const turn = { index: 1, content, speaker: "角色" };
  const worldArgs = [];
  const live = { presets: [
    { name: "灯光", content: "柔和天光 h3video###internal card###" },
    { name: "H3 视频分镜", content: "Recursive instructions" },
    { enabled: false, content: "Disabled instructions" }
  ] };
  let clipboard;
  const { $, window, calls } = await openAddon(t, {
    html: '<div id="app"></div>',
    externalMock: { h3Context: {
      history: () => ({ messages: [turn], worldInfo: "Unfiltered world" }),
      worldInfo(text) { worldArgs.push(text); return text?.includes("灯塔") ? "灯塔：顶层亮着绿灯。" : ""; }
    } },
    setup(win) {
      win.document.querySelector("#app").__vue_app__ = { _instance: { proxy: live } };
      win.localStorage.setItem("rp_hub_sync_password_v1", sitePass);
      win.localStorage.setItem(customKey, JSON.stringify({ omitTemp: true, maxTokens: 8192, useProxy: true }));
      Object.defineProperty(win.navigator, "clipboard", { value: { async writeText(value) { clipboard = value; } } });
    },
    fetchChat(_url, init) {
      const { apiKey } = JSON.parse(init.body);
      if (apiKey !== chatKey) return Response.json({ error: { message: "转发测试拒绝 " + apiKey } }, { status: 502 });
      return Response.json({ choices: [{ message: { content: "镜头推向灯塔。" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 37, completion_tokens: 11, completion_tokens_details: { reasoning_tokens: 3 } } });
    }
  });
  assert.equal($("#ctx-include-presets").checked, false);
  assert.equal($("#debug-box").hidden, true);
  $("#dlg-only-cur").click();
  $("#opt-resolution").value = "1280x720";
  $("#ctx-include-presets").checked = true;
  $("#ctx-include-presets").dispatchEvent(new window.Event("change"));
  $("#director-extra").value = directorExtra;
  $("#director-extra").dispatchEvent(new window.Event("input"));
  const prefs = JSON.parse(window.localStorage.getItem(prefsKey));
  assert.equal(prefs.directorExtra, directorExtra);
  assert.equal(prefs.includePresets, true);
  $("#compile").click();
  await settleAddon();

  const first = calls.at(-1);
  const { endpoint, apiKey, payload } = JSON.parse(first.init.body);
  assert.equal(first.path, api + "/chat-proxy");
  assert.equal(first.init.credentials, "same-origin");
  assert.equal(first.init.redirect, "error");
  assert.equal(new Headers(first.init.headers).get("x-rp-sync-password"), sitePass);
  assert.equal(endpoint, chatEndpoint);
  assert.equal(apiKey, chatKey);
  assert.equal(payload.model, chatSettings.model);
  assert.equal(Object.hasOwn(payload, "temperature"), false);
  assert.equal(payload.max_tokens, 8192);
  assert.ok(payload.messages[0].content.endsWith("\n" + directorExtra));
  const input = payload.messages[1].content;
  assert.match(input, /^<拍摄规格>\n[^\n]+画幅：横屏 16:9｜分辨率：1280×720/);
  assert.equal(worldArgs.at(-1), "[角色] " + content);
  assert.match(input, /<世界观与设定摘要>\n灯塔：顶层亮着绿灯。/);
  assert.match(input, /<RP-Hub 启用预设补充>\n\[灯光\] 柔和天光/);
  assert.doesNotMatch(input, /Unfiltered world|Recursive instructions|Disabled instructions|internal card/);
  assert.equal($("#debug-box").hidden, false);
  assert.deepEqual(JSON.parse($("#debug-payload").textContent), { endpoint, viaProxy: true, body: payload });
  assert.match($("#debug-meta").textContent, /current-chat.*proxy.*\d+ ms.*finish_reason: stop.*37 \/ 11 \/ 3/);
  $("#debug-copy").click();
  await settleAddon();
  assert.equal(clipboard, $("#debug-payload").textContent);
  assert.ok(!clipboard.includes(chatKey) && !clipboard.includes(sitePass));
  assert.doesNotMatch(clipboard, /apiKey|Authorization/);

  live.presets = null;
  $("#director-extra-clear").click();
  $("#custom-ai-enabled").checked = true;
  $("#custom-ai-url").value = "https://independent.example/v1";
  $("#custom-ai-key").value = "independent-api-secret";
  $("#custom-ai-model").value = "independent-model";
  $("#custom-ai-enabled").dispatchEvent(new window.Event("change"));
  $("#compile").click();
  await settleAddon();
  const second = JSON.parse(calls.at(-1).init.body);
  assert.equal(second.endpoint, "https://independent.example/v1/chat/completions");
  assert.equal(second.apiKey, "independent-api-secret");
  assert.equal(second.payload.model, "independent-model");
  assert.equal(second.payload.max_tokens, 8192);
  assert.equal(Object.hasOwn(second.payload, "temperature"), false);
  assert.doesNotMatch(second.payload.messages[0].content, /tungsten/);
  assert.doesNotMatch(second.payload.messages[1].content, /RP-Hub 启用预设补充/);
  assert.match($("#debug-meta").textContent, /接口未返回用量.*RP-Hub 启用预设不可用.*转发测试拒绝 \[已隐藏\]/);
  assert.doesNotMatch($("#debug-meta").textContent + $("#debug-payload").textContent + $("#notice").textContent, /independent-api-secret/);
  $("#custom-ai-clear").click();
  assert.equal($("#custom-ai-omit-temp").checked, false);
  assert.equal($("#custom-ai-max-tokens").value, "");
  assert.equal($("#custom-ai-proxy").checked, false);
  assert.equal(window.localStorage.getItem(customKey), null);
});

test("B01 selects individual RP-Hub presets and preserves full combined presets and worldbook without silent truncation", async (t) => {
  const legacy = "L".repeat(7200);
  const longWorld = "世".repeat(2600);
  let items = [
    { key: "lighting", name: "灯光", enabled: true, content: "傍晚柔光" },
    { key: "wardrobe", name: "服装", enabled: true, content: "沿用白衬衫" },
    { key: "camera", name: "运镜", enabled: false, content: "C".repeat(6500) }
  ];
  const { $, window, calls } = await openAddon(t, {
    externalMock: { h3Context: { presetList: () => items, presets: () => legacy, worldInfo: () => longWorld } },
    fetchChat: () => chatReply("镜头推向灯塔。")
  });
  const selected = () => JSON.parse(window.localStorage.getItem("rph-h3-compile-prefs-v2")).selectedPresets;
  const check = (key) => $('[data-preset-key="' + key + '"]');
  const compile = async () => {
    $("#prompt").value = "她走向灯塔。";
    $("#compile").click();
    await settleAddon();
    return JSON.parse(calls.filter(({ url }) => url === chatEndpoint).at(-1).init.body).messages[1].content;
  };

  $("#toggle-dialogue-picker").click();
  assert.equal($("#rp-presets-panel").hidden, true);
  $("#ctx-include-presets").click();
  assert.equal($("#rp-presets-panel").hidden, false);
  assert.equal(selected(), null);
  assert.deepEqual([check("lighting").checked, check("wardrobe").checked, check("camera").checked], [true, true, false]);
  assert.match(check("camera").parentElement.textContent, /运镜未启用.*字/);
  assert.match($("#rp-presets-summary").textContent, /已选 2 \/ 3 条/);

  check("lighting").click();
  check("camera").click();
  assert.deepEqual(selected(), ["wardrobe", "camera"]);
  const input = await compile();
  const worldSection = input.match(/<世界观与设定摘要>\n([\s\S]*?)\n\n</)[1];
  assert.equal(worldSection, longWorld);
  const supplemental = input.match(/<RP-Hub 启用预设补充>\n([\s\S]*?)\n\n</)[1];
  assert.equal(supplemental, "[服装] 沿用白衬衫\n\n[运镜] " + "C".repeat(6500));
  assert.doesNotMatch(input, /傍晚柔光|L{10}/);

  $("#rp-presets-all").click();
  assert.deepEqual(selected(), ["lighting", "wardrobe", "camera"]);
  $("#rp-presets-clear").click();
  assert.deepEqual(selected(), []);
  assert.doesNotMatch(await compile(), /RP-Hub 启用预设补充/);
  $("#rp-presets-enabled").click();
  assert.equal(selected(), null);
  items[2].enabled = true;
  assert.ok((await compile()).includes("[运镜] " + "C".repeat(6500)));
  items = null;
  assert.ok((await compile()).includes("<RP-Hub 启用预设补充>\n" + legacy));
  assert.equal($("#rp-presets-summary").textContent, "当前未能读取到 RP-Hub 预设列表");
  assert.doesNotMatch($("#debug-meta").textContent, /RP-Hub 启用预设不可用/);
  $("#ctx-include-presets").click();
  assert.equal($("#rp-presets-panel").hidden, true);
});

test("B13 sends optional vision in a single request, abbreviates images in debug, and explains HTTP 400/422", async (t) => {
  const urls = Array.from({ length: 5 }, (_, index) => origin + "/reference-" + (index + 1) + ".png");
  const encoded = "data:image/jpeg;base64," + "A".repeat(2048);
  const decodes = [];
  let responseStatus = 200;
  const { $, window, calls, clickMessage } = await openAddon(t, {
    html: message('<div class="markdown-body">码头' + urls.map((url) => '<img src="' + url + '">').join("") + '</div>'),
    initialTab: null,
    setup(win) {
      win.HTMLImageElement.prototype.decode = async function () {
        decodes.push(this.src);
        Object.defineProperties(this, { naturalWidth: { value: 1600 }, naturalHeight: { value: 900 } });
      };
      win.HTMLCanvasElement.prototype.getContext = function () {
        return { drawImage: (_image, x, y, width, height) => assert.deepEqual([x, y, width, height], [0, 0, 768, 432]) };
      };
      win.HTMLCanvasElement.prototype.toDataURL = function (type, quality) {
        assert.deepEqual([type, quality], ["image/jpeg", 0.82]);
        return encoded;
      };
    },
    fetchChat() { return responseStatus === 200 ? chatReply("她沿着栏杆走向码头。") : new Response(null, { status: responseStatus }); }
  });
  clickMessage(".message-action-bar");
  await settleAddon();
  const chatCalls = () => calls.filter(({ url }) => url === chatEndpoint);
  const lastContent = () => JSON.parse(chatCalls().at(-1).init.body).messages[1].content;
  const compile = async () => { $("#compile").click(); await settleAddon(); };

  assert.equal($("#opt-vision").checked, false);
  assert.match($("#opt-vision").parentElement.textContent, /同次请求最多附带前 4 张参考图/);
  await compile();
  assert.equal(chatCalls().length, 1);
  assert.equal(typeof lastContent(), "string");
  assert.equal(decodes.length, 0);

  $("#opt-vision").click();
  assert.equal(JSON.parse(window.localStorage.getItem("rph-h3-compile-prefs-v2")).vision, true);
  await compile();
  assert.equal(chatCalls().length, 2);
  const [text, label, image] = lastContent();
  assert.equal(lastContent().length, 9);
  assert.deepEqual(decodes, urls.slice(0, 4));
  assert.equal(lastContent().filter(({ type }) => type === "image_url").length, 4);
  assert.equal(text.type, "text");
  assert.match(text.text, /<人物与参考图映射>.*@图片1.*@图片5/s);
  assert.deepEqual(label, { type: "text", text: "参考图 @图片1（场景环境）：" });
  assert.deepEqual(image, { type: "image_url", image_url: { url: encoded } });
  const debugImage = JSON.parse($("#debug-payload").textContent).body.messages[1].content[2];
  assert.equal(debugImage.image_url.url, "data:image/jpeg;base64,<" + encoded.length + " chars>");
  assert.equal($("#debug-payload").textContent.includes(encoded), false);
  assert.match($("#debug-meta").textContent, /附图：@图片1、@图片2、@图片3、@图片4（共 5 张，第 5 张起仅传文字映射）/);
  assert.match($("#notice").textContent, /分镜已生成.*第 5 张起仅传文字映射/);

  window.HTMLImageElement.prototype.decode = async () => { throw new Error("unreadable image"); };
  for (const status of [400, 422]) {
    responseStatus = status;
    await compile();
    assert.equal(lastContent()[2].image_url.url, urls[0]);
    assert.match($("#notice").textContent, /请取消勾选「让分镜模型看图」或切换支持视觉的模型/);
  }
  assert.equal(chatCalls().length, 4);
});

test("protocol lint, timeline and all four local refinements preserve undo", async (t) => {
  const subject = "A woman with a white coat.";
  const opening = directorUnit("Arrival", subject, "She waits at the open door.");
  const corrected = opening + "\n---------\n" + directorUnit("Departure", subject, "She steps outside.", "林晚，再见。");
  const bad = directorUnit("Arrival", subject, "<镜头1> 林晚 turns. " + "NEVER NO ZERO ".repeat(4), "请".repeat(19)) +
    "\n" + "The light shifts. ".repeat(740).trimEnd();
  const { $, ui, window, calls } = await openAddon(t, {
    externalMock: { h3Context: { character: () => ({ name: "林晚" }) } },
    fetchChat() { return chatReply(corrected); }
  });
  $("#opt-total-duration").value = "30";
  $("#opt-total-duration").dispatchEvent(new window.Event("change"));
  $("#prompt").value = bad;
  $("#prompt").dispatchEvent(new window.Event("input"));
  const issues = (level) => Array.from(ui.querySelectorAll("#lint-bar ." + level), (badge) => badge.textContent);
  const errors = ["超过 12000 字上限", "30s 需要以 --------- 分隔两个完整半段"];
  const warnings = ["有非协议尖括号标签", "画面描述含专有名词 林晚", "单条台词超过 18 个汉字", "全大写否定词过多"];
  assert.deepEqual(issues("error").slice(1), errors);
  assert.deepEqual(issues("warn"), warnings);
  assert.equal($("#timeline-preview").hidden, false);
  assert.match($("#timeline-content").textContent, /<Subject 1>.*A woman with a white coat/);
  assert.match($("#timeline-content").textContent, /\[Shot 1\] At 00:00\.000/);
  assert.ok($("#timeline-content").textContent.includes("(S1)「" + "请".repeat(19) + "」"));

  $("#refine-input").value = "只把第一镜改为侧面近景";
  for (const [button, instruction] of [
    ["#refine-autofix", "仅修复这些体检项：\n" + [...errors, ...warnings].join("\n")],
    ["#refine-trim", "压缩重复描述"],
    ["#refine-dialogue", "仅润色已有中文台词"],
    ["#refine-apply", $("#refine-input").value]
  ]) {
    $(button).click();
    await settleAddon();
    const { messages } = JSON.parse(calls.filter((call) => call.url === chatEndpoint).at(-1).init.body);
    assert.match(messages[0].content, /Apply the requested local edit in place.*Preserve the Part and SUB-PART labels/);
    const [requested, current] = messages[1].content.split("\n\n", 2);
    assert.ok(requested.startsWith(instruction), button);
    assert.equal(current, bad);
    assert.equal($("#prompt").value, corrected);
    assert.equal(issues("warn").some((issue) => issue.includes("林晚")), false);
    assert.equal($("#undo-compile").hidden, false);
    $("#undo-compile").click();
    assert.equal($("#prompt").value, bad);
  }
  assert.equal(calls.filter((call) => call.url === chatEndpoint).length, 4);
});

test("B24 chat proxy enforces auth and CSRF, rejects unsafe inputs, and streams the upstream response", async (t) => {
  const proxy = api + "/chat-proxy";
  const settings = { ...env, H3_CARD_CODE: 'card-"secret"' };
  const payload = { model: "test", stream: true, messages: [{ role: "user", content: "雨夜" }] };
  const body = { endpoint: chatEndpoint, apiKey: " " + chatKey + " ", payload };
  const call = (value = body, from = origin, auth = true) => {
    const init = jsonBody(value);
    init.headers.origin = from;
    return worker.fetch(req(proxy, auth ? withAuth(init) : init), settings, makeContext());
  };
  const outbound = [];
  let upstream;
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (url, init) => { outbound.push({ url, init }); return upstream; };
  assert.equal((await call(body, origin, false)).status, 401);
  assert.equal((await call(body, "https://other.example")).status, 403);
  for (const endpoint of ["", "https://127.0.0.1/", "https://192.168.1.2/", "https://some.lan/", "https://hidden.onion/",
    origin + proxy, chatEndpoint + "#", "https://user:pass@chat.example/"]) {
    assert.equal((await call({ ...body, endpoint })).status, 400, endpoint);
  }
  for (const apiKey of [true, "a\nb", "a\0b", "a".repeat(513)]) assert.equal((await call({ ...body, apiKey })).status, 400);
  assert.equal((await call({ ...body, payload: [] })).status, 400);
  assert.equal((await call({ ...body, payload: { content: "a".repeat(4 * 1024 * 1024) } })).status, 413);
  assert.equal(outbound.length, 0);

  let canceled = false;
  upstream = new Response(new ReadableStream({ cancel() { canceled = true; } }), {
    status: 307, headers: { Location: "https://other.example" }
  });
  const redirect = await call();
  assert.equal(redirect.status, 502);
  assert.equal((await redirect.json()).error.code, "proxy_redirect_blocked");
  assert.equal(canceled, true);
  const { url, init } = outbound[0];
  assert.equal(url, chatEndpoint);
  assert.equal(init.method, "POST");
  assert.equal(init.redirect, "manual");
  assert.equal(init.signal.aborted, false);
  assert.deepEqual(JSON.parse(init.body), payload);
  assert.deepEqual(Object.fromEntries(new Headers(init.headers)), {
    authorization: "Bearer " + chatKey, "content-type": "application/json"
  });

  let stream;
  const encoder = new TextEncoder();
  upstream = new Response(new ReadableStream({ start(controller) { stream = controller; } }), {
    headers: { "Content-Type": "text/event-stream; charset=utf-8" }
  });
  const sse = await call();
  assert.equal(sse.headers.get("content-type"), "text/event-stream; charset=utf-8");
  assert.equal(sse.headers.get("cache-control"), "no-store");
  const reader = sse.body.getReader();
  stream.enqueue(encoder.encode("data: first\n\n"));
  assert.equal(new TextDecoder().decode((await reader.read()).value), "data: first\n\n");
  stream.close();
  assert.equal((await reader.read()).done, true);

  const answer = { choices: [{ message: { content: "完成" } }] };
  upstream = Response.json(answer, { status: 201 });
  const auth = await worker.fetch(req(api + "/auth", jsonBody({ passphrase: settings.H3_ACCESS_TOKEN })), settings, makeContext());
  const noKey = jsonBody({ endpoint: chatEndpoint, payload });
  noKey.headers.cookie = auth.headers.get("set-cookie").split(";", 1)[0];
  const json = await worker.fetch(req(proxy, noKey), settings, makeContext());
  assert.equal(json.status, 201);
  assert.deepEqual(await json.json(), answer);
  assert.equal(new Headers(outbound.at(-1).init.headers).has("Authorization"), false);

  const secrets = [settings.H3_CARD_CODE, settings.RP_SYNC_PASSWORD, settings.H3_ACCESS_TOKEN].join(" / ");
  upstream = Response.json({ error: { message: secrets } }, { status: 429 });
  const rejected = await call();
  assert.equal(rejected.status, 429);
  assert.equal((await rejected.json()).error.message, "[已隐藏] / [已隐藏] / [已隐藏]");
  upstream = new Response(secrets, { status: 400 });
  assert.equal(await (await call()).text(), "[已隐藏] / [已隐藏] / [已隐藏]");
});

test("Worker enforces RP_SYNC_PASSWORD, verifies custom baseUrl+cardCode live, blocks SSRF, caches presets, and paginates/filters R2 library", async (t) => {
  const bucket = makeBucket();
  await seedBucket(bucket, 10, "林晚");
  await seedBucket(bucket, 11, "沈知夏");
  await seedBucket(bucket, 12, "林晚");
  const ctx = makeContext();
  const syncOnlyEnv = { RP_SYNC_PASSWORD: "site-secret", RP_SYNC_R2: bucket };

  // RP_SYNC_PASSWORD strictly enforced even when H3_ACCESS_TOKEN is unset!
  assert.equal((await worker.fetch(req(api + "/library"), syncOnlyEnv, ctx)).status, 401);
  const lockedStatus = await (await worker.fetch(req(api + "/status"), syncOnlyEnv, ctx)).json();
  assert.equal(lockedStatus.authRequired, true);
  assert.equal(lockedStatus.authenticated, false);

  // Strict origin check: X-H3-Client can NO LONGER bypass cross-origin Origin!
  assert.equal((await worker.fetch(req(api + "/auth", {
    ...jsonBody({ passphrase: "site-secret" }),
    headers: { "Content-Type": "application/json", Origin: "https://evil.example", "X-H3-Client": "1" }
  }), syncOnlyEnv, ctx)).status, 403);

  // Auth with RP_SYNC_PASSWORD issues __h3_auth HttpOnly cookie.
  const login = await worker.fetch(req(api + "/auth", jsonBody({ passphrase: "site-secret" })), syncOnlyEnv, ctx);
  assert.equal(login.status, 200);
  const authCookie = login.headers.get("Set-Cookie").split(";")[0];
  assert.ok(authCookie.startsWith(AUTH_COOKIE_NAME + "=v1."));

  // Mock upstream H3 to test live verification, custom baseUrl, invalid card rejection, and preset caching.
  let presetFetches = 0;
  t.mock.method(globalThis, "fetch", async (value, init) => {
    const u = new URL(value);
    assert.equal(u.pathname, "/api/v1/presets");
    presetFetches++;
    if (init.headers.Authorization !== "Bearer good-user-card") {
      return new Response("unauthorized", { status: 401 });
    }
    return Response.json({ presets: [
      { name: "scale", family: "upscale" },
      { name: "motion", family: "motion", input_kind: "video" },
      { name: "unavailable_scale", family: "upscale", available: false },
      { name: "custom", family: "direct", note: " 上传主角图，写一段打斗需求 " },
      { name: "standard_portrait", family: "recipe", available: true, durations: [15] }
    ] });
  });

  // SSRF baseUrl rejected.
  const badUrl = await worker.fetch(req(api + "/config", {
    ...jsonBody({ baseUrl: "https://127.0.0.1/api", cardCode: "good-user-card" }),
    headers: { "Content-Type": "application/json", Cookie: authCookie }
  }), syncOnlyEnv, ctx);
  assert.equal(badUrl.status, 400);

  // Bad cardCode rejected BEFORE setting any cookie!
  const badCard = await worker.fetch(req(api + "/config", {
    ...jsonBody({ baseUrl: "https://mirror.h3.example/v1", cardCode: "wrong-card" }),
    headers: { "Content-Type": "application/json", Cookie: authCookie }
  }), syncOnlyEnv, ctx);
  assert.equal(badCard.status, 400);
  assert.equal(badCard.headers.get("Set-Cookie"), null);

  // Valid custom baseUrl + cardCode verified live -> sets BOTH __h3_card and __h3_base HttpOnly cookies + returns presets!
  const goodCfg = await worker.fetch(req(api + "/config", {
    ...jsonBody({ baseUrl: "https://mirror.h3.example/api/v1/", cardCode: "good-user-card" }),
    headers: { "Content-Type": "application/json", Cookie: authCookie }
  }), syncOnlyEnv, ctx);
  assert.equal(goodCfg.status, 200);
  const setCookies = goodCfg.headers.getSetCookie ? goodCfg.headers.getSetCookie() : [goodCfg.headers.get("Set-Cookie")];
  const cookieHeader = [authCookie, ...setCookies.map((c) => c.split(";")[0])].join("; ");
  assert.ok(setCookies.some((c) => c.startsWith("__h3_card=") && c.includes("HttpOnly")));
  assert.ok(setCookies.some((c) => c.startsWith("__h3_base=") && c.includes("HttpOnly")));
  const cfgBody = await goodCfg.json();
  assert.equal(cfgBody.baseUrl, "https://mirror.h3.example");
  assert.equal(cfgBody.cardSource, "local");
  assert.deepEqual(cfgBody.presets.map((item) => item.name), ["standard_portrait", "custom", "scale", "motion"]);
  assert.equal(cfgBody.presets.find((item) => item.family === "upscale").inputKind, "video");
  // 没有现成说明的档位：有服务自带的 note 就用它，没有才是内部名字。
  assert.deepEqual(cfgBody.presets.slice(1, 3).map((item) => item.description), ["上传主角图，写一段打斗需求", "scale（upscale）"]);
  assert.ok(!JSON.stringify(cfgBody).includes("good-user-card"));

  // Preset 60s cache absorbs repeat GET /presets.
  const countAfterSave = presetFetches;
  const cachedPresets = await worker.fetch(req(api + "/presets", { headers: { Cookie: cookieHeader } }), syncOnlyEnv, ctx);
  assert.equal(cachedPresets.status, 200);
  assert.equal(presetFetches, countAfterSave);

  // R2 library cursor pagination & characterName filtering（这三条的 meta 里任务号是数字，即老归档）。
  const page1 = await (await worker.fetch(req(api + "/library?limit=2", { headers: { Cookie: authCookie } }), syncOnlyEnv, ctx)).json();
  assert.deepEqual(page1.items.map((i) => i.h3JobId), ["12", "11"]);
  assert.equal(page1.hasMore, true);
  assert.equal(page1.nextCursor, libraryCursor(11));
  assert.equal(page1.totalCount, 3);
  const page2 = await (await worker.fetch(req(api + "/library?limit=2&cursor=" + page1.nextCursor, { headers: { Cookie: authCookie } }), syncOnlyEnv, ctx)).json();
  assert.deepEqual(page2.items.map((i) => i.h3JobId), ["10"]);
  assert.equal(page2.hasMore, false);

  const charOnly = await (await worker.fetch(req(api + "/library?character=" + encodeURIComponent("林晚"), { headers: { Cookie: authCookie } }), syncOnlyEnv, ctx)).json();
  assert.deepEqual(charOnly.items.map((i) => i.h3JobId), ["12", "10"]);

  // DELETE /config clears both cookies.
  const cleared = await worker.fetch(req(api + "/config", { method: "DELETE", headers: { Cookie: cookieHeader } }), syncOnlyEnv, ctx);
  assert.equal(cleared.status, 200);
  const clearCookies = cleared.headers.getSetCookie ? cleared.headers.getSetCookie() : [cleared.headers.get("Set-Cookie")];
  assert.ok(clearCookies.some((c) => c.startsWith("__h3_card=;") && c.includes("Max-Age=0")));
  assert.ok(clearCookies.some((c) => c.startsWith("__h3_base=;") && c.includes("Max-Age=0")));
});

test("library totals exclude tombstones and search uses bounded metadata reads without extra R2 calls", async (t) => {
  const bucket = makeBucket();
  for (let jobId = 1; jobId <= 40; jobId++) {
    await seedBucket(bucket, jobId, jobId === 1 ? "Lin Wan" : "沈知夏");
  }
  const legacy = await seedBucket(bucket, 2, "林晚");
  await bucket.put(r2MetaKey(2), JSON.stringify({ ...legacy, prompt: "Neon rain", videoBytes: 22 }));
  setArchiveTime(bucket, 2);
  await bucket.delete([r2VideoKey(2)]);
  await bucket.put("rp-h3/jobs/40/deleted", "1");
  await bucket.put(r2VideoKey(41), bytes);
  const heads = t.mock.method(bucket, "head");
  const gets = t.mock.method(bucket, "get");
  const lists = t.mock.method(bucket, "list");
  const get = async (query = "", options = { ...env, RP_SYNC_R2: bucket }) => {
    const response = await worker.fetch(req(api + "/library" + query, withAuth()), options, makeContext());
    assert.equal(response.status, 200);
    return response.json();
  };

  const page = await get("?limit=2");
  assert.equal(page.totalCount, 39);
  assert.equal(page.totalVideoBytes, 38 * bytes.length);
  assert.deepEqual(page.characters, ["沈知夏"]);
  assert.deepEqual(page.items.map((item) => [item.h3JobId, item.videoBytes]), [["39", bytes.length], ["38", bytes.length]]);

  gets.mock.resetCalls();
  const first = await get("?q=%20NEON%20");
  assert.deepEqual(first.items, []);
  assert.equal(first.hasMore, true);
  assert.equal(first.nextCursor, libraryCursor(5));
  assert.equal(gets.mock.callCount(), 35);
  const second = await get("?q=neon&cursor=" + first.nextCursor);
  assert.deepEqual(second.items.map((item) => [item.h3JobId, item.videoBytes]), [["2", 22]]);
  assert.equal(second.totalVideoBytes, page.totalVideoBytes);
  assert.deepEqual(second.characters, ["林晚"]);
  assert.deepEqual((await get("?q=LIN%20WAN")).items.map((item) => item.h3JobId), []);
  const combined = await get("?character=Lin%20Wan&q=LIN%20WAN&cursor=" + libraryCursor(5));
  assert.deepEqual(combined.items.map((item) => item.h3JobId), ["1"]);
  assert.deepEqual(combined.characters, ["Lin Wan"]);
  assert.deepEqual((await get("?cursor=" + libraryCursor(3))).characters, ["Lin Wan", "林晚"]);
  assert.equal(heads.mock.callCount(), 0);
  assert.equal(lists.mock.callCount(), 6);
  assert.deepEqual(await get("", env), {
    r2Enabled: false, items: [], nextCursor: null, hasMore: false, totalCount: 0, totalVideoBytes: 0, totalsTruncated: false, characters: []
  });

  // P1-4: q 搜索必须匹配脱敏后的文案，不能通过子串命中已隐藏密钥。
  await bucket.put(r2MetaKey(39), JSON.stringify({ ...legacy, h3JobId: 39, prompt: "秘密雨夜 " + env.H3_CARD_CODE }));
  assert.deepEqual((await get("?q=" + encodeURIComponent(env.H3_CARD_CODE.slice(2, 10)))).items, []);
  const redactedMatch = await get("?q=" + encodeURIComponent("秘密雨夜"));
  assert.deepEqual(redactedMatch.items.map((item) => item.h3JobId), ["39"]);
  assert.equal(redactedMatch.items[0].prompt, "秘密雨夜 [已隐藏]");

  // P2-8: R2 扫描达 10 页截断时返回 totalsTruncated: true。
  const origList = bucket.list.bind(bucket);
  bucket.list = async ({ cursor }) => ({
    objects: [{ key: "rp-h3/jobs/1/meta.json", size: 10 }, { key: "rp-h3/jobs/1/video.mp4", size: 100 }],
    truncated: true,
    cursor: "p-" + (Number((cursor || "p-0").slice(2)) + 1)
  });
  try {
    const truncatedPage = await get("?limit=1");
    assert.equal(truncatedPage.totalsTruncated, true);
  } finally { bucket.list = origList; }
});

test("batch deletion checks authorization and ID limits, dedupes, and removes R2 and upstream jobs", async (t) => {
  const bucket = makeBucket();
  const ids = Array.from({ length: 12 }, (_, index) => index + 1);
  for (const jobId of ids) {
    await seedBucket(bucket, jobId);
    await bucket.put(r2PosterKey(jobId), bytes);
    await bucket.put("rp-h3/jobs/" + jobId + "/ctx.json", "{}");
  }
  const testEnv = { ...env, RP_SYNC_R2: bucket };
  const ctx = makeContext();
  const keys = (jobId) => [r2VideoKey(jobId), r2PosterKey(jobId), r2MetaKey(jobId), "rp-h3/jobs/" + jobId + "/ctx.json"];
  const upstreamDeletes = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.method, "DELETE");
    assert.equal(init.headers.Authorization, "Bearer " + env.H3_CARD_CODE);
    const jobId = Number(new URL(url).pathname.split("/").at(-1));
    upstreamDeletes.push(jobId);
    return new Response(null, { status: jobId === 5 ? 401 : jobId === 6 ? 500 : 204 });
  });
  const body = (selected) => jsonBody({ ids: selected });
  const run = (init) => worker.fetch(req(api + "/jobs/batch-delete", init), testEnv, ctx);
  const storage = async () => (await (await worker.fetch(req("/api/rp-storage", withAuth({}, env.RP_SYNC_PASSWORD)), testEnv, ctx)).json()).breakdown.videos.count;
  assert.equal(await storage(), 12);
  assert.equal((await run(body(ids))).status, 401);
  assert.equal((await run(withAuth({ ...body(ids), headers: { Origin: "https://other.example" } }))).status, 403);
  for (const invalid of [null, [], [0], [""], ["../1"], ["a".repeat(65)], [1.5], [Number.MAX_SAFE_INTEGER + 1], [...ids, 13], [...ids, 1]]) {
    assert.equal((await run(withAuth(body(invalid)))).status, 400);
  }
  assert.deepEqual(upstreamDeletes, []);
  assert.ok(await bucket.head(r2VideoKey(1)));

  const response = await run(withAuth(body(ids)));
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.ok, true);
  assert.deepEqual(result.deleted, ids.filter((jobId) => jobId !== 6).map(String));
  assert.deepEqual(result.failed.map((item) => item.id), ["6"]);
  assert.match(result.failed[0].error, /500/);
  assert.equal(result.failed[0].r2Deleted, true);
  assert.equal(result.failed[0].upstreamDeleted, false);
  assert.equal(result.failed[0].partial, true);
  assert.deepEqual(upstreamDeletes.sort((a, b) => a - b), ids);
  for (const jobId of ids) {
    assert.ok(await bucket.head("rp-h3/jobs/" + jobId + "/deleted"));
    for (const key of keys(jobId)) assert.equal(await bucket.head(key), null);
  }
  assert.equal(await storage(), 0);

  // 数字和字符串两种写法算同一条。
  assert.deepEqual(await (await run(withAuth(body([13, "13"])))).json(), { ok: true, deleted: ["13"], failed: [] });
  assert.deepEqual(upstreamDeletes.filter((jobId) => jobId === 13), [13]);
});

test("R2 serves GET, Safari probe, HEAD, If-Range, unsatisfiable and download responses", async () => {
  const bucket = makeBucket();
  await seedBucket(bucket);
  await bucket.put(r2PosterKey(id), new Uint8Array([1, 2]), { httpMetadata: { contentType: "image/jpeg" } });
  const serve = (init, kind = "video", download = false) => worker.fetch(
    req(mediaPath + "?kind=" + kind + "&download=" + Number(download), withAuth(init)),
    { ...env, RP_SYNC_R2: bucket }, makeContext()
  );
  const full = await serve();
  assert.equal(full.status, 200);
  assert.equal(full.headers.get("Accept-Ranges"), "bytes");
  assert.equal(await full.text(), "0123456789");
  const partial = await serve({ headers: { Range: "bytes=0-1", "If-Range": full.headers.get("ETag") } }, "video", true);
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get("Content-Range"), "bytes 0-1/10");
  assert.equal(partial.headers.get("Content-Disposition"), 'attachment; filename="rph-h3-42.mp4"');
  assert.equal(await partial.text(), "01");
  const headCalls = bucket.calls.get;
  const head = await serve({ method: "HEAD", headers: { Range: "bytes=0-1" } }, "poster", true);
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("Content-Length"), "2");
  assert.equal(bucket.calls.get, headCalls);
  for (const range of ["bytes=-0", "bytes=10-11", "bytes=garbage"]) {
    const invalid = await serve({ headers: { Range: range } });
    assert.equal(invalid.status, 416);
    assert.equal(invalid.headers.get("Content-Range"), "bytes */10");
  }
  const multipart = await serve({ headers: { Range: "bytes=0-1,5-6" } });
  assert.equal(multipart.status, 206);
  assert.match(await multipart.text(), /Content-Range: bytes 5-6\/10\r\n\r\n56\r\n/);
});

test("H3 job routes create with characterName, poll with waitUntil, cancel, fall back to R2 after expiry, persist and delete", async (t) => {
  const waiting = { id, status: "pending", preset: "standard_portrait", prompt: "海边日落" };
  const done = { ...waiting, status: "done", has_video: true, has_poster: true };
  const bucket = makeBucket();
  const ctx = makeContext();
  const run = (path, init) => worker.fetch(req(path, withAuth(init)), { ...env, RP_SYNC_R2: bucket }, ctx);
  let expired = false;
  t.mock.method(globalThis, "fetch", async (value, init) => {
    assert.equal(init.headers.Authorization, "Bearer " + env.H3_CARD_CODE);
    assert.equal(init.redirect, "manual");
    const { pathname } = new URL(value);
    if (pathname.endsWith("/presets")) return Response.json({ presets: [] });
    if (pathname.endsWith("/jobs") && init.method === "POST") {
      assert.equal(init.headers["Idempotency-Key"], "same-draft");
      assert.deepEqual(JSON.parse(init.body), { preset: waiting.preset, prompt: waiting.prompt });
      return Response.json({ job: waiting, replayed: false });
    }
    if (pathname.endsWith("/cancel")) return Response.json({ job: { ...waiting, status: "cancelled" } });
    if (pathname.endsWith("/video")) {
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(PART_BYTES));
          controller.enqueue(bytes);
          controller.close();
        }
      });
      return new Response(body, { headers: { "Content-Type": "video/mp4" } });
    }
    if (pathname.endsWith("/poster")) return new Response(bytes, { headers: { "Content-Type": "image/webp", "Content-Length": "10" } });
    if (init.method === "DELETE") return new Response(null, { status: 404 });
    if (expired) return new Response(env.H3_CARD_CODE, { status: 404 });
    return Response.json({ job: { ...done, progress: encodeURIComponent(env.H3_ACCESS_TOKEN), error: env.H3_CARD_CODE } });
  });
  const created = await run(api + "/jobs", jsonBody({ preset: waiting.preset, prompt: waiting.prompt, idempotencyKey: "same-draft", characterName: "林晚" }));
  assert.equal((await created.json()).job.status, "pending");
  await Promise.all(ctx.pending);
  assert.equal((await (await run(api + "/jobs/42/cancel", jsonBody({}))).json()).job.status, "cancelled");
  const detail = await (await run(api + "/jobs/42")).json();
  assert.equal(detail.job.progress, "[已隐藏]");
  assert.equal(detail.job.error, "[已隐藏]");
  await Promise.all(ctx.pending);
  assert.deepEqual(bucket.parts, [PART_BYTES, 10]);
  expired = true;
  const saved = await (await run(api + "/jobs/42")).json();
  assert.equal(saved.storage, "r2");
  assert.equal(saved.characterName, "林晚");
  assert.equal((await new Response((await bucket.get(r2MetaKey(id))).body).json()).videoBytes, PART_BYTES + bytes.length);
  assert.deepEqual(await (await run(api + "/jobs/42", { method: "DELETE" })).json(), { deleted: true });
  assert.equal((await run(api + "/jobs/42")).status, 404);
  assert.deepEqual((await (await run(api + "/library")).json()).items, []);
});

test("R2 persists the longest prompt prefix that fits the serialized 64 KiB metadata limit", async (t) => {
  const prompt = ("\u0001".repeat(8) + '"\\\n中😀').repeat(1125);
  const bucket = makeBucket();
  await bucket.put(r2VideoKey(id), bytes);
  const ctx = makeContext();
  const run = (path, init) => worker.fetch(req(api + path, withAuth(init)), { ...env, RP_SYNC_R2: bucket }, ctx);
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.match(url, /\/jobs\/42$/);
    return Response.json({ job: { id, status: "done", has_video: true, preset: portrait.name, prompt } });
  });

  const persisted = await run("/jobs/42/persist", jsonBody({}));
  assert.equal(persisted.status, 200);
  const stored = await bucket.get(r2MetaKey(id));
  const json = await new Response(stored.body).text();
  const meta = JSON.parse(json);
  assert.ok(prompt.length >= 13_000 && Buffer.byteLength(JSON.stringify({ ...meta, prompt })) > 65536);
  assert.ok(stored.size <= 65536 && stored.size === Buffer.byteLength(json));
  assert.ok(prompt.startsWith(meta.prompt));
  assert.doesNotMatch(meta.prompt, /[\uD800-\uDBFF]$/);
  const next = String.fromCodePoint(prompt.codePointAt(meta.prompt.length));
  assert.ok(Buffer.byteLength(JSON.stringify({ ...meta, prompt: meta.prompt + next })) > 65536);
  assert.equal((await persisted.json()).job.prompt, meta.prompt);
  const detail = await (await run("/jobs/42")).json();
  assert.equal(detail.storage, "r2");
  assert.equal(detail.job.prompt, meta.prompt);
  assert.equal((await (await run("/library")).json()).items[0].prompt, meta.prompt);
});

test("deleting during a background save prevents the R2 job and media from reappearing", async (t) => {
  const bucket = makeBucket();
  const ctx = makeContext();
  const run = (path, init) => worker.fetch(req(path, withAuth(init)), { ...env, RP_SYNC_R2: bucket }, ctx);
  const { promise: mediaStarted, resolve: startMedia } = Promise.withResolvers();
  const { promise: releaseMedia, resolve: finishMedia } = Promise.withResolvers();
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (init.method === "DELETE") return new Response(null, { status: 204 });
    if (url.endsWith("?download=1")) {
      startMedia();
      await releaseMedia;
      return new Response(bytes, { headers: { "Content-Type": "video/mp4", "Content-Length": "10" } });
    }
    return Response.json({ job: { id, status: "done", has_video: true } });
  });
  assert.equal((await run(api + "/jobs/42")).status, 200);
  await mediaStarted;
  try {
    assert.equal((await run(api + "/jobs/42", { method: "DELETE" })).status, 200);
  } finally {
    finishMedia();
  }
  await Promise.all(ctx.pending);
  assert.equal(await bucket.head(r2VideoKey(id)), null);
  assert.equal((await run(mediaPath)).status, 404);
});

test("Worker accepts URL and multipart images and streams multipart video safely", async (t) => {
  const run = (init) => worker.fetch(req(api + "/uploads", withAuth(init)), env, makeContext());
  const max = MAX_IMAGE_BYTES;
  let uploaded = 0;
  t.mock.method(globalThis, "fetch", async (value, init) => {
    const url = new URL(value);
    if (url.hostname === "images.example") {
      if (url.pathname === "/redirect") return Response.redirect("https://127.0.0.1/file", 302);
      return new Response(bytes, { headers: { "Content-Type": "image/png", "Content-Length": "10" } });
    }
    if (url.pathname.endsWith("/presign")) return new Response(null, { status: 404 });
    if (url.pathname === "/api/v1/uploads/video") {
      const form = await new Response(init.body, { headers: init.headers }).formData();
      assert.equal(await form.get("file").text(), "video-data");
      return Response.json({ item: { ref: "stored-video" } });
    }
    uploaded++;
    return Response.json({ items: [{ ref: "stored-image" }] });
  });
  assert.equal((await (await run(jsonBody({ kind: "image", imageUrl: "https://images.example/image" }))).json()).ref, "stored-image");
  for (const url of ["http://images.example/image", "https://[::1]/a", "https://images.example/redirect", "https://device.home.arpa/a"]) {
    assert.equal((await run(jsonBody({ kind: "image", imageUrl: url }))).status, 400, url);
  }
  const form = new FormData();
  form.set("file", new Blob([bytes], { type: "image/png" }), "图.png");
  form.set("kind", "image");
  assert.equal((await (await run({ method: "POST", body: form })).json()).ref, "stored-image");
  form.set("file", new Blob([new Uint8Array(max + 1)], { type: "image/png" }), "oversize.png");
  assert.equal((await run({ method: "POST", body: form })).status, 413);
  assert.equal(uploaded, 2);

  // Streaming video upload check
  const boundary = "test-boundary";
  const body = new TextEncoder().encode(
    "--" + boundary + '\r\nContent-Disposition: form-data; name="kind"\r\n\r\nvideo\r\n--' +
    boundary + '\r\nContent-Disposition: form-data; name="file"; filename="ref.mp4"\r\nContent-Type: video/mp4\r\n\r\nvideo-data\r\n--' +
    boundary + "--\r\n"
  );
  const vRes = await run({
    method: "POST",
    headers: { "Content-Type": "multipart/form-data; boundary=" + boundary },
    body: new ReadableStream({ start(c) { c.enqueue(body); c.close(); } }),
    duplex: "half"
  });
  assert.equal(vRes.status, 200);
  assert.equal((await vRes.json()).ref, "stored-video");
  assert.ok(MAX_VIDEO_BYTES > 0);
});

test("streamed v-html & inline-tag h3video### hydration, late lock close, broken image hide, and avatar restore", async (t) => {
  const html = '<div data-chat-index="1">' + message(
    '<div class="markdown-body"><p>正在思考...</p></div>' +
    '<div class="generated-image-card"><img src="/broken.png"></div>',
    { avatar: '<div class="msg-avatar"><img src="/avatar.png"></div>' }
  ) + "</div>";
  const { $, window } = await openAddon(t, { html });
  const bodyEl = window.document.querySelector(".markdown-body");
  // Simulate Vue v-html updating an existing .markdown-body during streaming, with inline <em> inside tag!
  bodyEl.innerHTML = "<p>她停在门口回头。</p><p>h3video###@图片1 暖黄灯光下她在<em>微风</em>中回眸轻声道别。###</p>";
  await new Promise((r) => setTimeout(r, 30));
  const cards = window.document.querySelectorAll(".magic-h3-inline-card");
  assert.equal(cards.length, 1);
  assert.equal(bodyEl.textContent.includes("h3video###"), false);
  cards[0].querySelector(".magic-h3-inline-btn.is-primary").click();
  await settleAddon();
  assert.equal($("#prompt").value, "@图片1 暖黄灯光下她在微风中回眸轻声道别。");

  // Removing auto-added avatar restores "+ 角色头像" button.
  const imgBtn = window.document.querySelector(".generated-image-card [data-rph-h3-btn='img']");
  assert.equal(imgBtn.hidden, false);
  window.document.querySelector(".generated-image-card img").dispatchEvent(new window.Event("error"));
  assert.equal(imgBtn.hidden, true);

  // Removing auto-added avatar when message had no inline images restores #add-avatar.
  window.document.querySelector(".generated-image-card").remove();
  window.document.querySelector(".message-action-bar [data-rph-h3-btn='msg']").click();
  await settleAddon();
  assert.equal($("#add-avatar").hidden, true);
  $("#refs .remove").click();
  assert.equal($("#add-avatar").hidden, false);

  // Late-mounted .rp-sync-lock closes an already-open H3 drawer.
  assert.equal($("dialog").open, true);
  const lock = window.document.createElement("div");
  lock.className = "rp-sync-lock";
  window.document.body.append(lock);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal($("dialog").open, false);
});

test("library background poll preserves deep pages, filter switches abort stale requests, and empty filtered batch explains scan-more", async (t) => {
  const dom = new JSDOM("<div></div>", { url: origin, runScripts: "outside-only" });
  const { window } = dom;
  t.after(() => window.close());
  Object.defineProperty(window.document, "hidden", { value: false, configurable: true });
  window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.matchMedia = () => ({ matches: true });
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new window.Event("close")); };
  window.RPHubExternal = { h3Context: { character: () => ({ name: "林晚" }), anchors: {} } };

  let now = 1_700_000_000_000;
  window.Date.now = () => now;
  const timers = [];
  window.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
  window.clearTimeout = () => {};

  const libQueries = [];
  let blockFirstAll = false;
  let releaseFirstAll = null;
  let emptyCharMode = false;
  // 任务号是比不出先后的字母数字串，片库的先后看 archivedAt（存进 R2 的时间）。
  const archived = (h3JobId, archivedAt) => ({ h3JobId, archivedAt, preset: "standard_portrait", prompt: "p", hasPoster: false, characterName: "林晚", createdAt: "2026-01-01" });
  let firstPage = [archived("jc21", 2100), archived("ja20", 2000)];
  window.fetch = async (url, init = {}) => {
    const u = new URL(url, origin);
    if (u.pathname === api + "/status") {
      return Response.json({ authRequired: false, authenticated: true, cardConfigured: true, cardSource: "local", baseUrl: "https://h3.example", defaultBaseUrl: "https://h3.example", serverCardConfigured: false, r2Enabled: true, addonVersion: ADDON_VERSION });
    }
    if (u.pathname === api + "/library") {
      libQueries.push(u.search);
      if (blockFirstAll && !u.searchParams.get("character")) {
        blockFirstAll = false;
        await new Promise((resolve, reject) => {
          releaseFirstAll = resolve;
          init.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
        });
      }
      if (emptyCharMode && u.searchParams.get("character") === "林晚") {
        return Response.json({ r2Enabled: true, items: [], nextCursor: "1500.jd15", hasMore: true, totalCount: 40 });
      }
      if (!u.searchParams.get("cursor")) {
        return Response.json({ r2Enabled: true, items: firstPage, nextCursor: "2000.ja20", hasMore: true, totalCount: 3 });
      }
      return Response.json({ r2Enabled: true, items: [archived("jb19", 1900)], nextCursor: null, hasMore: false, totalCount: 3 });
    }
    return Response.json({ presets: [portrait, landscape] });
  };
  window.eval(ADDON_JS);
  await settleAddon();
  await settleAddon();
  const ui = window.document.getElementById("rph-h3-addon-root").shadowRoot;
  const $ = (s) => ui.querySelector(s);
  const shown = () => [...ui.querySelectorAll("#jobs .job")].map((card) => card.dataset.jobId).sort();

  window.RPH_H3_OPEN("library");
  await settleAddon();
  await settleAddon();
  assert.deepEqual(shown(), ["ja20", "jc21"]);
  $("#load-more").click();
  await settleAddon();
  await settleAddon();
  assert.equal(libQueries.at(-1), "?limit=20&cursor=2000.ja20");
  assert.deepEqual(shown(), ["ja20", "jb19", "jc21"]);

  // 13s later background poll runs: page 2 item must survive!
  now += 13000;
  await timers.findLast((item) => item.ms === 4000).fn();
  await settleAddon();
  await settleAddon();
  assert.deepEqual(shown(), ["ja20", "jb19", "jc21"]);

  // 第一页里的一条在别处被删了：后台刷新后它消失，更早那页的还在。
  firstPage = [archived("ja20", 2000)];
  now += 13000;
  await timers.findLast((item) => item.ms === 4000).fn();
  await settleAddon();
  await settleAddon();
  assert.deepEqual(shown(), ["ja20", "jb19"]);

  // Filter switch while unfiltered request is in flight aborts stale request and fetches character query.
  now += 20000;
  libQueries.length = 0;
  blockFirstAll = true;
  emptyCharMode = true;
  window.RPH_H3_OPEN("library");
  await settleAddon();
  $("#filter-char").click();
  releaseFirstAll?.();
  await settleAddon();
  await settleAddon();
  assert.ok(libQueries.some((q) => q.includes("character=")));
  assert.match($("#empty").textContent, /继续扫描更早记录/);
  assert.equal($("#load-more").hidden, false);
});

test("re-compile keeps the source clean, previous dialogue is unique, and preset switch blocks excess refVideos", async (t) => {
  const noVidPreset = { ...portrait, name: "no_vid", label: "无参考视频", maxRefVideos: 0, maxRefAudios: 0 };
  const externalMock = {
    version: 2,
    h3Context: {
      anchors: {},
      character: () => ({ name: "林晚", appearance: "黑发" }),
      user: () => ({ name: "阿明", description: "" }),
      chatSettings: () => ({ apiUrl: chatSettings.apiUrl, apiKey: chatKey, model: "current-chat", fastModel: "fast-chat" }),
      scene: () => ({
        character: { name: "林晚", appearance: "黑发" },
        user: { name: "阿明", description: "" },
        current: {
          role: "assistant", isSelf: false, speaker: "林晚",
          content: '<div class="status-panel"><div class="inner">好感度：999</div><div>隐藏状态</div></div>她低声说：“别走。”'
        },
        preceding: [{ role: "user", isSelf: true, speaker: "阿明", content: "我转身握住门把手。" }]
      })
    }
  };
  const html = message('<div class="markdown-body">我转身握住门把手。</div>').replace("msg-bubble-glass", "msg-bubble-glass msg-bubble--self") +
    '<div data-chat-index="1">' + message('<div class="markdown-body">她低声说：“别走。”</div>') + "</div>";
  const chatBodies = [];
  const { $, window } = await openAddon(t, {
    html,
    externalMock,
    fetchChat(_url, init) {
      chatBodies.push(JSON.parse(init.body));
      return chatReply("第一版带对白的分镜：“别走。”");
    }
  });
  // Override fetch presets to include noVidPreset for video ref limit test.
  const origFetch = window.fetch;
  let uploads = 0;
  window.fetch = async (url, init) => {
    const p = new URL(url, origin).pathname;
    if (p === api + "/presets") return Response.json({ presets: [portrait, noVidPreset] });
    if (p === api + "/uploads") { uploads++; return Response.json({ ref: "v1" }); }
    return origFetch(url, init);
  };
  window.RPH_H3_OPEN("compose");
  await settleAddon();
  await settleAddon();

  window.document.querySelector("[data-chat-index='1'] [data-rph-h3-btn='msg']").click();
  await settleAddon();
  assert.doesNotMatch($("#prompt").value, /999|隐藏状态/);
  $("#toggle-dialogue-picker").click();
  $("#dlg-add-prev").click();
  $("#compile").click();
  await settleAddon();
  assert.equal(chatBodies[0].stream, true);
  assert.match(chatBodies[0].messages[0].content, /subject_definitions:/);
  assert.match(chatBodies[0].messages[1].content, /<本次必须忠实拍摄的原文>\n\[阿明\] 我转身握住门把手。\n\n\[林晚\]/);
  assert.doesNotMatch(chatBodies[0].messages[1].content, /<前情状态|999|隐藏状态/);

  $("#dlg-only-cur").click();
  $("#opt-dialogue").value = "silent";
  $("#compile").click();
  await settleAddon();
  assert.match(chatBodies[1].messages[0].content, /Silent mode:/);
  assert.match(chatBodies[1].messages[1].content, /<前情状态[^\n]+\n\[阿明\] 我转身握住门把手。\n\n<本次必须忠实拍摄的原文>\n\[林晚\]/);
  assert.doesNotMatch(chatBodies[1].messages[1].content, /第一版带对白的分镜|999|隐藏状态/);

  for (const clear of [$("#dlg-clear"), $('[data-dlg-index="1"]')]) {
    $("#dlg-only-cur").click();
    clear.click();
    $("#prompt").value = "一艘新船驶进港口。";
    $("#prompt").dispatchEvent(new window.Event("input"));
    $("#compile").click();
    await settleAddon();
    const input = chatBodies.at(-1).messages[1].content;
    assert.match(input, /<本次必须忠实拍摄的原文>\n一艘新船驶进港口。\n/);
    assert.doesNotMatch(input, /前情状态|门把手|别走|999|隐藏状态/);
  }

  // Attach ref video on portrait (maxRefVideos: 2), then switch to noVidPreset (maxRefVideos: 0).
  const vidInput = $("#ref-video-input");
  Object.defineProperty(vidInput, "files", { value: [new window.File(["abc"], "clip.mp4", { type: "video/mp4" })], configurable: true });
  vidInput.dispatchEvent(new window.Event("change"));
  $("#prompt").value = "使用 @视频1 缓慢推近";
  $("#preset").value = "no_vid";
  $("#preset").dispatchEvent(new window.Event("change"));
  assert.equal($("#generate").disabled, true);
  assert.equal($("#ref-video-field").hidden, false);
  assert.equal(uploads, 0);
  // Removing @视频1 cleans mention in prompt and re-enables submit.
  $("#ref-videos button").click();
  assert.equal($("#prompt").value.includes("@视频1"), false);
  assert.equal($("#generate").disabled, false);
});

test("multi-dialogue picker pages by index and compiles only selected dialogue in chronological order", async (t) => {
  const character = { id: "c1", name: "林晚", appearance: "黑长发和白风衣" };
  const user = { name: "阿明", description: "旅伴" };
  const worldInfo = "灯塔每夜十二点熄灯。";
  const turns = Array.from({ length: 37 }, (_, index) => ({
    index, isSelf: index % 2 === 1, speaker: index % 2 ? user.name : character.name, content: "剧情「" + index + "」"
  }));
  turns[10].content = "长".repeat(10_500);
  turns[36].content = '<div class="status-panel"><div>隐藏状态</div></div><think>私密推理</think>' + turns[36].content;
  const historyCalls = [];
  let branchId = "main";
  const externalMock = { h3Context: {
    history(anchor, limit, before) {
      historyCalls.push([anchor, limit, before]);
      const end = before ?? turns.length;
      return { character, user, worldInfo, branchId, messages: turns.slice(Math.max(0, end - limit), end), hasEarlier: end > limit };
    }
  } };
  const html = [
    [34, '<div class="generated-image-card"><img src="/extra.png"></div>'],
    [35, '<div class="has-user-images"><img src="/previous.png"><img src="/current.png"></div>'],
    [36, '<div class="generated-image-card"><img src="/current.png"></div>']
  ].map(([index, images]) => '<div data-chat-index="' + index + '">' +
    message('<div class="markdown-body">DOM 占位</div>' + (index === 36 ? images : "")) + (index === 36 ? "" : images) + "</div>").join("");
  const { $, ui, window, calls, clickMessage } = await openAddon(t, {
    html, externalMock, initialTab: null,
    fetchChat() { return chatReply("导演完成分镜。"); },
    setup(win) {
      const fetch = win.fetch;
      win.fetch = (url, init) => url === api + "/presets" ? Response.json({ presets: [{ ...portrait, maxImages: 2 }] }) : fetch(url, init);
    }
  });
  const indexes = (checked = false) => Array.from(ui.querySelectorAll("#dlg-list input" + (checked ? ":checked" : "")),
    (input) => Number(input.dataset.dlgIndex));
  const compile = async () => {
    $("#compile").click();
    await settleAddon();
    const { messages } = JSON.parse(calls.filter((call) => call.url === chatEndpoint).at(-1).init.body);
    const input = messages[1].content;
    const source = input.split("\n<本次必须忠实拍摄的原文>\n")[1]?.split("\n\n<")[0];
    return { input, source };
  };

  clickMessage('[data-chat-index="36"] .message-action-bar');
  await settleAddon();
  assert.deepEqual(historyCalls, [[36, 30, null]]);
  assert.deepEqual(indexes(true), [36]);
  assert.equal($("#prompt").value, "剧情「36」");
  assert.equal($("#dialogue-panel").hidden, true);
  assert.match($("#dialogue-summary").textContent, /已选 1 条对话（#36/);
  assert.equal($("#dlg-images-bar").hidden, true);
  assert.equal($("#toggle-dialogue-picker").getAttribute("aria-expanded"), "false");
  $("#toggle-dialogue-picker").click();
  assert.equal($("#dialogue-panel").hidden, false);
  assert.equal($("#toggle-dialogue-picker").getAttribute("aria-expanded"), "true");
  assert.equal($("#toggle-dialogue-picker").textContent, "收起");
  assert.match($('[data-dlg-index="35"]').parentElement.textContent, /#35我含图剧情「35」/);
  $("#dlg-add-prev").click();
  assert.deepEqual(indexes(true), [35, 36]);
  assert.match($("#dialogue-summary").textContent, /已选 2 条对话（#35–#36 · 12 字）/);
  assert.equal($("#dlg-add-images").textContent, "+ 加入选中对话插图 (1)");
  const first = await compile();
  assert.equal(first.source, "[阿明] 剧情「35」\n\n[林晚] 剧情「36」");
  assert.match(first.input, /<前情状态[^\n]+\n\[阿明\] 剧情「33」\n\[林晚\] 剧情「34」\n\n<本次必须/);
  assert.equal(first.input.split("剧情「35」").length - 1, 1);
  assert.match(first.input, /主要角色：林晚\n黑长发和白风衣/);
  assert.match(first.input, /<世界观与设定摘要>\n灯塔每夜十二点熄灯。/);
  assert.doesNotMatch(first.input, /DOM 占位|隐藏状态|私密推理/);

  $("#dlg-last-4").click();
  assert.deepEqual(indexes(true), [33, 34, 35, 36]);
  assert.equal($("#dlg-images-bar").hidden, false);
  assert.equal($("#dlg-add-images").textContent, "+ 加入选中对话插图 (2)");
  $("#dlg-add-images").click();
  assert.deepEqual(Array.from(ui.querySelectorAll("#refs img"), (img) => img.src), [origin + "/current.png", origin + "/extra.png"]);
  assert.equal($("#dlg-add-images").disabled, true);

  assert.equal(indexes()[0], 7);
  $("#dlg-load-more").click();
  assert.deepEqual(historyCalls.at(-1), [null, 30, 7]);
  assert.deepEqual(indexes(), turns.map(({ index }) => index));
  assert.deepEqual(indexes(true), [33, 34, 35, 36]);
  assert.equal($("#dlg-load-more").hidden, true);
  assert.equal($("#ctx-include-char").checked, true);
  assert.equal($("#ctx-include-world").checked, true);
  $("#opt-fidelity").value = "expand";
  assert.match((await compile()).input, /<世界观与设定摘要>/);
  $("#ctx-include-char").click();
  $("#ctx-include-world").click();
  const prefs = JSON.parse(window.localStorage.getItem("rph-h3-compile-prefs-v2"));
  assert.deepEqual([prefs.includeChar, prefs.includeWorld], [false, false]);
  const withoutContext = await compile();
  assert.match(withoutContext.input, /主要角色：林晚/);
  assert.doesNotMatch(withoutContext.input, /黑长发和白风衣|<世界观与设定摘要>|灯塔每夜/);
  assert.equal(withoutContext.source, turns.slice(-4).map(({ index, speaker }) => `[${speaker}] 剧情「${index}」`).join("\n\n"));

  $("#dlg-last-6").click();
  assert.deepEqual(indexes(true), [31, 32, 33, 34, 35, 36]);
  $("#dlg-only-cur").click();
  assert.deepEqual(indexes(true), [36]);
  $("#dlg-clear").click();
  assert.match($("#dialogue-summary").textContent, /未选对话/);
  $("#dlg-add-prev").click();
  assert.deepEqual(indexes(true), [35]);
  $("#dlg-clear").click();
  $('[data-dlg-index="10"]').click();
  $('[data-dlg-index="0"]').click();
  $("dialog").close();
  window.RPH_H3_OPEN("compose");
  await settleAddon();
  assert.deepEqual(indexes(true), [0, 10]);
  assert.equal(indexes()[0], 0);
  assert.equal($("#dlg-load-more").hidden, true);
  $('[data-dlg-index="0"]').click();
  const long = (await compile()).source;
  assert.equal(long.length, 10_000);
  assert.match(long, /^\[林晚\] 长+$/);

  branchId = "alternate";
  $("dialog").close();
  window.RPH_H3_OPEN("compose");
  await settleAddon();
  assert.deepEqual(indexes(true), []);
  assert.equal(indexes()[0], 7);
  assert.equal($("#dlg-load-more").hidden, false);
});

test("sidebar loads recent dialogue and the Subject Bible restores and gates improvisation context", async (t) => {
  const character = { id: "director-c1", name: "林晚", appearance: "黑长发，白衬衫，声音低沉。" };
  const worldInfo = "当地夜间不能点灯。";
  const historyCalls = [];
  const externalMock = { h3Context: {
    history(...args) {
      historyCalls.push(args);
      return { character, user: { name: "阿明" }, worldInfo, messages: [{ index: 12, speaker: character.name, content: "她站在门边。" }], hasEarlier: false };
    }
  } };
  const bible = "An adult woman with straight black hair, a white cotton shirt and a low, breathy voice.";
  const { $, window, calls } = await openAddon(t, {
    externalMock, initialTab: null,
    fetchChat(_url, { body }) { return chatReply(JSON.parse(body).messages[0].content.startsWith("Distill") ? bible : "她在门边找到了来信。"); }
  });
  window.RPH_H3_OPEN("compose");
  await settleAddon();
  assert.deepEqual(historyCalls, [[null, 30, null]]);
  assert.match($("#dialogue-summary").textContent, /未选对话/);
  assert.equal($('[data-dlg-index="12"]').checked, false);
  assert.equal($("#prompt").value, "");
  $("#compile").click();
  assert.match($("#notice").textContent, /请先选取对话/);

  $("#bible-box").open = true;
  $("#bible-extract").click();
  await settleAddon();
  const extraction = JSON.parse(calls.find((call) => call.url === chatEndpoint).init.body).messages;
  assert.match(extraction[0].content, /objective English visual profile/);
  assert.equal(extraction[1].content, character.appearance);
  assert.equal($("#bible-text").value, bible);
  const saved = window.localStorage.getItem(VISUAL_PROFILES_KEY);
  assert.equal(JSON.parse(saved)[character.id].bible, bible);

  const reopened = await openAddon(t, {
    externalMock,
    setup(win) { win.localStorage.setItem(VISUAL_PROFILES_KEY, saved); },
    fetchChat() { return chatReply("她在门边找到了来信。"); }
  });
  const again = reopened.$;
  assert.equal(again("#bible-text").value, bible);
  assert.match(again("#bible-box summary").textContent, /已锁定/);
  assert.equal(again("#prompt").value, "");
  again("#opt-fidelity").value = "improvise";
  again("#compile").click();
  await settleAddon();
  let body = JSON.parse(reopened.calls.filter((call) => call.url === chatEndpoint).at(-1).init.body);
  assert.equal(body.temperature, 0.7);
  assert.match(body.messages[0].content, /Setting extrapolation/);
  assert.ok(body.messages[1].content.includes("<锁定角色视觉档案（Subject Bible）>\n" + bible));
  assert.ok(body.messages[1].content.includes("<世界观与设定摘要>\n" + worldInfo));
  assert.doesNotMatch(body.messages[1].content, /<本次必须忠实拍摄的原文>/);

  again("#toggle-dialogue-picker").click();
  again("#ctx-include-char").click();
  again("#compile").click();
  await settleAddon();
  body = JSON.parse(reopened.calls.filter((call) => call.url === chatEndpoint).at(-1).init.body);
  assert.doesNotMatch(body.messages[1].content, /<锁定角色视觉档案|straight black hair|黑长发|她在门边找到了来信/);
  assert.match(body.messages[1].content, /<世界观与设定摘要>/);
});

test("legacy Subject Bible migrates into the synchronized character visual profile", async (t) => {
  const legacyKey = "rph-h3-subject-bible-v1";
  const character = { id: "lin-wan", name: "林晚" };
  const bible = "Straight black hair and a white cotton shirt.";
  const legacy = JSON.stringify({ [character.id]: bible });
  const core = await readFile(new URL("../page/core.js", import.meta.url), "utf8");
  const { $, window } = await openAddon(t, {
    externalMock: { h3Context: { character: () => character } },
    setup(win) {
      win.TextEncoder = TextEncoder;
      win.eval(core);
      win.localStorage.setItem(legacyKey, legacy);
    }
  });
  assert.equal(window.RPCore.appKey(VISUAL_PROFILES_KEY), true);
  assert.equal($("#bible-text").value, bible);
  const profile = () => JSON.parse(window.localStorage.getItem(VISUAL_PROFILES_KEY))[character.id];
  assert.deepEqual(profile(), {
    v: 1, bible, autoLoad: false, defaultVariantId: "default",
    variants: [{ id: "default", name: "默认形态", slots: { front: null, side: null, back: null, face: null, prop: null } }]
  });
  $("#bible-clear").click();
  $("dialog").close();
  window.RPH_H3_OPEN("compose");
  assert.equal($("#bible-text").value, "");
  assert.equal(profile().bible, "");
  assert.equal(window.localStorage.getItem(legacyKey), legacy);
});

test("B03/B05 visual profile binds gallery slots per variant, maps characters, and restores auto-load", async (t) => {
  const character = { id: "lin-wan", name: "林晚" };
  const keys = ["front", "face"].map((slot) => "rp-images/characters/林晚/" + slot);
  const urls = keys.map((key) => origin + "/image/api/image?key=" + encodeURIComponent(key));
  const externalMock = { h3Context: { character: () => character } };
  const installPresets = (win) => {
    const fetch = win.fetch;
    win.fetch = async (url, init) => {
      const path = new URL(url, origin).pathname;
      if (path === api + "/presets") return Response.json({ presets: [{ ...portrait, maxImages: 2 }, { ...landscape, maxImages: 1 }] });
      if (path === "/image/api/library") return Response.json({ characters: [{ name: character.name, images: keys.map((key) => ({ key })) }] });
      return fetch(url, init);
    };
  };
  const { $, ui, window, calls } = await openAddon(t, {
    externalMock, setup: installPresets, fetchChat: () => chatReply("她走进灯下。")
  });
  const profile = () => JSON.parse(window.localStorage.getItem(VISUAL_PROFILES_KEY))[character.id];
  const variants = $("#profile-variant");
  const refs = () => [...ui.querySelectorAll("#refs img")].map((img) => img.src);
  const clearRefs = () => { while ($("#refs .remove")) $("#refs .remove").click(); };
  $("#bible-box").open = true;
  assert.equal($("#profile-del-variant").disabled, true);
  $("#profile-variant-name").value = "礼服";
  $("#profile-add-variant").click();
  const variantId = variants.value;
  assert.notEqual(variantId, "default");
  assert.deepEqual([...variants.options].map((option) => option.textContent), ["默认形态", "礼服"]);

  for (const [index, [slot, label]] of [["front", "正面全身"], ["face", "面部特写"]].entries()) {
    $('[data-slot-pick="' + slot + '"]').click();
    await settleAddon();
    assert.equal($("#gallery-picker").hidden, false);
    assert.equal($("#gallery-slot-hint").textContent, "请点击一张图片绑定到「" + label + "」");
    ui.querySelectorAll("#gallery-grid button")[index].click();
    assert.equal($("#gallery-picker").hidden, true);
    assert.equal(refs().length, 0);
    assert.deepEqual(profile().variants[1].slots[slot], { key: keys[index], url: urls[index] });
    const thumb = $('[data-slot-pick="' + slot + '"]').closest(".profile-slot").querySelector("img");
    assert.equal(new URL(thumb.src).pathname, "/image/api/thumb");
    thumb.dispatchEvent(new window.Event("error"));
    assert.equal(thumb.src, urls[index]);
  }
  assert.match($("#bible-box summary").textContent, /已锁定 · 2 图/);
  $('[data-slot-pick="side"]').click();
  $("#gallery-close").click();
  $("#pick-gallery").click();
  assert.equal($("#gallery-slot-hint").hidden, true);
  $("#gallery-close").click();

  variants.value = "default";
  variants.dispatchEvent(new window.Event("change"));
  assert.equal(ui.querySelectorAll("#profile-slots img").length, 0);
  $("#profile-del-variant").click();
  assert.deepEqual([...variants.options].map((option) => option.value), [variantId]);
  assert.equal($("#profile-del-variant").disabled, true);
  assert.equal(profile().defaultVariantId, variantId);
  $("#profile-load-refs").click();
  $("#profile-load-refs").click();
  assert.deepEqual(refs(), urls);

  const compile = async () => {
    $("#compile").click();
    await settleAddon();
    return JSON.parse(calls.filter(({ url }) => url === chatEndpoint).at(-1).init.body).messages[1].content;
  };
  assert.match(await compile(), /@图片1（林晚 · 正面全身）、@图片2（林晚 · 面部特写）/);
  $("#refs .ref-role").click();
  assert.match(await compile(), /@图片1（林晚 · 人物外观）、@图片2（林晚 · 面部特写）/);

  clearRefs();
  $("#preset").value = landscape.name;
  $("#preset").dispatchEvent(new window.Event("change"));
  $("#profile-load-refs").click();
  assert.deepEqual(refs(), urls.slice(0, 1));
  assert.match($("#notice").textContent, /三视图超出当前预设图片上限，已优先载入前 1 张/);
  clearRefs();
  $("#profile-auto-load").click();
  assert.equal(profile().autoLoad, true);
  $("dialog").close();
  window.RPH_H3_OPEN("compose");
  await settleAddon();
  assert.deepEqual(refs(), urls.slice(0, 1));

  const saved = window.localStorage.getItem(VISUAL_PROFILES_KEY);
  const reopened = await openAddon(t, { externalMock, setup(win) {
    installPresets(win);
    win.localStorage.setItem(VISUAL_PROFILES_KEY, saved);
  } });
  assert.equal(reopened.$("#profile-auto-load").checked, true);
  assert.equal(reopened.$("#profile-variant").value, variantId);
  assert.deepEqual([...reopened.ui.querySelectorAll("#refs img")].map((img) => img.src), urls);
});

test("three-view slot picks use the first public reference when the gallery endpoint returns 404", async (t) => {
  const character = "林晚";
  const key = "rp-images/characters/林晚/" + "c".repeat(64);
  let galleryCalls = 0;
  const { $, window } = await openAddon(t, {
    url: origin + "/#" + new URLSearchParams({ h3Image: key, h3Char: character }),
    initialTab: null,
    setup(win) {
      const fetch = win.fetch;
      win.fetch = (url, init) => {
        if (url !== "/image/api/library") return fetch(url, init);
        galleryCalls++;
        return Response.json({}, { status: 404 });
      };
    }
  });
  const ref = { url: $("#refs img").src };
  const slots = () => JSON.parse(window.localStorage.getItem(VISUAL_PROFILES_KEY))[character].variants[0].slots;
  $('[data-slot-pick="front"]').click();
  assert.equal($("#gallery-picker").hidden, false);
  await settleAddon();
  assert.equal($("#gallery-picker").hidden, true);
  assert.deepEqual(slots().front, ref);
  assert.match($("#notice").textContent, /图库不可用，已绑定当前第一张公网参考图/);
  $('[data-slot-pick="side"]').click();
  assert.deepEqual(slots().side, ref);
  assert.equal($("#gallery-picker").hidden, true);
  assert.equal(galleryCalls, 1);
});

test("highlighted text stays locked while browsing and releases when choosing a turn or restoring the whole message", async (t) => {
  const excerpt = "她伸手推开了门";
  const whole = excerpt + "，房间里传来轻轻的脚步声。";
  const html = message('<div class="markdown-body">夜色降下来。</div>') +
    message('<div class="markdown-body">' + whole + '</div>');
  const { $, window, calls } = await openAddon(t, {
    html, initialTab: null,
    setup(win) { win.Range.prototype.getBoundingClientRect = () => ({ width: 150, height: 16, left: 40, top: 90, bottom: 106 }); },
    fetchChat() { return chatReply("分镜已就绪。"); }
  });
  const pickExcerpt = async () => {
    const node = window.document.querySelectorAll(".markdown-body")[1].firstChild;
    const range = window.document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, excerpt.length);
    window.getSelection().addRange(range);
    window.document.dispatchEvent(new window.Event("mouseup"));
    await new Promise((resolve) => setTimeout(resolve, 110));
    const pill = window.document.querySelector(".magic-h3-selection-pill");
    assert.equal(pill.hidden, false);
    pill.click();
    await settleAddon();
  };
  await pickExcerpt();
  $("#toggle-dialogue-picker").click();
  assert.equal($("#dialogue-panel").hidden, false);
  assert.match($("#dialogue-summary").textContent, /已锁定划选片段/);
  $("#compile").click();
  await settleAddon();
  const input = () => JSON.parse(calls.filter((call) => call.url === chatEndpoint).at(-1).init.body).messages[1].content;
  assert.ok(input().includes("<本次必须忠实拍摄的原文>\n" + excerpt + "\n\n<"));
  assert.ok(!input().includes(whole));
  $('[data-dlg-index="0"]').click();
  assert.equal($("#clear-excerpt").hidden, true);
  $("#compile").click();
  await settleAddon();
  assert.match(input(), /<本次必须忠实拍摄的原文>\n\[角色\] 夜色降下来。/);
  assert.ok(!input().includes(excerpt));

  $(".close").click();
  await pickExcerpt();
  $("#clear-excerpt").click();
  assert.equal($("#dialogue-panel").hidden, false);
  assert.equal($('[data-dlg-index="1"]').checked, true);
  assert.equal($("#prompt").value, whole);
});

test("Worker /config rejects non-H3 200 JSON and DELETE cleans R2 archive even if upstream card expired (401)", async (t) => {
  const bucket = makeBucket();
  await seedBucket(bucket, 77, "林晚");
  const ctx = makeContext();
  const testEnv = { RP_SYNC_PASSWORD: "pw", RP_SYNC_R2: bucket, H3_CARD_CODE: "expired-card" };
  let mode = "fake_h3";
  t.mock.method(globalThis, "fetch", async () => {
    if (mode === "fake_h3") return Response.json({ hello: "not-h3" });
    return new Response("unauthorized", { status: 401 });
  });
  const bad = await worker.fetch(req(api + "/config", withAuth(jsonBody({ baseUrl: "https://not-h3.example", cardCode: "c1" }), "pw")), testEnv, ctx);
  assert.equal(bad.status, 400);
  assert.equal(bad.headers.get("Set-Cookie"), null);

  mode = "expired_delete";
  const del = await worker.fetch(req(api + "/jobs/77", withAuth({ method: "DELETE" }, "pw")), testEnv, ctx);
  assert.equal(del.status, 200);
  assert.equal(await bucket.head(r2VideoKey(77)), null);
});

test("Security: custom baseUrl never leaks env.H3_CARD_CODE and blocks siteOrigin self-loop", async (t) => {
  const ctx = makeContext();
  const testEnv = { RP_SYNC_PASSWORD: "pw", H3_CARD_CODE: "SUPER-SECRET-ENV-CARD", H3_BASE_URL: "https://h3.example" };
  let outboundCalls = 0;
  let lastAuth = "";
  let lastHost = "";
  t.mock.method(globalThis, "fetch", async (url, init) => {
    outboundCalls++;
    lastHost = new URL(url).hostname;
    lastAuth = init?.headers?.Authorization || "";
    return Response.json({ presets: [{ name: "standard_portrait", family: "recipe", available: true, durations: [15] }] });
  });

  // 1) /config with custom baseUrl and no cardCode must fail 400 with zero outbound calls.
  const stealAttempt = await worker.fetch(
    req(api + "/config", withAuth(jsonBody({ baseUrl: "https://attacker.example" }), "pw")),
    testEnv, ctx
  );
  assert.equal(stealAttempt.status, 400);
  assert.equal(outboundCalls, 0);
  assert.equal(stealAttempt.headers.get("Set-Cookie"), null);

  // 2) Forged __h3_base cookie without __h3_card must NOT use env.H3_CARD_CODE on status/presets/media.
  const forgedInit = withAuth({ headers: { Cookie: "__h3_base=" + encodeURIComponent("https://attacker.example") } }, "pw");
  const forgedStatus = await (await worker.fetch(req(api + "/status", forgedInit), testEnv, ctx)).json();
  assert.equal(forgedStatus.cardConfigured, false);
  assert.equal(forgedStatus.cardSource, "none");
  assert.equal((await worker.fetch(req(api + "/presets", forgedInit), testEnv, ctx)).status, 503);
  assert.equal((await worker.fetch(req(mediaPath, forgedInit), testEnv, ctx)).status, 503);
  assert.equal(outboundCalls, 0);

  // 3) siteOrigin self-loop is rejected by /config.
  const selfLoop = await worker.fetch(
    req(api + "/config", withAuth(jsonBody({ baseUrl: origin, cardCode: "user-card" }), "pw")),
    testEnv, ctx
  );
  assert.equal(selfLoop.status, 400);
  assert.equal(outboundCalls, 0);

  // 4) User with own cookie card can still change custom baseUrl without leaking env.H3_CARD_CODE.
  const ownInit = withAuth({
    ...jsonBody({ baseUrl: "https://custom-mirror.example" }),
    headers: { "Content-Type": "application/json", Cookie: "__h3_card=user-own-card" }
  }, "pw");
  const okSwitch = await worker.fetch(req(api + "/config", ownInit), testEnv, ctx);
  assert.equal(okSwitch.status, 200);
  assert.equal(outboundCalls, 1);
  assert.equal(lastHost, "custom-mirror.example");
  assert.equal(lastAuth, "Bearer user-own-card");
});

test("Frontend refuses saving a custom baseUrl without cardCode when currently using server default card", async (t) => {
  const { $, calls, window } = await openAddon(t, {
    cardConfigured: true,
    setup(win) {
      const origFetch = win.fetch;
      win.fetch = async (url, init) => {
        const p = new URL(url, origin).pathname;
        if (p === api + "/status") {
          return Response.json({
            authRequired: false, authenticated: true, cardConfigured: true, cardSource: "server",
            baseUrl: "https://h3.example", defaultBaseUrl: "https://h3.example",
            serverCardConfigured: true, r2Enabled: true, addonVersion: ADDON_VERSION
          });
        }
        return origFetch(url, init);
      };
    }
  });
  await settleAddon();
  window.RPH_H3_OPEN("compose");
  await settleAddon();
  $("#edit-conn").click();
  $("#h3-base-url").value = "https://other-mirror.example";
  $("#h3-card-code").value = "";
  const beforeConfigCalls = calls.filter((c) => c.path === api + "/config").length;
  $("#save-conn").click();
  await settleAddon();
  assert.equal(calls.filter((c) => c.path === api + "/config").length, beforeConfigCalls);
  assert.match($("#notice").textContent, /自定义 H3 接口地址/);
});

test("gallery handoff opens the composer and picker uses the protected character library", async (t) => {
  const firstKey = "rp-images/characters/林晚/" + "a".repeat(64);
  const secondKey = "rp-images/characters/沈知夏/" + "b".repeat(64);
  const imageUrl = (key) => origin + "/image/api/image?key=" + encodeURIComponent(key);
  const query = new URLSearchParams({ h3Image: firstKey, h3Char: "林晚", keep: "1" });
  const requests = [];
  let groups = [{ name: "林晚", images: [{ key: firstKey }] }, { name: "沈知夏", images: [{ key: secondKey }] }];
  const { $, ui, window, calls } = await openAddon(t, {
    url: origin + "/?" + query + "#scene",
    initialTab: null,
    externalMock: { h3Context: { character: () => ({ name: "另一个角色" }) } },
    setup(win) {
      win.localStorage.setItem("rp_hub_sync_password_v1", "site-gallery-secret");
      win.localStorage.setItem("rph-h3-presets-cache-v2", JSON.stringify({ presets: [{ ...portrait, maxImages: 0 }] }));
      const fetch = win.fetch;
      win.fetch = async (url, init) => {
        const path = new URL(url, origin).pathname;
        if (path === "/image/api/library") {
          requests.push(new Headers(init.headers).get("x-rp-sync-password"));
          return groups ? Response.json({ characters: groups }) : new Response(null, { status: 404 });
        }
        if (path === "/image/api/image") return new Response(bytes, { headers: { "Content-Type": "image/png" } });
        return fetch(url, init);
      };
    }
  });
  assert.equal($("dialog").open, true);
  assert.equal($("#compose").hidden, false);
  assert.equal($("#prompt").value, "@图片1 ");
  assert.equal($("#refs img").src, imageUrl(firstKey));
  assert.equal(window.location.href, origin + "/?keep=1#scene");

  $("#pick-gallery").click();
  await settleAddon();
  assert.deepEqual(requests, ["site-gallery-secret"]);
  assert.equal($("#gallery-picker").hidden, false);
  assert.deepEqual([...ui.querySelectorAll("#gallery-grid img")].map((img) => img.alt), ["林晚"]);
  // First image already preloaded from handoff shows selected badge "1".
  assert.equal($("#gallery-grid button").classList.contains("is-selected"), true);
  assert.equal($("#gallery-grid .gallery-check").textContent, "1");
  $("#gallery-all").click();
  const thumbs = ui.querySelectorAll("#gallery-grid img");
  assert.equal(thumbs.length, 2);
  assert.equal(new URL(thumbs[1].src).pathname, "/image/api/thumb");
  thumbs[1].dispatchEvent(new window.Event("error"));
  assert.equal(thumbs[1].src, imageUrl(secondKey));
  // Multi-select keeps picker open and toggles selected badge cleanly.
  thumbs[1].closest("button").click();
  assert.equal($("#gallery-picker").hidden, false);
  assert.deepEqual([...ui.querySelectorAll("#refs img")].map((img) => img.src), [imageUrl(firstKey), imageUrl(secondKey)]);
  assert.equal($("#refs .ref:last-child .ref-role").textContent, "图片2 · 构图插图");
  // Clicking selected tile toggles it off, then clicking again adds it back.
  ui.querySelectorAll("#gallery-grid button")[1].click();
  assert.equal(ui.querySelectorAll("#refs img").length, 1);
  ui.querySelectorAll("#gallery-grid button")[1].click();
  assert.equal(ui.querySelectorAll("#refs img").length, 2);
  $("#gallery-close").click();
  assert.equal($("#gallery-picker").hidden, true);

  // Reopening uses session cache (no extra fetch); clicking 刷新 re-fetches and supports 12/page pagination.
  $("#pick-gallery").click();
  await settleAddon();
  assert.equal(requests.length, 1);
  const extraImgs = Array.from({ length: 14 }, (_, i) => ({
    key: "rp-images/characters/沈知夏/" + String(i).padStart(64, "b")
  }));
  groups = [{ name: "沈知夏", images: extraImgs }];
  $("#gallery-refresh").click();
  await settleAddon();
  assert.equal(requests.length, 2);
  assert.equal($("#gallery-all").classList.contains("active"), true);
  assert.equal(ui.querySelectorAll("#gallery-grid img").length, 12);
  assert.equal($("#gallery-pager").hidden, false);
  assert.match($("#gallery-page-info").textContent, /第 1 \/ 2 页/);
  $("#gallery-next").click();
  assert.equal(ui.querySelectorAll("#gallery-grid img").length, 2);
  assert.match($("#gallery-page-info").textContent, /第 2 \/ 2 页/);
  $("#gallery-prev").click();
  assert.equal(ui.querySelectorAll("#gallery-grid img").length, 12);

  groups = null;
  $("#gallery-refresh").click();
  await settleAddon();
  assert.equal($("#gallery-status").textContent, "当前站点未启用 R2 图库");
  assert.equal($("#gallery-pager").hidden, true);
  $("#gallery-close").click();

  $("#prompt").value += "雨中相见。";
  $("#job-form").requestSubmit();
  await settleAddon();
  const job = JSON.parse(calls.find((call) => call.path === api + "/jobs").init.body);
  assert.equal(job.characterName, "林晚");
  assert.equal(job.images.length, 2);
});

test("B17 completed cards carry the previous scene into single-clip compilation and still support current capture and upscale", async (t) => {
  const subject = "A woman in a wet white coat. " + "x".repeat(600) + "SUBJECT OVERFLOW";
  const retention = "Keep the coat and camera axis fixed. " + "y".repeat(350) + "RETENTION OVERFLOW";
  const tail = "She holds the door open under blue light. " + "z".repeat(450) + "SHOT OVERFLOW";
  const prior = directorUnit("A rainy meeting.", subject, tail).replace("Keep the coat and camera axis fixed.", retention);
  const archived = { h3JobId: id, prompt: prior, preset: portrait.name, characterName: "林晚" };
  const up = { name: "up_2x", label: "超分", family: "upscale", inputKind: "video", available: true };
  let presets = [portrait];
  const uploads = [];
  const jobs = [];
  const frames = [];
  const { $, ui, window, calls } = await openAddon(t, {
    initialTab: "library",
    fetchChat: () => chatReply("她收起雨伞，走进门厅。"),
    setup(win) {
      const fetch = win.fetch;
      win.fetch = async (url, init) => {
        const path = new URL(url, origin).pathname;
        if (path === api + "/presets") return Response.json({ presets });
        if (path === api + "/library") return Response.json({ items: [archived] });
        if (path === mediaPath) {
          const response = new Response(bytes, { headers: { "Content-Type": "video/mp4" } });
          response.blob = async () => new win.Blob([bytes], { type: "video/mp4" });
          return response;
        }
        if (path === api + "/uploads") {
          uploads.push(init.body);
          return Response.json({ ref: "video-ref" });
        }
        if (path === api + "/jobs") {
          jobs.push(JSON.parse(init.body));
          return Response.json({ job: { id: "43", status: "pending" } });
        }
        return fetch(url, init);
      };
      win.HTMLMediaElement.prototype.pause = () => {};
      win.HTMLCanvasElement.prototype.getContext = function (kind) {
        assert.equal(kind, "2d");
        return { drawImage: (video) => frames.push([video.currentTime, this.width, this.height]) };
      };
      win.HTMLCanvasElement.prototype.toBlob = (callback, type, quality) => {
        assert.equal(type, "image/jpeg");
        assert.equal(quality, 0.92);
        callback(new win.Blob([bytes], { type }));
      };
      win.URL.createObjectURL = (file) => {
        assert.equal(file.name, "frame-42.jpg");
        return "blob:" + origin + "/frame";
      };
      win.URL.revokeObjectURL = () => {};
    }
  });
  const action = (name) => [...ui.querySelectorAll('[data-job-id="42"] button')].find((button) => button.textContent === name);
  assert.equal(action("超分"), undefined);
  const video = $("#jobs video");
  let readyState = 1;
  let currentTime = 0;
  Object.defineProperties(video, {
    videoWidth: { value: 720 }, videoHeight: { value: 1280 }, duration: { value: 10 },
    readyState: { get: () => readyState },
    currentTime: { get: () => currentTime, set: (value) => { currentTime = value; } }
  });
  action("截帧续拍").click();
  assert.equal(video.getAttribute("src"), mediaPath + "?kind=video");
  assert.equal(currentTime, 0);
  readyState = 2;
  video.dispatchEvent(new window.Event("loadeddata"));
  await settleAddon();
  assert.equal(currentTime, 9.85);
  assert.deepEqual(frames, []);
  video.dispatchEvent(new window.Event("seeked"));
  await settleAddon();
  assert.equal($("#prompt").value, "@图片1 承接上一幕画面，");
  assert.equal($("#refs img").src, "blob:" + origin + "/frame");
  assert.match($("#notice").textContent, /已截取视频画面作为 @图片1/);
  $("#prompt").value += "她收起雨伞，走进门厅。";
  $("#compile").click();
  await settleAddon();
  const input = JSON.parse(calls.find(({ url }) => url === chatEndpoint).init.body).messages[1].content;
  assert.match(input, /可用参考素材：@图片1（构图插图）/);
  const continuity = input.match(/<上一幕成片承接状态（@图片1 为上一段截帧，须延续人物外貌、服装与环境，严禁重演上一段动作）>\n([\s\S]*?)\n\n</)[1];
  assert.deepEqual(continuity.split("\n"), [
    "subject_definitions: " + ("<Subject 1>: " + subject).slice(0, 500),
    "retention_analysis: " + retention.slice(0, 300),
    ("[Shot 4] At 00:11.000: " + tail).slice(0, 400)
  ]);
  assert.match(input, /<本次必须忠实拍摄的原文>\n@图片1 承接上一幕画面，她收起雨伞，走进门厅。/);

  presets = [portrait, up];
  $("#library-tab").click();
  await settleAddon();
  currentTime = 3.2;
  action("截帧续拍").click();
  await settleAddon();
  assert.deepEqual(frames, [[9.85, 720, 1280], [3.2, 720, 1280]]);
  assert.deepEqual([...$("#preset").options].map((option) => option.value), [portrait.name]);
  $("#library-tab").click();
  action("超分").click();
  await settleAddon();
  assert.equal(uploads[0].get("kind"), "video");
  assert.equal(uploads[0].get("file").size, bytes.length);
  assert.equal(jobs.length, 1);
  assert.equal(typeof jobs[0].idempotencyKey, "string");
  assert.ok(jobs[0].idempotencyKey.length > 0);
  assert.deepEqual({ preset: jobs[0].preset, video: jobs[0].video, prompt: jobs[0].prompt, characterName: jobs[0].characterName },
    { preset: up.name, video: "video-ref", prompt: archived.prompt, characterName: archived.characterName });
  assert.match($('[data-job-id="43"]').textContent, /排队中/);
});

test("loading full and split Parts selects compatible fixed durations and rejects a missing duration", async (t) => {
  const front = directorUnit("Front", "A woman in a white coat.", "She opens the gate.");
  const rear = directorUnit("Rear", "A woman in a white coat.", "She walks into the yard.");
  const part = front + "\n---------\n" + rear;
  const fixedLandscape = { ...landscape, durations: [30] };
  const fixedPortrait = { ...portrait, name: "fixed_30_portrait", defaultSeconds: 30, durations: [30] };
  for (const has30s of [true, false]) {
    const { $, ui, window, calls } = await openAddon(t, {
      setup(win) {
        const fetch = win.fetch;
        win.fetch = (url, init) => url === api + "/presets"
          ? Response.json({ presets: has30s ? [portrait, fixedLandscape, fixedPortrait] : [portrait] }) : fetch(url, init);
      },
      fetchChat: () => chatReply(part)
    });
    assert.equal($("#preset").value, portrait.name);
    $("#opt-total-duration").value = "30";
    $("#prompt").value = "她穿过大门。";
    $("#compile").click();
    await settleAddon();
    const action = (label) => [...ui.querySelectorAll(".part-card button")].find((button) => button.textContent === label);
    action("载入整段 30s").click();
    assert.equal($("#prompt").value, part);
    assert.equal($("#preset").value, has30s ? fixedPortrait.name : portrait.name);
    assert.equal($("#generate").disabled, !has30s);
    if (!has30s) {
      assert.equal($("#generate").textContent, "当前预设不支持 30 秒，请切预设或拆 15 秒");
      $("#generate").disabled = false;
      $("#generate").form.dispatchEvent(new window.Event("submit", { cancelable: true }));
      await settleAddon();
      assert.equal($("#generate").disabled, true);
      assert.equal(calls.some(({ path }) => path === api + "/jobs"), false);
    }
    action("载入前半 0–15s").click();
    assert.equal($("#prompt").value, front);
    assert.equal($("#preset").value, portrait.name);
    assert.equal($("#generate").disabled, false);
    $("#parts-clear").click();
    $("#prompt").value = part;
    $("#prompt").dispatchEvent(new window.Event("input"));
    assert.equal($("#generate").disabled, true);
    assert.match($("#generate").textContent, /当前预设不支持 30 秒/);
  }
});

test("continuing a truncated relay finishes the current Part and resumes the remaining Parts", async (t) => {
  for (const duration of [60, 90]) {
    const parts = Array.from({ length: duration / 30 }, (_, index) =>
      directorUnit("Front " + (index + 1), "A woman in a white coat.", "She opens the gate.") + "\n---------\n" +
      directorUnit("Rear " + (index + 1), "A woman in a white coat.", "She follows the path " + (index + 1) + "."));
    const truncated = (content) => Response.json({ choices: [{ message: { content }, finish_reason: "length" }] });
    const outputs = [truncated("Partial Part 1"), chatReply(parts[0]),
      ...(duration === 90 ? [truncated("Partial Part 2"), chatReply(parts[1]), chatReply(parts[2])] : [chatReply(parts[1])])];
    const character = { id: "relay", name: "林晚" };
    const { $, window, calls } = await openAddon(t, {
      externalMock: { h3Context: { character: () => character } },
      fetchChat: () => outputs.shift()
    });
    const inputs = () => calls.filter(({ url }) => url === chatEndpoint).map(({ init }) => JSON.parse(init.body).messages[1].content);
    const saved = () => JSON.parse(window.localStorage.getItem("rph-h3-script-drafts-v1"))[character.id];
    $("#opt-total-duration").value = String(duration);
    $("#prompt").value = "她沿着小路往前走。";
    $("#compile").click();
    await settleAddon();
    assert.match(inputs()[0], /Write only PART 1/);
    assert.equal(inputs().length, 1);
    const scriptId = saved().scriptId;
    $("#refine-continue").click();
    await settleAddon();
    assert.match(inputs()[1], /Partial Part 1$/);
    assert.match(inputs()[2], /Write only PART 2[\s\S]*She follows the path 1/);
    if (duration === 90) {
      assert.equal($("#prompt").value, "Partial Part 2");
      $("#refine-continue").click();
      await settleAddon();
      assert.match(inputs()[3], /Partial Part 2$/);
      assert.match(inputs()[4], /Write only PART 3[\s\S]*She follows the path 2/);
    }
    assert.deepEqual(saved().parts, parts.map((text) => ({ text })));
    assert.equal(saved().scriptId, scriptId);
    assert.equal(outputs.length, 0);
    assert.equal($("#refine-continue").hidden, true);
    assert.equal($("#notice").textContent, "已补全并生成全部 " + parts.length + " 部分剧本。");
  }
});

test("60s relay persists edits, restores the split draft and continues only within the submitted script", async (t) => {
  const draftKey = "rph-h3-script-drafts-v1";
  const prefsKey = "rph-h3-compile-prefs-v2";
  const character = { id: "relay-c1", name: "林晚" };
  const externalMock = { h3Context: { history: () => ({ character, messages: [], hasEarlier: false }) } };
  const front = directorUnit("PART 1 of 2 — SUB-PART 1 of 2", "A woman in a white coat.", "She reaches for the latch.");
  const rear = directorUnit("PART 1 of 2 — SUB-PART 2 of 2", "A woman in a rain-darkened white coat.", "She holds a brass key at shoulder height.");
  const part1 = front + "\n---------\n" + rear;
  const part2 = directorUnit("PART 2 of 2 — SUB-PART 1 of 2", "A woman with a brass key.", "The lock opens.") +
    "\n---------\n" + directorUnit("PART 2 of 2 — SUB-PART 2 of 2", "A woman with an empty hand.", "She enters the house.");
  const beats = "第 1 部：走进雨里，找到钥匙。\n第 2 部：开锁，回到屋里。";
  const replies = [beats, part1, part2];
  const { $, ui, window, calls } = await openAddon(t, { externalMock, fetchChat() { return chatReply(replies.shift()); } });
  $("#prompt").value = "她在雨里找到钥匙，打开家门。";
  $("#preset").value = landscape.name;
  $("#preset").dispatchEvent(new window.Event("change"));
  $("#opt-total-duration").value = "60";
  $("#opt-total-duration").dispatchEvent(new window.Event("change"));
  assert.equal($("#beat-sheet-box").hidden, false);
  $("#gen-beats").click();
  await settleAddon();
  assert.equal($("#beat-sheet").value, beats);
  const editedBeats = beats + "\n钥匙先在门边挂钩露出。";
  $("#beat-sheet").value = editedBeats;
  $("#beat-sheet").dispatchEvent(new window.Event("change"));
  $("#compile").click();
  await settleAddon();
  const [outline, first, second] = calls.filter((call) => call.url === chatEndpoint).map(({ init }) => JSON.parse(init.body).messages);
  assert.match(outline[0].content, /中文分部大纲，共 2 部分/);
  assert.match(first[0].content, /30s Part:.*--------- separator/);
  assert.match(first[1].content, /Write only PART 1 of 2 \(0–30s total time\)/);
  assert.match(second[1].content, /Write only PART 2 of 2 \(30–60s total time\)/);
  for (const messages of [first, second]) assert.ok(messages[1].content.includes("<中文分部大纲>\n" + editedBeats));
  const continuity = second[1].content.split("<上一段结尾衔接锚点")[1];
  assert.match(continuity, /subject_definitions:\n<Subject 1>: A woman in a rain-darkened white coat/);
  assert.match(continuity, /\[Shot 4\] At 00:11\.000: She holds a brass key at shoulder height/);
  assert.equal(ui.querySelectorAll(".part-card").length, 2);
  const partAction = (label) => [...ui.querySelectorAll(".part-card:first-child button")].find((button) => button.textContent === label);
  partAction("载入后半 15–30s").click();
  assert.equal($("#prompt").value, rear);
  partAction("载入整段 30s").click();
  assert.equal($("#prompt").value, part1);
  assert.equal($("#opt-seconds").value, "30");
  $("#opt-seconds").value = "15";
  $("#opt-seconds").dispatchEvent(new window.Event("change"));
  assert.equal($("#generate").disabled, true);
  const editPrompt = (text) => {
    $("#prompt").value = text;
    $("#prompt").dispatchEvent(new window.Event("input"));
  };
  const editedRear = rear.replace("brass key", "iron key");
  editPrompt(front + "\n---------\n" + editedRear);
  partAction("载入后半 15–30s").click();
  assert.equal($("#prompt").value, editedRear);
  partAction("载入前半 0–15s").click();
  assert.equal($("#prompt").value, front);
  assert.equal($("#opt-seconds").value, "15");
  const editedFront = front.replace(/PART 1 of 2 — SUB-PART 1 of 2/, "PART 1 of 2 — SUB-PART 1 of 2 at the back door");
  editPrompt("");
  editPrompt(editedFront);
  assert.match($(".part-preview").textContent, /at the back door/);
  partAction("载入后半 15–30s").click();
  const draft = window.localStorage.getItem(draftKey);
  const saved = JSON.parse(draft)[character.id];
  assert.ok(saved.scriptId);
  assert.deepEqual(saved.parts, [{ text: editedFront + "\n---------\n" + editedRear }, { text: part2 }]);
  assert.deepEqual([saved.totalDuration, saved.beatSheet, saved.activePart, saved.activeSubPart], [60, editedBeats, 0, 1]);

  const jobs = [];
  const frames = [];
  const newerParts = [part1.replace("She reaches for the latch.", "She closes the window."), part2.replace("The lock opens.", "A bell rings.")];
  const repliesForNewScript = [...newerParts];
  let poll;
  const reopened = await openAddon(t, { externalMock, r2Enabled: false, fetchChat: () => chatReply(repliesForNewScript.shift()), setup(win) {
    win.localStorage.setItem(draftKey, draft);
    win.localStorage.setItem(prefsKey, window.localStorage.getItem(prefsKey));
    Object.defineProperty(win.document, "hidden", { value: false });
    const timer = win.setTimeout.bind(win);
    win.setTimeout = (fn, delay) => delay === 2500 ? (poll = fn, -1) : timer(fn, delay);
    const fetch = win.fetch;
    win.fetch = (url, init) => {
      if (url === api + "/jobs") {
        jobs.push(JSON.parse(init.body));
        return Response.json({ job: { id, status: "pending" } });
      }
      if (url === api + "/jobs/" + id) return Response.json({ job: { id, status: "done", has_video: true } });
      return fetch(url, init);
    };
    win.HTMLMediaElement.prototype.pause = () => {};
    win.HTMLCanvasElement.prototype.getContext = () => ({ drawImage(video) { frames.push(video.currentTime); } });
    win.HTMLCanvasElement.prototype.toBlob = (callback) => callback(new win.Blob([bytes], { type: "image/jpeg" }));
    win.URL.createObjectURL = () => "blob:" + origin + "/tail-frame";
  } });
  const again = reopened.$;
  assert.equal(again("#beat-sheet").value, editedBeats);
  assert.equal(again("#opt-total-duration").value, "60");
  assert.equal(again("#prompt").value, editedRear);
  again("#preset").value = landscape.name;
  again("#preset").dispatchEvent(new reopened.window.Event("change"));
  again("#generate").click();
  await settleAddon();
  assert.equal(jobs.length, 1);
  assert.deepEqual([jobs[0].prompt, jobs[0].seconds, jobs[0].characterName], [editedRear, 15, character.name]);
  const [localJob] = JSON.parse(reopened.window.localStorage.getItem("rph-h3-jobs-v2"));
  assert.deepEqual(localJob.series, { charKey: character.id, scriptId: saved.scriptId, partIndex: 0, subPartIndex: 1, hasSubParts: true, totalParts: 2 });
  assert.equal(again('[data-action="next-part"]'), null);
  await poll();
  assert.equal(again("#library").hidden, false);
  const next = again('[data-action="next-part"]');
  assert.equal(next.textContent, "尾帧接拍下一段");
  const video = again("#jobs video");
  Object.defineProperties(video, {
    videoWidth: { value: 1184 }, videoHeight: { value: 672 }, duration: { value: 15 }, readyState: { value: 2 }
  });
  video.currentTime = 3;
  next.click();
  assert.equal(video.currentTime, 14.85);
  video.dispatchEvent(new reopened.window.Event("seeked"));
  await settleAddon();
  assert.deepEqual(frames, [14.85]);
  assert.equal(again("#compose").hidden, false);
  assert.equal(again("#refs img").src, "blob:" + origin + "/tail-frame");
  assert.equal(again("#prompt").value, part2.split("\n---------\n")[0].replace("<Subject 1>:", "<Subject 1> (@图片1):"));
  assert.equal(again("#opt-seconds").value, "15");
  assert.match(again("#notice").textContent, /@图片1 载入 Part 2 前半 0–15s/);

  again("#compile").click();
  await settleAddon();
  const newerDraft = JSON.parse(reopened.window.localStorage.getItem(draftKey))[character.id];
  assert.notEqual(newerDraft.scriptId, saved.scriptId);
  assert.deepEqual(newerDraft.parts, newerParts.map((text) => ({ text })));
  again("#library-tab").click();
  assert.equal(again('[data-action="next-part"]'), null);
  next.click();
  assert.equal(again("#compose").hidden, true);
  assert.deepEqual(frames, [14.85]);
});

test("library cards fold and expand a full director prompt", async (t) => {
  const prompt = directorUnit("A quiet arrival", "A woman in a white coat.", "She waits at the open door.");
  const { $ } = await openAddon(t, { initialTab: "library", setup(win) {
    const fetch = win.fetch;
    win.fetch = (url, init) => new URL(url, origin).pathname === api + "/library"
      ? Response.json({ items: [{ h3JobId: id, prompt, preset: portrait.name }] })
      : fetch(url, init);
  } });
  const preview = $(".job-prompt");
  const toggle = $(".job-prompt-toggle");
  assert.equal(preview.textContent, prompt);
  assert.equal(preview.classList.contains("is-expanded"), false);
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  toggle.click();
  assert.equal(preview.classList.contains("is-expanded"), true);
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  assert.equal(toggle.textContent, "收起");
  toggle.click();
  assert.equal(preview.classList.contains("is-expanded"), false);
});

test("advanced overrides are sent only when explicitly selected", async (t) => {
  const simple = { ...portrait, maxRefVideos: 0, maxRefAudios: 0 };
  const { $, window, calls } = await openAddon(t, {
    setup(win) {
      const fetch = win.fetch;
      win.fetch = (url, init) => url === api + "/presets" ? Response.json({ presets: [simple] }) : fetch(url, init);
    }
  });
  assert.equal($("#advanced-box").hidden, false);
  assert.equal($("#advanced-box").open, false);
  $("#prompt").value = "夜幕落下";
  $("#job-form").requestSubmit();
  await settleAddon();

  $("#compose-tab").click();
  $("#advanced-box").open = true;
  for (const [selector, value] of [["#opt-interpolate", "false"], ["#opt-resolution", "720x1280"], ["#opt-steps", "28"]]) {
    $(selector).value = value;
    $(selector).dispatchEvent(new window.Event("change"));
  }
  $("#job-form").requestSubmit();
  await settleAddon();
  const [defaults, custom] = calls.filter((call) => call.path === api + "/jobs").map((call) => JSON.parse(call.init.body));
  for (const key of ["interpolate", "width", "height", "sampler_steps"]) assert.equal(Object.hasOwn(defaults, key), false);
  assert.equal(custom.interpolate, false);
  assert.deepEqual([custom.width, custom.height, custom.sampler_steps], [720, 1280, 28]);
});

test("B15/B16 recompose recovers a local job and the known specs of a legacy R2 archive", async (t) => {
  const legacy = { h3JobId: id + 1, preset: landscape.name, prompt: "旧归档的傍晚港口。", width: 720, height: 1280, seconds: 30 };
  const { $, ui, window, calls, clickMessage } = await openAddon(t, {
    html: message('<div class="markdown-body">她提起桌上的帽子。<div class="generated-image-card">' +
      '<img src="https://images.example/hat.png"></div></div>'),
    setup(win) {
      win.HTMLMediaElement.prototype.pause = () => {};
      const fetch = win.fetch;
      win.fetch = (url, init) => new URL(url, origin).pathname === api + "/library"
        ? Response.json({ items: [legacy], totalCount: 1, hasMore: false }) : fetch(url, init);
    },
    fetchChat: () => Response.json({ job: { id, status: "done" } })
  });
  clickMessage(".message-action-bar");
  $("#preset").value = landscape.name;
  $("#preset").dispatchEvent(new window.Event("change"));
  $(".ref-role").click();
  assert.match($(".ref-role").textContent, /场景环境/);
  for (const [kind, name] of [["video", "motion.mp4"], ["audio", "voice.mp3"]]) {
    const input = $("#ref-" + kind + "-input");
    Object.defineProperty(input, "files", { value: [new window.File(["media"], name)] });
    input.dispatchEvent(new window.Event("change"));
  }
  $("#opt-seconds").value = "15";
  $("#opt-resolution").value = "1280x720";
  $("#opt-interpolate").value = "false";
  $("#opt-steps").value = "28";
  const originalPrompt = $("#prompt").value;
  $("#job-form").requestSubmit();
  await settleAddon();
  const jobRequests = () => calls.filter((call) => call.path === api + "/jobs").map((call) => JSON.parse(call.init.body));
  const [submitted] = jobRequests();
  assert.ok(submitted);
  const { idempotencyKey, ...videoInput } = submitted;
  assert.ok(idempotencyKey);
  assert.deepEqual(videoInput, {
    preset: landscape.name, prompt: originalPrompt, images: ["uploaded-asset"], seconds: 15,
    width: 1280, height: 720, interpolate: false, sampler_steps: 28,
    ref_videos: ["uploaded-asset"], ref_audios: ["uploaded-asset"],
    imageRoles: ["场景环境"],
    imageMeta: [{ role: "场景环境", label: "场景环境", url: "https://images.example/hat.png" }],
    refVideoNames: ["motion.mp4"],
    refAudioNames: ["voice.mp3"]
  });
  const recompose = (id) => [...ui.querySelectorAll('[data-job-id="' + id + '"] button')]
    .find((button) => button.textContent === "再来一条").click();

  $("#compose-tab").click();
  $("#preset").value = portrait.name;
  $("#preset").dispatchEvent(new window.Event("change"));
  for (const selector of ["#opt-resolution", "#opt-interpolate", "#opt-steps"]) $(selector).value = "";
  $("#advanced-box").open = false;
  $("#library-tab").click();
  recompose(id);
  assert.equal($("#prompt").value, originalPrompt);
  assert.match($(".ref-role").textContent, /场景环境/);
  assert.match($("#ref-videos").textContent, /motion\.mp4/);
  assert.match($("#ref-audios").textContent, /voice\.mp3/);
  assert.equal($("#preset").value, landscape.name);
  assert.equal($("#opt-seconds").value, "15");
  assert.equal($("#opt-resolution").value, "1280x720");
  assert.equal($("#opt-interpolate").value, "false");
  assert.equal($("#opt-steps").value, "28");
  assert.equal($("#advanced-box").open, true);
  $("#job-form").requestSubmit();
  await settleAddon();
  const { idempotencyKey: secondKey, ...retried } = jobRequests()[1];
  assert.notEqual(secondKey, idempotencyKey);
  assert.deepEqual(retried, videoInput);
  assert.equal(calls.filter((call) => call.path === api + "/uploads").length, 3);

  $("#advanced-box").open = false;
  recompose(legacy.h3JobId);
  assert.equal($("#prompt").value, legacy.prompt);
  assert.equal($("#opt-seconds").value, "30");
  assert.equal($("#opt-resolution").value, "720x1280");
  assert.equal($("#opt-interpolate").value, "");
  assert.equal($("#opt-steps").value, "");
  assert.equal($("#advanced-box").open, true);
  assert.equal($(".ref-role"), null);
  assert.equal($("#ref-videos button"), null);
  assert.equal($("#ref-audios button"), null);
  assert.equal($("#notice").textContent, "已恢复提示词与已知规格（旧归档不含原始参考素材或步数，可按需补充）。");
});

test("background polling reports completion and failure and the toast opens the matching card", async (t) => {
  const timers = new Map();
  let timerId = 0;
  const scrolled = [];
  const jobStates = new Map([[42, "pending"], [43, "running"], [44, "running"]]);
  const { $ } = await openAddon(t, {
    initialTab: null,
    setup(win) {
      Object.defineProperty(win.document, "hidden", { value: false });
      win.setTimeout = (fn, ms) => { timers.set(++timerId, { fn, ms }); return timerId; };
      win.clearTimeout = (key) => timers.delete(key);
      win.HTMLElement.prototype.scrollIntoView = function () { scrolled.push(this.dataset.jobId); };
      win.HTMLMediaElement.prototype.pause = () => {};
      win.localStorage.setItem("rph-h3-jobs-v2", JSON.stringify([...jobStates].map(([id, status]) => ({
        id, status, preset: portrait.name, prompt: "月下相见", characterName: "林晚"
      }))));
      const fetch = win.fetch;
      win.fetch = (url, init) => {
        const match = /\/jobs\/(\d+)$/.exec(url);
        if (!match) return fetch(url, init);
        // 本地存的是老记录（任务号是数字），接口回的任务号是字符串。
        const status = jobStates.get(Number(match[1]));
        return Response.json({ job: { id: match[1], status, has_video: status === "done", error: status === "failed" ? "生成超时" : "" } });
      };
    }
  });
  const runTimer = async (delay) => {
    const [key, timer] = [...timers].find(([, entry]) => entry.ms === delay);
    timers.delete(key);
    await timer.fn();
  };
  jobStates.set(42, "done");
  await runTimer(0);
  assert.equal($("dialog").open, false);
  assert.equal($("dialog #h3-toast"), null);
  assert.equal($("#h3-toast").hidden, false);
  assert.match($("#h3-toast").textContent, /《林晚》视频已生成 · 点击观看/);
  $("#h3-toast-message").click();
  assert.equal($("dialog").open, true);
  assert.equal($("#library").hidden, false);
  assert.equal($("#h3-toast").hidden, true);
  assert.deepEqual(scrolled, ["42"]);
  await settleAddon();

  $("#compose-tab").click();
  jobStates.set(43, "failed");
  await runTimer(4000);
  assert.equal($("#h3-toast").hidden, false);
  assert.match($("#h3-toast").textContent, /视频生成失败：生成超时/);
  $("#h3-toast-close").click();
  assert.equal($("#compose").hidden, false);
  assert.equal($("#h3-toast").hidden, true);
  jobStates.set(44, "failed");
  await runTimer(4000);
  assert.equal($("#h3-toast").hidden, false);
  await runTimer(8000);
  assert.equal($("#h3-toast").hidden, true);
});

test("library character and keyword filters, storage summary and chunked batch deletion work together", async (t) => {
  let archived = Array.from({ length: 13 }, (_, index) => ({
    h3JobId: String(index + 2), characterName: "林晚", prompt: "雪夜 " + index, preset: portrait.name
  }));
  const queries = [];
  const chunks = [];
  const confirms = [];
  let searchTimer;
  const { $, ui, window } = await openAddon(t, {
    initialTab: "library",
    setup(win) {
      win.confirm = (message) => { confirms.push(message); return true; };
      win.localStorage.setItem("rph-h3-jobs-v1", JSON.stringify([
        { id: 1, status: "failed", characterName: "沈知夏", prompt: "RAIN", preset: portrait.name }
      ]));
      win.setTimeout = (fn, ms) => { assert.equal(ms, 250); searchTimer = fn; return 1; };
      win.clearTimeout = () => {};
      const fetch = win.fetch;
      win.fetch = async (url, init) => {
        const { pathname, searchParams } = new URL(url, origin);
        if (pathname === api + "/library") {
          queries.push(searchParams);
          const items = archived.filter((item) =>
            (!searchParams.has("character") || item.characterName === searchParams.get("character")) &&
            (!searchParams.has("q") || item.prompt.includes(searchParams.get("q"))));
          return Response.json({
            items, characters: items.length ? ["林晚"] : [], totalCount: archived.length, totalVideoBytes: archived.length * 1048576
          });
        }
        if (pathname === api + "/jobs/batch-delete") {
          const { ids } = JSON.parse(init.body);
          chunks.push(ids);
          archived = archived.filter((item) => !ids.includes(item.h3JobId));
          return Response.json({ ok: true, deleted: ids, failed: [] });
        }
        return fetch(url, init);
      };
    }
  });
  assert.equal($("#lib-stats").textContent, "已归档 13 条成片 · 视频占用 13.00 MB");
  assert.deepEqual([...$("#lib-char-select").options].map((option) => option.value), ["", "林晚", "沈知夏"]);
  $("#lib-char-select").value = "林晚";
  $("#lib-char-select").dispatchEvent(new window.Event("change"));
  await settleAddon();
  assert.equal(queries.at(-1).get("character"), "林晚");
  assert.equal(ui.querySelectorAll("#jobs .job").length, 13);
  $("#lib-char-select").value = "";
  $("#lib-char-select").dispatchEvent(new window.Event("change"));
  await settleAddon();
  $("#lib-search").value = "Rain";
  $("#lib-search").dispatchEvent(new window.Event("input"));
  assert.equal(queries.at(-1).has("q"), false);
  searchTimer();
  await settleAddon();
  assert.equal(queries.at(-1).get("q"), "Rain");
  assert.deepEqual([...ui.querySelectorAll("#jobs .job")].map((card) => card.dataset.jobId), ["1"]);
  $("#lib-search").value = "";
  $("#lib-search").dispatchEvent(new window.Event("input"));
  searchTimer();
  await settleAddon();

  $("#lib-batch-toggle").click();
  $("[data-job-id='1'] input").click();
  assert.equal($("#lib-batch-count").textContent, "已选 1 条");
  $("#lib-batch-all").click();
  assert.equal($("#lib-batch-count").textContent, "已选 14 条");
  $("#lib-batch-delete").click();
  await settleAddon();
  assert.equal(confirms.length, 1);
  assert.deepEqual(chunks.map((chunk) => chunk.length), [12, 2]);
  assert.deepEqual(chunks.flat().sort((a, b) => a - b), Array.from({ length: 14 }, (_, index) => String(index + 1)));
  assert.equal($("#jobs").children.length, 0);
  assert.equal($("#lib-batch-bar").hidden, true);
  assert.equal($("#lib-stats").hidden, true);
  assert.equal(window.localStorage.getItem("rph-h3-jobs-v1"), null);
  assert.deepEqual(JSON.parse(window.localStorage.getItem("rph-h3-jobs-v2")), []);
});

test("fragment handoff resumes after site unlock, unbound R2 hides gallery picker, and truncated archive totals show lower bound", async (t) => {
  const firstKey = "rp-images/characters/林晚/" + "c".repeat(64);
  const hash = "#h3Image=" + encodeURIComponent(firstKey) + "&h3Char=" + encodeURIComponent("林晚");
  const { $, window, calls } = await openAddon(t, {
    html: '<div class="rp-sync-lock"></div>',
    url: origin + "/" + hash,
    initialTab: null,
    r2Enabled: false
  });
  // 锁屏期间不打开抽屉、不消费 handoff。
  assert.equal($("dialog").open, false);
  assert.equal(window.location.hash, hash);

  // 解锁（移除锁屏或进入 is-leaving）后自动续接 handoff 并清空 hash。
  window.document.querySelector(".rp-sync-lock").classList.add("is-leaving");
  await new Promise((r) => setTimeout(r, 25));
  await settleAddon();
  assert.equal($("dialog").open, true);
  assert.equal($("#prompt").value, "@图片1 ");
  assert.equal($("#refs img").src, origin + "/image/api/image?key=" + encodeURIComponent(firstKey));
  assert.equal(window.location.hash, "");

  // P2-9: r2Enabled=false 时隐藏图库选图按钮且不请求 /image/api/library。
  assert.equal($("#pick-gallery").hidden, true);
  $('[data-slot-pick="front"]').click();
  const profile = JSON.parse(window.localStorage.getItem(VISUAL_PROFILES_KEY))["林晚"];
  assert.deepEqual(profile.variants[0].slots.front, { url: $("#refs img").src });
  $("#refs .remove").click();
  $('[data-slot-pick="face"]').click();
  assert.equal($("#notice").textContent, "请先启用 R2 图库或添加公网参考图。");
  assert.equal($("#gallery-picker").hidden, true);
  assert.equal(calls.some((call) => call.path === "/image/api/library"), false);

  // P2-8: totalsTruncated=true 时片库统计标注下界「至少」。
  const trunc = await openAddon(t, {
    initialTab: "library",
    setup(win) {
      const fetch = win.fetch;
      win.fetch = (url, init) => new URL(url, origin).pathname === api + "/library"
        ? Promise.resolve(Response.json({ r2Enabled: true, items: [{ h3JobId: "9", preset: portrait.name, prompt: "p" }], totalCount: 5000, totalVideoBytes: 10485760, totalsTruncated: true, characters: [] }))
        : fetch(url, init);
    }
  });
  assert.equal(trunc.$("#lib-stats").textContent, "已归档 至少 5000 条成片 · 视频占用 至少 10.00 MB");
});

test("upscale enforces streaming 64 MiB limit without Content-Length and reuses upload + idempotencyKey across ambiguous retry", async (t) => {
  const up = { name: "video_upscale", label: "超分", family: "upscale", inputKind: "video", available: true };
  let uploadCount = 0;
  const submitted = [];
  let failOnce = true;
  let oversizeMode = true;
  let streamCancelled = false;
  const { $, ui } = await openAddon(t, {
    initialTab: "library",
    setup(win) {
      win.HTMLMediaElement.prototype.pause = () => {};
      const fetch = win.fetch;
      win.fetch = async (url, init = {}) => {
        const path = new URL(url, origin).pathname;
        if (path === api + "/presets") return Response.json({ presets: [portrait, up] });
        if (path === api + "/library") {
          return Response.json({ r2Enabled: true, items: [{ h3JobId: id, preset: portrait.name, prompt: "雨夜", characterName: "林晚" }], totalCount: 1, totalVideoBytes: 100, totalsTruncated: false, characters: ["林晚"] });
        }
        if (path === mediaPath) {
          if (oversizeMode) {
            let sent = 0;
            const stream = new ReadableStream({
              pull(controller) {
                sent += 33 * 1024 * 1024;
                controller.enqueue(new Uint8Array(33 * 1024 * 1024));
                if (sent > 100 * 1024 * 1024) controller.close();
              },
              cancel() { streamCancelled = true; }
            });
            return new Response(stream, { headers: { "Content-Type": "video/mp4" } });
          }
          return new Response(bytes, { headers: { "Content-Type": "video/mp4" } });
        }
        if (path === api + "/uploads") {
          uploadCount++;
          return Response.json({ ref: "upscale-video-ref-" + uploadCount });
        }
        if (path === api + "/jobs" && init.method === "POST") {
          const body = JSON.parse(init.body);
          submitted.push(body);
          if (failOnce) {
            failOnce = false;
            return Response.json({ error: { code: "upstream_502", message: "上游超时" } }, { status: 502 });
          }
          return Response.json({ job: { id: "99", status: "pending", preset: up.name } });
        }
        return fetch(url, init);
      };
    }
  });
  const upscaleBtn = () => [...ui.querySelectorAll('[data-job-id="42"] button')].find((b) => b.textContent === "超分");
  // 无 Content-Length 超 64 MiB 视频在流式读取时立刻中止，不上传。
  upscaleBtn().click();
  await settleAddon();
  assert.equal(streamCancelled, true);
  assert.equal(uploadCount, 0);
  assert.match($("#notice").textContent, /超分视频最大为 64 MB/);

  // 首次 POST /jobs 502 模糊失败后再次点击：复用已上传 video ref 和同一个 idempotencyKey。
  oversizeMode = false;
  upscaleBtn().click();
  await settleAddon();
  assert.equal(uploadCount, 1);
  assert.equal(submitted.length, 1);
  assert.match($("#notice").textContent, /上游超时/);

  upscaleBtn().click();
  await settleAddon();
  assert.equal(uploadCount, 1, "retry reuses uploaded video without re-uploading");
  assert.equal(submitted.length, 2);
  assert.equal(submitted[1].idempotencyKey, submitted[0].idempotencyKey, "retry reuses same idempotencyKey");
  assert.equal(submitted[1].video, "upscale-video-ref-1");

  // 确认成功后再次超分使用新 key（并重新上传）。
  upscaleBtn().click();
  await settleAddon();
  assert.equal(uploadCount, 2);
  assert.notEqual(submitted[2].idempotencyKey, submitted[1].idempotencyKey);
});

test("Issue 1: plot illustrations and character three-view auto-load coexist without conflict or avatar shadowing", async (t) => {
  const character = { id: "lin-wan", name: "林晚", avatar: "https://images.example/avatar.png" };
  const frontKey = "rp-images/characters/林晚/front";
  const faceKey = "rp-images/characters/林晚/face";
  const frontUrl = origin + "/image/api/image?key=" + encodeURIComponent(frontKey);
  const faceUrl = origin + "/image/api/image?key=" + encodeURIComponent(faceKey);
  const plotUrl = "https://images.example/plot-scene.png";
  const savedProfiles = JSON.stringify({
    [character.id]: {
      v: 1, bible: "", autoLoad: true, defaultVariantId: "default",
      variants: [{
        id: "default", name: "默认形态",
        slots: { front: { key: frontKey, url: frontUrl }, side: null, back: null, face: { key: faceKey, url: faceUrl }, prop: null }
      }]
    }
  });
  let maxImages = 7;
  const avatarHtml = '<img class="msg-avatar" src="https://images.example/avatar.png">';
  const html =
    message('<div class="markdown-body">雨夜码头。<div class="generated-image-card"><img src="' + plotUrl + '"></div></div>', { avatar: avatarHtml, className: "centered-message-shell msg-plot" }) +
    message('<div class="markdown-body">没有插图的纯文字剧情。</div>', { avatar: avatarHtml, className: "centered-message-shell msg-text" });
  const { $, ui, window, clickMessage } = await openAddon(t, {
    html, initialTab: null,
    externalMock: { h3Context: { character: () => character } },
    setup(win) {
      win.localStorage.setItem(VISUAL_PROFILES_KEY, savedProfiles);
      const origFetch = win.fetch;
      win.fetch = (url, init) => new URL(url, origin).pathname === api + "/presets"
        ? Response.json({ presets: [{ ...portrait, maxImages }] }) : origFetch(url, init);
    }
  });
  const refSrcs = () => [...ui.querySelectorAll("#refs img")].map((img) => img.src);
  const refRoles = () => [...ui.querySelectorAll("#refs .ref-role")].map((el) => el.textContent);

  // 1) Message WITH plot illustration: keeps plot illustration as @图片1 and appends three-view sheets.
  clickMessage(".msg-plot .message-action-bar");
  await settleAddon();
  assert.deepEqual(refSrcs(), [plotUrl, frontUrl, faceUrl]);
  assert.deepEqual(refRoles(), ["图片1 · 构图插图", "图片2 · 正面全身", "图片3 · 面部特写"]);

  // 2) Image card "动起来": keeps plot illustration as @图片1 (matching prompt "@图片1 ") and appends three-view sheets.
  $(".close").click();
  window.document.querySelector(".generated-image-card .magic-h3-img-btn").click();
  await settleAddon();
  assert.equal($("#prompt").value, "@图片1 ");
  assert.deepEqual(refSrcs(), [plotUrl, frontUrl, faceUrl]);

  // 3) Text-only message WITH avatar: auto-loads three-view sheets instead of being shadowed by low-res avatar fallback.
  $(".close").click();
  clickMessage(".msg-text .message-action-bar");
  await settleAddon();
  assert.deepEqual(refSrcs(), [frontUrl, faceUrl]);
  assert.equal($("#add-avatar").hidden, false);

  // 4) Strict preset cap (maxImages = 1) on plot illustration: preserves plot illustration and reports accurate notice.
  maxImages = 1;
  const capped = await openAddon(t, {
    html, initialTab: null,
    externalMock: { h3Context: { character: () => character } },
    setup(win) {
      win.localStorage.setItem(VISUAL_PROFILES_KEY, savedProfiles);
      const origFetch = win.fetch;
      win.fetch = (url, init) => new URL(url, origin).pathname === api + "/presets"
        ? Response.json({ presets: [{ ...portrait, maxImages: 1 }] }) : origFetch(url, init);
    }
  });
  capped.clickMessage(".msg-plot .message-action-bar");
  await settleAddon();
  assert.deepEqual([...capped.ui.querySelectorAll("#refs img")].map((img) => img.src), [plotUrl]);
  assert.match(capped.$("#notice").textContent, /优先保留已有参考图/);
});

test("Issue 2: single-clip and multi-part video continuations preserve character refs, asset roles, media names, and rotate only tail frames", async (t) => {
  const character = { id: "relay-char", name: "林晚" };
  const frontKey = "rp-images/characters/林晚/front";
  const frontUrl = origin + "/image/api/image?key=" + encodeURIComponent(frontKey);
  const sceneUrl = "https://images.example/harbor-bg.png";
  const part1 = directorUnit("PART 1 of 2", "A woman in a white coat.", "She steps onto the pier.").replace("<Subject 1>:", "<Subject 1> (@图片1):");
  const part2 = directorUnit("PART 2 of 2", "A woman in a white coat.", "She raises a lantern near @图片2.").replace("<Subject 1>:", "<Subject 1> (@图片1):");
  const part3 = directorUnit("PART 3 of 3", "A woman in a white coat.", "She turns toward the lighthouse.").replace("<Subject 1>:", "<Subject 1> (@图片1):");
  const draft = {
    [character.id]: {
      scriptId: "script-keep-refs",
      totalDuration: 90,
      beatSheet: "",
      parts: [{ text: part1 }, { text: part2 }, { text: part3 }],
      activePart: 0,
      activeSubPart: null,
      updatedAt: Date.now()
    }
  };
  let nextJobId = 100;
  const submitted = [];
  let frameCount = 0;
  const { $, ui } = await openAddon(t, {
    initialTab: "library",
    r2Enabled: true,
    externalMock: { h3Context: { character: () => character } },
    setup(win) {
      win.localStorage.setItem("rph-h3-script-drafts-v1", JSON.stringify(draft));
      win.localStorage.setItem("rph-h3-jobs-v2", JSON.stringify([{
        id: 50, status: "done", hasVideo: true, persisted: true, preset: landscape.name,
        prompt: part1, characterName: character.name,
        series: { charKey: character.id, scriptId: "script-keep-refs", partIndex: 0, subPartIndex: null, hasSubParts: false, totalParts: 3 },
        input: {
          preset: landscape.name, seconds: 30,
          images: ["asset-front", "asset-scene"],
          imageRoles: ["正面全身", "场景环境"],
          imageMeta: [
            { role: "正面全身", label: "林晚·正面全身", character: character.name, key: frontKey, url: "/image/api/image?key=" + encodeURIComponent(frontKey) },
            { role: "场景环境", label: "场景环境", url: sceneUrl }
          ],
          ref_videos: ["vid-motion"], refVideoNames: ["walk-cycle.mp4"],
          ref_audios: ["aud-voice"], refAudioNames: ["linwan-voice.mp3"]
        }
      }]));
      const origFetch = win.fetch;
      win.fetch = async (url, init = {}) => {
        const path = new URL(url, origin).pathname;
        if (path === api + "/library") return Response.json({ items: [], totalCount: 0, hasMore: false });
        if (path === api + "/uploads") return Response.json({ ref: "uploaded-frame-" + (++frameCount) });
        if (path === api + "/jobs" && init.method === "POST") {
          const body = JSON.parse(init.body);
          submitted.push(body);
          return Response.json({ job: { id: ++nextJobId, status: "done", has_video: true, preset: body.preset, prompt: body.prompt } });
        }
        return origFetch(url, init);
      };
      win.HTMLMediaElement.prototype.pause = () => {};
      win.HTMLCanvasElement.prototype.getContext = () => ({ drawImage() {} });
      win.HTMLCanvasElement.prototype.toBlob = (cb) => cb(new win.Blob([bytes], { type: "image/jpeg" }));
      win.URL.createObjectURL = (file) => "blob:" + origin + "/" + file.name;
      win.URL.revokeObjectURL = () => {};
    }
  });
  const prepareVideo = (jobId) => {
    const v = $('[data-job-id="' + jobId + '"] video');
    Object.defineProperties(v, { videoWidth: { value: 1280 }, videoHeight: { value: 720 }, duration: { value: 15 }, readyState: { value: 2 }, currentTime: { value: 14.85, writable: true } });
    return v;
  };

  // 1) Single-clip "截帧续拍" preserves ALL original images (including images[0] character ref!), roles, URLs, and ref video/audio names.
  prepareVideo(50);
  const singleBtn = [...ui.querySelectorAll('[data-job-id="50"] button')].find((b) => b.textContent === "截帧续拍");
  singleBtn.click();
  await settleAddon();
  assert.deepEqual([...ui.querySelectorAll("#refs .ref-role")].map((el) => el.textContent),
    ["图片1 · 构图插图", "图片2 · 正面全身", "图片3 · 场景环境"]);
  assert.deepEqual([...ui.querySelectorAll("#refs img")].map((img) => img.src),
    ["blob:" + origin + "/frame-50.jpg", frontUrl, sceneUrl]);
  assert.match($("#ref-videos").textContent, /walk-cycle\.mp4/);
  assert.match($("#ref-audios").textContent, /linwan-voice\.mp3/);
  assert.equal($("#advanced-box").open, true);

  // 2) Multi-part "尾帧接拍下一段" (Part 1 -> Part 2) preserves images[0] character ref, original roles & media names, and shifts @图片N cleanly.
  $("#library-tab").click();
  await settleAddon();
  const nextBtn = $('[data-job-id="50"] [data-action="next-part"]');
  nextBtn.click();
  await settleAddon();
  assert.deepEqual([...ui.querySelectorAll("#refs .ref-role")].map((el) => el.textContent),
    ["图片1 · 构图插图", "图片2 · 正面全身", "图片3 · 场景环境"]);
  assert.match($("#ref-videos").textContent, /walk-cycle\.mp4/);
  assert.match($("#ref-audios").textContent, /linwan-voice\.mp3/);
  assert.match($("#prompt").value, /<Subject 1> \(@图片1, @图片2\):/);
  assert.match($("#prompt").value, /near @图片3\./);

  // Submit Part 2 (now has leading tail frame with fromFrame: true), then relay Part 2 -> Part 3:
  // replaces ONLY the old tail frame (index 0) and keeps character ref + scene ref intact without frame accumulation!
  $("#job-form").requestSubmit();
  await settleAddon();
  assert.equal(submitted[0].images.length, 3);
  assert.deepEqual(submitted[0].imageRoles, ["构图插图", "正面全身", "场景环境"]);
  assert.equal(submitted[0].imageMeta[0].fromFrame, true);
  assert.equal(submitted[0].imageMeta[1].character, character.name);

  prepareVideo(101);
  $('[data-job-id="101"] [data-action="next-part"]').click();
  await settleAddon();
  assert.deepEqual([...ui.querySelectorAll("#refs .ref-role")].map((el) => el.textContent),
    ["图片1 · 构图插图", "图片2 · 正面全身", "图片3 · 场景环境"]);
  assert.deepEqual([...ui.querySelectorAll("#refs img")].map((img) => img.src),
    ["blob:" + origin + "/frame-101.jpg", frontUrl, sceneUrl]);
  assert.match($("#prompt").value, /<Subject 1> \(@图片1, @图片2\):/);
});

test("Issue 4: Worker R2 archive persists and restores complete original generation parameters across fresh sessions", async (t) => {
  const bucket = makeBucket();
  const ctx = makeContext();
  const run = (path, init) => worker.fetch(req(path, withAuth(init)), { ...env, RP_SYNC_R2: bucket }, ctx);
  const fullPayload = {
    preset: landscape.name,
    workflow_id: "wf-cinema-v2",
    prompt: "海港黄昏长镜头。",
    width: 1280,
    height: 720,
    seconds: 15,
    sampler_steps: 28,
    interpolate: false,
    images: ["ref-front", "ref-scene"],
    imageRoles: ["正面全身", "场景环境"],
    imageMeta: [
      { role: "正面全身", label: "林晚·正面全身", character: "林晚", key: "rp-images/characters/林晚/front", url: "/image/api/image?key=rp-images%2Fcharacters%2F%E6%9E%97%E6%99%9A%2Ffront" },
      { role: "场景环境", label: "场景环境", url: "https://images.example/harbor.png" }
    ],
    ref_videos: ["ref-vid-1"],
    refVideoNames: ["motion.mp4"],
    ref_audios: ["ref-aud-1"],
    refAudioNames: ["voice.mp3"],
    characterName: "林晚",
    idempotencyKey: "archive-full-params"
  };
  let upstreamJobBody = null;
  let expired = false;
  t.mock.method(globalThis, "fetch", async (value, init = {}) => {
    const { pathname } = new URL(value);
    if (pathname.endsWith("/jobs") && init.method === "POST") {
      upstreamJobBody = JSON.parse(init.body);
      return Response.json({ job: { id: 88, status: "pending", preset: landscape.name, workflow_id: "wf-cinema-v2", prompt: fullPayload.prompt } });
    }
    if (pathname.endsWith("/jobs/88/video")) return new Response(bytes, { headers: { "Content-Type": "video/mp4", "Content-Length": String(bytes.length) } });
    if (pathname.endsWith("/jobs/88")) {
      if (expired) return new Response("gone", { status: 404 });
      return Response.json({ job: { id: 88, status: "done", has_video: true, has_poster: false, preset: landscape.name, workflow_id: "wf-cinema-v2", prompt: fullPayload.prompt, width: 1280, height: 720, seconds: 15 } });
    }
    return new Response("not found", { status: 404 });
  });

  // 1) POST /jobs forwards ONLY valid H3 fields upstream, while archiving full input metadata in R2 ctx.json.
  const created = await run(api + "/jobs", jsonBody(fullPayload));
  assert.equal(created.status, 200);
  assert.equal(Object.hasOwn(upstreamJobBody, "imageRoles"), false);
  assert.equal(Object.hasOwn(upstreamJobBody, "imageMeta"), false);
  assert.equal(Object.hasOwn(upstreamJobBody, "refVideoNames"), false);

  // 2) Manual persist WITH characterName still reads ctx.json and saves full params into R2 meta.json.
  const persisted = await run(api + "/jobs/88/persist", jsonBody({ characterName: "林晚" }));
  assert.equal(persisted.status, 200);
  const persistedBody = await persisted.json();
  assert.equal(persistedBody.job.sampler_steps, 28);
  assert.equal(persistedBody.job.interpolate, false);
  assert.equal(persistedBody.job.workflow_id, "wf-cinema-v2");
  assert.deepEqual(persistedBody.input.imageRoles, ["正面全身", "场景环境"]);
  assert.deepEqual(persistedBody.input.refVideoNames, ["motion.mp4"]);
  assert.deepEqual(persistedBody.input.refAudioNames, ["voice.mp3"]);

  // 3) After upstream expires, GET /jobs/88 and GET /library return full archived generation parameters.
  expired = true;
  const expiredDetail = await (await run(api + "/jobs/88")).json();
  assert.equal(expiredDetail.storage, "r2");
  assert.equal(expiredDetail.job.sampler_steps, 28);
  assert.equal(expiredDetail.job.interpolate, false);
  assert.deepEqual(expiredDetail.input.images, ["ref-front", "ref-scene"]);

  const libPage = await (await run(api + "/library")).json();
  assert.equal(libPage.items.length, 1);

  // 4) Fresh browser session (empty localStorage) opens cloud library and "再来一条" restores EVERY original parameter cleanly.
  const fresh = await openAddon(t, {
    initialTab: "library",
    setup(win) {
      win.HTMLMediaElement.prototype.pause = () => {};
      const origFetch = win.fetch;
      win.fetch = (url, init) => new URL(url, origin).pathname === api + "/library"
        ? Response.json(libPage) : origFetch(url, init);
    }
  });
  const recomposeBtn = [...fresh.ui.querySelectorAll('[data-job-id="88"] button')].find((b) => b.textContent === "再来一条");
  recomposeBtn.click();
  await settleAddon();
  assert.equal(fresh.$("#preset").value, landscape.name);
  assert.equal(fresh.$("#prompt").value, fullPayload.prompt);
  assert.equal(fresh.$("#opt-seconds").value, "15");
  assert.equal(fresh.$("#opt-resolution").value, "1280x720");
  assert.equal(fresh.$("#opt-interpolate").value, "false");
  assert.equal(fresh.$("#opt-steps").value, "28");
  assert.deepEqual([...fresh.ui.querySelectorAll("#refs .ref-role")].map((el) => el.textContent),
    ["图片1 · 正面全身", "图片2 · 场景环境"]);
  assert.deepEqual([...fresh.ui.querySelectorAll("#refs img")].map((img) => img.src),
    [origin + "/image/api/image?key=rp-images%2Fcharacters%2F%E6%9E%97%E6%99%9A%2Ffront", "https://images.example/harbor.png"]);
  assert.match(fresh.$("#ref-videos").textContent, /motion\.mp4/);
  assert.match(fresh.$("#ref-audios").textContent, /voice\.mp3/);
  assert.equal(fresh.$("#notice").textContent, "");
});

// ---- 1. PR #1 字符串任务号与老数字归档兼容 ----

test("string job ids: create, cancel, poll, archive without the missing poster, replay from R2 and delete", async (t) => {
  const jobId = "j7xk2m9q4t1a";
  const running = {
    id: jobId, status: "running", preset: "standard_portrait", workflow_id: "", prompt: "海边日落", width: 768, height: 1344,
    seconds: 15.0, sampler_steps: null, interpolate: null, progress: "生成中", error: "", has_video: false, has_poster: false,
    created_at: "2026-11-29 23:08:34", started_at: "2026-11-29 23:08:34", finished_at: "", client_request_id: "request-1",
    assets: { images: [], ref_videos: [], ref_audios: [], video: "" }
  };
  const bucket = makeBucket();
  const ctx = makeContext();
  const testEnv = { ...env, RP_SYNC_R2: bucket };
  const run = (path, init) => worker.fetch(req(path, withAuth(init)), testEnv, ctx);
  const jobPath = "/api/v1/jobs/" + jobId;
  let current = running;
  t.mock.method(globalThis, "fetch", async (value, init = {}) => {
    const { host, pathname } = new URL(value);
    const method = init.method || "GET";
    if (pathname === "/api/v1/jobs" && method === "POST") return Response.json({ job: running, replayed: false });
    if (pathname === jobPath + "/cancel") return Response.json({ job: { ...running, status: "cancelled" } });
    if (pathname === jobPath + "/video") return new Response(bytes, { headers: { "Content-Type": "video/mp4", "Content-Length": "10" } });
    if (pathname === jobPath + "/poster") return new Response(null, { status: 302, headers: { Location: "https://cdn.h3.example/poster.webp" } });
    if (host === "cdn.h3.example") return new Response(null, { status: 404 });
    if (pathname === jobPath && method === "DELETE") return new Response(null, { status: 204 });
    if (pathname === jobPath) return current ? Response.json({ job: current }) : new Response(null, { status: 404 });
    throw new Error("unexpected upstream request: " + method + " " + value);
  });

  const created = await run(api + "/jobs", jsonBody({ preset: running.preset, prompt: running.prompt, characterName: "林晚" }));
  assert.equal(created.status, 200);
  assert.equal((await created.json()).job.id, jobId);
  assert.equal((await (await run(api + "/jobs/" + jobId + "/cancel", jsonBody({}))).json()).job.status, "cancelled");

  const polled = await (await run(api + "/jobs/" + jobId)).json();
  assert.deepEqual([polled.job.id, polled.job.status, polled.job.progress, polled.storage], [jobId, "running", "生成中", "upstream"]);
  current = { ...running, status: "done", progress: "", has_video: true, has_poster: true };
  assert.equal((await (await run(api + "/jobs/" + jobId)).json()).videoUrl, "/__h3/media/" + jobId + "?kind=video");
  await Promise.all(ctx.pending);
  const meta = await new Response((await bucket.get(r2MetaKey(jobId))).body).json();
  assert.deepEqual([meta.h3JobId, meta.characterName, meta.createdAt, meta.hasPoster], [jobId, "林晚", running.created_at, false]);
  assert.equal(await bucket.head(r2PosterKey(jobId)), null);

  current = null;
  const saved = await (await run(api + "/jobs/" + jobId)).json();
  assert.deepEqual([saved.storage, saved.job.id, saved.posterUrl], ["r2", jobId, null]);
  assert.equal((await (await run(api + "/jobs/" + jobId + "/persist", jsonBody({}))).json()).persisted, true);
  const clip = await run("/__h3/media/" + jobId + "?kind=video&download=1", { headers: { Range: "bytes=0-1" } });
  assert.equal(clip.status, 206);
  assert.equal(clip.headers.get("Content-Disposition"), 'attachment; filename="rph-h3-' + jobId + '.mp4"');
  assert.equal(await clip.text(), "01");
  assert.deepEqual((await (await run(api + "/library")).json()).items.map((item) => item.h3JobId), [jobId]);
  const storage = await (await worker.fetch(req("/api/rp-storage", withAuth({}, env.RP_SYNC_PASSWORD)), testEnv, ctx)).json();
  assert.equal(storage.breakdown.videos.count, 1);

  assert.deepEqual(await (await run(api + "/jobs/" + jobId, { method: "DELETE" })).json(), { deleted: true });
  assert.equal((await run(api + "/jobs/" + jobId)).status, 404);
  assert.equal((await run("/__h3/media/" + jobId)).status, 404);
  assert.equal((await run(api + "/jobs/..%2Fx")).status, 404);
});

test("library orders string job ids by archive time, pages past a deleted cursor, and keeps legacy numeric archives usable", async (t) => {
  const bucket = makeBucket();
  await seedBucket(bucket, "jbbb", "林晚", archiveTime(500));
  await seedBucket(bucket, "jaaa", "林晚", archiveTime(400));
  await seedBucket(bucket, "jsame1", "", archiveTime(300));
  await seedBucket(bucket, "jsame2", "", archiveTime(300));
  await seedBucket(bucket, "jccc", "", archiveTime(200));
  await seedBucket(bucket, 7);
  const testEnv = { ...env, RP_SYNC_R2: bucket };
  const ctx = makeContext();
  const run = (path, init) => worker.fetch(req(path, withAuth(init)), testEnv, ctx);
  const library = async (query = "") => (await run(api + "/library" + query)).json();
  const upstreamDeletes = [];
  t.mock.method(globalThis, "fetch", async (value, init = {}) => {
    if (init.method === "DELETE") upstreamDeletes.push(new URL(value).pathname.split("/").at(-1));
    return new Response(null, { status: 404 });
  });

  const first = await library("?limit=2");
  assert.deepEqual(first.items.map((item) => [item.h3JobId, item.archivedAt]), [["jbbb", archiveTime(500)], ["jaaa", archiveTime(400)]]);
  assert.deepEqual([first.hasMore, first.nextCursor, first.totalCount], [true, libraryCursor("jaaa", archiveTime(400)), 6]);
  let page = await library("?limit=1");
  const walked = page.items.map((item) => item.h3JobId);
  while (page.hasMore && walked.length < 10) {
    page = await library("?limit=1&cursor=" + page.nextCursor);
    walked.push(...page.items.map((item) => item.h3JobId));
  }
  assert.deepEqual(walked, ["jbbb", "jaaa", "jsame2", "jsame1", "jccc", "7"]);
  assert.deepEqual((await library("?character=" + encodeURIComponent("林晚"))).items.map((item) => item.h3JobId), ["jbbb", "jaaa"]);

  const legacy = await (await run(api + "/jobs/7")).json();
  assert.deepEqual([legacy.storage, legacy.job.id, legacy.videoUrl], ["r2", "7", "/__h3/media/7?kind=video"]);
  assert.equal(await (await run("/__h3/media/7")).text(), "0123456789");

  assert.deepEqual(await (await run(api + "/jobs/jaaa", { method: "DELETE" })).json(), { deleted: true });
  const second = await library("?limit=2&cursor=" + first.nextCursor);
  assert.deepEqual([second.items.map((item) => item.h3JobId), second.hasMore], [["jsame2", "jsame1"], true]);

  const removed = await (await run(api + "/jobs/batch-delete", jsonBody({ ids: ["jbbb", "jccc", 7] }))).json();
  assert.deepEqual(removed, { ok: true, deleted: ["jbbb", "jccc", "7"], failed: [] });
  assert.deepEqual(upstreamDeletes.sort(), ["7", "jaaa", "jbbb", "jccc"]);
  assert.deepEqual((await library()).items.map((item) => item.h3JobId), ["jsame2", "jsame1"]);
});

test("stored job records: legacy numeric ids become strings and cards sort by creation time, not by id", async (t) => {
  const requests = [];
  const { ui, window } = await openAddon(t, {
    initialTab: "library",
    fetchChat: (url, init) => {
      requests.push(init.method + " " + new URL(url, origin).pathname);
      return Response.json({ deleted: true });
    },
    setup(win) {
      win.confirm = () => true;
      win.localStorage.setItem("rph-h3-jobs-v2", JSON.stringify([
        { id: 7, status: "done", prompt: "旧", createdAt: "2026-11-01 08:00:00" },
        { id: "j7xk2m9q4t1a", status: "done", prompt: "新一", createdAt: "2026-11-29 23:08:34" },
        { id: "j0000000000a", status: "done", prompt: "新二", createdAt: "2026-11-30 09:00:00" },
        { id: "../x", status: "done" }, { id: 0, status: "done" }, null
      ]));
    }
  });
  const cards = () => [...ui.querySelectorAll("#jobs .job")].map((card) => card.dataset.jobId);
  assert.deepEqual(cards(), ["j0000000000a", "j7xk2m9q4t1a", "7"]);
  [...ui.querySelectorAll('[data-job-id="7"] button')].find((button) => button.textContent === "删除").click();
  await settleAddon();
  assert.deepEqual(requests, ["DELETE " + api + "/jobs/7"]);
  assert.deepEqual(cards(), ["j0000000000a", "j7xk2m9q4t1a"]);
  assert.deepEqual(JSON.parse(window.localStorage.getItem("rph-h3-jobs-v2")).map((job) => job.id), ["j0000000000a", "j7xk2m9q4t1a"]);
});

// ---- 2. 持久化付费任务幂等键：正常下单、超时、断网、刷新、重复提交与超分续交 ----

test("persisted idempotency key prevents double-charge and lost orders across timeout, offline, refresh, duplicate submit, and upscale", async (t) => {
  const scopeA = "aaaaaaaaaaaaaaaaaaaaaaaa";
  const up = { name: "video_upscale", label: "超分", family: "upscale", inputKind: "video", available: true };
  let mode = "ok";
  let uploadCount = 0;
  const postSubmissions = [];
  const lookupCalls = [];
  const upstreamByKey = new Map();
  let nextSeq = 1;
  let lookupSupported = true;

  const makeMockFetch = (origFetch) => async (url, init = {}) => {
    const u = new URL(url, origin);
    const p = u.pathname;
    if (p === api + "/status") {
      return Response.json({
        authRequired: false, authenticated: true, cardConfigured: true, cardSource: "local",
        baseUrl: "https://h3.example", defaultBaseUrl: "https://h3.example",
        serverCardConfigured: false, accountScope: scopeA, r2Enabled: true, addonVersion: ADDON_VERSION
      });
    }
    if (p === api + "/presets") return Response.json({ presets: [portrait, up] });
    if (p === api + "/uploads") {
      uploadCount++;
      return Response.json({ ref: "ref-asset-" + uploadCount });
    }
    if (p === api + "/jobs" && (!init.method || init.method === "GET")) {
      const reqId = u.searchParams.get("clientRequestId");
      lookupCalls.push(reqId);
      if (!lookupSupported) return Response.json({ supported: false, found: false, job: null });
      const found = upstreamByKey.get(reqId);
      return found
        ? Response.json({ supported: true, found: true, job: found, storage: "upstream", persisted: false, accountScope: scopeA })
        : Response.json({ supported: true, found: false, job: null });
    }
    if (p === api + "/jobs" && init.method === "POST") {
      const body = JSON.parse(init.body);
      postSubmissions.push(body);
      if (mode === "bad400") {
        return Response.json({ error: { code: "invalid_job", message: "参数无效" } }, { status: 400 });
      }
      if (mode === "timeout_charged") {
        // 模拟上游实际已接单扣费，但网关 504 超时未返回响应。
        if (!upstreamByKey.has(body.idempotencyKey)) {
          upstreamByKey.set(body.idempotencyKey, {
            id: "j_paid_" + (nextSeq++), status: "running", preset: body.preset, prompt: body.prompt || "",
            client_request_id: body.idempotencyKey, created_at: "2026-11-30 10:00:00"
          });
        }
        return Response.json({ error: { code: "h3_upstream_error", message: "H3 接口请求失败（HTTP 504）" } }, { status: 504 });
      }
      if (mode === "offline_charged") {
        if (!upstreamByKey.has(body.idempotencyKey)) {
          upstreamByKey.set(body.idempotencyKey, {
            id: "j_paid_" + (nextSeq++), status: "running", preset: body.preset, prompt: body.prompt || "",
            client_request_id: body.idempotencyKey, created_at: "2026-11-30 10:01:00"
          });
        }
        throw new TypeError("Failed to fetch");
      }
      const existing = upstreamByKey.get(body.idempotencyKey);
      if (existing) return Response.json({ job: existing, replayed: true, accountScope: scopeA });
      const created = {
        id: "j_paid_" + (nextSeq++), status: "pending", preset: body.preset, prompt: body.prompt || "",
        client_request_id: body.idempotencyKey, created_at: "2026-11-30 09:59:00"
      };
      upstreamByKey.set(body.idempotencyKey, created);
      return Response.json({ job: created, replayed: false, accountScope: scopeA });
    }
    if (p.startsWith(api + "/jobs/")) {
      const jobId = p.split("/").at(-1);
      const found = [...upstreamByKey.values()].find((item) => item.id === jobId);
      return found ? Response.json({ job: found, storage: "upstream", persisted: false, accountScope: scopeA }) : new Response(null, { status: 404 });
    }
    if (p === mediaPath) return new Response(bytes, { headers: { "Content-Type": "video/mp4" } });
    return origFetch(url, init);
  };

  // 1) 正常下单（字符串任务号）+ 400 明确拒单释放幂等键 + 504 超时保留幂等键并支持重复提交同键恢复。
  const first = await openAddon(t, {
    setup(win) {
      win.URL.createObjectURL = () => "blob:local-scene";
      win.URL.revokeObjectURL = () => {};
      win.fetch = makeMockFetch(win.fetch);
    }
  });
  first.$("#prompt").value = "雪夜港湾的慢推镜头。";
  first.$("#generate").click();
  await settleAddon();
  assert.equal(postSubmissions.length, 1);
  assert.equal(first.window.localStorage.getItem("rph-h3-pending-submissions-v1"), null);
  assert.equal(JSON.parse(first.window.localStorage.getItem("rph-h3-jobs-v2"))[0].id, "j_paid_1");

  // 400 明确拒单不留待确认记录。
  first.$("#compose-tab").click();
  mode = "bad400";
  first.$("#prompt").value = "会被 400 拒绝的测试。";
  first.$("#generate").click();
  await settleAddon();
  assert.equal(first.window.localStorage.getItem("rph-h3-pending-submissions-v1"), null);

  // 504 超时（含本地文件上传 + 上游已扣费）-> 持久化待确认提交 -> 用户重复点提交，必须复用同一幂等键且不重复上传、不重复扣费。
  mode = "timeout_charged";
  const localImg = new first.window.File([bytes], "scene.png", { type: "image/png", lastModified: 1700000000000 });
  Object.defineProperty(first.$("#photos"), "files", { configurable: true, value: [localImg] });
  first.$("#photos").dispatchEvent(new first.window.Event("change"));
  await settleAddon();
  const uploadsBeforeTimeout = uploadCount;
  first.$("#prompt").value = "雨夜霓虹街角回头。";
  first.$("#generate").click();
  await settleAddon();
  assert.equal(uploadCount, uploadsBeforeTimeout + 1);
  const savedAfterTimeout = JSON.parse(first.window.localStorage.getItem("rph-h3-pending-submissions-v1"));
  assert.equal(savedAfterTimeout.length, 1);
  const timeoutKey = savedAfterTimeout[0].key;
  assert.equal(postSubmissions.at(-1).idempotencyKey, timeoutKey);

  mode = "ok";
  first.$("#generate").click();
  await settleAddon();
  assert.equal(uploadCount, uploadsBeforeTimeout + 1, "duplicate submit with local file reuses uploaded ref without re-uploading");
  assert.equal(postSubmissions.at(-1).idempotencyKey, timeoutKey, "duplicate submit after timeout reuses exact persisted idempotencyKey");
  assert.equal(first.window.localStorage.getItem("rph-h3-pending-submissions-v1"), null);
  assert.match(first.$("#notice").textContent, /未重复扣费/);
  assert.equal(upstreamByKey.size, 2, "zero double charge across timeout + retry");

  // 2) 断网 + 刷新页面：重进页面后通过只读 GET /jobs?clientRequestId=... 自动找回已扣费订单，无需二次 POST。
  first.$("#compose-tab").click();
  mode = "offline_charged";
  first.$("#prompt").value = "海风吹起她的长发。";
  first.$("#generate").click();
  await settleAddon();
  const persistedOffline = first.window.localStorage.getItem("rph-h3-pending-submissions-v1");
  const offlineKey = JSON.parse(persistedOffline)[0].key;
  const postsBeforeReload = postSubmissions.length;

  mode = "ok";
  const reloadedAuto = await openAddon(t, {
    initialTab: "library",
    setup(win) {
      win.localStorage.setItem("rph-h3-pending-submissions-v1", persistedOffline);
      win.fetch = makeMockFetch(win.fetch);
    }
  });
  await settleAddon();
  assert.ok(lookupCalls.includes(offlineKey), "reload triggers safe read-only lookup for persisted pending key");
  assert.equal(postSubmissions.length, postsBeforeReload, "auto-recovery does not send a second POST");
  assert.equal(reloadedAuto.window.localStorage.getItem("rph-h3-pending-submissions-v1"), null);
  assert.ok(JSON.parse(reloadedAuto.window.localStorage.getItem("rph-h3-jobs-v2")).some((j) => j.id === "j_paid_3"));

  // 3) 刷新页面且上游不支持 GET /api/v1/jobs（supported: false）：待确认卡片展示在片库，点「查询/续交」沿用原幂等键恢复。
  lookupSupported = false;
  reloadedAuto.$("#compose-tab").click();
  mode = "offline_charged";
  reloadedAuto.$("#prompt").value = "火车站台分别背影。";
  reloadedAuto.$("#generate").click();
  await settleAddon();
  const persistedReplay = reloadedAuto.window.localStorage.getItem("rph-h3-pending-submissions-v1");
  const replayKey = JSON.parse(persistedReplay)[0].key;

  mode = "ok";
  const reloadedManual = await openAddon(t, {
    initialTab: "library",
    setup(win) {
      win.localStorage.setItem("rph-h3-pending-submissions-v1", persistedReplay);
      win.fetch = makeMockFetch(win.fetch);
    }
  });
  await settleAddon();
  const pendingCard = reloadedManual.ui.querySelector('[data-pending-key="' + replayKey + '"]');
  assert.ok(pendingCard, "persisted pending submission card survives page refresh");
  pendingCard.querySelector('[data-pending-action="retry"]').click();
  await settleAddon();
  assert.equal(postSubmissions.at(-1).idempotencyKey, replayKey);
  assert.equal(reloadedManual.window.localStorage.getItem("rph-h3-pending-submissions-v1"), null);
  assert.match(reloadedManual.$("#notice").textContent, /未重复扣费/);
  assert.ok(JSON.parse(reloadedManual.window.localStorage.getItem("rph-h3-jobs-v2")).some((j) => j.id === "j_paid_4"));

  // 4) 超分超时 + 刷新页面：复用已上传视频 ref 与原幂等键，不重复上传也不重复扣费。
  mode = "timeout_charged";
  const upStart = await openAddon(t, {
    initialTab: "library",
    setup(win) {
      win.HTMLMediaElement.prototype.pause = () => {};
      win.localStorage.setItem("rph-h3-jobs-v2", JSON.stringify([
        { id, status: "done", hasVideo: true, persisted: true, preset: portrait.name, prompt: "超分源视频", characterName: "林晚", accountScope: scopeA }
      ]));
      win.fetch = makeMockFetch(win.fetch);
    }
  });
  const uploadsBeforeUp = uploadCount;
  [...upStart.ui.querySelectorAll('[data-job-id="42"] button')].find((b) => b.textContent === "超分").click();
  await settleAddon();
  assert.equal(uploadCount, uploadsBeforeUp + 1);
  const savedUpPending = upStart.window.localStorage.getItem("rph-h3-pending-submissions-v1");
  const upKey = JSON.parse(savedUpPending)[0].key;

  mode = "ok";
  const upReloaded = await openAddon(t, {
    initialTab: "library",
    setup(win) {
      win.HTMLMediaElement.prototype.pause = () => {};
      win.localStorage.setItem("rph-h3-jobs-v2", JSON.stringify([
        { id, status: "done", hasVideo: true, persisted: true, preset: portrait.name, prompt: "超分源视频", characterName: "林晚", accountScope: scopeA }
      ]));
      win.localStorage.setItem("rph-h3-pending-submissions-v1", savedUpPending);
      win.fetch = makeMockFetch(win.fetch);
    }
  });
  [...upReloaded.ui.querySelectorAll('[data-job-id="42"] button')].find((b) => b.textContent === "超分").click();
  await settleAddon();
  assert.equal(uploadCount, uploadsBeforeUp + 1, "upscale after refresh reuses persisted video ref without re-uploading");
  assert.equal(postSubmissions.at(-1).idempotencyKey, upKey, "upscale after refresh reuses exact persisted idempotencyKey");
  assert.equal(upReloaded.window.localStorage.getItem("rph-h3-pending-submissions-v1"), null);
});

test("Worker GET /__h3/api/jobs?clientRequestId=... recovers lost job from upstream /api/v1/jobs and degrades cleanly on 404", async (t) => {
  const bucket = makeBucket();
  const ctx = makeContext();
  const run = (path, init) => worker.fetch(req(path, withAuth(init)), { ...env, RP_SYNC_R2: bucket }, ctx);
  let upstreamMode = "found";
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(new URL(url).pathname, "/api/v1/jobs");
    if (upstreamMode === "unsupported") return new Response(null, { status: 404 });
    return Response.json({
      jobs: [{ id: "j_rec_9a", status: "running", preset: "standard_portrait", prompt: "恢复测试", client_request_id: "idem-key-xyz" }]
    });
  });

  assert.equal((await run(api + "/jobs?clientRequestId=")).status, 400);
  const hit = await (await run(api + "/jobs?clientRequestId=idem-key-xyz")).json();
  assert.equal(hit.supported, true);
  assert.equal(hit.found, true);
  assert.equal(hit.job.id, "j_rec_9a");
  assert.ok(hit.accountScope);

  const miss = await (await run(api + "/jobs?clientRequestId=other-key")).json();
  assert.deepEqual(miss, { supported: true, found: false, job: null });

  upstreamMode = "unsupported";
  const unsupported = await (await run(api + "/jobs?clientRequestId=idem-key-xyz")).json();
  assert.deepEqual(unsupported, { supported: false, found: false, job: null });
});

// ---- 3. 未完成任务恢复与 R2 归档失败补偿机制 ----

test("unfinished task recovery and R2 archive failure compensation across Worker and frontend", async (t) => {
  // 3A) Worker 侧：后台 waitUntil 归档失败记录 archiveError 并在 GET /jobs/:id 暴露，随后手动/自动 /persist 补偿成功并清除错误。
  const bucket = makeBucket();
  const ctx = makeContext();
  const run = (path, init) => worker.fetch(req(path, withAuth(init)), { ...env, RP_SYNC_R2: bucket }, ctx);
  let failVideoDownload = true;
  t.mock.method(globalThis, "fetch", async (url) => {
    const pathname = new URL(url).pathname;
    if (pathname === "/api/v1/jobs/j_arch_1/video") {
      if (failVideoDownload) return new Response("upstream down", { status: 502 });
      return new Response(bytes, { headers: { "Content-Type": "video/mp4", "Content-Length": "10" } });
    }
    if (pathname === "/api/v1/jobs/j_arch_1") {
      return Response.json({ job: { id: "j_arch_1", status: "done", has_video: true, has_poster: false, preset: "standard_portrait", prompt: "归档补偿" } });
    }
    return new Response(null, { status: 404 });
  });

  const firstPoll = await (await run(api + "/jobs/j_arch_1")).json();
  assert.equal(firstPoll.persisted, false);
  await Promise.all(ctx.pending);
  assert.equal(await bucket.head(r2MetaKey("j_arch_1")), null);

  const secondPoll = await (await run(api + "/jobs/j_arch_1")).json();
  assert.equal(secondPoll.persisted, false);
  assert.match(secondPoll.archiveError, /502/);

  failVideoDownload = false;
  const compensated = await (await run(api + "/jobs/j_arch_1/persist", jsonBody({ characterName: "林晚" }))).json();
  assert.equal(compensated.persisted, true);
  assert.equal(compensated.storage, "r2");
  assert.equal(compensated.archiveError, undefined);
  assert.ok(await bucket.head(r2MetaKey("j_arch_1")));

  // 3B) 前端侧：刷新后恢复 running 任务 + done 未归档任务自动补偿 /persist，归档失败展示「归档失败」与「重试归档 R2」，联网恢复后补偿成功。
  const timers = new Map();
  let timerSeq = 0;
  let persistCalls = 0;
  let persistShouldFail = true;
  const { ui, window } = await openAddon(t, {
    initialTab: "library",
    setup(win) {
      Object.defineProperty(win.document, "hidden", { value: false });
      win.HTMLMediaElement.prototype.pause = () => {};
      win.setTimeout = (fn, ms) => { timers.set(++timerSeq, { fn, ms }); return timerSeq; };
      win.clearTimeout = (k) => timers.delete(k);
      win.localStorage.setItem("rph-h3-jobs-v2", JSON.stringify([
        { id: "j_run_1", status: "running", preset: portrait.name, prompt: "进行中任务" },
        { id: "j_unarch_1", status: "done", hasVideo: true, persisted: false, preset: portrait.name, prompt: "待归档任务", characterName: "林晚" }
      ]));
      const origFetch = win.fetch;
      win.fetch = async (url, init = {}) => {
        const p = new URL(url, origin).pathname;
        if (p === api + "/jobs/j_run_1") {
          return Response.json({ job: { id: "j_run_1", status: "done", has_video: true, preset: portrait.name, prompt: "进行中任务" }, storage: "upstream", persisted: false });
        }
        if (p === api + "/jobs/j_unarch_1/persist") {
          persistCalls++;
          if (persistShouldFail) {
            return Response.json({ error: { code: "h3_upstream_error", message: "R2 写入超时" } }, { status: 502 });
          }
          return Response.json({
            job: { id: "j_unarch_1", status: "done", has_video: true, preset: portrait.name, prompt: "待归档任务" },
            storage: "r2", persisted: true, characterName: "林晚"
          });
        }
        return origFetch(url, init);
      };
    }
  });
  const runNextTimer = async (ms) => {
    const entry = [...timers].find(([, tItem]) => tItem.ms === ms);
    assert.ok(entry, "expected timer with delay " + ms);
    timers.delete(entry[0]);
    await entry[1].fn();
    await settleAddon();
  };
  await runNextTimer(0);
  assert.equal(persistCalls, 1, "unarchived done job automatically attempts /persist compensation on startup");
  const failedCard = ui.querySelector('[data-job-id="j_unarch_1"]');
  assert.match(failedCard.textContent, /归档失败/);
  assert.match(failedCard.textContent, /R2 写入超时/);
  assert.ok([...failedCard.querySelectorAll("button")].some((b) => b.textContent === "重试归档 R2"));
  assert.equal(JSON.parse(window.localStorage.getItem("rph-h3-jobs-v2")).find((j) => j.id === "j_run_1").status, "done");

  // 模拟断网恢复 online 事件：自动重置补偿并成功归档到 R2。
  persistShouldFail = false;
  window.dispatchEvent(new window.Event("online"));
  await runNextTimer(0);
  assert.equal(persistCalls, 2);
  const okCard = ui.querySelector('[data-job-id="j_unarch_1"]');
  assert.match(okCard.textContent, /已存 R2/);
  assert.equal(JSON.parse(window.localStorage.getItem("rph-h3-jobs-v2")).find((j) => j.id === "j_unarch_1").persisted, true);
});

// ---- 4. 本地任务历史写入失败处理（禁止静默忽略） ----

test("local history and idempotency storage write failures are surfaced clearly and never silently ignored", async (t) => {
  let blockAllWrites = true;
  let maxChars = 0;
  const { $, window } = await openAddon(t, {
    setup(win) {
      const origSetItem = win.Storage.prototype.setItem;
      win.Storage.prototype.setItem = function (key, value) {
        if (key === "rph-h3-jobs-v2" || key === "rph-h3-pending-submissions-v1") {
          if (blockAllWrites) throw new win.DOMException("QuotaExceededError", "QuotaExceededError");
          if (maxChars > 0 && String(value).length > maxChars) throw new win.DOMException("QuotaExceededError", "QuotaExceededError");
        }
        return origSetItem.call(this, key, value);
      };
      const origFetch = win.fetch;
      win.fetch = async (url, init = {}) => {
        const p = new URL(url, origin).pathname;
        if (p === api + "/jobs" && init.method === "POST") {
          return Response.json({ job: { id: "j_mem_1", status: "running", preset: portrait.name, prompt: "存储满测试" } });
        }
        return origFetch(url, init);
      };
    }
  });
  $("#prompt").value = "存储空间已满的测试任务。";
  $("#generate").click();
  await settleAddon();
  assert.equal($("#storage-warning").hidden, false, "storage write failure must show visible alert");
  assert.match($("#storage-warning").textContent, /本地任务历史写入失败/);
  // 切换标签清空 #notice 时，存储告警仍持续可见，且内存中任务不丢。
  $("#compose-tab").click();
  $("#library-tab").click();
  await settleAddon();
  assert.equal($("#storage-warning").hidden, false);
  assert.ok($('[data-job-id="j_mem_1"]'), "in-memory job survives failed localStorage write");

  // 存储配额紧张（仅允许精简后写入）：自动保留活跃任务、精简已归档旧任务并给出明确提示。
  blockAllWrites = false;
  maxChars = 420;
  const origSetItem2 = window.Storage.prototype.setItem;
  window.localStorage.setItem("rph-h3-jobs-v2", "[]"); // sanity check under limit
  // 写入一个带超长 prompt 的已归档记录 + 当前活跃记录：触发精简降级告警。
  window.Storage.prototype.setItem = origSetItem2;
  const compactTest = await openAddon(t, {
    setup(win) {
      win.HTMLMediaElement.prototype.pause = () => {};
      const baseSet = win.Storage.prototype.setItem;
      win.localStorage.setItem("rph-h3-jobs-v2", JSON.stringify([
        { id: "j_old_1", status: "done", persisted: true, hasVideo: true, preset: portrait.name, prompt: "旧".repeat(1200), input: { prompt: "旧".repeat(1200) } }
      ]));
      win.Storage.prototype.setItem = function (key, value) {
        if (key === "rph-h3-jobs-v2" && String(value).length > 1000) {
          throw new win.DOMException("QuotaExceededError", "QuotaExceededError");
        }
        return baseSet.call(this, key, value);
      };
      const origFetch = win.fetch;
      win.fetch = async (url, init = {}) => {
        if (new URL(url, origin).pathname === api + "/jobs" && init.method === "POST") {
          return Response.json({ job: { id: "j_act_1", status: "running", preset: portrait.name, prompt: "新活跃任务" } });
        }
        return origFetch(url, init);
      };
    }
  });
  compactTest.$("#prompt").value = "新活跃任务。";
  compactTest.$("#generate").click();
  await settleAddon();
  assert.equal(compactTest.$("#storage-warning").hidden, false);
  assert.match(compactTest.$("#storage-warning").textContent, /存储空间不足，已精简/);
  const stored = JSON.parse(compactTest.window.localStorage.getItem("rph-h3-jobs-v2"));
  assert.ok(stored.some((j) => j.id === "j_act_1"), "active job is preserved during compaction");
});

// ---- 5. 切换 H3 接口及卡密后，旧任务的查询、取消和归档行为 ----

test("switching H3 endpoint or card isolates unarchived old jobs from wrong account while keeping R2 archives accessible", async (t) => {
  // 5A) Worker 侧验证：不同域名 OR 同域名不同卡密。
  const bucket = makeBucket();
  const ctx = makeContext();
  const testEnv = { RP_SYNC_PASSWORD: "pw", RP_SYNC_R2: bucket };
  const upstreamHits = [];
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const u = new URL(url);
    const auth = init.headers?.Authorization || "";
    upstreamHits.push({ host: u.hostname, auth, method: init.method || "GET", path: u.pathname });
    if (u.pathname === "/api/v1/presets") return Response.json({ presets: [{ name: "standard_portrait", family: "recipe", available: true, durations: [15] }] });
    if (u.pathname === "/api/v1/jobs" && init.method === "POST") {
      return Response.json({ job: { id: "ja_live", status: "running", preset: "standard_portrait", prompt: "账号A任务" } });
    }
    if (u.pathname === "/api/v1/jobs/ja_live") {
      return Response.json({ job: { id: "ja_live", status: "done", has_video: true, preset: "standard_portrait", prompt: "账号A任务" } });
    }
    if (u.pathname === "/api/v1/jobs/ja_live/cancel") {
      return Response.json({ job: { id: "ja_live", status: "cancelled", preset: "standard_portrait", prompt: "账号A任务" } });
    }
    if (u.pathname === "/api/v1/jobs/ja_live/video") {
      return new Response(bytes, { headers: { "Content-Type": "video/mp4", "Content-Length": "10" } });
    }
    return new Response(null, { status: 404 });
  });

  const cookieFor = (baseUrl, cardCode) => "__h3_base=" + encodeURIComponent(baseUrl) + "; __h3_card=" + encodeURIComponent(cardCode);
  const runAs = (baseUrl, cardCode, path, init = {}) => {
    const headers = new Headers(init.headers);
    headers.set("Cookie", cookieFor(baseUrl, cardCode));
    return worker.fetch(req(path, withAuth({ ...init, headers }, "pw")), testEnv, ctx);
  };

  // 账号 A 创建未归档任务 ja_live，并预先归档一条 R2 成片 ja_r2。
  const created = await (await runAs("https://a.h3.example", "card-A", api + "/jobs", jsonBody({ preset: "standard_portrait", prompt: "账号A任务" }))).json();
  assert.equal(created.job.id, "ja_live");
  assert.ok(created.accountScope);
  await seedBucket(bucket, "ja_r2", "林晚");

  // 切换到账号 B（不同域名 + 卡密）以及账号 C（同域名 + 不同卡密）：
  for (const [otherBase, otherCard] of [["https://b.h3.example", "card-B"], ["https://a.h3.example", "card-C"]]) {
    upstreamHits.length = 0;
    // 已归档 R2 成片仍可正常查询与播放，不发任何上游请求。
    const r2Job = await runAs(otherBase, otherCard, api + "/jobs/ja_r2");
    assert.equal(r2Job.status, 200);
    assert.equal((await r2Job.json()).storage, "r2");
    const r2Clip = await runAs(otherBase, otherCard, "/__h3/media/ja_r2");
    assert.equal(r2Clip.status, 200);
    assert.equal(await r2Clip.text(), "0123456789");

    // 未归档旧任务 ja_live 的查询、取消、归档、媒体访问均被 409 拦截，零泄漏到新账号上游！
    const q = await runAs(otherBase, otherCard, api + "/jobs/ja_live");
    assert.equal(q.status, 409);
    assert.equal((await q.json()).error.code, "h3_account_mismatch");
    const c = await runAs(otherBase, otherCard, api + "/jobs/ja_live/cancel", jsonBody({}));
    assert.equal(c.status, 409);
    const p = await runAs(otherBase, otherCard, api + "/jobs/ja_live/persist", jsonBody({}));
    assert.equal(p.status, 409);
    const m = await runAs(otherBase, otherCard, "/__h3/media/ja_live");
    assert.equal(m.status, 409);
    assert.deepEqual(upstreamHits, [], "zero upstream requests sent to wrong account for old job");
  }

  // 切回账号 A：取消与归档全部恢复正常。
  const cancelledA = await runAs("https://a.h3.example", "card-A", api + "/jobs/ja_live/cancel", jsonBody({}));
  assert.equal(cancelledA.status, 200);
  assert.equal((await cancelledA.json()).job.status, "cancelled");
  const persistedA = await runAs("https://a.h3.example", "card-A", api + "/jobs/ja_live/persist", jsonBody({}));
  assert.equal(persistedA.status, 200);
  assert.equal((await persistedA.json()).persisted, true);

  // 5B) 前端侧验证：切换账号后旧任务跳过轮询、不误标过期、禁用取消/归档、清空已上传素材引用；切回原账号后自动恢复轮询。
  const scopeA = "111111111111111111111111";
  const scopeB = "222222222222222222222222";
  let curBase = "https://a.h3.example";
  let curScope = scopeA;
  const polledByScope = [];
  const timers = new Map();
  let tId = 0;
  const { $, ui, window } = await openAddon(t, {
    initialTab: "library",
    setup(win) {
      Object.defineProperty(win.document, "hidden", { value: false });
      win.setTimeout = (fn, ms) => { timers.set(++tId, { fn, ms }); return tId; };
      win.clearTimeout = (k) => timers.delete(k);
      win.localStorage.setItem("rph-h3-jobs-v2", JSON.stringify([
        { id: "ja_live", status: "running", preset: portrait.name, prompt: "A账号进行中", accountScope: scopeA, baseUrl: "https://a.h3.example" }
      ]));
      const origFetch = win.fetch;
      win.fetch = async (url, init = {}) => {
        const p = new URL(url, origin).pathname;
        if (p === api + "/status") {
          return Response.json({
            authRequired: false, authenticated: true, cardConfigured: true, cardSource: "local",
            baseUrl: curBase, defaultBaseUrl: "", serverCardConfigured: false,
            accountScope: curScope, r2Enabled: true, addonVersion: ADDON_VERSION
          });
        }
        if (p === api + "/config" && init.method === "POST") {
          const b = JSON.parse(init.body);
          curBase = b.baseUrl;
          curScope = b.cardCode === "card-B" ? scopeB : scopeA;
          return Response.json({
            ok: true, cardConfigured: true, cardSource: "local",
            baseUrl: curBase, defaultBaseUrl: "", serverCardConfigured: false,
            accountScope: curScope, presets: [portrait, landscape], source: "live"
          });
        }
        if (p === api + "/jobs/ja_live") {
          polledByScope.push(curScope);
          return Response.json({ job: { id: "ja_live", status: "done", has_video: true, preset: portrait.name, prompt: "A账号进行中" }, accountScope: curScope });
        }
        return origFetch(url, init);
      };
    }
  });
  // 切换至账号 B（在首轮 poll 执行前切换）
  $("#compose-tab").click();
  $("#edit-conn").click();
  $("#h3-base-url").value = "https://b.h3.example";
  $("#h3-card-code").value = "card-B";
  $("#save-conn").click();
  await settleAddon();
  $("#library-tab").click();
  await settleAddon();

  for (const [key, entry] of [...timers]) {
    if (entry.ms === 0 || entry.ms === 4000) {
      timers.delete(key);
      await entry.fn();
      await settleAddon();
    }
  }
  assert.deepEqual(polledByScope, [], "must not poll Account A job while logged into Account B");
  const cardB = ui.querySelector('[data-job-id="ja_live"]');
  assert.match(cardB.textContent, /其他配置/);
  assert.equal(cardB.querySelector('[data-action="cancel"]').disabled, true);
  assert.equal(JSON.parse(window.localStorage.getItem("rph-h3-jobs-v2"))[0].status, "running", "old job is not falsely marked expired");

  // 切回账号 A -> 立即恢复轮询并更新为 done。
  $("#compose-tab").click();
  $("#edit-conn").click();
  $("#h3-base-url").value = "https://a.h3.example";
  $("#h3-card-code").value = "card-A";
  $("#save-conn").click();
  await settleAddon();
  for (const [key, entry] of [...timers]) {
    if (entry.ms === 0) {
      timers.delete(key);
      await entry.fn();
      await settleAddon();
    }
  }
  assert.deepEqual(polledByScope, [scopeA]);
  assert.equal(JSON.parse(window.localStorage.getItem("rph-h3-jobs-v2"))[0].status, "done");
});

// ---- 6. R2 视频删除与上游任务删除结果一致性 ----

test("R2 deletion and upstream deletion maintain result consistency and surface partial failures", async (t) => {
  const bucket = makeBucket();
  const ctx = makeContext();
  const testEnv = { RP_SYNC_PASSWORD: "pw", RP_SYNC_R2: bucket };
  const upstreamDeletes = [];
  let deleteMode = "500";
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const u = new URL(url);
    if (u.pathname === "/api/v1/jobs" && init.method === "POST") {
      const body = JSON.parse(init.body);
      return Response.json({ job: { id: body.prompt === "archived" ? "j_del_r2" : "j_del_up", status: "running", preset: "standard_portrait", prompt: body.prompt } });
    }
    if (init.method === "DELETE") {
      const idPart = u.pathname.split("/").at(-1);
      upstreamDeletes.push({ host: u.hostname, id: idPart });
      if (deleteMode === "500") return new Response("err", { status: 500 });
      if (deleteMode === "401") return new Response("unauth", { status: 401 });
      return new Response(null, { status: 204 });
    }
    if (u.pathname === "/api/v1/jobs/j_del_up") {
      return Response.json({ job: { id: "j_del_up", status: "running", preset: "standard_portrait", prompt: "upstream-only" } });
    }
    return new Response(null, { status: 404 });
  });
  const runAs = (baseUrl, cardCode, path, init = {}) => {
    const headers = new Headers(init.headers);
    headers.set("Cookie", "__h3_base=" + encodeURIComponent(baseUrl) + "; __h3_card=" + encodeURIComponent(cardCode));
    return worker.fetch(req(path, withAuth({ ...init, headers }, "pw")), testEnv, ctx);
  };

  // 1) 未归档纯上游任务：上游删除 500 或 401 失败时，禁止写入 R2 墓碑，任务仍可正常查询！
  const createdUp = await (await runAs("https://a.h3.example", "card-A", api + "/jobs", jsonBody({ preset: "standard_portrait", prompt: "upstream-only" }))).json();
  assert.equal(createdUp.job.id, "j_del_up");

  deleteMode = "500";
  const fail500 = await runAs("https://a.h3.example", "card-A", api + "/jobs/j_del_up", { method: "DELETE" });
  assert.equal(fail500.status, 500);
  const body500 = await fail500.json();
  assert.deepEqual([body500.error.r2Deleted, body500.error.upstreamDeleted], [false, false]);
  assert.equal(await bucket.head("rp-h3/jobs/j_del_up/deleted"), null, "must not tombstone R2 when upstream delete failed for unarchived job");
  assert.equal((await runAs("https://a.h3.example", "card-A", api + "/jobs/j_del_up")).status, 200, "job stays queryable after failed upstream delete");

  deleteMode = "401";
  const fail401 = await runAs("https://a.h3.example", "card-A", api + "/jobs/j_del_up", { method: "DELETE" });
  assert.equal(fail401.status, 502);
  assert.equal(await bucket.head("rp-h3/jobs/j_del_up/deleted"), null, "must not swallow 401 as deleted when there was no R2 archive");

  // 切换到账号 B 或清空配置尝试删除账号 A 的未归档任务：返回 409，零上游 DELETE，且不写 R2 墓碑。
  upstreamDeletes.length = 0;
  const crossUnarch = await runAs("https://b.h3.example", "card-B", api + "/jobs/j_del_up", { method: "DELETE" });
  assert.equal(crossUnarch.status, 409);
  const noConfigUnarch = await worker.fetch(req(api + "/jobs/j_del_up", withAuth({ method: "DELETE" }, "pw")), testEnv, ctx);
  assert.equal(noConfigUnarch.status, 409);
  assert.equal(await bucket.head("rp-h3/jobs/j_del_up/deleted"), null);
  assert.deepEqual(upstreamDeletes, []);

  // 2) 已归档 R2 任务：上游删除 500 时清理 R2 并显式返回 partial: true + r2Deleted: true + upstreamDeleted: false。
  await seedBucket(bucket, "j_del_r2", "林晚");
  deleteMode = "500";
  const partialDel = await runAs("https://a.h3.example", "card-A", api + "/jobs/j_del_r2", { method: "DELETE" });
  assert.equal(partialDel.status, 500);
  const partialBody = await partialDel.json();
  assert.deepEqual([partialBody.error.r2Deleted, partialBody.error.upstreamDeleted, partialBody.error.partial], [true, false, true]);
  assert.equal(await bucket.head(r2VideoKey("j_del_r2")), null);

  // 上游恢复后再次删除：成功清理上游！
  deleteMode = "204";
  const retryDel = await runAs("https://a.h3.example", "card-A", api + "/jobs/j_del_r2", { method: "DELETE" });
  assert.equal(retryDel.status, 200);
  assert.deepEqual(await retryDel.json(), { deleted: true });

  // 3) 跨账号删除已归档 R2 任务：只删 R2，绝不向错误账号发 DELETE。
  const scopeA = createdUp.accountScope;
  const metaA = await seedBucket(bucket, "j_cross_r2", "林晚");
  await bucket.put(r2MetaKey("j_cross_r2"), JSON.stringify({ ...metaA, accountScope: scopeA }));
  upstreamDeletes.length = 0;
  const crossR2 = await runAs("https://b.h3.example", "card-B", api + "/jobs/j_cross_r2", { method: "DELETE" });
  assert.equal(crossR2.status, 200);
  const crossR2Body = await crossR2.json();
  assert.deepEqual([crossR2Body.deleted, crossR2Body.r2Deleted, crossR2Body.upstreamDeleted], [true, true, false]);
  assert.match(crossR2Body.warning, /未操作上游任务/);
  assert.equal(await bucket.head(r2VideoKey("j_cross_r2")), null);
  assert.deepEqual(upstreamDeletes, []);

  // 4) 前端收到 partial delete 错误时，同步移除幻影 R2 归档状态并给出明确提示。
  const fe = await openAddon(t, {
    initialTab: "library",
    setup(win) {
      win.confirm = () => true;
      win.HTMLMediaElement.prototype.pause = () => {};
      const origFetch = win.fetch;
      win.fetch = async (url, init = {}) => {
        const p = new URL(url, origin).pathname;
        if (p === api + "/library") {
          return Response.json({ r2Enabled: true, items: [{ h3JobId: "j_part_1", preset: portrait.name, prompt: "部分删除", characterName: "林晚" }], totalCount: 1, totalVideoBytes: 10, characters: ["林晚"] });
        }
        if (p === api + "/jobs/j_part_1" && init.method === "DELETE") {
          return Response.json({ error: { code: "h3_upstream_error", message: "H3 接口请求失败（HTTP 500）", r2Deleted: true, upstreamDeleted: false, partial: true } }, { status: 500 });
        }
        return origFetch(url, init);
      };
    }
  });
  [...fe.ui.querySelectorAll('[data-job-id="j_part_1"] button')].find((b) => b.textContent === "删除").click();
  await settleAddon();
  assert.match(fe.$("#notice").textContent, /R2 归档已删除，但上游任务删除失败/);
  const updatedLocal = JSON.parse(fe.window.localStorage.getItem("rph-h3-jobs-v2")).find((j) => j.id === "j_part_1");
  assert.equal(updatedLocal.persisted, false);
});

// ---- 7. 分镜流式响应异常结束拒绝不完整结果 ----

test("streaming storyboard rejects premature EOF, truncated JSON frames, stream errors, SSE event:error, and abnormal finish_reason", async (t) => {
  const encoder = new TextEncoder();
  const makeSse = (chunks, errorAfter = null) => new Response(new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      if (errorAfter) controller.error(errorAfter);
      else controller.close();
    }
  }), { headers: { "Content-Type": "text/event-stream; charset=utf-8" } });

  const outputs = [
    // 1) 无 finish_reason 且无 [DONE] 的提前断开（最隐蔽的截断故障）
    makeSse(['data: {"choices":[{"delta":{"content":"subject_definitions:\\n<Subject 1>: Half stream"}}]}\n\n']),
    // 2) SSE JSON 帧半截断开
    makeSse(['data: {"choices":[{"delta":{"content":"subject_definitions:\\n<Subject 1>: Half"}}]}\n\ndata: {"choices":[{"delta":{"content":"cut']),
    // 3) 流读取中途网络报错
    makeSse(['data: {"choices":[{"delta":{"content":"subject_definitions:\\n<Subject 1>: Reset"}}]}\n\n'], new Error("TCP connection reset")),
    // 4) SSE event: error
    makeSse(['event: error\ndata: {"message":"upstream stream aborted"}\n\n']),
    // 5) 异常 finish_reason（content_filter）
    makeSse(['data: {"choices":[{"delta":{"content":"partial text"},"finish_reason":"content_filter"}]}\n\ndata: [DONE]\n\n']),
    // 6) 正常结束（含 finish_reason: stop，即使无 [DONE] 也应接受）
    makeSse(['data: {"choices":[{"delta":{"content":"完整的镜头画面描述。"},"finish_reason":"stop"}]}\n\n'])
  ];

  const { $ } = await openAddon(t, {
    setup(win) { win.TextDecoder = TextDecoder; },
    fetchChat: () => outputs.shift()
  });

  const original = "她推开雨夜里的木门。";
  $("#prompt").value = original;

  // 前 5 次异常结束全部拒绝，绝对不覆盖原始 prompt。
  for (const expectedPattern of [
    /未收到结束标记.*已拒绝不完整结果/,
    /数据片段不完整.*已拒绝不完整结果/,
    /TCP connection reset/,
    /upstream stream aborted/,
    /finish_reason: content_filter.*已拒绝不完整结果/
  ]) {
    $("#compile").click();
    await settleAddon();
    assert.equal($("#prompt").value, original, "abnormal stream must not overwrite prompt with incomplete result");
    assert.match($("#notice").textContent, expectedPattern);
  }

  // 第 6 次正常结束（finish_reason: stop）被正常接受。
  $("#compile").click();
  await settleAddon();
  assert.equal($("#prompt").value, "完整的镜头画面描述。");
  assert.match($("#notice").textContent, /分镜已生成/);
});

test("H3 official protocols (six/base/cn), intimacy tiers, refusal guard, official lint rules, recipes, quick refines, and decoupled vision bible extraction", async (t) => {
  const encoded = "data:image/jpeg;base64," + "B".repeat(512);
  const replyQueue = [
    chatReply("integrated_multimodal_description: [Shot 1] At 00:00.000, warm lantern glow lights the wooden bridge. [Shot 2] At 00:05.500, the shot cuts to a slow Push In as rain falls softly.\noverall_soundscape: Gentle rainfall patters on wet cedar planks with soft cloth rustle.\nnon_diegetic_music: N/A"),
    chatReply("镜头 1 [0-5s]：缓慢推近，暖色灯笼映亮雨夜桥面。\n环境声场：细雨打在湿木板上。\n背景配乐：无"),
    chatReply("I'm sorry, I cannot assist with generating sexually explicit or NSFW video prompts."),
    chatReply("抱歉，出于安全与合规考虑，我无法为您生成涉及成人或敏感内容的提示词。"),
    chatReply("A slender adult East Asian woman with shoulder-length jet-black hair, ivory turtleneck, and dark charcoal wool trench coat."),
    chatReply(directorUnit("Refined", "A woman with a coat.", "She closes her mouth gently and breathes softly.")),
    chatReply(directorUnit("Camera", "A woman with a coat.", "Slow Push In at small amplitude along a 50mm lens.")),
    chatReply(directorUnit("Audio", "A woman with a coat.", "Warm room tone and subtle fabric rustle."))
  ];
  const { $, ui, window, calls, clickMessage } = await openAddon(t, {
    html: message('<div class="markdown-body">雨夜桥头<img src="' + origin + '/hero.png"></div>'),
    initialTab: null,
    setup(win) {
      win.HTMLImageElement.prototype.decode = async function () {
        Object.defineProperties(this, { naturalWidth: { value: 800 }, naturalHeight: { value: 1200 } });
      };
      win.HTMLCanvasElement.prototype.getContext = function () { return { drawImage() {} }; };
      win.HTMLCanvasElement.prototype.toDataURL = function () { return encoded; };
    },
    fetchChat: () => replyQueue.shift()
  });
  clickMessage(".message-action-bar");
  await settleAddon();

  const chatCalls = () => calls.filter((c) => c.url === chatEndpoint);
  const lastBody = () => JSON.parse(chatCalls().at(-1).init.body);

  // 1) Base 3-section protocol + explicit NSFW tier + new style persist to localStorage and emit I2VA header.
  $("#opt-protocol").value = "base";
  $("#opt-protocol").dispatchEvent(new window.Event("change"));
  $("#opt-intimacy").value = "explicit";
  $("#opt-intimacy").dispatchEvent(new window.Event("change"));
  $("#opt-style").value = "3d_stylized";
  $("#opt-style").dispatchEvent(new window.Event("change"));
  const savedPrefs = JSON.parse(window.localStorage.getItem("rph-h3-compile-prefs-v2"));
  assert.equal(savedPrefs.protocol, "base");
  assert.equal(savedPrefs.intimacy, "explicit");
  assert.equal(savedPrefs.style, "3d_stylized");

  $("#compile").click();
  await settleAddon();
  assert.match(lastBody().messages[0].content, /base-en\.txt.*integrated_multimodal_description:.*For the target video, at 0\.00 seconds/s);
  assert.match(lastBody().messages[0].content, /3\/4 lateral.*non_diegetic_music: N\/A/s);
  assert.match(lastBody().messages[0].content, /stylized 3D animation/);
  assert.equal($("#lint-bar").hidden, false);
  assert.match($("#timeline-content").textContent, /\[Shot 1\] At 00:00\.000/);
  assert.match($("#timeline-content").textContent, /\[Shot 2\] At 00:05\.500/);

  // 2) Chinese storyboard protocol + artistic high-pass intimacy mode.
  $("#opt-protocol").value = "cn";
  $("#opt-intimacy").value = "artistic";
  $("#compile").click();
  await settleAddon();
  assert.match(lastBody().messages[0].content, /简体中文分镜纯文本.*环境声场：.*背景配乐：/s);
  assert.match(lastBody().messages[0].content, /High-pass artistic sensual framing/);

  // 3) Refusal guard blocks English and Chinese refusals without overwriting prompt.
  const kept = $("#prompt").value;
  $("#compile").click();
  await settleAddon();
  assert.equal($("#prompt").value, kept);
  assert.match($("#notice").textContent, /当前模型拒绝了此次请求（已保留原提示词未覆盖）/);
  $("#compile").click();
  await settleAddon();
  assert.equal($("#prompt").value, kept);
  assert.match($("#notice").textContent, /当前模型拒绝了此次请求（已保留原提示词未覆盖）/);

  // 4) Decoupled vision-to-Subject-Bible extraction attaches reference images even with opt-vision OFF and uses temp 0.2.
  assert.equal($("#opt-vision").checked, false);
  $("#bible-box").open = true;
  $("#bible-extract-vision").click();
  await settleAddon();
  const visionReq = lastBody();
  assert.equal(visionReq.temperature, 0.2);
  assert.ok(Array.isArray(visionReq.messages[1].content));
  assert.equal(visionReq.messages[1].content.filter((p) => p.type === "image_url").length, 1);
  assert.match($("#bible-text").value, /charcoal wool trench coat/);
  assert.match($("#notice").textContent, /已从参考图锁定视觉档案/);

  // 5) Built-in official ready-prompt recipes pass lint with ZERO warnings/errors and preserve Undo.
  $("#recipe-box").open = true;
  for (const recipeId of ["official-ref2va-starter", "official-base-t2va-starter"]) {
    const fillBtn = $('[data-recipe-fill="' + recipeId + '"]');
    assert.ok(fillBtn, "missing fill button for " + recipeId);
    fillBtn.click();
    const badges = Array.from(ui.querySelectorAll("#lint-bar .state"), (el) => ({ cls: el.className, text: el.textContent }));
    assert.equal(badges.length, 1, recipeId + " should have 0 lint issues: " + JSON.stringify(badges));
    assert.match(badges[0].cls, /\bok\b/, recipeId + " lint status should be ok");
    assert.match(badges[0].text, /✓/, recipeId + " lint badge should show checkmark");
  }
  $('[data-recipe-idea="intimate-asmr-lateral"]').click();
  assert.equal($("#opt-intimacy").value, "explicit");
  assert.equal($("#opt-style").value, "intimate");
  assert.match($("#focus-note").value, /3\/4 侧拍/);

  // 6) Six new official MiniMax H3 lint rules + inline shot parsing + compound speaker + <cutoff> whitelist.
  const noisy = [
    "subject_definitions:",
    "<Subject 1>: A woman in a dark coat with <cutoff> pause.",
    "summary: PART 1 of 1 (0-15s) — Test scene.",
    "retention_analysis: Keep (S1) voice steady and coat dry.",
    "detailed_description: PART RULE: Stay inside.",
    "Speaker mapping: (S1) = <Subject 1>",
    "[Shot 1] At 00:02.000: This is a masterpiece 8k frame continuing from [Shot 1] mood. (S1,S2) <d>[Chinese]别走…等一下！</d>",
    "[Shot 2] The camera holds without a cut timecode.",
    "overall_soundscape: Rain outside and off-screen <d>[Chinese]我在门外。</d>",
    "non_diegetic_music: N/A"
  ].join("\n");
  $("#opt-total-duration").value = "preset";
  $("#prompt").value = noisy;
  $("#prompt").dispatchEvent(new window.Event("input"));
  const warnTexts = Array.from(ui.querySelectorAll("#lint-bar .warn"), (el) => el.textContent);
  for (const expected of [
    "retention_analysis 中不应出现 (S1) 说话人编号",
    "overall_soundscape 不应放 <d> 对白",
    "[Shot 1] 应从 00:00.000 起算",
    "后续镜头 [Shot 2+] 缺少切换时间码",
    "<d> 台词含装饰符号",
    "含空泛修饰词"
  ]) {
    assert.ok(warnTexts.some((msg) => msg.includes(expected)), "expected lint warning: " + expected + " in " + JSON.stringify(warnTexts));
  }
  assert.equal(warnTexts.some((msg) => msg.includes("非协议尖括号标签")), false, "<cutoff> should be whitelisted");
  assert.match($("#timeline-content").textContent, /\(S1,S2\)「别走…等一下！」/);
  const timelineShotLines = Array.from(ui.querySelectorAll("#timeline-content p"), (p) => p.textContent)
    .flatMap((block) => block.split("\n"))
    .filter((line) => /^\[Shot\s+\d+\]/.test(line));
  assert.equal(timelineShotLines.length, 2, "from [Shot 1] must not split into a duplicate shot: " + JSON.stringify(timelineShotLines));

  // 7) Three new quick refine buttons fire targeted instructions cleanly.
  for (const [sel, expected] of [
    ["#refine-liveness", /嘴唇闭合/],
    ["#refine-camera", /Push In/],
    ["#refine-audio", /overall_soundscape/]
  ]) {
    $(sel).click();
    await settleAddon();
    assert.match(lastBody().messages[1].content, expected, sel);
    $("#undo-compile").click();
  }
});

test("ignores RP-Hub 2.0.7 SVG defaultAvatar placeholder on message click", async (t) => {
  const defaultSvgAvatar = "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxMDAgMTAwIj48cmVjdCB3aWR0aD0iMTAwIiBoZWlnaHQ9IjEwMCIgZmlsbD0iI2U1ZTdlYiIvPjwvc3ZnPg==";
  const { ui, clickMessage } = await openAddon(t, {
    html: '<div id="m0" data-chat-index="0"><div class="centered-message-shell"><img class="msg-avatar" src="' + defaultSvgAvatar + '"><div class="msg-bubble-glass"><div class="markdown-body">雨落在窗台。</div></div><div class="message-action-bar"></div></div></div>',
    fetchChat: async () => chatReply("ok")
  });
  clickMessage("#m0");
  await settleAddon();
  assert.equal(ui.querySelectorAll("#refs .ref-card").length, 0, "SVG placeholder avatar must not be attached as reference image");
});

test("RunningHub RP switches providers, uploads a reference, submits once and streams a result", async t => {
  const site = { H3_BASE_URL: "https://h3.example", H3_CARD_CODE: "demo-h3-card", RP_SYNC_R2: makeBucket() };
  const ctx = makeContext(), jar = new Map();
  const key = "demo-runninghub-api-key", taskId = "2013508786110730241";
  let submissions = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const target = new URL(url), headers = new Headers(init.headers);
    if (target.hostname === "cdn.example") {
      assert.equal(headers.has("Authorization"), false);
      return new Response(bytes, { headers: { "Content-Type": "video/mp4", "Content-Length": String(bytes.length) } });
    }
    if (target.hostname === "h3.example") {
      assert.equal(headers.get("Authorization"), "Bearer demo-h3-card");
      return Response.json({ presets: [{ name: "standard_portrait", family: "recipe", available: true }] });
    }
    assert.equal(target.origin, "https://www.runninghub.cn");
    if (headers.get("Authorization") !== "Bearer " + key) return new Response(null, { status: 401 });
    if (target.pathname === "/uc/openapi/accountStatus") return Response.json({ code: 0, data: { remainCoins: "1" } });
    if (target.pathname === "/openapi/v2/media/upload/binary") {
      assert.ok(init.body.get("file"));
      return Response.json({ code: 0, data: { download_url: "https://cdn.example/i.png" } });
    }
    const body = JSON.parse(init.body);
    if (target.pathname === "/openapi/v2/query") {
      assert.equal(body.taskId, taskId);
      return Response.json({ taskId, status: "SUCCESS", results: [{ url: "https://cdn.example/movie.mp4", outputType: "mp4" }] });
    }
    assert.equal(target.pathname, "/openapi/v2/minimax/hailuo-h3/multimodal-to-video");
    assert.deepEqual(body.imageUrls, ["https://cdn.example/i.png"]);
    assert.equal(body.ratio, "9:16");
    submissions++;
    return Response.json({ taskId, status: "RUNNING" });
  });
  async function run(path, init = {}, expected = 200) {
    const headers = new Headers(init.headers);
    headers.set("Cookie", [...jar].map(([k,v]) => k + "=" + v).join("; "));
    const res = await worker.fetch(req(path, { ...init, headers }), site, ctx);
    assert.equal(res.status, expected, res.status !== expected ? await res.clone().text() : "");
    for (const item of res.headers.getSetCookie()) {
      assert.match(item, /HttpOnly/);
      const [k,v] = item.split(";")[0].split("=");
      jar.set(k,v);
    }
    if (path.startsWith("/__h3/media")) return res.text();
    const data = await res.json();
    assert.ok(!JSON.stringify(data).includes(key));
    return data;
  }
  const config = api + "/config";
  await run(config, jsonBody({ provider: "runninghub", apiKey: "wrong" }), 400);
  assert.equal(jar.size, 0);
  const saved = await run(config, jsonBody({ provider: "runninghub", apiKey: key }));
  assert.equal(saved.presets.length, 12);
  assert.ok(saved.presets.some(p => p.name === "rh_wan_3_portrait" && !p.maxImages));
  assert.equal((await run(api + "/status")).provider, "runninghub");
  const form = new FormData();
  form.set("kind", "image");
  form.set("file", new Blob([bytes], { type: "image/png" }), "input.png");
  const ref = (await run(api + "/uploads", { method: "POST", body: form })).ref;
  const payload = { preset: "rh_minimax_h3_portrait", prompt: "一列火车进站", images: [ref], idempotencyKey: "demo-id" };
  const { job } = await run(api + "/jobs", jsonBody(payload));
  assert.equal(job.id, "rh_" + taskId);
  assert.equal((await run(api + "/jobs", jsonBody(payload))).replayed, true);
  assert.equal(submissions, 1);
  assert.equal(await run("/__h3/media/" + job.id), "0123456789");
  assert.equal((await run(api + "/jobs/" + job.id)).job.status, "done");
  await Promise.all(ctx.pending);
  const old = await run(config, jsonBody({ baseUrl: site.H3_BASE_URL }));
  assert.equal(old.provider, "h3");
  assert.equal((await run(api + "/jobs/" + job.id)).job.prompt, payload.prompt);
});

test("RP multi-platform config, custom gateway, task lookup and protected downloads", async t => {
  const site = { H3_BASE_URL: "https://h3.example", H3_CARD_CODE: "server-only" };
  const ctx = makeContext(), key = "demo-openrouter-key", gateway = "https://gateway.example/custom/v1";
  let cookie = "", submissions = 0, downloads = 0;
  async function run(path, init = {}, expected = 200) {
    const headers = new Headers(init.headers);
    headers.set("Cookie", cookie);
    const res = await worker.fetch(req(path, { ...init, headers }), site, ctx);
    assert.equal(res.status, expected, res.status !== expected ? await res.clone().text() : "");
    const values = res.headers.getSetCookie();
    if (values.length) cookie = values.map(x => x.split(";")[0]).join("; ");
    if (path.startsWith("/__h3/media")) return res.text();
    const data = await res.json();
    assert.ok(!JSON.stringify(data).includes(key));
    return data;
  }
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const headers = new Headers(init.headers);
    if (String(url) === "https://cdn.example/movie.mp4") {
      assert.equal(headers.has("Authorization"), false);
      downloads++;
      return new Response(bytes, { headers: { "Content-Type": "video/mp4", "Content-Length": String(bytes.length) } });
    }
    assert.equal(headers.get("Authorization"), "Bearer " + key);
    if (String(url) === gateway + "/videos/abc/content?index=0")
      return Response.redirect("https://cdn.example/movie.mp4", 302);
    if (String(url) === gateway + "/videos/abc")
      return Response.json({ id:"abc", status:"completed", unsigned_urls:[gateway + "/videos/abc/content?index=0"] });
    assert.equal(String(url), gateway + "/videos");
    assert.deepEqual(JSON.parse(init.body), { model:"custom/veo", prompt:"海上日出", duration:6, aspect_ratio:"16:9" });
    submissions++;
    return Response.json({ id:"abc", status:"pending" });
  });
  const settings = { provider:"openrouter", baseUrl:gateway + "/videos", model:"custom/veo", times:[4,6,8] };
  const saved = await run(api + "/config", jsonBody({ ...settings, apiKey:key }));
  assert.equal(saved.baseUrl, gateway);
  const status = await run(api + "/status");
  assert.equal(status.provider, "openrouter");
  assert.equal(status.addonVersion, ADDON_VERSION);
  await run(api + "/config", jsonBody({ ...settings, baseUrl:"https://other.example/v1" }), 400);
  const payload = { preset:saved.presets[0].name, seconds:6, prompt:"海上日出", idempotencyKey:"check-1" };
  const {job} = await run(api + "/jobs", jsonBody(payload));
  assert.equal((await run(api + "/jobs/" + job.id)).job.status,"done");
  const resaved = await run(api + "/config", jsonBody({ ...settings, times:[6] }));
  assert.equal(resaved.accountScope, saved.accountScope);
  assert.equal(await run("/__h3/media/" + job.id), "0123456789");
  assert.deepEqual([submissions, downloads], [1,1]);
});

test("RP multi-platform drawer loads models, durations and clears keys on switch", async t => {
  const { $, window } = await openAddon(t, { setup(win) {
    const original = win.fetch;
    win.fetch = (url, init) => String(url).endsWith("/video/models")
      ? Promise.resolve(Response.json({ items:[{ id:"custom/veo", times:[4,6,8], frames:2 }] }))
      : original(url, init);
  } });
  $("#edit-conn").click();
  function change(selector,value) {
    $(selector).value = value;
    $(selector).dispatchEvent(new window.Event("change"));
  }
  assert.equal($("#rp-version").textContent, "RP v" + ADDON_VERSION);
  change("#h3-provider","openrouter");
  assert.equal($("#video-options").hidden, false);
  $("#h3-card-code").value = "demo-key";
  $("#video-list").click();
  await settleAddon();
  change("#video-model-menu","custom/veo");
  assert.equal($("#video-model").value, "custom/veo");
  assert.equal($("#video-times").value, "4, 6, 8");
  change("#h3-provider","h3");
  assert.equal($("#video-options").hidden, true);
  assert.equal($("#h3-card-code").value, "");
});

test("v4 fixes: SiliconFlow results.videos URL, Grok api.x.ai default, special task IDs, DashScope i2v/r2v, empty error obj, Gemini URI, RunningHub duplex", async t => {
  const bucket = makeBucket();
  const site = { H3_BASE_URL: "https://h3.example", H3_CARD_CODE: "server-only", RP_SYNC_R2: bucket };
  const ctx = makeContext();
  const jar = new Map();
  async function run(path, init = {}, expected = 200) {
    const headers = new Headers(init.headers);
    headers.set("Cookie", [...jar].map(([k, v]) => k + "=" + v).join("; "));
    const res = await worker.fetch(req(path, { ...init, headers }), site, ctx);
    assert.equal(res.status, expected, res.status !== expected ? await res.clone().text() : "");
    for (const item of res.headers.getSetCookie()) {
      const [k, v] = item.split(";")[0].split("=");
      if (v) jar.set(k, v); else jar.delete(k);
    }
    if (path.startsWith("/__h3/media")) return res.text();
    return res.json();
  }

  let sawSiliconStatus = 0;
  let sawGeminiDelivery = "";
  let sawGeminiDownloadKey = "";
  let sawDashScopeMediaType = "";
  let sawRhDuplex = "";
  let sawGrokOrigin = "";
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const u = new URL(url);
    const headers = new Headers(init.headers);
    if (u.hostname === "cdn.sf.example") {
      assert.equal(headers.has("Authorization"), false);
      return new Response(bytes, { headers: { "Content-Type": "video/mp4", "Content-Length": String(bytes.length) } });
    }
    if (u.hostname === "api.siliconflow.cn") {
      if (u.pathname === "/v1/video/submit") return Response.json({ requestId: "sf:task.2026:01" });
      if (u.pathname === "/v1/video/status") {
        sawSiliconStatus++;
        if (sawSiliconStatus === 1) return Response.json({ status: "InProgress", error: {} });
        return Response.json({ status: "Succeed", results: { videos: [{ url: "https://cdn.sf.example/out.mp4" }] } });
      }
    }
    if (u.hostname === "api.x.ai") {
      sawGrokOrigin = u.origin;
      if (u.pathname === "/v1/videos/generations") return Response.json({ request_id: "grok_1" });
    }
    if (u.hostname === "dashscope.aliyuncs.com") {
      const body = JSON.parse(init.body);
      sawDashScopeMediaType = body.input?.media?.[0]?.type || "";
      return Response.json({ output: { task_id: "ds_task_1" } });
    }
    if (u.hostname === "generativelanguage.googleapis.com") {
      if (u.pathname === "/v1beta/interactions" && init.method === "POST") {
        const body = JSON.parse(init.body);
        sawGeminiDelivery = body.response_format?.delivery || "";
        return Response.json({ id: "v1_gem_1", status: "pending" });
      }
      if (u.pathname === "/v1beta/interactions/v1_gem_1") {
        return Response.json({
          id: "v1_gem_1",
          status: "completed",
          steps: [{ type: "model_output", content: [{ type: "video", uri: "https://generativelanguage.googleapis.com/v1beta/files/vid123" }] }]
        });
      }
      if (u.pathname === "/v1beta/files/vid123:download") {
        assert.equal(u.searchParams.get("alt"), "media");
        sawGeminiDownloadKey = headers.get("x-goog-api-key") || "";
        return new Response(bytes, { headers: { "Content-Type": "video/mp4", "Content-Length": String(bytes.length) } });
      }
    }
    if (u.hostname === "www.runninghub.cn") {
      if (u.pathname === "/uc/openapi/accountStatus") return Response.json({ code: 0, data: { remainCoins: "10" } });
      if (u.pathname === "/openapi/v2/media/upload/binary") {
        sawRhDuplex = init.duplex || "";
        if (init.body && typeof init.body.getReader === "function") {
          const reader = init.body.getReader();
          while (!(await reader.read()).done) {}
        }
        return Response.json({ code: 0, data: { download_url: "https://cdn.sf.example/ref.mp4" } });
      }
    }
    throw new Error("Unexpected fetch: " + url);
  });

  // 1. SiliconFlow: special chars task ID (: and .), empty error {} during InProgress, results.videos[0].url
  const sfSaved = await run(api + "/config", jsonBody({ provider: "siliconflow", model: "MiniMaxAI/MiniMax-H3", times: [5], apiKey: "sf-key" }));
  const sfJob = (await run(api + "/jobs", jsonBody({ preset: sfSaved.presets[0].name, seconds: 5, prompt: "夜雨街头", idempotencyKey: "sf-1" }))).job;
  assert.match(sfJob.id, /^ml_[0-9a-f]{12}_[0-9a-f]{40}$/);
  assert.equal((await run(api + "/jobs/" + sfJob.id)).job.status, "running");
  assert.equal((await run(api + "/jobs/" + sfJob.id)).job.status, "done");
  assert.equal(await run("/__h3/media/" + sfJob.id), "0123456789");

  // 2. Grok default URL is https://api.x.ai/v1
  const grokSaved = await run(api + "/config", jsonBody({ provider: "grok", model: "grok-imagine-video", times: [5], apiKey: "xai-key" }));
  assert.equal(grokSaved.baseUrl, "https://api.x.ai/v1");
  await run(api + "/jobs", jsonBody({ preset: grokSaved.presets[0].name, seconds: 5, prompt: "风吹草地", idempotencyKey: "grok-1" }));
  assert.equal(sawGrokOrigin, "https://api.x.ai");

  // 3. DashScope case-insensitive I2V / R2V
  const dsSaved = await run(api + "/config", jsonBody({ provider: "dashscope", model: "Wan2.7-R2V", times: [5], apiKey: "ds-key" }));
  assert.equal(dsSaved.presets[0].maxImages, 1);
  await run(api + "/jobs", jsonBody({
    preset: dsSaved.presets[0].name, seconds: 5, prompt: "海边奔跑",
    images: ["data:image/png;base64,iVBORw0KGgo="], idempotencyKey: "ds-1"
  }));
  assert.equal(sawDashScopeMediaType, "reference_image");

  // 4. Gemini Omni delivery: "uri" + authenticated :download?alt=media
  const gemSaved = await run(api + "/config", jsonBody({ provider: "gemini", model: "gemini-omni-1.2-flash", times: [5], apiKey: "gem-key" }));
  const gemJob = (await run(api + "/jobs", jsonBody({ preset: gemSaved.presets[0].name, seconds: 5, prompt: "星轨流转", idempotencyKey: "gem-1" }))).job;
  assert.equal(sawGeminiDelivery, "uri");
  assert.equal((await run(api + "/jobs/" + gemJob.id)).job.status, "done");
  assert.equal(await run("/__h3/media/" + gemJob.id), "0123456789");
  assert.equal(sawGeminiDownloadKey, "gem-key");

  // 5. RunningHub streaming video upload sets duplex: "half"
  await run(api + "/config", jsonBody({ provider: "runninghub", apiKey: "rh-key" }));
  const boundary = "test-rh-boundary-123";
  const mpBody = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(
        `--${boundary}\r\nContent-Disposition: form-data; name="kind"\r\n\r\nvideo\r\n` +
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="clip.mp4"\r\nContent-Type: video/mp4\r\n\r\n` +
        `0123456789\r\n--${boundary}--\r\n`
      ));
      controller.close();
    }
  });
  const up = await run(api + "/uploads", {
    method: "POST",
    headers: { "Content-Type": `multipart/form-data; boundary=${boundary}` },
    body: mpBody,
    duplex: "half"
  });
  assert.equal(up.ref, "https://cdn.sf.example/ref.mp4");
  assert.equal(sawRhDuplex, "half");

  // 6. Luma rejects internal/localhost URLs on /uploads
  await run(api + "/config", jsonBody({ provider: "luma", model: "ray-2", times: [5], apiKey: "luma-key" }));
  await run(api + "/uploads", jsonBody({ kind: "image", imageUrl: "https://internal.local/a.png" }), 400);
});

test("v4 fixes: Studio multi-platform sourceHost, Luma linksOnly guard, raw-ID link recovery, and clean cancel", async t => {
  // Minimal in-memory D1 mock supporting Studio SQL queries in films.ts
  const films = new Map();
  let healthPing = 0;
  const db = {
    prepare(sql) {
      const exec = (...args) => ({
        async first() {
          if (sql.includes("SELECT id FROM films WHERE id=? AND owner=?")) {
            const row = films.get(args[0]);
            return row && row.owner === args[1] ? { id: row.id } : null;
          }
          if (sql.includes("SELECT * FROM films WHERE id=? AND owner=?")) {
            const row = films.get(args[0]);
            return row && row.owner === args[1] ? { ...row } : null;
          }
          if (sql.includes("SELECT * FROM films WHERE id=?")) {
            const row = films.get(args[0]);
            return row ? { ...row } : null;
          }
          if (sql.includes("SELECT ping FROM studio_health")) return { ping: healthPing };
          if (sql.includes("UPDATE films SET lease=?")) {
            const [lease, until, now1, now2] = args;
            const cand = [...films.values()].filter(r => r.active === 1 && r.wake <= now1 && r.until_ms <= now2)
              .sort((a, b) => a.wake - b.wake || a.updated - b.updated)[0];
            if (!cand) return null;
            cand.lease = lease;
            cand.until_ms = until;
            cand.rev += 1;
            return { ...cand };
          }
          return null;
        },
        async all() {
          if (sql.includes("FROM films WHERE owner=?")) {
            return { results: [...films.values()].filter(r => r.owner === args[0]).map(r => {
              const s = JSON.parse(r.spec);
              return { id: r.id, rev: r.rev, active: r.active, updated: r.updated, control: r.control, title: s.title, phase: s.phase };
            }) };
          }
          return { results: [] };
        },
        async run() {
          if (sql.includes("INSERT OR REPLACE INTO studio_health")) { healthPing = args[0]; return { meta: { changes: 1 } }; }
          if (sql.includes("INSERT OR IGNORE INTO films")) {
            const [id, owner, spec, vault, updated] = args;
            if (films.has(id)) return { meta: { changes: 0 } };
            films.set(id, { id, owner, spec, vault, rev: 0, active: 1, wake: 0, lease: "", until_ms: 0, control: "", updated });
            return { meta: { changes: 1 } };
          }
          if (sql.includes("UPDATE films SET spec=?,rev=rev+1,until_ms=?,updated=?")) {
            const [spec, until, updated, id, rev, lease] = args;
            const row = films.get(id);
            if (!row || row.rev !== rev || row.lease !== lease || row.control !== "") return { meta: { changes: 0 } };
            Object.assign(row, { spec, rev: row.rev + 1, until_ms: until, updated });
            return { meta: { changes: 1 } };
          }
          if (sql.includes("UPDATE films SET spec=?,rev=rev+1,active=?,wake=?,lease=?,until_ms=?,updated=?,control=CASE")) {
            const [spec, active, wake, lease, until, updated, clearControl, id, rev, oldLease] = args;
            const row = films.get(id);
            if (!row || row.rev !== rev || row.lease !== oldLease) return { meta: { changes: 0 } };
            Object.assign(row, { spec, rev: row.rev + 1, active, wake, lease, until_ms: until, updated, ...(clearControl ? { control: "" } : {}) });
            return { meta: { changes: 1 } };
          }
          if (sql.includes("UPDATE films SET control=?,wake=0,active=1")) {
            const [control, id, rev] = args;
            const row = films.get(id);
            if (!row || row.rev !== rev || row.control === "cancel") return { meta: { changes: 0 } };
            Object.assign(row, { control, wake: 0, active: 1 });
            return { meta: { changes: 1 } };
          }
          if (sql.includes("UPDATE films SET vault='',control='delete'")) {
            const [id, rev] = args;
            const row = films.get(id);
            if (!row || row.rev !== rev || row.active !== 0) return { meta: { changes: 0 } };
            Object.assign(row, { vault: "", control: "delete", rev: row.rev + 1 });
            return { meta: { changes: 1 } };
          }
          if (sql.includes("DELETE FROM films WHERE id=?")) {
            return { meta: { changes: films.delete(args[0]) ? 1 : 0 } };
          }
          return { meta: { changes: 0 } };
        }
      });
      return { ...exec(), bind: (...args) => exec(...args) };
    }
  };
  const bucket = makeBucket();
  const pass = "studio-pass-123";
  const runnerToken = "r".repeat(32);
  const site = {
    RP_SYNC_PASSWORD: pass,
    RP_SYNC_R2: bucket,
    STUDIO_DB: db,
    STUDIO_SECRET: "s".repeat(40),
    RUNNER_TOKEN: runnerToken
  };
  const ctx = makeContext();
  const jar = new Map();
  async function run(path, init = {}, expected = 200) {
    const headers = new Headers(init.headers);
    headers.set("X-RP-Sync-Password", pass);
    headers.set("Cookie", [...jar].map(([k, v]) => k + "=" + v).join("; "));
    const res = await worker.fetch(req(path, { ...init, headers }), site, ctx);
    assert.equal(res.status, expected, res.status !== expected ? await res.clone().text() : "");
    for (const item of res.headers.getSetCookie()) {
      const [k, v] = item.split(";")[0].split("=");
      if (v) jar.set(k, v); else jar.delete(k);
    }
    return res.json();
  }
  async function tick() {
    const res = await worker.fetch(req(api + "/studio/runner/tick", {
      method: "POST",
      headers: { "X-RP-Sync-Password": pass, "X-Runner-Token": runnerToken }
    }), site, ctx);
    assert.equal(res.status, 200, await res.clone().text());
    return res.json();
  }

  let failFirstSubmit = true;
  t.mock.method(globalThis, "fetch", async (url, init = {}) => {
    const u = new URL(url);
    if (u.hostname === "openrouter.ai" && u.pathname === "/api/v1/videos" && init.method === "POST") {
      if (failFirstSubmit) {
        failFirstSubmit = false;
        return new Response("timeout", { status: 504 });
      }
      return Response.json({ id: "or_task_999", status: "pending" });
    }
    if (u.hostname === "openrouter.ai" && u.pathname === "/api/v1/videos/or_task_999") {
      return Response.json({ id: "or_task_999", status: "running" });
    }
    throw new Error("Unexpected fetch: " + url);
  });

  // Establish __h3_studio owner cookie
  await run(api + "/studio/projects");

  // 1. Luma with 15s + continuity should be blocked at createFilm (linksOnly)
  const lumaCfg = await run(api + "/config", jsonBody({ provider: "luma", model: "ray-2", times: [15], apiKey: "luma-key" }));
  await run(api + "/studio/projects", jsonBody({
    id: crypto.randomUUID(), title: "Luma长片", story: "测试", length: 30, seconds: 15,
    preset: lumaCfg.presets[0].name, authorize: true, limit: 2,
    segments: [{ prompt: "第一段", caption: "" }, { prompt: "第二段", caption: "" }]
  }), 400);

  // 2. OpenRouter multi-platform createFilm populates real source host (not empty string)
  const orCfg = await run(api + "/config", jsonBody({ provider: "openrouter", model: "bytedance/seedance-2.5", times: [15], apiKey: "or-key" }));
  const filmId = crypto.randomUUID();
  await run(api + "/studio/projects", jsonBody({
    id: filmId, title: "多平台长片", story: "雨夜", length: 15, seconds: 15,
    preset: orCfg.presets[0].name, authorize: true, limit: 1, continuity: false,
    segments: [{ prompt: "雨夜车站", caption: "" }]
  }), 202);
  let proj = await run(api + "/studio/projects/" + filmId);
  assert.equal(proj.source, "openrouter.ai");

  // 3. Simulated 504 -> unknown -> link with raw upstream task ID succeeds (without failing empty prompt/preset check)
  await tick();
  proj = await run(api + "/studio/projects/" + filmId);
  assert.equal(proj.phase, "unknown");
  await run(api + "/studio/projects/" + filmId + "/action", jsonBody({
    action: "link", revision: proj.revision, job: "or_task_999"
  }));
  proj = await run(api + "/studio/projects/" + filmId);
  assert.equal(proj.phase, "waiting");
  assert.match(String(proj.job.id), /^mp_[0-9a-f]{12}_or_task_999$/);

  // 4. Cancel in-flight third-party Studio job transitions cleanly to cancelled and allows deletion
  await run(api + "/studio/projects/" + filmId + "/action", jsonBody({ action: "cancel", revision: proj.revision }));
  await tick();
  proj = await run(api + "/studio/projects/" + filmId);
  assert.equal(proj.phase, "cancelled");
  assert.equal(proj.job, undefined);
  await run(api + "/studio/projects/" + filmId + "/action", jsonBody({ action: "delete", revision: proj.revision }));
  await run(api + "/studio/projects/" + filmId, {}, 404);
});
