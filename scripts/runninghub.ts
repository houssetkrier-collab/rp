import { assertSafeExternalImageUrl, H3ApiError, isMediaType } from "./h3-client.ts";
import { collectBlob, readChunks } from "./body.ts";
import type { H3CreateJobPayload, H3JobId, H3PresetInfo, H3UpstreamJob } from "./types.ts";

// The provider is selected explicitly. Never derive a credential destination from a form field.
const origin = "https://www.runninghub.cn";
export const base = origin + "/openapi/v2";
export const keyCookie = "__h3_rh_key";
export const modeCookie = "__h3_provider";
export const isOfficial = (host: string) => /(?:^|\.)runninghub\.(?:cn|ai)\.?$/i.test(host);

const models = [
  { id: "minimax_h3", label: "MiniMax H3", path: "minimax/hailuo-h3", resolution: "2K", end: 15 },
  { id: "seedance_25", label: "Seedance 2.5", path: "bytedance/seedance-2.5-token", resolution: "720p", end: 30 },
  { id: "seedance_25_flash", label: "Seedance 2.5 Flash", path: "bytedance/seedance-2.5-flash-token", resolution: "720p", end: 30 },
  { id: "kling_3", label: "可灵 3.0", path: "kling-v3.0-std/text-to-video", resolution: "标准", end: 15, text: true },
  { id: "wan_3", label: "万相 3.0", path: "alibaba/wan-3.0/text-to-video", resolution: "720P", end: 30, text: true },
  { id: "vidu_q3", label: "Vidu Q3 Turbo", path: "vidu/text-to-video-q3-turbo", resolution: "720p", end: 16, text: true },
];
const catalog = models.flatMap(model => [false, true].map(vertical => {
  const preset: H3PresetInfo = {
    name: "rh_" + model.id + (vertical ? "_portrait" : "_landscape"),
    label: model.label + " · " + model.resolution + (vertical ? " 竖屏 9:16" : " 横屏 16:9"),
    family: "direct", inputKind: "text", available: true,
    maxImages: model.text ? 0 : 9, maxRefVideos: model.text ? 0 : 3, maxRefAudios: model.text ? 0 : 3,
    defaultSeconds: model.text ? 5 : 15, durations: model.end === 16 ? [5, 8, 10, 15, 16] : model.end === 30 ? [5, 10, 15, 20, 25, 30] : [5, 10, 15],
    description: model.text ? "该档位仅支持文字输入，按 RunningHub 实际用量计费。" : "RunningHub 按实际用量计费。支持文字和多模态参考，上传链接约 1 天有效。",
  };
  return { model, preset, ratio: vertical ? "9:16" : "16:9" };
}));

export const defaultSeconds = (name?: string) => catalog.find(x => x.preset.name === name)?.preset.defaultSeconds ?? 15;

