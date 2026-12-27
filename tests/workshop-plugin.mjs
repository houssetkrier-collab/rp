import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { JSDOM } from "jsdom";

const PLUGIN_PATH = new URL("../dist/rp-video-studio.js", import.meta.url);
const PLUGIN_CODE = await readFile(PLUGIN_PATH, "utf8");

function makeProxyResponse(status, body, headers = {}) {
  const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
  const meta = {
    status,
    statusText: status === 200 ? "OK" : "Error",
    headers: Object.entries(headers),
    url: "https://proxied.example",
  };
  return new Response(bytes, {
    status: 200,
    headers: {
      "content-type": "application/octet-stream",
      "x-rph-proxy-response": encodeURIComponent(JSON.stringify(meta)),
    },
  });
}

async function mountPlugin({ syncPassword = "sync-secret-pass", fetchImpl, initialData = {}, initialStorage = {} }) {
  const dom = new JSDOM(
    `<!doctype html><html data-app-theme="light"><body>
      <div class="chat-messages">
        <div class="message-row">
          <div class="message-body"><p>雨夜相逢。</p></div>
          <div class="message-actions"></div>
          <div class="rp-generated-image-frame"><img src="https://cdn.example/art.png"></div>
        </div>
      </div>
    </body></html>`,
    { url: "https://site.example/" }
  );
  const { window } = dom;
  Object.defineProperty(window.document, "hidden", { value: false, configurable: true });
  Object.defineProperty(window.document, "visibilityState", { value: "visible", configurable: true });
  // Simulate loaded image on .rp-generated-image-frame
  const img = window.document.querySelector(".rp-generated-image-frame img");
  Object.defineProperty(img, "complete", { value: true });
  Object.defineProperty(img, "naturalWidth", { value: 512 });

  if (!window.HTMLDialogElement.prototype.showModal) {
    window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    window.HTMLDialogElement.prototype.close = function (val = "") {
      this.returnValue = val;
      this.open = false;
      this.dispatchEvent(new window.Event("close"));
    };
  }
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  window.HTMLMediaElement.prototype.pause = () => {};
  window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.URL.createObjectURL = (blob) => "blob:https://site.example/" + (blob?.size ?? 0) + "-" + Math.random().toString(16).slice(2);
  window.URL.revokeObjectURL = () => {};

  if (syncPassword) window.localStorage.setItem("rp_hub_sync_password_v1", syncPassword);

  const modStorage = new Map(Object.entries(initialStorage));
  const modData = new Map(Object.entries(initialData));
  const listeners = new Map();
  let navEntry = null;
  let registered = null;
  let ownCalls = 0;

  const ctx = {
    version: { api: 12, loader: "test-loader" },
    upstream: { updateInfo: null },
    log() {},
    storage: {
      get: (k) => (modStorage.has(k) ? modStorage.get(k) : null),
      set: (k, v) => { modStorage.set(k, String(v)); },
      remove: (k) => { modStorage.delete(k); },
    },
    data: {
      get: async (k) => (modData.has(k) ? structuredClone(modData.get(k)) : null),
      set: async (k, v) => { modData.set(k, structuredClone(v)); },
      remove: async (k) => { modData.delete(k); },
    },
    persistence: { track: (_k, fn) => Promise.resolve().then(fn) },
    appDb: { get: async () => null, keys: async () => [] },
    ui: {
      toast() {},
      addNavEntry(entry) {
        navEntry = { ...entry, label: entry.label };
        return { setLabel(text) { navEntry.label = text; } };
      },
      addSidebarEntry() {},
      openPanel() {},
    },
    events: {
      on(name, cb) {
        if (!listeners.has(name)) listeners.set(name, []);
        listeners.get(name).push(cb);
      },
    },
    app: {
      get(name) {
        if (name === "currentCharacter") return { uuid: "char-1", name: "林雾", description: "黑发长风衣" };
        if (name === "user") return { name: "我", description: "", person: "second" };
        if (name === "chatHistory") return [{ role: "assistant", content: "雨夜相逢。" }];
        if (name === "presets") return [];
        if (name === "worldInfo") return [];
        if (name === "settings") return { apiUrl: "https://chat.example/v1", apiKey: "chat-key", model: "gpt-4o" };
        return null;
      },
      set() {},
      watch() { return () => {}; },
    },
    requests: {
      own(fn) { ownCalls++; return fn(); },
    },
  };

  const sandbox = {
    window,
    document: window.document,
    location: window.location,
    navigator: window.navigator,
    localStorage: window.localStorage,
    Element: window.Element,
    HTMLElement: window.HTMLElement,
    HTMLSelectElement: window.HTMLSelectElement,
    Node: window.Node,
    NodeFilter: window.NodeFilter,
    Event: window.Event,
    CustomEvent: window.CustomEvent,
    MutationObserver: window.MutationObserver,
    IntersectionObserver: window.IntersectionObserver,
    Option: window.Option,
    matchMedia: window.matchMedia,
    URL: window.URL,
    URLSearchParams,
    Headers,
    Request,
    Response,
    Blob,
    File: globalThis.File,
    FormData,
    ReadableStream,
    TextEncoder,
    TextDecoder,
    AbortController,
    AbortSignal,
    crypto: globalThis.crypto,
    atob: globalThis.atob,
    btoa: globalThis.btoa,
    setTimeout,
    clearTimeout,
    requestAnimationFrame: (cb) => setTimeout(cb, 0),
    queueMicrotask,
    console,
    fetch: fetchImpl,
    RPHubSDK: {
      register(manifest) {
        registered = manifest;
        return true;
      },
    },
  };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;

  const t0 = Date.now();
  vm.runInNewContext(PLUGIN_CODE, sandbox, { filename: "rp-video-studio.js" });
  const regElapsed = Date.now() - t0;
  assert.ok(registered, "RPHubSDK.register must be invoked synchronously");
  assert.ok(regElapsed < 3000, "register must finish synchronously within 3s");

  await registered.init(ctx);
  const host = window.document.getElementById("rp-video-studio-root");
  const ui = host?.shadowRoot;
  const $ = (sel) => ui.querySelector(sel);
  const settle = async (ms = 40) => {
    for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, ms));
  };
  return { dom, window, host, ui, $, registered, navEntry: () => navEntry, modStorage, modData, listeners, ownCalls: () => ownCalls, settle };
}

