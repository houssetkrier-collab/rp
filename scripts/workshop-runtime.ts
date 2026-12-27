// Browser-side virtual /__h3 router & multi-platform video bridge for RP-Hub Workshop plugin.
// Compiled by scripts/build-workshop-plugin.mjs with `externalFetch` injected as a closure parameter
// so every upstream call inside runninghub.ts and video-platforms.ts uses our CORS-safe, single-shot transport.
import { H3ApiError, assertSafeExternalImageUrl, isMediaType } from "./h3-client.ts";
import * as rh from "rp-runninghub";
import * as video from "rp-platforms";
import { videoCatalog } from "rp-catalog";

export { H3ApiError, assertSafeExternalImageUrl, isMediaType, rh, video, videoCatalog };

type StoreAdapter = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};
type DataAdapter = {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
};
type StoredConfig = {
  provider: string;
  runninghubKey: string;
  profiles: Record<string, { settings: Record<string, unknown>; apiKey: string }>;
};
type JobRecordMeta = {
  id: string;
  provider: string;
  preset: string;
  prompt: string;
  seconds: number | null;
  characterName: string;
  accountScope: string;
  baseUrl: string;
  createdAt: string;
  videoUrl?: string;
  downloadUrl?: string;
  input?: Record<string, unknown>;
};

const CONFIG_KEY = "rp-video-studio-config-v1";
const RECEIPTS_KEY = "rp-video-studio-receipts-v1";
const JOB_META_KEY = "rp-video-studio-job-meta-v1";

const encoder = new TextEncoder();
async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");
}

function isReadOnlyUpstream(url: string, init?: RequestInit): boolean {
  const method = String(init?.method || "GET").toUpperCase();
  if (method === "GET" || method === "HEAD") return true;
  try {
    const parsed = new URL(url);
    const p = parsed.pathname;
    if (parsed.hostname === "www.runninghub.cn" && (p === "/uc/openapi/accountStatus" || p === "/openapi/v2/query")) {
      return true;
    }
    if (p.endsWith("/video/status")) return true;
    const headers = new Headers(init?.headers || undefined);
    if (headers.get("X-TC-Action") === "DescribeHunyuanToVideoJob") return true;
  } catch { /* treat unknown as write */ }
  return false;
}

function estimateBodyBytes(body: BodyInit | null | undefined): number {
  if (!body) return 0;
  if (typeof body === "string") return encoder.encode(body).byteLength;
  if (body instanceof Blob) return body.size;
  if (body instanceof ArrayBuffer) return body.byteLength;
  if (ArrayBuffer.isView(body)) return body.byteLength;
  if (body instanceof FormData) {
    let total = 0;
    for (const [, val] of body.entries()) {
      total += typeof val === "string" ? encoder.encode(val).byteLength + 128 : val.size + 256;
    }
    return total;
  }
  return 0;
}