type Result = {
  code?: number | string; errorCode?: string | number; errorMessage?: string; msg?: string;
  taskId?: string; status?: string; data?: { download_url?: string };
  results?: { url?: string; outputType?: string }[];
};
function invalid(message: string): never {
  throw new H3ApiError(400, "invalid_job", message);
}
function invalidKey(): never {
  throw new H3ApiError(400, "invalid_card", "RunningHub API Key 无效或无访问权限，请检查密钥和账户。");
}
function badResponse(): never {
  throw new H3ApiError(502, "rh_response", "RunningHub 响应异常。若已提交，请先在官网核对任务，避免重复扣费。");
}
function shortCode(value: unknown): string {
  const code = String(value ?? "");
  return /^[A-Za-z0-9_-]{1,24}$/.test(code) ? "（" + code + "）" : "";
}
async function send(key: string, path: string, json?: object, upload?: BodyInit, boundary?: string): Promise<Result> {
  if (!/^[\x21-\x7e]{1,512}$/.test(key)) invalidKey();
  const headers: Record<string, string> = { Authorization: "Bearer " + key };
  if (!upload) headers["Content-Type"] = "application/json";
  else if (boundary) headers["Content-Type"] = "multipart/form-data; boundary=" + boundary;
  const response = await fetch(origin + path, {
    method: "POST", headers, redirect: "manual", body: upload || JSON.stringify(json),
    ...(boundary || upload instanceof ReadableStream ? { duplex: "half" } : {}),
    signal: AbortSignal.timeout(upload ? 90_000 : 30_000),
  } as RequestInit);
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    if ([401, 403].includes(response.status)) invalidKey();
    if (response.status === 429) throw new H3ApiError(429, "rh_busy", "RunningHub 并发或频率已达上限，请稍后再试。");
    throw new H3ApiError(502, "rh_http", "RunningHub 请求失败（HTTP " + response.status + "），请核对官网记录。");
  }
  const blob = await collectBlob(readChunks(response.body), 1024 * 1024,
    () => new H3ApiError(502, "rh_response", "RunningHub 响应过大"));
  let result: Result;
  try { result = JSON.parse(await blob.text()); } catch { return badResponse(); }
  if (!result || typeof result !== "object" || Array.isArray(result)) badResponse();
  const code = result.errorCode || result.code;
  if (code && String(code) !== "0" && !result.taskId) {
    const reason = [code, result.errorMessage, result.msg].join(" ");
    if (/api.?key|unauthoriz|鉴权|密钥/i.test(reason)) invalidKey();
    const message = /balance|insufficient|余额|积分|coins/i.test(reason)
      ? "RunningHub 余额或积分不足" : "RunningHub 拒绝了请求，请检查账户权限、模型和素材";
    throw new H3ApiError(400, "provider_rejected", message + shortCode(code));
  }
  return result;
}

export function readKey(body: Record<string, unknown>, saved: string): string {
  if (body.baseUrl || body.cardCode) invalid("RunningHub 使用固定官方地址，请仅填写 API Key。");
  const key = body.apiKey === undefined ? saved : typeof body.apiKey === "string" ? body.apiKey.trim() : "";
  if (!key) invalidKey();
  return key;
}
export async function presets(key: string, verify: boolean) {
  if (verify) {
    const info = await send(key, "/uc/openapi/accountStatus", { apikey: key });
    if (String(info.code) !== "0" || !info.data || typeof info.data !== "object" || Array.isArray(info.data)) badResponse();
  }
  return { presets: catalog.map(x => x.preset), source: "runninghub" as const };
}

export async function upload(key: string, name: string, size: () => number, file: Blob | ReadableStream<Uint8Array> | FormData, boundary?: string) {
  let body: BodyInit;
  if (file instanceof Blob) {
    const form = new FormData();
    form.append("file", file, name);
    body = form;
  } else body = file;
  const data = await send(key, "/openapi/v2/media/upload/binary", undefined, body, boundary);
  const ref = data.data?.download_url;
  if (!ref || typeof ref !== "string" || String(data.code) !== "0") badResponse();
  assertSafeExternalImageUrl(ref);
  return { ref, name, size: size(), seconds: null };
}

function submission(p: H3CreateJobPayload) {
  const entry = catalog.find(x => x.preset.name === p.preset);
  if (!entry || !p.prompt?.trim() || p.workflow_id || p.video) invalid("请选择 RunningHub 视频规格并填写提示词。");
  const { preset, model, ratio } = entry;
  const seconds = p.seconds ?? preset.defaultSeconds;
  if (!preset.durations.includes(seconds)) invalid("当前 RunningHub 规格不支持所选时长。");
  const refs = (urls: string[] = [], max: number) => {
    if (urls.length > max) invalid("参考素材数量超过当前模型限制。");
    for (const url of urls) {
      try { assertSafeExternalImageUrl(url); } catch { invalid("请在 RunningHub 模式重新上传参考素材。"); }
    }
    return urls.length ? urls : undefined;
  };
  const imageUrls = refs(p.images, preset.maxImages);
  const videoUrls = refs(p.ref_videos, preset.maxRefVideos);
  const audioUrls = refs(p.ref_audios, preset.maxRefAudios);
  if (model.text) {
    const opts = model.id === "kling_3" ? { cfgScale: 0.5, sound: true, multiShot: false, shotType: "customize" }
      : model.id === "vidu_q3" ? { style: "general", resolution: model.resolution, audio: true }
      : { resolution: model.resolution, audio: true, promptExtend: true };
    return { path: "/openapi/v2/" + model.path, body: { prompt: p.prompt, duration: String(seconds), aspectRatio: ratio, ...opts } };
  }
  const minimax = model.id === "minimax_h3";
  const mode = imageUrls || videoUrls || audioUrls
    ? (minimax ? "multimodal-to-video" : "multimodal-video") : "text-to-video";
  return { path: "/openapi/v2/" + model.path + "/" + mode,
    body: { prompt: p.prompt, duration: String(seconds), ratio, resolution: model.resolution, imageUrls, videoUrls, audioUrls } };
}