test("Workshop plugin static compliance: manifest literals, size <= 2MB, no native dialogs, no rp_hub_settings", () => {
  const bytes = Buffer.byteLength(PLUGIN_CODE, "utf8");
  assert.ok(bytes > 50_000 && bytes <= 2 * 1024 * 1024, `Unexpected plugin size: ${bytes}`);
  assert.match(PLUGIN_CODE, /RPHubSDK\.register\(\{\s*id:\s*'rp-video-studio',\s*name:\s*'RP 多平台视频工作台',\s*version:\s*'4\.0\.1',\s*requiresApi:\s*11,/);
  assert.doesNotMatch(PLUGIN_CODE, /\b(?:window\.)?(?:confirm|prompt|alert)\s*\(/);
  assert.doesNotMatch(PLUGIN_CODE, /rp_hub_settings/);
});

test("Workshop plugin: idle zero network, RP-Hub UI integration, RunningHub proxy single-shot, SiliconFlow/Grok/OpenRouter", async () => {
  const calls = [];
  let rhSubmits = 0;
  let orSubmits = 0;
  const videoBytes = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 109, 112, 52, 50]);

  const fetchImpl = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const u = new URL(url, "https://site.example");
    const method = String(init.method || "GET").toUpperCase();
    calls.push({ method, path: u.origin === "https://site.example" ? u.pathname : u.href });

    // Simulate Workshop shell without /__h3 backend (404) to verify graceful multi-platform operation!
    if (u.origin === "https://site.example" && u.pathname.startsWith("/__h3/")) {
      return new Response("Not Found", { status: 404 });
    }
    if (u.origin === "https://site.example" && u.pathname === "/image/api/auth-status") {
      return Response.json({ authenticated: true });
    }
    if (u.origin === "https://site.example" && u.pathname === "/api/rp-userscript-proxy") {
      const headers = new Headers(init.headers);
      assert.equal(headers.get("x-rp-sync-password"), "sync-secret-pass");
      const reqMeta = JSON.parse(decodeURIComponent(headers.get("x-rph-proxy-request")));
      const target = new URL(reqMeta.url);
      const upHeaders = new Headers(reqMeta.headers);

      if (target.hostname === "www.runninghub.cn") {
        assert.equal(upHeaders.get("authorization"), "Bearer rh-test-key");
        if (target.pathname === "/uc/openapi/accountStatus") {
          return makeProxyResponse(200, JSON.stringify({ code: 0, data: { remainCoins: "50" } }), { "content-type": "application/json" });
        }
        if (target.pathname === "/openapi/v2/minimax/hailuo-h3/text-to-video") {
          rhSubmits++;
          return makeProxyResponse(200, JSON.stringify({ taskId: "99887766", status: "RUNNING" }), { "content-type": "application/json" });
        }
        if (target.pathname === "/openapi/v2/query") {
          return makeProxyResponse(200, JSON.stringify({
            taskId: "99887766",
            status: "SUCCESS",
            results: [{ url: "https://cdn.rh.example/final.mp4", outputType: "mp4" }],
          }), { "content-type": "application/json" });
        }
      }
      if (target.hostname === "openrouter.ai") {
        assert.equal(upHeaders.get("authorization"), "Bearer or-test-key");
        if (target.pathname === "/api/v1/videos/models") {
          return makeProxyResponse(200, JSON.stringify({
            data: [{ id: "google/veo-3.1", supported_durations: [4, 6, 8], supported_aspect_ratios: ["16:9", "9:16"], supported_frame_images: ["first_frame"] }],
          }), { "content-type": "application/json" });
        }
        if (target.pathname === "/api/v1/videos" && reqMeta.method === "POST") {
          orSubmits++;
          return makeProxyResponse(200, JSON.stringify({ id: "or:job.42", status: "pending" }), { "content-type": "application/json" });
        }
        if (target.pathname === "/api/v1/videos/or%3Ajob.42") {
          return makeProxyResponse(200, JSON.stringify({
            id: "or:job.42",
            status: "completed",
            unsigned_urls: ["https://openrouter.ai/api/v1/videos/or%3Ajob.42/content?index=0"],
          }), { "content-type": "application/json" });
        }
        if (target.pathname === "/api/v1/videos/or%3Ajob.42/content") {
          return makeProxyResponse(200, videoBytes, { "content-type": "video/mp4" });
        }
      }
      if (target.hostname === "api.siliconflow.cn") {
        if (target.pathname === "/v1/video/submit") {
          return makeProxyResponse(200, JSON.stringify({ requestId: "sf:100.1" }), { "content-type": "application/json" });
        }
        if (target.pathname === "/v1/video/status") {
          return makeProxyResponse(200, JSON.stringify({
            status: "Succeed",
            results: { videos: [{ url: "https://cdn.sf.example/clip.mp4" }] },
          }), { "content-type": "application/json" });
        }
      }
      throw new Error("Unexpected proxied request: " + reqMeta.url);
    }
    // Simulate CORS blocking all direct third-party calls to verify seamless proxy fallback!
    throw new TypeError("Failed to fetch (simulated CORS)");
  };

  const env = await mountPlugin({ fetchImpl });

  // 1. Idle zero network requests at startup
  assert.equal(calls.length, 0, "Idle startup must make zero network requests");
  assert.equal(env.navEntry().label, "视频工作台");
  assert.equal(env.ui.querySelector("#studio-tab"), null, "Studio tab should be stripped in Workshop plugin");
  assert.equal(env.ui.querySelector("#to-studio"), null, "To-studio button should be stripped");

  // 2. Workshop image frame button injected without polluting textContent
  const imgBtn = env.window.document.querySelector(".rp-generated-image-frame [data-rph-h3-btn='img']");
  assert.ok(imgBtn, "Button must attach to .rp-generated-image-frame");
  assert.equal(imgBtn.textContent, "", "Image button must not inject text nodes into chat DOM");

  // 3. Open drawer via nav entry (should work even when host /__h3 returns 404!)
  env.navEntry().onClick();
  await env.settle();
  assert.equal(env.ui.querySelector("dialog").open, true);
  assert.equal(env.$("#workspace").hidden, false);
  assert.ok(env.ownCalls() > 0, "Requests must go through ctx.requests.own");

  // 4. Grok default URL in drawer must be https://api.x.ai/v1
  const change = (sel, val) => {
    const el = env.$(sel);
    el.value = val;
    el.dispatchEvent(new env.window.Event("change", { bubbles: true }));
  };
  change("#h3-provider", "grok");
  assert.equal(env.$("#h3-base-url").value, "https://api.x.ai/v1");

  // 5. Switch to RunningHub, verify key via proxy, submit job (single-shot!), poll to done & direct video URL
  change("#h3-provider", "runninghub");
  env.$("#h3-card-code").value = "rh-test-key";
  env.$("#save-conn").click();
  await env.settle();
  assert.equal(env.$("#conn-host").textContent, "已连接 RunningHub");
  assert.ok(env.modStorage.get("rp-video-studio-config-v1"), "Config saved in isolated ctx.storage");
  assert.equal(env.window.localStorage.getItem("rp-video-studio-config-v1"), null, "Never writes raw localStorage");

  env.$("#prompt").value = "霓虹雨夜列车进站";
  env.$("#prompt").dispatchEvent(new env.window.Event("input"));
  env.$("#job-form").dispatchEvent(new env.window.Event("submit", { cancelable: true }));
  await env.settle(60);
  assert.equal(rhSubmits, 1, "Billable RunningHub POST must execute exactly once via proxy");

  // Verify RunningHub polling completed with direct HTTPS video URL (no 8MB proxy bottleneck)
  await env.settle(500);
  const rhVideo = env.ui.querySelector("#jobs video");
  assert.ok(rhVideo, "RunningHub completed card must render <video>; got jobs=" + env.$("#jobs").innerHTML + " notice=" + env.$("#notice").textContent + " calls=" + JSON.stringify(calls));
  assert.equal(rhVideo.dataset.src, "https://cdn.rh.example/final.mp4");
  const rhCard = rhVideo.closest(".job");
  assert.equal(rhCard.querySelector("a.btn")?.getAttribute("href"), "https://cdn.rh.example/final.mp4");
  assert.equal(rhCard.textContent.includes("存到 R2"), false, "Third-party card must not show R2 persist button");
  assert.ok(env.modData.get("rp-video-studio-receipts-v1"), "Idempotency receipt persisted in ctx.data");

  // 6. Switch to OpenRouter, fetch models via proxy, submit job with special ID, download protected content as blob: URL
  env.$("#compose-tab").click();
  env.$("#edit-conn").click();
  change("#h3-provider", "openrouter");
  env.$("#h3-card-code").value = "or-test-key";
  env.$("#video-list").click();
  await env.settle();
  assert.ok([...env.$("#video-model-menu").options].some(o => o.value === "google/veo-3.1"));
  change("#video-model-menu", "google/veo-3.1");
  env.$("#save-conn").click();
  await env.settle();
  assert.match(env.$("#conn-host").textContent, /OpenRouter.*google\/veo-3\.1/);

  env.$("#prompt").value = "海风吹过灯塔";
  env.$("#prompt").dispatchEvent(new env.window.Event("input"));
  env.$("#job-form").dispatchEvent(new env.window.Event("submit", { cancelable: true }));
  await env.settle(500);
  assert.equal(orSubmits, 1, "Billable OpenRouter POST must execute exactly once");
  const orVideo = [...env.ui.querySelectorAll("#jobs video")].find(v => v.dataset.src?.startsWith("blob:https://site.example/"));
  assert.ok(orVideo, "Protected OpenRouter unsigned_urls video must hydrate to blob: URL");

  // 7. SiliconFlow special task ID + results.videos[0].url direct video playback
  env.$("#compose-tab").click();
  env.$("#edit-conn").click();
  change("#h3-provider", "siliconflow");
  env.$("#h3-card-code").value = "sf-key";
  env.$("#save-conn").click();
  await env.settle();
  env.$("#prompt").value = "晨雾松林";
  env.$("#prompt").dispatchEvent(new env.window.Event("input"));
  env.$("#job-form").dispatchEvent(new env.window.Event("submit", { cancelable: true }));
  await env.settle(500);
  const sfVideo = [...env.ui.querySelectorAll("#jobs video")].find(v => v.dataset.src === "https://cdn.sf.example/clip.mp4");
  assert.ok(sfVideo, "SiliconFlow results.videos[0].url must resolve directly for playback");

  // Verify no native confirm dialog on clearConnection: opens in-drawer <dialog class="ask">
  env.$("#compose-tab").click();
  env.$("#clear-conn").click();
  await env.settle(20);
  const askDialog = env.ui.querySelector("dialog.ask");
  assert.equal(askDialog.open, true, "Clear confirmation must use in-drawer ask() modal");
  askDialog.close(""); // cancel
  await env.settle(20);
  assert.ok(env.modStorage.get("rp-video-studio-config-v1"), "Canceling ask() keeps saved config");
});