export function createExternalTransport(
  rawFetch: typeof globalThis.fetch,
  readSyncPassword: () => string,
  siteOrigin: string
): typeof globalThis.fetch {
  async function viaProxy(url: string, init?: RequestInit): Promise<Response | null> {
    const password = readSyncPassword();
    if (!password) return null;
    const method = String(init?.method || "GET").toUpperCase();
    const body = method === "GET" || method === "HEAD" ? undefined : init?.body;
    const approxBytes = estimateBodyBytes(body);
    if (approxBytes > 7.8 * 1024 * 1024) {
      throw new H3ApiError(
        400,
        "provider_rejected",
        "经站点转发的单次请求上限为 8 MB，当前素材过大，请缩小或减少参考图（单张建议不超过 2.5 MB）。"
      );
    }
    const reqHeaders = new Headers(init?.headers || undefined);
    // When sending FormData, let the browser generate multipart Content-Type with boundary on the outer request.
    if (body instanceof FormData) reqHeaders.delete("content-type");
    const proxyHeaders = new Headers({
      "x-rp-sync-password": password,
      "x-rph-proxy-request": encodeURIComponent(JSON.stringify({
        url,
        method,
        headers: [...reqHeaders.entries()],
      })),
    });
    if (!(body instanceof FormData) && reqHeaders.has("content-type")) {
      proxyHeaders.set("content-type", reqHeaders.get("content-type")!);
    }
    let response: Response;
    try {
      response = await rawFetch(siteOrigin + "/api/rp-userscript-proxy", {
        method: "POST",
        credentials: "same-origin",
        headers: proxyHeaders,
        body,
        signal: init?.signal,
      });
    } catch {
      throw new H3ApiError(502, "proxy_network", "无法连接站点转发接口，请检查网络并在平台核对任务。");
    }
    const metaHeader = response.headers.get("x-rph-proxy-response");
    if (!metaHeader) {
      const errData = await response.json().catch(() => ({} as Record<string, unknown>));
      const msg = typeof errData?.error === "string" ? errData.error : "";
      if (response.status === 404) return null; // Site does not have /api/rp-userscript-proxy; safe to try direct fetch once.
      if (response.status === 401 || response.status === 403) {
        throw new H3ApiError(
          400,
          "provider_rejected",
          (msg || "站点转发鉴权失败") + "：请先在 RP-Hub 登录云同步后再使用多平台视频服务。"
        );
      }
      if (response.status === 413) {
        throw new H3ApiError(
          413,
          "provider_rejected",
          "请求或视频响应超过站点转发 8 MB 上限，请缩小参考图或到平台控制台下载大体积视频。"
        );
      }
      throw new H3ApiError(
        response.status >= 400 && response.status < 500 ? 400 : 502,
        response.status >= 400 && response.status < 500 ? "provider_rejected" : "proxy_failed",
        msg || `站点转发失败（HTTP ${response.status}）`
      );
    }
    const meta = JSON.parse(decodeURIComponent(metaHeader)) as {
      status: number;
      statusText?: string;
      headers?: [string, string][];
    };
    const bytes = await response.arrayBuffer();
    const outHeaders = new Headers(meta.headers || []);
    const noBody = [101, 204, 205, 304].includes(meta.status);
    return new Response(noBody ? null : bytes, {
      status: meta.status,
      statusText: meta.statusText || "",
      headers: outHeaders,
    });
  }

  async function direct(url: string, init?: RequestInit): Promise<Response> {
    const nextInit: RequestInit = {
      ...init,
      credentials: "omit",
      // Browsers turn redirect:'manual' into unusable opaqueredirect responses; follow safely on direct calls.
      redirect: "follow",
    };
    return rawFetch(url, nextInit);
  }

  return (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const readOnly = isReadOnlyUpstream(url, init);
    const hasSyncPass = Boolean(readSyncPassword());

    // For potentially billable POSTs (create / upload): NEVER do direct-then-proxy retry (avoids double-charging!).
    // If site proxy is available, go straight through it once; otherwise try direct once and report clearly on CORS block.
    if (!readOnly) {
      if (hasSyncPass) {
        const proxied = await viaProxy(url, init);
        if (proxied) return proxied;
      }
      try {
        return await direct(url, init);
      } catch (error) {
        if (error instanceof H3ApiError) throw error;
        throw new H3ApiError(
          502,
          "video_uncertain",
          "跨站请求被浏览器拦截（CORS）。请先在 RP-Hub 登录云同步以启用站点安全转发，并先核对平台订单避免重复扣费。"
        );
      }
    }

    // Read-only calls: try direct first (handles large videos >8MB when CDN allows CORS), fallback to site proxy on CORS error.
    try {
      return await direct(url, init);
    } catch (directError) {
      if (init?.signal?.aborted) throw directError;
      if (hasSyncPass) {
        const proxied = await viaProxy(url, init);
        if (proxied) return proxied;
      }
      throw new H3ApiError(
        502,
        "video_network",
        hasSyncPass
          ? "无法连接视频平台接口，请检查地址与网络状态。"
          : "跨站读取被浏览器拦截（CORS），请先登录 RP-Hub 云同步以启用站点转发。"
      );
    }
  }) as typeof globalThis.fetch;
}

// Lightweight R2-compatible KV store backed by Workshop ctx.data (IndexedDB) for receipts & long task ID aliases.
function createIndexedBucket(dataStore: DataAdapter, initial: Record<string, string>, log: (...a: unknown[]) => void) {
  const cleanEntries = Object.entries(initial || {}).filter(([, v]) => typeof v === "string");
  const map = new Map<string, string>(cleanEntries);
  let dirty = false;
  let saving = false;
  const persist = () => {
    dirty = true;
    if (saving) return;
    saving = true;
    const flush = async () => {
      try {
        while (dirty) {
          dirty = false;
          // Bound entries to prevent unbounded growth.
          while (map.size > 400) map.delete(map.keys().next().value!);
          const snapshot: Record<string, string> = {};
          for (const [k, v] of map) snapshot[k] = String(v);
          await dataStore.set(RECEIPTS_KEY, snapshot);
        }
      } catch (e) {
        log("保存防重收据失败", e);
      } finally {
        saving = false;
      }
    };
    void flush();
  };
  return {
    async get(key: string) {
      const val = map.get(key);
      if (val === undefined) return null;
      return { body: new Blob([val]).stream(), text: async () => val };
    },
    async put(key: string, value: string, opts?: { onlyIf?: { etagDoesNotMatch?: string } }) {
      if (opts?.onlyIf?.etagDoesNotMatch === "*" && map.has(key)) return null;
      map.set(key, String(value));
      persist();
      return { key };
    },
    async delete(key: string) {
      const existed = map.delete(key);
      if (existed) persist();
    },
  };
}

