import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { JSDOM } from "jsdom";
import { Linter } from "eslint";

const PLUGIN_PATH = new URL("../dist/rp-video-studio.js", import.meta.url);
const PLUGIN_CODE = await readFile(PLUGIN_PATH, "utf8");

// Mirror RP-Hub Workshop host's synchronous validateData() on ctx.data.set():
// rejects undefined (including nested properties), NaN/Infinity, functions, Date/Blob/Map/Set, cycles.
function validateWorkshopData(value, seen = new WeakSet(), depth = 0) {
  if (depth > 32) throw new RangeError("data nesting too deep");
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("non-finite number in ctx.data");
    return;
  }
  if (value === undefined) throw new TypeError("undefined is not allowed in ctx.data");
  if (typeof value !== "object") throw new TypeError("unsupported type in ctx.data: " + typeof value);
  if (seen.has(value)) throw new TypeError("circular reference in ctx.data");
  seen.add(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      if (!(i in value)) throw new TypeError("sparse array in ctx.data");
      validateWorkshopData(value[i], seen, depth + 1);
    }
    return;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    throw new TypeError("non-plain object in ctx.data: " + (proto?.constructor?.name || "unknown"));
  }
  for (const [k, v] of Object.entries(value)) {
    if (v === undefined) throw new TypeError("undefined property in ctx.data: " + k);
    validateWorkshopData(v, seen, depth + 1);
  }
}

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

async function mountPlugin({ syncPassword = "sync-secret-pass", fetchImpl, initialData = {}, initialStorage = {}, onTimeout = null, virtualClock = false }) {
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
  window.HTMLMediaElement.prototype.load = () => {};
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
      get: (k) => Promise.resolve(modData.has(k) ? structuredClone(modData.get(k)) : null),
      // Synchronous validation before returning Promise, matching ShirahaTobisa/RP-Hub src/workshop/context.js.
      set(k, v) {
        validateWorkshopData(v);
        modData.set(k, structuredClone(v));
        return Promise.resolve();
      },
      remove: (k) => { modData.delete(k); return Promise.resolve(); },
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

  let clockOffset = 0;
  const RealDate = Date;
  class VirtualDate extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [RealDate.now() + clockOffset]));
    }
    static now() { return RealDate.now() + clockOffset; }
  }

  const trackedTimers = new Set();
  const wrappedSetTimeout = (fn, delay, ...args) => {
    const numDelay = Number(delay) || 0;
    const chosenDelay = onTimeout ? onTimeout(numDelay) : numDelay;
    const handle = setTimeout(() => {
      trackedTimers.delete(handle);
      if (virtualClock && numDelay > chosenDelay) clockOffset += (numDelay - chosenDelay);
      fn(...args);
    }, chosenDelay);
    trackedTimers.add(handle);
    return handle;
  };
  const wrappedClearTimeout = (handle) => {
    trackedTimers.delete(handle);
    clearTimeout(handle);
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
    KeyboardEvent: window.KeyboardEvent,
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
    setTimeout: wrappedSetTimeout,
    clearTimeout: wrappedClearTimeout,
    ...(virtualClock ? { Date: VirtualDate } : {}),
    requestAnimationFrame: (cb) => wrappedSetTimeout(cb, 0),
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
  const cleanup = () => {
    for (const handle of trackedTimers) clearTimeout(handle);
    trackedTimers.clear();
  };
  return { dom, window, host, ui, $, registered, navEntry: () => navEntry, modStorage, modData, listeners, ownCalls: () => ownCalls, settle, cleanup };
}