test("Workshop plugin: preserves native H3 host /__h3 passthrough and R2 library when available", async () => {
  let nativeConfigHit = 0;
  let nativeLibHit = 0;
  const fetchImpl = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const u = new URL(url, "https://site.example");
    if (u.pathname === "/__h3/api/status") {
      return Response.json({
        authRequired: false, authenticated: true, cardConfigured: true, cardSource: "local",
        baseUrl: "https://h3.host.example", defaultBaseUrl: "", serverCardConfigured: false,
        r2Enabled: true, accountScope: "a".repeat(24),
      });
    }
    if (u.pathname === "/__h3/api/presets") {
      return Response.json({ presets: [{ name: "standard_landscape", label: "H3 标准横屏", available: true, inputKind: "text", durations: [15] }], source: "live" });
    }
    if (u.pathname === "/__h3/api/config" && init.method === "POST") {
      nativeConfigHit++;
      return Response.json({
        ok: true, cardConfigured: true, cardSource: "local", baseUrl: "https://h3.host.example",
        defaultBaseUrl: "", serverCardConfigured: false, accountScope: "a".repeat(24),
        presets: [{ name: "standard_landscape", label: "H3 标准横屏", available: true, inputKind: "text", durations: [15] }],
      });
    }
    if (u.pathname === "/__h3/api/library") {
      nativeLibHit++;
      return Response.json({
        items: [{ h3JobId: "job_native_1", prompt: "原生R2视频", preset: "standard_landscape", hasPoster: false, characterName: "林雾", createdAt: "2026-12-27T00:00:00Z", archivedAt: 1798300000000 }],
        hasMore: false, nextCursor: null, totalCount: 1, totalVideoBytes: 1048576, characters: ["林雾"],
      });
    }
    if (u.pathname === "/image/api/auth-status") return Response.json({ authenticated: true });
    throw new Error("Unexpected fetch: " + url);
  };
  const env = await mountPlugin({ fetchImpl });
  env.navEntry().onClick();
  await env.settle();
  assert.equal(env.$("#conn-host").textContent, "已连接 h3.host.example");
  env.$("#library-tab").click();
  await env.settle();
  assert.ok(nativeLibHit >= 1, "Native R2 library must be queried when host provides /__h3");
  const nativeVideo = env.ui.querySelector("#jobs video");
  assert.equal(nativeVideo?.dataset.src, "/__h3/media/job_native_1?kind=video");
  env.$("#compose-tab").click();
  env.$("#edit-conn").click();
  env.$("#save-conn").click();
  await env.settle();
  assert.equal(nativeConfigHit, 1, "H3 config save must delegate to native /__h3/api/config");
});

test("Workshop plugin: without sync password, billable POST tries direct once and surfaces clear CORS error without double-sending", async () => {
  let postAttempts = 0;
  const fetchImpl = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const u = new URL(url, "https://site.example");
    if (u.origin === "https://site.example") return new Response("Not Found", { status: 404 });
    if (init.method === "POST") postAttempts++;
    throw new TypeError("CORS blocked");
  };
  const env = await mountPlugin({ syncPassword: "", fetchImpl });
  env.navEntry().onClick();
  await env.settle();
  const change = (sel, val) => {
    const el = env.$(sel);
    el.value = val;
    el.dispatchEvent(new env.window.Event("change", { bubbles: true }));
  };
  change("#h3-provider", "siliconflow");
  env.$("#h3-card-code").value = "sf-key";
  env.$("#save-conn").click();
  await env.settle();

  env.$("#prompt").value = "测试防重发";
  env.$("#prompt").dispatchEvent(new env.window.Event("input"));
  env.$("#job-form").dispatchEvent(new env.window.Event("submit", { cancelable: true }));
  await env.settle(60);

  assert.equal(postAttempts, 1, "Must NEVER double-send billable POST");
  assert.match(env.$("#notice").textContent, /登录云同步/);
});
