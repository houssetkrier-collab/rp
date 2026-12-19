import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, readFile } from "node:fs/promises";
import { assets } from "../scripts/assets.mjs";

const require = createRequire(import.meta.url);
const { Miniflare, convertV4MiniflareOptions, Response: Reply } = require("miniflare");
const { chromium } = require(process.env.PLAYWRIGHT_CORE || "playwright-core");
const vue = await readFile(require.resolve("vue/dist/vue.global.prod.js"));
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const pageHtml = `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">
<style>.generated-image-reroll{position:absolute;right:.65rem;bottom:.65rem;z-index:4}</style><script src="/vue.js"></script></head><body>
<div class="app-navigation-content"><section class="app-navigation-section"><h2>常用</h2>
<div class="app-navigation-grid"></div></section></div><div id="app"></div>
<script>
localStorage.setItem(RPCore.KEYS.password,"private-test");
window.RPHubStorage = { setStoredValue: async () => {} };
document.addEventListener("DOMContentLoaded", () => {
  Vue.createApp({setup(){
    const chatContainer=Vue.ref(null),chatHistory=Vue.ref([{id:"m",content:"image###rain, night###"}]);
    Vue.watch(chatContainer, () => {});
    Vue.onMounted(async()=>{});
    return {chatContainer,chatHistory, state:Vue.ref(false), currentStoryBranch:Vue.ref({id:"main"}),
      currentCharacter:Vue.ref({uuid:"a",name:"Alice"}),settings:Vue.ref({}), worldInfo:Vue.ref([])};
  },template:'<div><button id="add" @click="state=true">显示聊天</button><div v-if="state" ref="chatContainer"><div data-chat-index="0"><div class="generated-image-card" style="position:relative;height:200px" data-image-request="/api/rp-image?tag=rain%2C%20night"><img><span class="generated-image-progress-label"></span><button class="generated-image-reroll">重绘</button></div></div></div></div>'}).mount("#app");
});
</script></body></html>`;
const calls = [];
let failNextGen = false;
const mf = new Miniflare(convertV4MiniflareOptions({
  host: "127.0.0.1", port: 0, cf: false, modules: true, scriptPath: "page/_worker.js",
  compatibilityDate: "2026-11-28", serviceBindings: { ASSETS: assets },
  r2Buckets: ["RP_SYNC_R2"], r2Persist: false, bindings: { RP_SYNC_PASSWORD: "private-test" },
  outboundService: async request => {
    const { hostname, pathname } = new URL(request.url);
    if (hostname === "sta1n156.github.io") {
      if (pathname.endsWith("/vue.js")) return new Reply(vue, { headers: { "Content-Type": "application/javascript" } });
      return new Reply(pageHtml, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }
    assert.equal(hostname, "provider.invalid");
    assert.equal(request.headers.get("authorization"), "Bearer fake-test-value");
    calls.push(pathname);
    if (pathname.endsWith("/models")) return Reply.json({ data: [{ id: "model-v1" }, { id: "model-v1" }] });
    if (failNextGen) {
      failNextGen = false;
      return new Reply("upstream busy", { status: 503 });
    }
    if (pathname.endsWith("/edits")) {
      const body = await request.formData();
      assert.equal(body.get("prompt"), "change the light");
      assert.deepEqual(Buffer.from(await body.get("image").arrayBuffer()), png);
    } else {
      const body = await request.json();
      if (pathname.startsWith("/api/v3/")) assert.equal(body.image, "data:image/png;base64," + png.toString("base64"));
      else assert.equal(body.prompt, "rain, night");
    }
    return Reply.json({ data: [{ b64_json: png.toString("base64") }] });
  },
}));
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined });
const errors = [];
try {
  const base = (await mf.ready).origin;
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(6500);
  page.on("pageerror", error => errors.push(error.message));
  const ui = name => page.locator('.rp-pictures [data-act="' + name + '"]');
  const ready = () => page.locator(".rp-pictures fieldset:enabled").waitFor();
  const chat = page.locator(".generated-image-card");
  const profile = async path => {
    await ui("endpoint").fill("https://provider.invalid" + path);
    await ui("key").fill("fake-test-value");
    await ui("list").click();
    await ui("models").selectOption("model-v1");
    assert.equal(await ui("models").locator("option").count(), 2);
    await ui("save").click();
    await ready();
    assert.equal(await ui("key").inputValue(), "");
  };
  const secure = (body, extra = {}) => mf.dispatchFetch(base + "/api/rp-image/custom", {
    method: "POST", body: JSON.stringify({ provider: "gpt", ...body }),
    headers: { "Content-Type": "application/json", Origin: base, "X-RP-Sync-Password": "private-test", ...extra }
  });
  assert.equal((await secure({ action: "status" }, { Origin: "https://elsewhere.invalid" })).status, 403);
  assert.equal((await secure({ action: "status" }, { "X-RP-Sync-Password": "wrong" })).status, 401);
  const saved = await secure({ action: "save", endpoint: "https://provider.invalid/v1", model: "demo", key: "fake-test-value" });
  assert.equal(saved.status, 200);
  assert.doesNotMatch(await saved.text(), /fake-test-value/);
  const Cookie = saved.headers.get("Set-Cookie").split(";")[0];
  for (const action of ["models", "save"]) {
    const data = { action, endpoint: "https://different.invalid", model: "demo" };
    assert.equal((await secure(data, { Cookie })).status, 400);
  }
  assert.equal((await secure({ action: "clear" }, { Cookie })).headers.get("Set-Cookie").includes("Max-Age=0"), true);
  assert.deepEqual(calls, []);
  await page.goto(base);
  const settingsNav = page.locator(".magic-picture-settings");
  assert.equal(await settingsNav.evaluate(el => el.classList.contains("magic-image-nav") && el.getAttribute("aria-label") === "生图设置"), true);
  await settingsNav.click();
  await ready();
  await mkdir(".wrangler/studio-ui", { recursive: true });
  await page.screenshot({ path: ".wrangler/studio-ui/chat-config.png" });
  await profile("/v1");
  await ui("close").click();
  await page.locator("#add").click();
  await chat.locator("[data-rp-edit]").waitFor();
  await chat.locator(".magic-h3-img-btn").waitFor();
  const editBox = await chat.locator("[data-rp-edit]").boundingBox();
  const animateBox = await chat.locator(".magic-h3-img-btn").boundingBox();
  assert.ok(editBox.y + editBox.height <= animateBox.y);
  await chat.locator("[data-rp-edit]").click();
  await ui("preview").waitFor();
  await ui("prompt").fill("change the light");
  await ui("generate").click();
  await ui("result").waitFor();
  await ui("close").click();
  // Failed custom reroll followed by clicking retry must re-issue a fresh generation instead of rolling back.
  failNextGen = true;
  await chat.locator(".generated-image-reroll").click();
  await chat.locator(".magic-image-retry-btn").waitFor();
  const beforeRetryCalls = calls.length;
  await chat.locator(".magic-image-retry-btn").click();
  await page.locator('.generated-image-card[data-image-job-state="done"]').waitFor();
  assert.equal(calls.length, beforeRetryCalls + 1);
  await chat.locator("[data-rp-edit]").click();
  await ui("preview").waitFor();
  await ui("provider").selectOption("seedream");
  await ready();
  await profile("/api/v3");
  await ui("file").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
  await ready();
  await ui("generate").click();
  await ui("result").waitFor();
  assert.equal(await page.locator(".rp-pictures").evaluate(d => d.scrollWidth <= d.clientWidth + 1), true);
  await ui("close").click();
  assert.deepEqual(calls, ["/v1/models", "/v1/images/generations", "/v1/images/edits",
    "/v1/images/generations", "/v1/images/generations", "/api/v3/models", "/api/v3/images/generations"]);
  await page.reload();
  await page.locator("#add").click();
  await chat.locator("[data-rp-edit]").waitFor();
  await chat.locator('img[src*="rp-image"]').waitFor({ state: "attached" });
  assert.match(await chat.locator("img").getAttribute("src"), /rp-image\?key=/);
  assert.equal(calls.length, 7);
  assert.ok(!(await page.evaluate(() => JSON.stringify(globalThis.localStorage))).includes("fake-test-value"));
  assert.ok((await page.context().cookies(base + "/api/rp-image/custom")).some(c => c.httpOnly && c.name === "rp_img_gpt"));
  await page.locator(".magic-h3-nav").click();
  await page.locator("#studio-tab").click();
  await page.locator("#film-health").getByText(/后台未配置/).waitFor();
  assert.deepEqual(errors, []);
  console.log("RP 主菜单、真实 Vue 聊天挂载、两种生图协议、模型目录、图生图、重绘、刷新复用和无 D1 降级通过");
} catch (e) {
  console.error(errors, calls);
  const page = browser.contexts()[0]?.pages()[0];
  if (page) console.error((await page.locator("body").innerText()).slice(-400));
  throw e;
} finally {
  await browser.close();
  await mf.dispose();
}