test("Workshop plugin static compliance: manifest literals, size <= 2MB, no native dialogs, no rp_hub_settings, zero undefined globals", () => {
  const bytes = Buffer.byteLength(PLUGIN_CODE, "utf8");
  assert.ok(bytes > 50_000 && bytes <= 2 * 1024 * 1024, `Unexpected plugin size: ${bytes}`);
  assert.match(PLUGIN_CODE, /RPHubSDK\.register\(\{\s*id:\s*'rp-video-studio',\s*name:\s*'RP 多平台视频工作台',\s*version:\s*'4\.0\.2',\s*requiresApi:\s*11,/);
  assert.doesNotMatch(PLUGIN_CODE, /\b(?:window\.)?(?:confirm|prompt|alert)\s*\(/);
  assert.doesNotMatch(PLUGIN_CODE, /rp_hub_settings/);
  assert.match(PLUGIN_CODE, /2026\.12\.01\.2/);

  // Programmatic ESLint no-undef check guarantees stripped Studio symbols (like film/drawingUrl/currentProject) cannot survive.
  const linter = new Linter();
  const browserGlobals = {
    globalThis: "readonly", window: "readonly", document: "readonly", location: "readonly", navigator: "readonly",
    localStorage: "readonly", crypto: "readonly", console: "readonly", performance: "readonly",
    fetch: "readonly", Headers: "readonly", Request: "readonly", Response: "readonly",
    URL: "readonly", URLSearchParams: "readonly", Blob: "readonly", File: "readonly", FormData: "readonly",
    ReadableStream: "readonly", TextEncoder: "readonly", TextDecoder: "readonly",
    AbortController: "readonly", AbortSignal: "readonly", DOMException: "readonly",
    Event: "readonly", CustomEvent: "readonly", KeyboardEvent: "readonly",
    Element: "readonly", HTMLElement: "readonly", HTMLSelectElement: "readonly",
    Node: "readonly", NodeFilter: "readonly", Range: "readonly", Option: "readonly",
    MutationObserver: "readonly", IntersectionObserver: "readonly", matchMedia: "readonly",
    createImageBitmap: "readonly", structuredClone: "readonly", atob: "readonly", btoa: "readonly",
    setTimeout: "readonly", clearTimeout: "readonly", requestAnimationFrame: "readonly", queueMicrotask: "readonly",
    RPHubSDK: "readonly", RPCore: "readonly", RPHubConfig: "readonly",
  };
  const issues = linter.verify(PLUGIN_CODE, [{
    languageOptions: { ecmaVersion: 2022, sourceType: "script", globals: browserGlobals },
    rules: { "no-undef": "error" },
  }]);
  assert.deepEqual(
    issues.map((m) => `L${m.line}: ${m.message}`),
    [],
    "dist/rp-video-studio.js must have zero undefined global references"
  );
});

test("Workshop plugin: idle zero network, RP-Hub UI integration, RunningHub + OpenRouter blob + /v1/videos + Tencent Hunyuan under strict ctx.data.set", async (t) => {
  const calls = [];
  let rhSubmits = 0;
  let orSubmits = 0;
  let v1Submits = 0;
  let tcSubmits = 0;
  let sfSubmits = 0;
  const videoBytes = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 109, 112, 52, 50]);

  const fetchImpl = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const u = new URL(url, "https://site.example");
    const method = String(init.method || "GET").toUpperCase();
    calls.push({ method, path: u.origin === "https://site.example" ? u.pathname : u.href });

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
      if (target.hostname === "generativelanguage.googleapis.com") {
        assert.equal(upHeaders.get("x-goog-api-key"), "gem-test-key");
        if (target.pathname === "/v1beta/interactions" && reqMeta.method === "POST") {
          return makeProxyResponse(200, JSON.stringify({ id: "interactions/gem_1", status: "in_progress" }), { "content-type": "application/json" });
        }
        if (target.pathname === "/v1beta/interactions/interactions%2Fgem_1" || target.pathname === "/v1beta/interactions/gem_1") {
          return makeProxyResponse(200, JSON.stringify({
            id: "interactions/gem_1",
            status: "completed",
            steps: [{ type: "model_output", content: [{ type: "video", uri: "https://generativelanguage.googleapis.com/v1beta/files/gemvid1" }] }],
          }), { "content-type": "application/json" });
        }
        if (target.pathname === "/v1beta/files/gemvid1:download") {
          return makeProxyResponse(200, videoBytes, { "content-type": "video/mp4" });
        }
      }
      if (target.hostname === "relay.videos.example") {
        assert.equal(upHeaders.get("authorization"), "Bearer relay-key");
        if (target.pathname === "/v1/videos" && reqMeta.method === "POST") {
          v1Submits++;
          return makeProxyResponse(200, JSON.stringify({ id: "vid_" + v1Submits, status: "in_progress" }), { "content-type": "application/json" });
        }
        if (target.pathname === "/v1/videos/vid_1") {
          return makeProxyResponse(200, JSON.stringify({ id: "vid_1", status: "completed" }), { "content-type": "application/json" });
        }
        if (target.pathname === "/v1/videos/vid_1/content") {
          return makeProxyResponse(200, videoBytes, { "content-type": "video/mp4" });
        }
        if (target.pathname === "/v1/videos/vid_2") {
          return makeProxyResponse(200, JSON.stringify({ id: "vid_2", status: "completed" }), { "content-type": "application/json" });
        }
        if (target.pathname === "/v1/videos/vid_2/content") {
          return makeProxyResponse(200, videoBytes, { "content-type": "video/mp4" });
        }
        if (target.pathname === "/v1/videos/vid_3") {
          return makeProxyResponse(200, JSON.stringify({ id: "vid_3", status: "completed" }), { "content-type": "application/json" });
        }
        if (target.pathname === "/v1/videos/vid_3/content") {
          return Response.json({ error: "Payload too large" }, { status: 413 });
        }
      }
      if (target.hostname === "vclm.tencentcloudapi.com") {
        const tcAction = upHeaders.get("x-tc-action");
        if (tcAction === "SubmitHunyuanToVideoJob") {
          tcSubmits++;
          return makeProxyResponse(200, JSON.stringify({ Response: { JobId: "tc_job_1" } }), { "content-type": "application/json" });
        }
        if (tcAction === "DescribeHunyuanToVideoJob") {
          return makeProxyResponse(200, JSON.stringify({ Response: { Status: "DONE", ResultVideoUrl: "https://cdn.tc.example/hunyuan.mp4" } }), { "content-type": "application/json" });
        }
      }
      if (target.hostname === "api.siliconflow.cn") {
        if (target.pathname === "/v1/video/submit") {
          sfSubmits++;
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
    throw new TypeError("Failed to fetch (simulated CORS)");
  };

  const env = await mountPlugin({ fetchImpl, onTimeout: (d) => Math.min(d, 30) });
  t.after(() => env.cleanup());

  // 1. Idle zero network requests at startup
  assert.equal(calls.length, 0, "Idle startup must make zero network requests");
  assert.equal(env.navEntry().label, "视频工作台");
  assert.equal(env.ui.querySelector("#studio-tab"), null, "Studio tab should be stripped in Workshop plugin");
  assert.equal(env.ui.querySelector("#to-studio"), null, "To-studio button should be stripped");

  const imgBtn = env.window.document.querySelector(".rp-generated-image-frame [data-rph-h3-btn='img']");
  assert.ok(imgBtn, "Button must attach to .rp-generated-image-frame");
  assert.equal(imgBtn.textContent, "", "Image button must not inject text nodes into chat DOM");

  env.navEntry().onClick();
  await env.settle();
  assert.equal(env.ui.querySelector("dialog").open, true);
  assert.equal(env.$("#workspace").hidden, false);
  assert.ok(env.ownCalls() > 0, "Requests must go through ctx.requests.own");

  const change = (sel, val) => {
    const el = env.$(sel);
    el.value = val;
    el.dispatchEvent(new env.window.Event("change", { bubbles: true }));
  };

  // Storage wording accuracy: third-party platforms clearly note cloud sync (not "仅存当前浏览器")
  change("#h3-provider", "runninghub");
  assert.match(env.$("#rh-hint").textContent, /云同步/);
  env.$("#h3-card-code").value = "rh-test-key";
  env.$("#save-conn").click();
  await env.settle();
  assert.equal(env.$("#conn-host").textContent, "已连接 RunningHub");
  assert.match(env.$("#notice").textContent, /云同步/, "RunningHub save notice must disclose cloud sync storage");
  assert.doesNotMatch(env.$("#notice").textContent, /仅存当前浏览器|已保存至当前浏览器/);

  // RunningHub single-shot submit + completion
  env.$("#prompt").value = "霓虹雨夜列车进站";
  env.$("#prompt").dispatchEvent(new env.window.Event("input"));
  env.$("#job-form").dispatchEvent(new env.window.Event("submit", { cancelable: true }));
  await env.settle(50);
  assert.equal(rhSubmits, 1, "Billable RunningHub POST must execute exactly once via proxy");
  const rhVideo = env.ui.querySelector("#jobs video");
  assert.ok(rhVideo, "RunningHub completed card must render <video>");
  assert.equal(rhVideo.dataset.src, "https://cdn.rh.example/final.mp4");

  // Blocking #1: /v1/videos protected content -> blob: URL completion MUST NOT poison ctx.data.set,
  // AND a subsequent order in the same session MUST succeed cleanly!
  env.$("#compose-tab").click();
  env.$("#edit-conn").click();
  change("#h3-provider", "videos");
  env.$("#h3-base-url").value = "https://relay.videos.example/v1";
  env.$("#video-model").value = "sora-2";
  env.$("#video-times").value = "4, 8";
  env.$("#h3-card-code").value = "relay-key";
  env.$("#save-conn").click();
  await env.settle();

  env.$("#prompt").value = "第一条 /v1/videos 视频";
  env.$("#prompt").dispatchEvent(new env.window.Event("input"));
  env.$("#job-form").dispatchEvent(new env.window.Event("submit", { cancelable: true }));
  await env.settle(60);
  assert.equal(v1Submits, 1);
  const v1VideosAfterFirst = [...env.ui.querySelectorAll("#jobs video")].filter(v => v.dataset.src?.startsWith("blob:https://site.example/"));
  assert.equal(v1VideosAfterFirst.length, 1, "/v1/videos job must finish and render blob: <video> under strict ctx.data.set (notice=" + env.$("#notice").textContent + ")");

  // Submit a SECOND order in the SAME session right after blob: completion!
  env.$("#compose-tab").click();
  env.$("#prompt").value = "第二条同会话订单";
  env.$("#prompt").dispatchEvent(new env.window.Event("input"));
  env.$("#job-form").dispatchEvent(new env.window.Event("submit", { cancelable: true }));
  await env.settle(60);
  assert.equal(v1Submits, 2);
  assert.doesNotMatch(env.$("#notice").textContent, /请求失败/, "Second order after blob: completion must NEVER fail with 请求失败");
  const v1VideosAfterSecond = [...env.ui.querySelectorAll("#jobs video")].filter(v => v.dataset.src?.startsWith("blob:https://site.example/"));
  assert.equal(v1VideosAfterSecond.length, 2, "Second /v1/videos job must also complete and render <video>");

  // 413 (>8MB proxy response on /v1/videos): transitions to done with clear message instead of looping in "生成中"
  env.$("#compose-tab").click();
  env.$("#prompt").value = "超大成片测试";
  env.$("#prompt").dispatchEvent(new env.window.Event("input"));
  env.$("#job-form").dispatchEvent(new env.window.Event("submit", { cancelable: true }));
  await env.settle(60);
  assert.equal(v1Submits, 3);
  const bigCard = [...env.ui.querySelectorAll("#jobs .job")].find(c => c.textContent.includes("超大成片测试"));
  assert.ok(bigCard, "Large video card must render");
  assert.match(bigCard.textContent, /已完成/, "413 video must finish instead of staying stuck in 生成中");
  assert.match(bigCard.textContent, /8 MB/, "413 video card must explain proxy 8 MB limit");

  // Blocking #1b: OpenRouter without public urls -> blob: completion under strict ctx.data.set
  env.$("#compose-tab").click();
  env.$("#edit-conn").click();
  change("#h3-provider", "openrouter");
  env.$("#h3-card-code").value = "or-test-key";
  env.$("#video-list").click();
  await env.settle();
  change("#video-model-menu", "google/veo-3.1");
  env.$("#save-conn").click();
  await env.settle();
  env.$("#prompt").value = "海风吹过灯塔";
  env.$("#prompt").dispatchEvent(new env.window.Event("input"));
  env.$("#job-form").dispatchEvent(new env.window.Event("submit", { cancelable: true }));
  await env.settle(60);
  assert.equal(orSubmits, 1);
  const orCard = [...env.ui.querySelectorAll("#jobs .job")].find(c => c.textContent.includes("海风吹过灯塔"));
  assert.ok(orCard?.querySelector("video")?.dataset.src?.startsWith("blob:https://site.example/"), "OpenRouter unsigned_urls must finish cleanly under strict ctx.data.set");

  // Blocking #1c: Gemini Omni protected file download -> blob: completion under strict ctx.data.set
  env.$("#compose-tab").click();
  env.$("#edit-conn").click();
  change("#h3-provider", "gemini");
  env.$("#h3-card-code").value = "gem-test-key";
  env.$("#save-conn").click();
  await env.settle();
  env.$("#prompt").value = "星云深处飞船巡航";
  env.$("#prompt").dispatchEvent(new env.window.Event("input"));
  env.$("#job-form").dispatchEvent(new env.window.Event("submit", { cancelable: true }));
  await env.settle(60);
  const gemCard = [...env.ui.querySelectorAll("#jobs .job")].find(c => c.textContent.includes("星云深处飞船巡航"));
  assert.ok(gemCard?.querySelector("video")?.dataset.src?.startsWith("blob:https://site.example/"), "Gemini Omni protected video must finish cleanly under strict ctx.data.set");

  // Blocking #2: Tencent Hunyuan (times: []) MUST submit & complete cleanly under strict ctx.data.set!
  env.$("#compose-tab").click();
  env.$("#edit-conn").click();
  change("#h3-provider", "tencent");
  env.$("#h3-card-code").value = "AKIDTEST123:SECRETKEY456";
  env.$("#save-conn").click();
  await env.settle();
  env.$("#prompt").value = "雪山日出云海";
  env.$("#prompt").dispatchEvent(new env.window.Event("input"));
  env.$("#job-form").dispatchEvent(new env.window.Event("submit", { cancelable: true }));
  await env.settle(60);
  assert.equal(tcSubmits, 1);
  assert.doesNotMatch(env.$("#notice").textContent, /请求失败/, "Tencent Hunyuan submit must NOT fail with 请求失败");
  const tcVideo = [...env.ui.querySelectorAll("#jobs video")].find(v => v.dataset.src === "https://cdn.tc.example/hunyuan.mp4");
  assert.ok(tcVideo, "Tencent Hunyuan must finish and render ResultVideoUrl");

  // SiliconFlow after Tencent still works cleanly
  env.$("#compose-tab").click();
  env.$("#edit-conn").click();
  change("#h3-provider", "siliconflow");
  env.$("#h3-card-code").value = "sf-key";
  env.$("#save-conn").click();
  await env.settle();
  env.$("#prompt").value = "晨雾松林";
  env.$("#prompt").dispatchEvent(new env.window.Event("input"));
  env.$("#job-form").dispatchEvent(new env.window.Event("submit", { cancelable: true }));
  await env.settle(60);
  assert.equal(sfSubmits, 1);
  assert.ok([...env.ui.querySelectorAll("#jobs video")].some(v => v.dataset.src === "https://cdn.sf.example/clip.mp4"));
});

test("Blocking #3: third-party ambiguous pending submission switched to legacy H3 (no accountScope) is NEVER sent to H3 and NEVER deleted", async (t) => {
  let hostH3PostJobs = 0;
  const fetchImpl = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const u = new URL(url, "https://site.example");
    // Simulate legacy RP-Hub Workshop host /__h3 without accountScope!
    if (u.pathname === "/__h3/api/status") {
      return Response.json({
        authRequired: false,
        authenticated: true,
        cardConfigured: true,
        cardSource: "local",
        baseUrl: "https://h3.legacy.example",
        defaultBaseUrl: "",
        serverCardConfigured: false,
        r2Enabled: true,
        // Intentionally NO accountScope (legacy test build behavior)!
      });
    }
    if (u.pathname === "/__h3/api/presets") {
      return Response.json({ presets: [{ name: "standard_landscape", label: "H3 标准横屏", available: true, inputKind: "text", durations: [15] }], source: "live" });
    }
    if (u.pathname === "/__h3/api/config" && init.method === "POST") {
      return Response.json({
        ok: true, cardConfigured: true, cardSource: "local", baseUrl: "https://h3.legacy.example",
        defaultBaseUrl: "", serverCardConfigured: false,
        presets: [{ name: "standard_landscape", label: "H3 标准横屏", available: true, inputKind: "text", durations: [15] }],
      });
    }
    if (u.pathname === "/__h3/api/library") {
      return Response.json({ items: [], hasMore: false, nextCursor: null, totalCount: 0, totalVideoBytes: 0, characters: [] });
    }
    if (u.pathname === "/__h3/api/jobs" && init.method === "POST") {
      hostH3PostJobs++;
      return Response.json({ error: { code: "invalid_job", message: "H3 rejected foreign preset" } }, { status: 400 });
    }
    if (u.pathname === "/image/api/auth-status") return Response.json({ authenticated: true });
    if (u.pathname === "/api/rp-userscript-proxy") {
      // Simulate upstream timeout / uncertain failure on SiliconFlow POST
      throw new TypeError("Network timeout");
    }
    throw new TypeError("CORS blocked");
  };

  const env = await mountPlugin({ fetchImpl, onTimeout: (d) => Math.min(d, 30) });
  t.after(() => env.cleanup());
  env.navEntry().onClick();
  await env.settle();

  const change = (sel, val) => {
    const el = env.$(sel);
    el.value = val;
    el.dispatchEvent(new env.window.Event("change", { bubbles: true }));
  };

  // 1. Configure SiliconFlow and submit -> ambiguous timeout -> pending idempotency record created
  env.$("#edit-conn").click();
  change("#h3-provider", "siliconflow");
  env.$("#h3-card-code").value = "sf-key";
  env.$("#save-conn").click();
  await env.settle();

  env.$("#prompt").value = "付费防重测试";
  env.$("#prompt").dispatchEvent(new env.window.Event("input"));
  env.$("#job-form").dispatchEvent(new env.window.Event("submit", { cancelable: true }));
  await env.settle();

  const pendingRawBefore = env.modStorage.get("rph-h3-pending-submissions-v1");
  assert.ok(pendingRawBefore, "Ambiguous third-party submit must persist pending submission");
  assert.equal(JSON.parse(pendingRawBefore).length, 1);

  // 2. Switch back to native H3 (legacy host returning NO accountScope!)
  env.$("#edit-conn").click();
  change("#h3-provider", "h3");
  env.$("#save-conn").click();
  await env.settle();

  // 3. Open library tab: pending card MUST be flagged as mismatch ("其他配置"), retry button disabled,
  //    and even programmatic click MUST NOT send POST /jobs to native H3 or delete the pending record!
  env.$("#library-tab").click();
  await env.settle();
  const pendingCard = env.ui.querySelector("#pending-submissions .pending-submission");
  assert.ok(pendingCard, "Pending card must still be displayed");
  assert.match(pendingCard.textContent, /其他配置/, "Third-party pending card must be marked mismatch when switched to legacy H3");
  const retryBtn = pendingCard.querySelector('[data-pending-action="retry"]');
  assert.equal(retryBtn.disabled, true, "Retry button must be disabled on provider mismatch");

  // Force-enable & click to verify handler + router defense-in-depth!
  retryBtn.disabled = false;
  retryBtn.click();
  await env.settle();

  assert.equal(hostH3PostJobs, 0, "Third-party pending submission must NEVER be sent to native H3");
  const pendingRawAfter = env.modStorage.get("rph-h3-pending-submissions-v1");
  assert.ok(pendingRawAfter && JSON.parse(pendingRawAfter).length === 1, "Idempotency record must be PRESERVED, never deleted by H3");
});

test("Minor #1 & #4: locked site without sync password shows unlock form with zero errors; ArrowLeft/ArrowRight toggle 2 tabs without blank page", async (t) => {
  let unlocked = false;
  const fetchImpl = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const u = new URL(url, "https://site.example");
    if (u.pathname === "/__h3/api/status") {
      return Response.json({
        authRequired: true,
        authenticated: unlocked,
        cardConfigured: unlocked,
        cardSource: unlocked ? "local" : "none",
        baseUrl: unlocked ? "https://h3.example" : "",
        defaultBaseUrl: "",
        serverCardConfigured: false,
        r2Enabled: false,
        accountScope: unlocked ? "b".repeat(24) : "",
      });
    }
    if (u.pathname === "/__h3/api/auth" && init.method === "POST") {
      unlocked = true;
      return Response.json({ ok: true });
    }
    if (u.pathname === "/__h3/api/presets") {
      return Response.json({ presets: [{ name: "standard_landscape", label: "H3 横屏", available: true, inputKind: "text", durations: [15] }] });
    }
    if (u.pathname === "/image/api/auth-status") return Response.json({ authenticated: unlocked });
    return new Response("Not Found", { status: 404 });
  };

  const env = await mountPlugin({ syncPassword: "", fetchImpl });
  t.after(() => env.cleanup());

  // Minor #1: open drawer while locked and without saved sync password
  env.navEntry().onClick();
  await env.settle();
  assert.equal(env.$("#unlock").hidden, false, "Unlock form must be visible");
  assert.equal(env.$("#notice").hidden, true, "Opening locked drawer must NOT show a ReferenceError banner (got: " + env.$("#notice").textContent + ")");

  // Unlock and test Minor #4: Left/Right arrow keys across 2 tabs ("compose", "library")
  env.$("#passphrase").value = "site-pass";
  env.$("#unlock").dispatchEvent(new env.window.Event("submit", { cancelable: true }));
  await env.settle();
  assert.equal(env.$("#workspace").hidden, false);

  const tabsBar = env.$(".tabs");
  const fireKey = (key) => tabsBar.dispatchEvent(new env.window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

  // compose -> ArrowRight -> library
  fireKey("ArrowRight");
  assert.equal(env.$("#library").hidden, false, "ArrowRight from compose must open library");
  assert.equal(env.$("#compose").hidden, true);

  // library -> ArrowRight -> compose (NOT blank!)
  fireKey("ArrowRight");
  assert.equal(env.$("#compose").hidden, false, "ArrowRight from library must wrap back to compose, never blank");
  assert.equal(env.$("#library").hidden, true);

  // compose -> ArrowLeft -> library (NOT blank!)
  fireKey("ArrowLeft");
  assert.equal(env.$("#library").hidden, false, "ArrowLeft from compose must wrap to library, never blank");
  assert.equal(env.$("#compose").hidden, true);
});

test("Minor #5: poll failure applies exponential backoff, stops after max failures, surfaces retry button, and resumes on manual retry", async (t) => {
  let submitHits = 0;
  let pollHits = 0;
  let shouldSucceed = false;
  const scheduledDelays = [];

  const fetchImpl = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const u = new URL(url, "https://site.example");
    if (u.pathname.startsWith("/__h3/")) return new Response("Not Found", { status: 404 });
    if (u.pathname === "/image/api/auth-status") return Response.json({ authenticated: true });
    if (u.pathname === "/api/rp-userscript-proxy") {
      const headers = new Headers(init.headers);
      const reqMeta = JSON.parse(decodeURIComponent(headers.get("x-rph-proxy-request")));
      const target = new URL(reqMeta.url);
      if (target.hostname === "api.siliconflow.cn") {
        if (target.pathname === "/v1/video/submit") {
          submitHits++;
          return makeProxyResponse(200, JSON.stringify({ requestId: "sf_poll_test" }), { "content-type": "application/json" });
        }
        if (target.pathname === "/v1/video/status") {
          pollHits++;
          if (!shouldSucceed) {
            return makeProxyResponse(502, JSON.stringify({ message: "upstream down" }), { "content-type": "application/json" });
          }
          return makeProxyResponse(200, JSON.stringify({
            status: "Succeed",
            results: { videos: [{ url: "https://cdn.sf.example/recovered.mp4" }] },
          }), { "content-type": "application/json" });
        }
      }
    }
    throw new TypeError("CORS blocked");
  };

  const env = await mountPlugin({
    fetchImpl,
    virtualClock: true,
    onTimeout: (delay) => {
      if (delay >= 2500) scheduledDelays.push(delay);
      return Math.min(delay, 15);
    },
  });
  t.after(() => env.cleanup());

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

  env.$("#prompt").value = "轮询退避测试";
  env.$("#prompt").dispatchEvent(new env.window.Event("input"));
  env.$("#job-form").dispatchEvent(new env.window.Event("submit", { cancelable: true }));

  // Let all retries fire until polling stops
  await new Promise((r) => setTimeout(r, 450));
  assert.equal(submitHits, 1, "Submit must succeed first (notice=" + env.$("#notice").textContent + ")");
  const hitsAtStop = pollHits;
  assert.ok(hitsAtStop >= 4 && hitsAtStop <= 6, `Polling must stop after bounded failures, got ${hitsAtStop} hits (delays=${JSON.stringify(scheduledDelays)})`);
  assert.ok(scheduledDelays.some((d) => d >= 7500), `Expected exponential backoff delay >= 8s, got ${JSON.stringify(scheduledDelays)}`);

  // Wait another window and confirm zero further polls!
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(pollHits, hitsAtStop, "Polling must stay stopped and NOT keep firing every 4s");

  // Card must show stopped error + manual retry button
  const retryPollBtn = env.ui.querySelector('#jobs [data-action="retry-poll"]');
  assert.ok(retryPollBtn, "Stopped card must render manual retry-poll button");

  // Manual retry resumes and succeeds!
  shouldSucceed = true;
  retryPollBtn.click();
  await env.settle(40);
  const video = env.ui.querySelector("#jobs video");
  assert.ok(video && video.dataset.src === "https://cdn.sf.example/recovered.mp4", "Manual retry must resume polling and render completed video");
});

test("Workshop plugin: preserves native H3 host /__h3 passthrough and R2 library when available", async (t) => {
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
  t.after(() => env.cleanup());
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

test("Workshop plugin: without sync password, billable POST tries direct once and surfaces clear CORS error without double-sending", async (t) => {
  let postAttempts = 0;
  const fetchImpl = async (input, init = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const u = new URL(url, "https://site.example");
    if (u.origin === "https://site.example") return new Response("Not Found", { status: 404 });
    if (init.method === "POST") postAttempts++;
    throw new TypeError("CORS blocked");
  };
  const env = await mountPlugin({ syncPassword: "", fetchImpl });
  t.after(() => env.cleanup());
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