function taskId(data: Result): string {
  if (typeof data.taskId !== "string" || !/^[A-Za-z0-9_-]{1,61}$/.test(data.taskId)) badResponse();
  return "rh_" + data.taskId;
}
function videoUrl(data: Result) {
  if (!Array.isArray(data.results)) return "";
  return data.results.find(item => typeof item?.url === "string" &&
    (/^(?:video(?:\/mp4)?|mp4|mov|webm)$/i.test(item.outputType || "") || /\.(?:mp4|mov|webm)(?:[?#]|$)/i.test(item.url)))?.url || "";
}
function jobOf(data: Result, input?: H3CreateJobPayload): H3UpstreamJob {
  const statuses = new Map<string, H3UpstreamJob["status"]>([
    ["QUEUED", "pending"], ["PENDING", "pending"], ["RUNNING", "running"], ["SUCCESS", "done"],
    ["FAILED", "failed"], ["CANCELED", "cancelled"], ["CANCELLED", "cancelled"],
  ]);
  const status = statuses.get(data.status || "");
  if (!status || (status === "done" && !videoUrl(data))) badResponse();
  return {
    id: taskId(data), status, preset: input?.preset || "", prompt: input?.prompt || "", workflow_id: "",
    width: null, height: null, seconds: input ? input.seconds ?? defaultSeconds(input.preset) : null, sampler_steps: null, interpolate: null,
    progress: "", error: status === "failed" ? "RunningHub 生成失败，请到官网核对任务" + shortCode(data.errorCode) : "",
    has_video: status === "done", has_poster: false, created_at: input ? new Date().toISOString() : "",
    started_at: "", finished_at: "", client_request_id: "",
  };
}
export function normalizeTaskId(raw: string): string {
  const value = raw.trim();
  const bare = value.startsWith("rh_") ? value.slice(3) : value;
  if (!/^[A-Za-z0-9_-]{1,61}$/.test(bare)) invalid("RunningHub 任务号格式无效。");
  return "rh_" + bare;
}
async function query(key: string, id: H3JobId) {
  if (typeof id !== "string" || !/^rh_[A-Za-z0-9_-]{1,61}$/.test(id))
    throw new H3ApiError(409, "h3_account_mismatch", "请切换回创建此任务时使用的接口。");
  const data = await send(key, "/openapi/v2/query", { taskId: id.slice(3) });
  if (taskId(data) !== id) badResponse();
  return data;
}
export async function getJob(key: string, id: H3JobId) {
  return jobOf(await query(key, id));
}
export function unsupportedCancel(): never {
  throw new H3ApiError(409, "rh_no_cancel", "当前 RunningHub 标准模型未接入取消接口，请到官网核对任务。");
}
export async function inspectJob(key: string, id: H3JobId) {
  const data = await query(key, id);
  const job = jobOf(data);
  const url = job.has_video ? assertSafeExternalImageUrl(videoUrl(data)).href : "";
  return { job, videoUrl: url };
}
export async function media(key: string, id: H3JobId, kind: "video" | "poster", range?: string | null,
  method: "GET" | "HEAD" = "GET", ifRange?: string | null) {
  if (kind === "poster") throw new H3ApiError(404, "no_poster", "该成片没有封面");
  const data = await query(key, id);
  if (!jobOf(data).has_video) throw new H3ApiError(409, "video_not_ready", "成片尚未就绪");
  let target = assertSafeExternalImageUrl(videoUrl(data));
  const headers = new Headers();
  if (range) headers.set("Range", range);
  if (range && ifRange) headers.set("If-Range", ifRange);
  // A result URL can be signed by a different CDN. Never attach the account credential.
  const options = { headers, redirect: "manual", signal: AbortSignal.timeout(120_000) } as const;
  for (let hop = 0; hop < 5; hop++) {
    let res = await fetch(target.href, { ...options, method });
    if (method === "HEAD" && [403, 404, 405, 501].includes(res.status)) {
      await res.body?.cancel();
      res = await fetch(target.href, options);
    }
    if (res.status === 416 || (res.ok && isMediaType("video", res.headers.get("Content-Type")))) return res;
    await res.body?.cancel();
    const location = res.headers.get("Location");
    if (!location || ![301, 302, 303, 307, 308].includes(res.status)) break;
    target = assertSafeExternalImageUrl(new URL(location, target).href);
  }
  throw new H3ApiError(502, "rh_media", "无法读取 RunningHub 成片，请核对官网记录或链接有效期。");
}

// Standard-model submission has no documented client request lookup. Reserve before POST,
// keep an uncertain submission locked, and never write keys or signed URLs into receipts.
type Receipt = { fingerprint: string; id?: string };
const recent = new Map<string, Receipt>();
async function digest(...parts: string[]) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(parts)));
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, "0")).join("");
}
async function receiptKey(key: string, requestId: string) {
  return "runninghub/requests/" + await digest(key, requestId);
}
async function readReceipt(name: string, bucket?: R2Bucket): Promise<Receipt | undefined> {
  if (!bucket) return recent.get(name);
  const saved = await bucket.get(name);
  return saved ? await new Response(saved.body).json() as Receipt : undefined;
}
export async function lookup(key: string, requestId: string, bucket?: R2Bucket) {
  const receipt = await readReceipt(await receiptKey(key, requestId), bucket);
  return { supported: Boolean(bucket || receipt), job: receipt?.id ? await getJob(key, receipt.id) : null };
}
export async function create(key: string, input: H3CreateJobPayload, requestId: string, bucket?: R2Bucket) {
  const { path, body } = submission(input);
  const name = await receiptKey(key, requestId);
  const receipt: Receipt = { fingerprint: await digest(path, JSON.stringify(body)) };
  const reserved = bucket
    ? await bucket.put(name, JSON.stringify(receipt), { onlyIf: { etagDoesNotMatch: "*" } })
    : !recent.has(name);
  if (!reserved) {
    const old = await readReceipt(name, bucket);
    if (old && old.fingerprint !== receipt.fingerprint) invalid("请为新的生成任务使用新的请求标识。");
    if (!old?.id) throw new H3ApiError(409, "rh_uncertain", "这次提交可能已受理，请先核对 RunningHub 任务记录，避免重复付费。");
    const job = await getJob(key, old.id);
    return { job: { ...job, prompt: input.prompt || "", preset: input.preset || "", seconds: input.seconds ?? defaultSeconds(input.preset) }, replayed: true };
  }
  if (!bucket) {
    if (recent.size >= 256) recent.delete(recent.keys().next().value!);
    recent.set(name, receipt);
  }
  let job: H3UpstreamJob;
  try {
    job = jobOf(await send(key, path, body), input);
  } catch (e) {
    if (e instanceof H3ApiError && ["provider_rejected", "invalid_card", "rh_busy"].includes(e.code)) {
      if (bucket) await bucket.delete(name);
      else recent.delete(name);
      throw e;
    }
    if (e instanceof H3ApiError && (e.code === "rh_uncertain" || e.code === "video_uncertain")) throw e;
    throw new H3ApiError(502, "rh_uncertain", "暂时无法确认 RunningHub 是否已接单，请先到官网核对任务，避免重复付费。");
  }
  receipt.id = String(job.id);
  // If the receipt write fails the original lock still blocks accidental resubmission.
  if (bucket) await bucket.put(name, JSON.stringify(receipt)).catch(() => undefined);
  return { job, replayed: false };
}