export async function createWorkshopRouter(opts: {
  rawFetch: typeof globalThis.fetch;
  store: StoreAdapter;
  data: DataAdapter;
  readSyncPassword: () => string;
  addonVersion: string;
  siteOrigin: string;
  log: (...args: unknown[]) => void;
}) {
  const { rawFetch, store, data, readSyncPassword, addonVersion, siteOrigin, log } = opts;

  // Hydrate persistent receipts & third-party job metadata from IndexedDB (ctx.data).
  const [savedReceipts, savedJobMeta] = await Promise.all([
    data.get(RECEIPTS_KEY).catch(() => null),
    data.get(JOB_META_KEY).catch(() => null),
  ]);
  const bucket = createIndexedBucket(
    data,
    savedReceipts && typeof savedReceipts === "object" && !Array.isArray(savedReceipts)
      ? (savedReceipts as Record<string, string>)
      : {},
    log
  );
  const jobMeta = new Map<string, JobRecordMeta>(
    savedJobMeta && typeof savedJobMeta === "object" && !Array.isArray(savedJobMeta)
      ? Object.entries(savedJobMeta as Record<string, JobRecordMeta>)
      : []
  );
  const blobUrls = new Map<string, string>();
  const persistJobMeta = () => {
    while (jobMeta.size > 200) {
      const oldest = jobMeta.keys().next().value!;
      jobMeta.delete(oldest);
      const oldBlob = blobUrls.get(oldest);
      if (oldBlob) { URL.revokeObjectURL(oldBlob); blobUrls.delete(oldest); }
    }
    const serializable: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of jobMeta) {
      const entry: Record<string, unknown> = { ...v };
      if (!v.videoUrl || v.videoUrl.startsWith("blob:")) delete entry.videoUrl;
      if (!v.downloadUrl || v.downloadUrl.startsWith("blob:")) delete entry.downloadUrl;
      serializable[k] = entry;
    }
    // Strip any nested undefined / non-finite values so RP-Hub ctx.data.set() synchronous validateData never throws.
    const clean = JSON.parse(JSON.stringify(serializable));
    try {
      Promise.resolve(data.set(JOB_META_KEY, clean)).catch(e => log("保存任务元数据失败", e));
    } catch (e) {
      log("保存任务元数据失败", e);
    }
  };

  function readConfig(): StoredConfig {
    try {
      const raw = store.getItem(CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return {
            provider: typeof parsed.provider === "string" ? parsed.provider : "h3",
            runninghubKey: typeof parsed.runninghubKey === "string" ? parsed.runninghubKey : "",
            profiles: parsed.profiles && typeof parsed.profiles === "object" ? parsed.profiles : {},
          };
        }
      }
    } catch { /* ignore */ }
    return { provider: "h3", runninghubKey: "", profiles: {} };
  }
  function writeConfig(next: StoredConfig) {
    store.setItem(CONFIG_KEY, JSON.stringify(next));
  }
  function clearConfig() {
    store.removeItem(CONFIG_KEY);
  }

  function savedVideo(cfg: StoredConfig, id: string) {
    if (!video.supported(id)) return undefined;
    const entry = cfg.profiles[id];
    if (!entry) return undefined;
    return video.restore(id, JSON.stringify(entry), siteOrigin);
  }
  function videoProfilesOf(cfg: StoredConfig) {
    return Object.fromEntries(
      video.names.flatMap(id => {
        const p = savedVideo(cfg, id);
        return p ? [[id, p.settings]] : [];
      })
    );
  }
  async function computeScope(base: string, key: string): Promise<string> {
    if (!base || !key) return "";
    const normalized = video.matches(base) ? video.account(base) : base.replace(/\/+$/, "").toLowerCase();
    return (await sha256Hex(normalized + "\0" + key)).slice(0, 24);
  }
  // Legacy RP-Hub hosts without accountScope still need a deterministic non-empty native H3 scope
  // so switching from third-party back to H3 always flags cross-provider pending submissions as mismatched.
  async function nativeAccountScope(n: Record<string, unknown>): Promise<string> {
    const raw = String(n.accountScope || "").trim();
    if (raw) return raw;
    if (!n.cardConfigured) return "";
    const nativeBase = String(n.baseUrl || n.defaultBaseUrl || "native-h3");
    const nativeSource = String(n.cardSource || "local");
    return computeScope(nativeBase, "host-h3:" + nativeSource);
  }
  function redactor(secret?: string) {
    const vals = [readSyncPassword(), secret].filter((s): s is string => Boolean(s && s.length >= 4));
    if (!vals.length) return (s: string) => s;
    const pattern = new RegExp(
      vals.map(v => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((a, b) => b.length - a.length).join("|"),
      "g"
    );
    return (s: string) => s.replace(pattern, "[已隐藏]");
  }
  function jsonResponse(dataObj: unknown, status = 200) {
    return new Response(JSON.stringify(dataObj), {
      status,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  function errResponse(status: number, code: string, message: string, redact = (s: string) => s) {
    return jsonResponse({ error: { code, message: redact(message) } }, status);
  }

  // Probe host native /__h3/api/status (supports sites with or without built-in /__h3 backend).
  async function fetchNativeStatus(): Promise<{ available: boolean; data: Record<string, unknown> }> {
    try {
      const res = await rawFetch(siteOrigin + "/__h3/api/status", { credentials: "same-origin" });
      if (res.status === 404 || res.status === 405) {
        return {
          available: false,
          data: {
            authRequired: false,
            authenticated: true,
            cardConfigured: false,
            cardSource: "none",
            baseUrl: "",
            defaultBaseUrl: "",
            serverCardConfigured: false,
            r2Enabled: false,
            accountScope: "",
          },
        };
      }
      const parsed = await res.json().catch(() => null);
      if (res.ok && parsed && typeof parsed === "object") {
        return { available: true, data: parsed as Record<string, unknown> };
      }
    } catch { /* host unreachable or non-JSON */ }
    return {
      available: false,
      data: {
        authRequired: false,
        authenticated: true,
        cardConfigured: false,
        cardSource: "none",
        baseUrl: "",
        defaultBaseUrl: "",
        serverCardConfigured: false,
        r2Enabled: false,
        accountScope: "",
      },
    };
  }

  async function resolveThirdPartyVideoUrl(
    id: string,
    directPublicUrl: string,
    queryResult: Parameters<typeof video.downloadFromQuery>[0] | null,
    key: string
  ): Promise<{ videoUrl: string | null; downloadUrl: string | null }> {
    const cachedBlob = blobUrls.get(id);
    if (cachedBlob) return { videoUrl: cachedBlob, downloadUrl: cachedBlob };
    if (directPublicUrl) {
      return { videoUrl: directPublicUrl, downloadUrl: directPublicUrl };
    }
    if (!queryResult) return { videoUrl: null, downloadUrl: null };
    const resp = await video.downloadFromQuery(queryResult, key, "GET");
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    blobUrls.set(id, url);
    return { videoUrl: url, downloadUrl: url };
  }

  function isThirdPartyId(id: string) {
    return /^rh_/.test(id) || /^(mp|ml)_[0-9a-f]{12}_/.test(id);
  }

  async function handleVirtualH3(urlObj: URL, init?: RequestInit): Promise<Response> {
    const path = urlObj.pathname;
    const method = String(init?.method || "GET").toUpperCase();
    const cfg = readConfig();
    const external = savedVideo(cfg, cfg.provider);
    const usingRH = cfg.provider === "runninghub" && Boolean(cfg.runninghubKey);
    const managed = Boolean(external || usingRH);
    const activeBase = external ? video.route(external.settings) : usingRH ? rh.base : "";
    const activeKey = external ? external.apiKey : usingRH ? cfg.runninghubKey : "";
    let redact = redactor(activeKey);

    try {
      // 1. GET /__h3/api/status
      if (method === "GET" && path === "/__h3/api/status") {
        const native = await fetchNativeStatus();
        const n = native.data;
        const profiles = videoProfilesOf(cfg);
        const authed = Boolean(n.authenticated);
        if (authed && managed) {
          const scope = await computeScope(activeBase, activeKey);
          return jsonResponse({
            ...n,
            addonVersion,
            studioEnabled: false,
            nativeH3Available: native.available,
            provider: external ? cfg.provider : "runninghub",
            cardConfigured: true,
            cardSource: "local",
            baseUrl: external ? external.settings.baseUrl : rh.base,
            runninghubConfigured: Boolean(cfg.runninghubKey),
            h3BaseUrl: String(n.baseUrl || n.defaultBaseUrl || ""),
            h3Local: n.cardSource === "local",
            videoProfiles: profiles,
            accountScope: scope,
          });
        }
        return jsonResponse({
          ...n,
          addonVersion,
          studioEnabled: false,
          nativeH3Available: native.available,
          provider: "h3",
          runninghubConfigured: Boolean(cfg.runninghubKey),
          h3BaseUrl: String(n.baseUrl || n.defaultBaseUrl || ""),
          h3Local: n.cardSource === "local",
          videoProfiles: profiles,
          accountScope: await nativeAccountScope(n),
        });
      }

      // 2. POST /__h3/api/video/models
      if (method === "POST" && path === "/__h3/api/video/models") {
        const body = JSON.parse(String(init?.body || "{}"));
        const candidate = video.profile(body, savedVideo(cfg, body.provider), siteOrigin, true);
        redact = redactor(candidate.apiKey);
        return jsonResponse(await video.models(candidate));
      }

      // 3. POST / DELETE /__h3/api/config
      if ((path === "/__h3/api/config" || path === "/__h3/api/card") && (method === "POST" || method === "DELETE")) {
        const body = method === "DELETE" ? { clear: true } : JSON.parse(String(init?.body || "{}"));
        if (method === "DELETE" || body.clear === true) {
          clearConfig();
          // Also try clearing native H3 cookies if host supports it.
          const nativeRes = await rawFetch(siteOrigin + "/__h3/api/config", { method: "DELETE", credentials: "same-origin" }).catch(() => null);
          const nativeData = (nativeRes?.ok ? await nativeRes.json().catch(() => ({})) : {}) as Record<string, unknown>;
          return jsonResponse({
            ok: true,
            provider: "h3",
            cardConfigured: Boolean(nativeData.cardConfigured),
            cardSource: String(nativeData.cardSource || "none"),
            baseUrl: String(nativeData.baseUrl || ""),
            defaultBaseUrl: String(nativeData.defaultBaseUrl || ""),
            serverCardConfigured: Boolean(nativeData.serverCardConfigured),
            runninghubConfigured: false,
            videoProfiles: {},
            h3BaseUrl: String(nativeData.baseUrl || ""),
            h3Local: false,
            accountScope: await nativeAccountScope(nativeData),
          });
        }
        if (video.supported(body.provider)) {
          const nextProfile = video.profile(body, savedVideo(cfg, body.provider), siteOrigin);
          redact = redactor(nextProfile.apiKey);
          const nextCfg: StoredConfig = {
            ...cfg,
            provider: body.provider,
            profiles: { ...cfg.profiles, [body.provider]: nextProfile },
          };
          writeConfig(nextCfg);
          const nextBase = video.route(nextProfile.settings);
          const native = await fetchNativeStatus();
          return jsonResponse({
            ok: true,
            provider: body.provider,
            cardConfigured: true,
            cardSource: "local",
            baseUrl: nextProfile.settings.baseUrl,
            defaultBaseUrl: String(native.data.defaultBaseUrl || ""),
            serverCardConfigured: Boolean(native.data.serverCardConfigured),
            runninghubConfigured: Boolean(nextCfg.runninghubKey),
            h3BaseUrl: String(native.data.baseUrl || native.data.defaultBaseUrl || ""),
            h3Local: native.data.cardSource === "local",
            videoProfiles: videoProfilesOf(nextCfg),
            accountScope: await computeScope(nextBase, nextProfile.apiKey),
            ...video.presets(nextBase),
          });
        }
        if (body.provider === "runninghub") {
          const apiKey = rh.readKey(body, cfg.runninghubKey);
          redact = redactor(apiKey);
          const verified = await rh.presets(apiKey, true);
          const nextCfg: StoredConfig = { ...cfg, provider: "runninghub", runninghubKey: apiKey };
          writeConfig(nextCfg);
          const native = await fetchNativeStatus();
          return jsonResponse({
            ok: true,
            provider: "runninghub",
            cardConfigured: true,
            cardSource: "local",
            baseUrl: rh.base,
            defaultBaseUrl: String(native.data.defaultBaseUrl || ""),
            serverCardConfigured: Boolean(native.data.serverCardConfigured),
            runninghubConfigured: true,
            h3BaseUrl: String(native.data.baseUrl || native.data.defaultBaseUrl || ""),
            h3Local: native.data.cardSource === "local",
            videoProfiles: videoProfilesOf(nextCfg),
            accountScope: await computeScope(rh.base, apiKey),
            ...verified,
          });
        }
        // Native H3 provider: delegate to host /__h3/api/config
        const nativeRes = await rawFetch(siteOrigin + path, { ...init, credentials: "same-origin" });
        if (nativeRes.status === 404 || nativeRes.status === 405) {
          return errResponse(400, "h3_unavailable", "当前站点未内置 H3 服务端接口，请切换为 RunningHub 或其他视频服务商。");
        }
        const nativeJson = await nativeRes.json().catch(() => ({})) as Record<string, unknown>;
        if (!nativeRes.ok) return jsonResponse(nativeJson, nativeRes.status);
        const nextCfg: StoredConfig = { ...cfg, provider: "h3" };
        writeConfig(nextCfg);
        return jsonResponse({
          ...nativeJson,
          provider: "h3",
          runninghubConfigured: Boolean(nextCfg.runninghubKey),
          h3BaseUrl: String(nativeJson.baseUrl || ""),
          h3Local: nativeJson.cardSource === "local",
          videoProfiles: videoProfilesOf(nextCfg),
          accountScope: await nativeAccountScope(nativeJson),
        });
      }

      // 4. POST /__h3/api/chat-proxy (fallback to /api/rp-userscript-proxy if host lacks /__h3/api/chat-proxy)
      if (method === "POST" && path === "/__h3/api/chat-proxy") {
        const res = await rawFetch(siteOrigin + path, { ...init, credentials: "same-origin" });
        if (res.status !== 404 && res.status !== 405) return res;
        const body = JSON.parse(String(init?.body || "{}"));
        const endpoint = String(body.endpoint || "");
        const apiKey = String(body.apiKey || "");
        const payload = body.payload;
        if (!endpoint || !payload) return errResponse(400, "invalid_proxy", "缺少分镜接口地址或请求体。");
        const password = readSyncPassword();
        if (!password) return errResponse(403, "proxy_auth_required", "使用站点转发需先登录 RP-Hub 云同步。");
        const headers: [string, string][] = [["content-type", "application/json"]];
        if (apiKey) headers.push(["authorization", "Bearer " + apiKey]);
        const proxyRes = await rawFetch(siteOrigin + "/api/rp-userscript-proxy", {
          method: "POST",
          credentials: "same-origin",
          signal: init?.signal,
          headers: {
            "content-type": "application/json",
            "x-rp-sync-password": password,
            "x-rph-proxy-request": encodeURIComponent(JSON.stringify({ url: endpoint, method: "POST", headers })),
          },
          body: JSON.stringify(payload),
        });
        const metaHeader = proxyRes.headers.get("x-rph-proxy-response");
        if (!metaHeader) return proxyRes;
        const meta = JSON.parse(decodeURIComponent(metaHeader)) as { status: number; headers?: [string, string][] };
        const outHeaders = new Headers(meta.headers || []);
        return new Response(await proxyRes.arrayBuffer(), { status: meta.status, headers: outHeaders });
      }

      // 5. GET /__h3/api/library (gracefully return empty list if host has no /__h3 backend)
      if (method === "GET" && path === "/__h3/api/library") {
        const res = await rawFetch(urlObj.href, { ...init, credentials: "same-origin" });
        if (res.status === 404 || res.status === 405) {
          return jsonResponse({ items: [], hasMore: false, nextCursor: null, totalCount: 0, totalVideoBytes: 0, characters: [] });
        }
        return res;
      }

      // 6. Check multi-tab scope drift on POST /jobs and /uploads
      const expectedScope = new Headers(init?.headers || undefined).get("x-rp-video-scope");
      if (method === "POST" && expectedScope && (path === "/__h3/api/jobs" || path === "/__h3/api/uploads")) {
        if (managed) {
          const current = await computeScope(activeBase, activeKey);
          if (expectedScope !== current) {
            return errResponse(409, "video_changed", "其他窗口已切换视频配置，请刷新后再提交。");
          }
        }
      }

      // 7. GET /__h3/api/presets
      if (method === "GET" && path === "/__h3/api/presets") {
        if (external) return jsonResponse(video.presets(activeBase));
        if (usingRH) return jsonResponse(await rh.presets(activeKey, false));
        const res = await rawFetch(urlObj.href, { ...init, credentials: "same-origin" });
        return res.status === 404 ? jsonResponse({ presets: [], source: "none" }) : res;
      }

      // 8. POST /__h3/api/uploads
      if (method === "POST" && path === "/__h3/api/uploads") {
        if (!managed) return rawFetch(urlObj.href, { ...init, credentials: "same-origin" });
        const body = init?.body;
        if (body instanceof FormData) {
          const file = body.get("file");
          const kind = String(body.get("kind") || "image");
          if (!(file instanceof Blob)) return errResponse(400, "invalid_upload", "缺少上传文件。");
          const name = (file as File).name || ("reference." + (kind === "video" ? "mp4" : kind === "audio" ? "mp3" : "png"));
          if (external) {
            if (kind !== "image") return errResponse(400, "invalid_job", "该视频服务仅接受文字或图片输入。");
            return jsonResponse(await video.imageRef(activeBase, file, name));
          }
          return jsonResponse(await rh.upload(activeKey, name, () => file.size, file));
        }
        const jsonBody = JSON.parse(String(body || "{}"));
        const imageUrl = String(jsonBody.imageUrl || "");
        if (jsonBody.kind !== "image" || !imageUrl) {
          return errResponse(400, "invalid_upload", "请提供 HTTPS 图片链接和 image 类型。");
        }
        if (external && external.settings.provider === "luma") {
          const safe = video.safeUrl(imageUrl);
          if (safe.origin === siteOrigin || safe.hostname.toLowerCase().replace(/\.$/, "") === new URL(siteOrigin).hostname.toLowerCase().replace(/\.$/, "")) {
            return errResponse(400, "invalid_job", "请使用外部公开图片链接。");
          }
          return jsonResponse({ ref: safe.href, name: "reference", size: 0, seconds: null });
        }
        // Fetch external reference image (safe HTTPS only) and pass to adapter.
        const safe = assertSafeExternalImageUrl(imageUrl);
        const extTransport = createExternalTransport(rawFetch, readSyncPassword, siteOrigin);
        const imgRes = await extTransport(safe.href, { method: "GET" });
        if (!imgRes.ok) return errResponse(502, "image_fetch_failed", "无法读取外部参考图片。");
        const blob = await imgRes.blob();
        if (external) return jsonResponse(await video.imageRef(activeBase, blob, "reference.png"));
        return jsonResponse(await rh.upload(activeKey, "reference.png", () => blob.size, blob));
      }

      // 9. GET /__h3/api/jobs?clientRequestId=...
      if (method === "GET" && path === "/__h3/api/jobs") {
        if (!managed) return rawFetch(urlObj.href, { ...init, credentials: "same-origin" });
        const clientRequestId = (urlObj.searchParams.get("clientRequestId") || "").trim();
        if (!clientRequestId) return errResponse(400, "invalid_client_request_id", "查询任务防重复标识无效。");
        const found = external
          ? await video.lookup(activeBase, activeKey, clientRequestId, bucket as unknown as R2Bucket)
          : await rh.lookup(activeKey, clientRequestId, bucket as unknown as R2Bucket);
        if (!found.job) return jsonResponse({ supported: found.supported, found: false, job: null });
        const meta = jobMeta.get(String(found.job.id));
        const currentScope = await computeScope(activeBase, activeKey);
        let urls: { videoUrl: string | null; downloadUrl: string | null } = { videoUrl: null, downloadUrl: null };
        if (found.job.status === "done" && found.job.has_video) {
          try {
            if (usingRH) {
              const inspected = await rh.inspectJob(activeKey, String(found.job.id));
              urls = await resolveThirdPartyVideoUrl(String(found.job.id), inspected.videoUrl, null, activeKey);
            } else {
              const inspected = await video.inspectJob(activeBase, activeKey, String(found.job.id), bucket as unknown as R2Bucket);
              urls = await resolveThirdPartyVideoUrl(String(found.job.id), inspected.publicUrl, inspected.queryResult, activeKey);
            }
          } catch { /* user can retry on play */ }
        }
        return jsonResponse({
          supported: true,
          found: true,
          job: {
            ...found.job,
            prompt: found.job.prompt || meta?.prompt || "",
            preset: found.job.preset || meta?.preset || "",
            seconds: found.job.seconds ?? meta?.seconds ?? null,
          },
          storage: "upstream",
          persisted: false,
          characterName: meta?.characterName || "",
          accountScope: currentScope,
          baseUrl: external ? external.settings.baseUrl : rh.base,
          ...urls,
          posterUrl: null,
        });
      }

      // 10. POST /__h3/api/jobs
      if (method === "POST" && path === "/__h3/api/jobs") {
        const body = JSON.parse(String(init?.body || "{}"));
        const rawPreset = typeof body.preset === "string" ? body.preset.trim() : "";
        if (!managed) {
          // Never forward third-party presets (RunningHub rh_* or multi-platform mp_*) to native H3,
          // and return 409 (not 400) so the client preserves its anti-double-charge pending record.
          if (video.isPreset(rawPreset) || /^(?:rh_|mp_)/.test(rawPreset)) {
            return errResponse(409, "video_changed", "当前已切回原生 H3 模式，不能提交或恢复第三方视频平台的任务，请切回原视频服务后再操作。");
          }
          return rawFetch(urlObj.href, { ...init, credentials: "same-origin" });
        }
        if ((external && (!video.isPreset(rawPreset) || !rawPreset.startsWith("mp_" + cfg.provider + "_"))) || (usingRH && !/^rh_/.test(rawPreset))) {
          return errResponse(409, "video_changed", "视频配置已改变，请刷新后再次选择模型。");
        }
        const key = typeof body.idempotencyKey === "string" && body.idempotencyKey ? body.idempotencyKey : crypto.randomUUID();
        const characterName = typeof body.characterName === "string" ? body.characterName.trim().slice(0, 96) : "";
        const payload = {
          ...(rawPreset ? { preset: rawPreset } : {}),
          ...(typeof body.prompt === "string" ? { prompt: body.prompt.trim() } : {}),
          ...(typeof body.seconds === "number" && Number.isFinite(body.seconds) && body.seconds > 0 ? { seconds: body.seconds } : {}),
          ...(Array.isArray(body.images) ? { images: body.images } : {}),
          ...(Array.isArray(body.ref_videos) ? { ref_videos: body.ref_videos } : {}),
          ...(Array.isArray(body.ref_audios) ? { ref_audios: body.ref_audios } : {}),
        };
        const created = external
          ? await video.create(activeBase, activeKey, payload, key, bucket as unknown as R2Bucket)
          : await rh.create(activeKey, payload, key, bucket as unknown as R2Bucket);
        const currentScope = await computeScope(activeBase, activeKey);
        const displayBase = external ? external.settings.baseUrl : rh.base;
        const rawSeconds = payload.seconds ?? (external ? external.settings.times[0] : rh.defaultSeconds(payload.preset));
        const resolvedSeconds = typeof rawSeconds === "number" && Number.isFinite(rawSeconds) && rawSeconds > 0 ? rawSeconds : null;
        const storedInput: Record<string, unknown> = {
          preset: payload.preset || "",
          ...(resolvedSeconds !== null ? { seconds: resolvedSeconds } : {}),
        };
        jobMeta.set(String(created.job.id), {
          id: String(created.job.id),
          provider: external ? cfg.provider : "runninghub",
          preset: payload.preset || "",
          prompt: (payload.prompt || "").slice(0, 16000),
          seconds: resolvedSeconds,
          characterName,
          accountScope: currentScope,
          baseUrl: displayBase,
          createdAt: created.job.created_at || new Date().toISOString(),
          input: storedInput,
        });
        persistJobMeta();
        return jsonResponse({
          ...created,
          characterName,
          input: storedInput,
          accountScope: currentScope,
          baseUrl: displayBase,
        });
      }

      // 11. POST /__h3/api/jobs/batch-delete
      if (method === "POST" && path === "/__h3/api/jobs/batch-delete") {
        const body = JSON.parse(String(init?.body || "{}"));
        const ids: string[] = Array.isArray(body.ids) ? body.ids.map(String) : [];
        const thirdParty = ids.filter(isThirdPartyId);
        const nativeIds = ids.filter(id => !isThirdPartyId(id));
        const deleted: string[] = [];
        const failed: { id: string; error: string }[] = [];
        const warnings: { id: string; warning: string }[] = [];
        for (const id of thirdParty) {
          jobMeta.delete(id);
          const oldBlob = blobUrls.get(id);
          if (oldBlob) { URL.revokeObjectURL(oldBlob); blobUrls.delete(id); }
          deleted.push(id);
          warnings.push({ id, warning: "已移除本地记录，平台任务不受影响。" });
        }
        if (thirdParty.length) persistJobMeta();
        if (nativeIds.length) {
          const res = await rawFetch(siteOrigin + path, {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...body, ids: nativeIds }),
          });
          if (res.ok) {
            const d = await res.json().catch(() => ({})) as { deleted?: string[]; failed?: { id: string; error: string }[]; warnings?: { id: string; warning: string }[] };
            deleted.push(...(d.deleted || []));
            failed.push(...(d.failed || []));
            warnings.push(...(d.warnings || []));
          } else {
            for (const id of nativeIds) failed.push({ id, error: "删除失败" });
          }
        }
        return jsonResponse({ ok: true, deleted, failed, ...(warnings.length ? { warnings } : {}) });
      }

      // 12. /__h3/api/jobs/:id[/cancel|/persist]
      const jobMatch = /^\/__h3\/api\/jobs\/([A-Za-z0-9_-]{1,64})(?:\/(cancel|persist))?$/.exec(path);
      if (jobMatch) {
        const id = jobMatch[1];
        const act = jobMatch[2];
        if (!isThirdPartyId(id)) {
          return rawFetch(urlObj.href, { ...init, credentials: "same-origin" });
        }
        if (method === "DELETE" && !act) {
          jobMeta.delete(id);
          const oldBlob = blobUrls.get(id);
          if (oldBlob) { URL.revokeObjectURL(oldBlob); blobUrls.delete(id); }
          persistJobMeta();
          return jsonResponse({ deleted: true, r2Deleted: false, upstreamDeleted: false, warning: "已移除本地记录，服务商任务不受影响。" });
        }
        if (method === "POST" && act === "cancel") {
          return errResponse(409, "video_cancel", "请到视频平台核对在途任务。");
        }
        if (method === "POST" && act === "persist") {
          return errResponse(400, "r2_disabled", "工坊插件模式下第三方平台成片直接播放或下载，不占用站点 R2 归档。");
        }
        if (method === "GET" && !act) {
          const isRH = id.startsWith("rh_");
          if (isRH && !usingRH) {
            return errResponse(409, "h3_account_mismatch", "请切换回 RunningHub 模式后再查询此任务。");
          }
          if (!isRH && !external) {
            return errResponse(409, "h3_account_mismatch", "请切回该任务对应的视频平台、地址、模型和密钥。");
          }
          let job;
          let directUrl = "";
          let videoQueryResult: Parameters<typeof video.downloadFromQuery>[0] | null = null;
          if (isRH) {
            const inspected = await rh.inspectJob(activeKey, id);
            job = inspected.job;
            directUrl = inspected.videoUrl;
          } else {
            const inspected = await video.inspectJob(activeBase, activeKey, id, bucket as unknown as R2Bucket);
            job = inspected.job;
            directUrl = inspected.publicUrl;
            videoQueryResult = inspected.queryResult;
          }
          const meta = jobMeta.get(id);
          const currentScope = await computeScope(activeBase, activeKey);
          let urls: { videoUrl: string | null; downloadUrl: string | null } = { videoUrl: null, downloadUrl: null };
          if (job.status === "done" && job.has_video) {
            try {
              urls = await resolveThirdPartyVideoUrl(id, directUrl, videoQueryResult, activeKey);
              // Keep ephemeral blob: URLs in blobUrls Map only; only persist public https:// links in jobMeta.
              if (meta && urls.videoUrl && !urls.videoUrl.startsWith("blob:")) {
                meta.videoUrl = urls.videoUrl;
                meta.downloadUrl = urls.downloadUrl && !urls.downloadUrl.startsWith("blob:")
                  ? urls.downloadUrl
                  : urls.videoUrl;
                persistJobMeta();
              }
            } catch (mediaError) {
              if (mediaError instanceof H3ApiError && mediaError.status === 413) {
                job = {
                  ...job,
                  status: "done",
                  has_video: false,
                  error: "成片已生成，但视频体积超过站点转发 8 MB 上限（且该接口未开放跨域直连），请到视频平台控制台查看或下载。",
                };
              } else {
                throw mediaError;
              }
            }
          }
          return jsonResponse({
            job: {
              ...job,
              prompt: job.prompt || meta?.prompt || "",
              preset: job.preset || meta?.preset || "",
              seconds: job.seconds ?? meta?.seconds ?? null,
              created_at: job.created_at || meta?.createdAt || "",
            },
            storage: "upstream",
            persisted: false,
            characterName: meta?.characterName || "",
            ...(meta?.input ? { input: meta.input } : {}),
            accountScope: currentScope,
            baseUrl: isRH ? rh.base : external!.settings.baseUrl,
            ...urls,
            posterUrl: null,
          });
        }
      }

      // 13. Fallback to native /__h3/*
      return rawFetch(urlObj.href, { ...init, credentials: "same-origin" });
    } catch (error) {
      if (error instanceof H3ApiError && error.status >= 400 && error.status <= 599) {
        return errResponse(error.status, error.code, error.message, redact);
      }
      return errResponse(502, "request_failed", "请求失败，请检查网络连接或核对平台记录。", redact);
    }
  }

  return async function pluginFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    let urlObj: URL;
    try { urlObj = new URL(rawUrl, siteOrigin); } catch { return rawFetch(input, init); }
    if (urlObj.origin === siteOrigin && (urlObj.pathname === "/__h3" || urlObj.pathname.startsWith("/__h3/"))) {
      return handleVirtualH3(urlObj, init);
    }
    return rawFetch(input, init);
  };
}
