// RP-specific adapters. No secrets are included in the public settings or in a task URL.
import { H3ApiError, assertSafeExternalImageUrl, isMediaType } from "./h3-client.ts";
import { collectBlob, readChunks } from "./body.ts";
import { videoCatalog } from "rp-catalog";
import type { H3CreateJobPayload, H3UpstreamJob } from "./types.ts";

type Settings = {
  provider: string; baseUrl: string; model: string; times: number[];
  frames: number; ratios: string[]; region?: string;
};
type Profile = { settings: Settings; apiKey: string };
type Data = Record<string, any>;
const catalog: Record<string, any> = videoCatalog;
export const names = Object.keys(catalog);
export const supported = (id: unknown): id is string => typeof id === "string" && Object.hasOwn(catalog, id);
export const cookie = (id: string) => "__h3_video_" + id;
export const route = (settings: Settings) => "video:" + JSON.stringify(settings);
export const matches = (base: string) => typeof base === "string" && base.startsWith("video:");
const settingsOf = (base: string): Settings => JSON.parse(base.slice(6));
const identity = (p: Settings) => [p.provider,p.baseUrl,p.model,p.region || ""];
export const account = (base: string) => JSON.stringify(identity(settingsOf(base)));
export const sourceHost = (base: string) => {
  const p = settingsOf(base);
  try { return new URL(p.baseUrl).host || p.provider; } catch { return p.provider; }
};
export const isPreset = (name: string) => names.some(id => name.startsWith("mp_" + id + "_") && /_(landscape|portrait|auto)$/.test(name));
const str = (raw: unknown) => typeof raw === "string" ? raw.trim() : "";
const utf8 = (text: string) => new TextEncoder().encode(text);
const hex = (data: ArrayBuffer) => Array.from(new Uint8Array(data), x => x.toString(16).padStart(2, "0")).join("");
async function hash(text: string) { return hex(await crypto.subtle.digest("SHA-256", utf8(text))); }
function invalid(message: string): never { throw new H3ApiError(400, "invalid_job", message); }
function upstream(message: string): never { throw new H3ApiError(502, "video_response", message); }
export function safeUrl(raw: string) {
  let url: URL;
  try { url = assertSafeExternalImageUrl(raw); } catch { return invalid("请使用公网 HTTPS 地址，不能包含账号、密码、端口或 IP 地址。"); }
  const host = url.hostname.replace(/\.$/, "");
  if (!host.split(".").every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part)) ||
      /\.(?:internal|local|lan|home\.arpa|onion|localhost)$/i.test(host) || /^\d+(\.\d+){3}$/.test(host))
    invalid("视频服务不接受内网或 IP 地址。");
  return url;
}
const safe = safeUrl;
function endpoint(id: string, raw: string, origin: string) {
  const spec = catalog[id];
  const value = raw || spec.url;
  if (value.length > 420 || /[?#\\]/.test(value)) invalid("请填写不含参数和片段的接口根地址。");
  const url = safe(value);
  if (url.hostname.replace(/\.$/,"") === new URL(origin).hostname.replace(/\.$/,"")) invalid("不能把当前站点作为视频接口。");
  let path = url.pathname.replace(/\/+$/, "");
  // Accept a base URL or the complete submission URL. Never guess a cross-origin URL.
  for (const suffix of [spec.path, ...(id === "runway" ? ["/image_to_video"] : []), ...(id === "vidu" ? ["/img2video"] : [])]) {
    if (suffix && path.endsWith(suffix)) { path = path.slice(0, -suffix.length); break; }
  }
  if (!path) path = spec.url ? new URL(spec.url).pathname.replace(/\/+$/, "") : "/v1";
  if (spec.fixed && (url.origin + path) !== spec.url) invalid("腾讯云签名只用于官方地址。");
  return url.origin + path;
}
export function profile(body: Data, prior: Profile | undefined, origin: string, list = false): Profile {
  const id = body.provider;
  if (!supported(id)) invalid("未知视频服务商。");
  const spec = catalog[id];
  const baseUrl = endpoint(id, str(body.baseUrl), origin);
  const model = str(body.model);
  if (!list && (!/^[a-z0-9_][a-z0-9._:/@+-]{0,159}$/i.test(model) || model.split("/").some(x => !x || x === "." || x === ".."))) invalid("请填写有效的模型 ID，不能填写完整网址。");
  if (!list && id === "replicate" && model.split("/").length !== 2) invalid("Replicate 模型请填 owner/model。");
  if (!list && id === "fal" && !model.includes("/")) invalid("fal.ai 模型请填完整路径。");
  const apiKey = str(body.apiKey) || (prior?.settings.provider === id && prior.settings.baseUrl === baseUrl ? prior.apiKey : "");
  if (!/^[\x21-\x7e]{1,1024}$/.test(apiKey)) invalid("请填写该地址的 API Key，切换地址后需重新输入。");
  if (id === "tencent" && !/^[a-zA-Z0-9_-]+:[^:\s]+$/.test(apiKey)) invalid("腾讯云请填写 SecretId:SecretKey。");
  const times = spec.fixed ? [] : [...new Set<number>((Array.isArray(body.times) ? body.times : spec.times).map(Number))].sort((a,b) => a-b);
  if ((!spec.fixed && !times.length) || times.length > 120 || times.some(n => !Number.isInteger(n) || n < 1 || n > 300))
    invalid("请填写有效秒数，多个时长用逗号分隔。");
  let frames = spec.frames || 0;
  if (id === "openrouter" && Number.isInteger(body.frames)) frames = Math.max(0, Math.min(frames,body.frames));
  if (id === "dashscope" && !/(?:i2v|r2v)/i.test(model)) frames = 0;
  const ratios = (spec.fixed ? ["auto"] : ["16:9","9:16"]).filter(r => !Array.isArray(body.ratios) || body.ratios.includes(r));
  if (!ratios.length) invalid("该模型不提供横屏或竖屏生成，请换一个视频模型。");
  const settings: Settings = { provider: id, baseUrl, model, times, frames, ratios };
  if (spec.fixed && model !== spec.models[0]) invalid("混元接口使用固定的任务类型。");
  if (id === "tencent") {
    settings.region = str(body.region) || "ap-guangzhou";
    if (!/^[a-z]{2}-[a-z0-9-]{2,28}$/.test(settings.region)) invalid("腾讯云地域格式无效。");
  }
  return { settings, apiKey };
}
export function restore(id: string, value: string, origin: string): Profile | undefined {
  if (!value || !supported(id)) return;
  try {
    const { settings, apiKey } = JSON.parse(value);
    if (settings?.provider === id) return profile({ ...settings, apiKey }, undefined, origin);
  } catch { /* malformed or stale cookie */ }
}
export function presets(base: string) {
  const p = settingsOf(base);
  const spec = catalog[p.provider];
  const presets = p.ratios.map(ratio => {
    const vertical = ratio === "9:16";
    const variant = ratio === "auto" ? "auto" : vertical ? "portrait" : "landscape";
    return {
      name: "mp_" + p.provider + "_" + p.model + "_" + variant,
      label: p.model + (ratio === "auto" ? " · 平台默认" : vertical ? " · 竖屏 9:16" : " · 横屏 16:9"),
      family: "direct", inputKind: "text", available: true,
      maxImages: p.frames, maxRefAudios: 0, maxRefVideos: 0,
      durations: p.times, defaultSeconds: p.times[0] || 0, fixedDuration: spec.fixed === true,
      linksOnly: spec.links === true,
      description: spec.label + " · " + (p.frames ? (p.frames > 1 ? "可选首尾帧" : "可选一张首帧") : "仅文字输入") +
        (spec.links ? "，仅限公开图片链接" : "") + "。生成按平台计费。",
    };
  });
  return { presets, source: "platform" };
}
export async function imageRef(base: string, file: Blob, name: string) {
  const p = settingsOf(base);
  if (!p.frames || catalog[p.provider].links) invalid("该规格不支持本地图片，请换用支持上传的模型。");
  if (!/^image\/(png|jpeg|webp)$/i.test(file.type) || !file.size || file.size > 4 * 1024 * 1024)
    invalid("请提供不超过 4 MB 的 JPG、PNG 或 WebP 参考图。");
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i=0;i<bytes.length;i+=16384) binary += String.fromCharCode(...bytes.subarray(i,i+16384));
  return { ref: "data:" + file.type + ";base64," + btoa(binary), name, size: file.size, seconds: null };
}
function mediaRefs(p: Settings, payload: H3CreateJobPayload) {
  const images = payload.images || [];
  if (payload.ref_audios?.length || payload.ref_videos?.length || payload.video || images.length > p.frames)
    invalid("素材类型或数量不符合当前模型规格，请重新选择。");
  for (const ref of images) {
    if (ref.startsWith("data:")) {
      if (catalog[p.provider].links || ref.length > 5600000 || !/^data:image\/(?:png|webp|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(ref)) invalid("此图片无效或该模型需要公开 HTTPS 图片链接。");
    } else safe(ref);
  }
  return images;
}
const apiHeaders = (id: string, key: string): Record<string,string> => {
  if (id === "pixverse") return { "API-KEY": key, "Ai-trace-id": crypto.randomUUID() };
  if (id === "gemini") return { "x-goog-api-key": key };
  const scheme = id === "fal" ? "Key" : id === "vidu" ? "Token" : "Bearer";
  const headers: Record<string,string> = { Authorization: scheme + " " + key };
  if (id === "runway") headers["X-Runway-Version"] = "2024-11-06";
  return headers;
};

// Tencent Cloud TC3 request signing with the Worker's Web Crypto implementation.
async function tencentHeaders(p: Settings, key: string, action: string, body: string) {
  const [secretId, secret] = key.split(":");
  const ts = Math.floor(Date.now()/1000), date = new Date(ts*1000).toISOString().slice(0,10);
  const host = new URL(p.baseUrl).hostname;
  const type = "application/json; charset=utf-8";
  const signed = "content-type;host;x-tc-action";
  const canonical = "POST\n/\n\ncontent-type:" + type + "\nhost:" + host + "\nx-tc-action:" + action.toLowerCase() + "\n\n" + signed + "\n" + await hash(body);
  const scope = date + "/vclm/tc3_request";
  const hmac = async (raw: ArrayBuffer | Uint8Array, msg: string) => {
    const k = await crypto.subtle.importKey("raw", raw, { name:"HMAC", hash:"SHA-256" }, false, ["sign"]);
    return crypto.subtle.sign("HMAC", k, utf8(msg));
  };
  const signing = await hmac(await hmac(await hmac(utf8("TC3"+secret), date),"vclm"),"tc3_request");
  const sig = hex(await hmac(signing,"TC3-HMAC-SHA256\n"+ts+"\n"+scope+"\n"+await hash(canonical)));
  return { "Content-Type":type, "X-TC-Action":action, "X-TC-Version":"2024-05-23", "X-TC-Region":p.region!,
    "X-TC-Timestamp":String(ts), Authorization:"TC3-HMAC-SHA256 Credential="+secretId+"/"+scope+", SignedHeaders="+signed+", Signature="+sig };
}

async function request(p: Settings, key: string, path: string, data?: Data | FormData, extra: Record<string,string> = {}, tcAction = ""): Promise<Data> {
  const target = new URL(p.baseUrl + path);
  if (target.origin !== new URL(p.baseUrl).origin) invalid("接口地址不匹配。");
  const body = data instanceof FormData ? data : data ? JSON.stringify(data) : undefined;
  const headers = tcAction ? await tencentHeaders(p,key,tcAction,String(body))
    : { ...apiHeaders(p.provider,key), ...(typeof body === "string" ? {"Content-Type":"application/json"} : {}), ...extra };
  const res = await fetch(target.href, { headers, method: data ? "POST" : "GET", body, redirect:"manual",
    signal:AbortSignal.timeout(p.provider === "gemini" ? 120000 : 45000) });
  if (!res.ok || !res.body) {
    await res.body?.cancel();
    if (res.status >= 400 && res.status < 500 && ![408,409].includes(res.status)) {
      const why = [401,403].includes(res.status) ? "密钥或权限不正确" : res.status === 429 ? "请求过多或并发已满"
        : res.status === 404 ? "请核对接口地址和模型路径" : res.status === 402 ? "额度不足" : "请检查模型、参数及素材";
      throw new H3ApiError(400,"provider_rejected", "视频平台拒绝请求（HTTP "+res.status+"），"+why+"。");
    }
    upstream("视频服务响应异常（HTTP "+res.status+"），请核对地址和官网记录。");
  }
  const max = p.provider === "gemini" ? 26*1024*1024 : 4*1024*1024;
  const blob = await collectBlob(readChunks(res.body), max, () => new H3ApiError(502, "video_response", "平台响应过大"));
  let obj: Data;
  try {
    // Preserve unquoted long numeric job IDs before JSON.parse rounds them.
    const text = await blob.text();
    obj = JSON.parse(text.replace(/("(?:video_id|task_id|id|job_id|JobId)"\s*:\s*)(\d{16,})(?=\s*[,}])/g,'$1"$2"'));
  } catch { return upstream("视频接口未返回有效 JSON，请核对所选协议及地址。"); }
  if (!obj || typeof obj !== "object") upstream("视频平台响应为空。");
  const problem = obj.Response?.Error || obj.error;
  if (Number(obj.ErrCode) || Number(obj.base_resp?.status_code) || (problem && !obj.id && !obj.status) ||
      (obj.code && ![0,"0",200,"200","Success","success"].includes(obj.code) && !obj.output?.task_id && !obj.task_id && !obj.data?.id && !obj.status)) {
    const code = String(problem?.Code || problem?.code || obj.ErrCode || obj.code || obj.base_resp?.status_code || "");
    const tag = /^[\w.-]{1,42}$/.test(code) && !key.includes(code) ? "（"+code+"）" : "";
    throw new H3ApiError(400,"provider_rejected","平台返回错误"+tag+"，请核对模型权限、额度和输入参数。");
  }
  return obj;
}

export async function models({settings:p,apiKey}: Profile) {
  const path = catalog[p.provider].list;
  if (!path) invalid("该平台未开放统一模型目录，请手填模型 ID。");
  const result = await request(p,apiKey,path);
  const rows = Array.isArray(result.data) ? result.data : result.models;
  if (!Array.isArray(rows)) invalid("模型目录格式不匹配，可手填模型 ID。");
  const items = rows.slice(0,1500).flatMap((row: any) => {
    const id = str(row?.id || row);
    if (!id || id.includes(apiKey) || id.length > 160 || !/^[\w./:@+-]+$/.test(id)) return [];
    if (p.provider !== "openrouter") return [{ id }];
    const times = row.supported_durations?.filter?.((n:number) => Number.isInteger(n) && n > 0 && n <= 300);
    const ratios = row.supported_aspect_ratios?.filter?.((r:string) => ["16:9","9:16"].includes(r));
    if (!times?.length || (ratios && !ratios.length) || (Array.isArray(row.supported_tasks) && !row.supported_tasks.includes("generate"))) return [];
    return [{ id, times, ratios, frames: row.supported_frame_images?.includes("first_frame") ? (row.supported_frame_images.includes("last_frame") ? 2 : 1) : 0 }];
  });
  if (!items.length) invalid("未找到适用模型，可手填 ID 和时长。");
  return { items };
}

// Keep the common video controls separate from the wire format of each provider.
function submission(p: Settings, payload: H3CreateJobPayload, requestId: string) {
  const { provider:id, model } = p;
  const spec = catalog[id];
  const preset = presets(route(p)).presets.find(x => x.name === payload.preset);
  if (!preset || !payload.prompt?.trim()) invalid("视频配置已改变，请刷新后重选模型并填写提示词。");
  const prompt = payload.prompt.trim();
  const duration = payload.seconds ?? preset.defaultSeconds;
  if (!spec.fixed && !p.times.includes(duration)) invalid("该时长不在当前模型的设置中。");
  const images = mediaRefs(p,payload);
  const [first,last] = images;
  const portrait = preset.name.endsWith("_portrait");
  const ratio = portrait ? "9:16" : "16:9";
  const size = portrait ? "720x1280" : "1280x720";
  const frames = images.map((url,i) => ({ type:"image_url", image_url:{url}, role:i ? "last_frame" : "first_frame" }));
  const content = [{type:"text",text:prompt}, ...frames];
  const path = spec.path;
  const common = {prompt,duration,aspect_ratio:ratio};
  const idem = { "Idempotency-Key": requestId };
  switch (id) {
    case "videos": {
      const form = new FormData();
      for (const [field,value] of Object.entries({model,prompt,seconds:String(duration),size})) form.append(field,value);
      if (first) {
        const m = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(first);
        if (!m) invalid("该接口需要上传首帧文件。");
        const bytes = Uint8Array.from(atob(m[2]), ch => ch.charCodeAt(0));
        form.append("input_reference", new Blob([bytes], {type:"image/"+m[1]}), "frame."+m[1]);
      }
      return { path, body:form, headers:idem };
    }
    case "videosjson": return {path,body:{model,prompt,seconds:String(duration),size},headers:idem};
    case "newapi": return {path,body:{model,prompt,duration,image:first,width:portrait?720:1280,height:portrait?1280:720},headers:idem};
    case "openrouter": return {path,body:{model,...common,frame_images:first ? frames.map(({role,...f})=>({...f,frame_type:role})) : undefined},headers:idem};
    case "ark": return {path, body:{model,content,ratio,duration}};
    case "minimax": return {path,body:{model,content,ratio:first ? "adaptive" : ratio,duration,resolution:"768P"}};
    case "dashscope": {
      const modern = /wan2\.7|wan-?3|kling/i.test(model);
      if (/(?:i2v|r2v)/i.test(model) && !first) invalid("当前百炼图生/参考生视频模型需要一张首帧图。");
      const mediaType = /r2v/i.test(model) ? "reference_image" : "first_frame";
      const input = first && modern ? {prompt,media:[{type:mediaType,url:first}]} : {prompt,img_url:first};
      const parameters = /kling/i.test(model) ? {duration,ratio,resolution:"720p"} : modern ? {duration,ratio:first ? undefined : ratio,resolution:"720P"}
        : first ? {duration,resolution:"720P"} : {duration,size:size.replace("x","*")};
      return {path,body:{model,input,parameters},headers:{"X-DashScope-Async":"enable"}};
    }
    case "siliconflow": return {path,body:{model,prompt,ratio,duration,resolution:"768p"}};
    case "vidu": return {path:first ? "/img2video" : path,body:{model,prompt,duration,...(first ? {images} : {aspect_ratio:ratio})}};
    case "pixverse": return {path,body:{model,...common,quality:"720p"}};
    case "tencent":
      if (Array.from(prompt).length > 200) invalid("混元生视频的提示词最多 200 字。");
      return {path,body:{Prompt:prompt,Resolution:"720p"},action:"SubmitHunyuanToVideoJob"};
    case "runway":
      if (model === "gen4_turbo" && !first) invalid("Gen-4 Turbo 需要一张首帧图。");
      return {path:first ? "/image_to_video" : path,body:{model,promptText:prompt,promptImage:first,duration,ratio:size.replace("x",":")}};
    case "luma": return {path,body:{model,prompt,aspect_ratio:ratio,resolution:"720p",duration:duration+"s",
      keyframes:first ? {frame0:{type:"image",url:first},frame1:last ? {type:"image",url:last}:undefined}:undefined}};
    case "grok": return {path,body:{model,...common,image:first ? {url:first}:undefined}};
    case "gemini": return {path,body:{model,input:prompt,background:true,response_format:{type:"video",duration:duration+"s",aspect_ratio:ratio,delivery:"uri"}}};
    case "fal": return {path:"/"+model,body:{...common,duration:model.includes("kling-video") ? String(duration) : duration}};
    case "replicate": return {path:"/models/"+model+"/predictions",body:{input:{...common,image:first}}};
    case "wavespeed": return {path:"/"+model,body:common};
    default: return invalid("请选择支持的视频接口协议。");
  }
}

function queryInput(p: Settings, task: string) {
  const ref = encodeURIComponent(task);
  switch(p.provider) {
    case "openrouter": case "videos": case "videosjson": case "grok": return {path:"/videos/"+ref};
    case "newapi": return {path:"/video/generations/"+ref};
    case "ark": return {path:"/contents/generations/tasks/"+ref};
    case "minimax": return {path:"/query/video_generation/"+ref};
    case "dashscope": case "runway": return {path:"/tasks/"+ref};
    case "siliconflow": return {path:"/video/status",body:{requestId:task}};
    case "vidu": return {path:"/tasks/"+ref+"/creations"};
    case "pixverse": return {path:"/video/result/"+ref};
    case "tencent": return {path:"/",body:{JobId:task},action:"DescribeHunyuanToVideoJob"};
    case "luma": return {path:"/generations/"+ref};
    case "gemini": return {path:"/interactions/"+ref};
    case "fal": return {path:"/"+p.model.split("/").slice(0,2).join("/")+"/requests/"+ref};
    case "replicate": return {path:"/predictions/"+ref};
    case "wavespeed": return {path:"/predictions/"+ref+"/result"};
    default: return invalid("未知查单协议。");
  }
}
function validRawTask(value: string) {
  return /^[A-Za-z0-9._:@+/=-]{1,512}$/.test(value) && value !== "." && value !== ".." && !value.includes("..");
}
function taskID(d: Data) {
  const id = d.output?.task_id ?? d.task_id ?? d.taskId ?? d.Resp?.video_id ?? d.Response?.JobId ??
    d.data?.id ?? d.data?.task_id ?? d.data?.taskId ?? d.id ?? d.request_id ?? d.requestId ?? d.video_id;
  if ((typeof id !== "string" && !Number.isSafeInteger(id)) || !validRawTask(String(id)))
    upstream("平台未返回可识别的任务号，请检查官网记录。");
  return String(id);
}
function hasError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err !== "object") return String(err).trim().length > 0;
  if (Array.isArray(err)) return err.length > 0;
  return Object.values(err as Data).some(v => v !== null && v !== undefined && v !== "" && !(typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length));
}
function statusText(id: string, d: Data) {
  const raw = d.task?.status ?? d.output?.task_status ?? d.data?.status ?? d.status ?? d.state ?? d.task_status ?? d.Response?.Status ?? d.Resp?.status;
  const value = String(raw ?? "").toLowerCase();
  if (id === "pixverse") return value === "1" ? "done" : ["7","8"].includes(value) ? "failed" : "running";
  if (["success","succeed","succeeded","completed","done","ready","complete","finished"].includes(value)) return "done";
  if (["failed","failure","fail","error","rejected","expired","blocked","unknown","incomplete","moderated"].includes(value) || hasError(d.error)) return "failed";
  if (["cancelled","canceled"].includes(value)) return "cancelled";
  if (["pending","submitted","in_queue","queued","created","waiting","wait","queueing"].includes(value)) return "pending";
  return "running";
}
function resultUrl(d: Data) {
  const output = Array.isArray(d.output) ? d.output[0] : d.output;
  const item = d.data?.outputs?.[0] ?? d.outputs?.[0] ?? d.output?.results?.[0] ?? d.results?.[0] ?? d.data?.[0];
  return [d.unsigned_urls?.[0], d.task?.content?.url, d.content?.video_url, d.video?.url, d.video_url, d.videoUrl,
    d.output?.video_url, d.data?.video_url, d.data?.url, d.data?.output?.url, d.data?.output, d.url, d.result?.url, d.result?.video_url,
    d.results?.videos?.[0]?.url, d.videos?.[0]?.url,
    d.assets?.video, d.creations?.[0]?.url, d.Resp?.url, d.Response?.ResultVideoUrl, item?.url, item?.video_url,
    item, output?.url, output, d.video, d.result].find(v => typeof v === "string" && /^https:\/\//i.test(v)) || "";
}
function job(id: string, status: H3UpstreamJob["status"], input?: H3CreateJobPayload, error = ""): H3UpstreamJob {
  return {id,status,error,progress:"",preset:input?.preset || "",prompt:input?.prompt || "",workflow_id:"",
    width:null,height:null,seconds:input?.seconds ?? null,sampler_steps:null,interpolate:null,has_video:status==="done",
    has_poster:false,created_at:input ? new Date().toISOString() : "",started_at:"",finished_at:"",client_request_id:""};
}

const volatileTasks = new Map<string,string>();
async function scope(p: Settings, key: string) {
  return (await hash(JSON.stringify([...identity(p),key]))).slice(0,12);
}
async function localId(p: Settings,key: string,task: string,bucket?: R2Bucket,studio=false) {
  const prefix = await scope(p,key);
  // Studio keeps its own persistent job IDs in D1. Public RP routes require <=64 chars in [A-Za-z0-9_-].
  if (studio || (task.length <= 48 && /^[A-Za-z0-9_-]+$/.test(task))) return "mp_"+prefix+"_"+task;
  const alias = "ml_"+prefix+"_"+(await hash(task)).slice(0,40);
  if (bucket) await bucket.put("rp-video/tasks/"+alias,task);
  if (volatileTasks.size >= 512) volatileTasks.delete(volatileTasks.keys().next().value!);
  volatileTasks.set(alias,task);
  return alias;
}
export async function normalizeTaskId(base: string, key: string, rawId: string) {
  const p = settingsOf(base), value = rawId.trim(), prefix = await scope(p, key);
  if (value.startsWith("mp_" + prefix + "_")) {
    const task = value.slice(16);
    if (!validRawTask(task)) invalid("视频平台任务号格式无效。");
    return value;
  }
  if (!validRawTask(value)) invalid("视频平台任务号格式无效。");
  return "mp_" + prefix + "_" + value;
}
async function original(p: Settings,key: string,id: string,bucket?: R2Bucket) {
  const prefix = await scope(p,key);
  if (id.startsWith("mp_"+prefix+"_")) return id.slice(16);
  if (id.startsWith("ml_"+prefix+"_")) {
    const row = bucket && await bucket.get("rp-video/tasks/"+id);
    const task = row ? await new Response(row.body).text() : volatileTasks.get(id);
    if (task) return task;
    upstream("长任务号映射已失效，请在服务商后台查看。绑定 R2 可保留映射。");
  }
  throw new H3ApiError(409,"h3_account_mismatch","请切回该任务原来的平台、地址、模型和密钥。");
}
async function query(base: string,key: string,id: string,bucket?: R2Bucket) {
  const p = settingsOf(base), task = await original(p,key,id,bucket);
  const q = queryInput(p,task);
  let data: Data;
  if (p.provider === "fal") {
    data = await request(p,key,q.path+"/status");
    if (data.status === "COMPLETED" && !data.error) data = { ...await request(p,key,q.path), status:"completed" };
  } else data = await request(p,key,q.path,q.body,{},q.action);
  const reported = data.task?.id ?? data.output?.task_id ?? data.task_id ?? data.Response?.JobId ?? data.Resp?.video_id ?? data.id;
  if (reported != null && String(reported) !== task) upstream("平台返回的任务编号不匹配。");
  const link = resultUrl(data);
  const publicOpenRouterUrl = p.provider === "openrouter" && Array.isArray(data.urls)
    ? data.urls.find((v: unknown) => typeof v === "string" && /^https:\/\//i.test(v)) || ""
    : "";
  const video = p.provider === "gemini" && Array.isArray(data.steps)
    ? data.steps.filter((s:Data)=>s.type==="model_output").flatMap((s:Data)=>s.content||[]).find((c:Data)=>c.type==="video") : null;
  let geminiUri = "";
  let geminiProtected = "";
  if (typeof video?.uri === "string" && video.uri.trim()) {
    const baseOrigin = new URL(p.baseUrl).origin;
    const rawUri = video.uri.trim();
    const resolved = /^https:\/\//i.test(rawUri) ? new URL(rawUri)
      : new URL(p.baseUrl + "/" + rawUri.replace(/^\/+/, ""));
    if (resolved.origin === baseOrigin && /\/files\/[^/]+$/i.test(resolved.pathname) && !resolved.pathname.endsWith(":download")) {
      resolved.pathname += ":download";
      if (!resolved.searchParams.has("alt")) resolved.searchParams.set("alt", "media");
      geminiProtected = resolved.origin + resolved.pathname;
    } else if (resolved.origin === baseOrigin) {
      geminiProtected = resolved.origin + resolved.pathname;
    }
    geminiUri = resolved.href;
  }
  const state = statusText(p.provider,data);
  const status = state === "running" && (link || publicOpenRouterUrl || geminiUri || video?.data) && !data.status && !data.state ? "done" : state;
  const content = ["videos","videosjson","openrouter"].includes(p.provider);
  const mediaPath = "/videos/"+encodeURIComponent(task)+"/content";
  if (status === "done" && !link && !publicOpenRouterUrl && !geminiUri && !video?.data && !content) upstream("任务完成但未找到视频地址，请检查模型的输出格式。");
  return { p, record:job(id,status,undefined,status === "failed" ? "视频平台处理失败，请到平台核对任务 "+task : ""),
    url:link || publicOpenRouterUrl || geminiUri || p.baseUrl+mediaPath,
    publicUrl: publicOpenRouterUrl || (link && !content && !geminiProtected ? link : ""),
    inline:geminiUri ? undefined : video?.data,
    protectedPath:geminiProtected || (content ? p.baseUrl+mediaPath : "") };
}
export async function inspectJob(base:string,key:string,id:string,bucket?:R2Bucket) {
  const result = await query(base,key,id,bucket);
  let publicUrl = "";
  if (result.record.has_video && result.publicUrl) {
    try { publicUrl = safe(result.publicUrl).href; } catch { /* fall through */ }
  }
  return { job: result.record, publicUrl, queryResult: result };
}
export async function downloadFromQuery(result: Awaited<ReturnType<typeof query>>, key: string, method = "GET") {
  if (!result.record.has_video) throw new H3ApiError(409,"not_ready","视频尚未完成。");
  if (typeof result.inline === "string") {
    const native=(Uint8Array as any).fromBase64;
    const bytes=native ? native(result.inline) : Uint8Array.from(atob(result.inline),ch=>ch.charCodeAt(0));
    const headers={"Content-Type":"video/mp4","Content-Length":String(bytes.byteLength)};
    return new Response(method==="HEAD" ? null : bytes,{headers});
  }
  let target=safe(result.url);
  for(let i=0;i<5;i++) {
    const privateContent=i===0 && target.origin+target.pathname===result.protectedPath;
    const headers=new Headers(privateContent ? apiHeaders(result.p.provider,key) : {});
    const options={headers,redirect:"manual",signal:AbortSignal.timeout(120000)} as const;
    const res=await fetch(target.href,{...options,method});
    if(res.status===416 || (res.ok && isMediaType("video",res.headers.get("Content-Type")))) return res;
    await res.body?.cancel();
    const next=res.headers.get("Location");
    if(!next || ![301,302,303,307,308].includes(res.status)) break;
    target=safe(new URL(next,target).href);
  }
  return upstream("无法下载视频，请在平台核对视频有效期或访问权限。");
}
export async function getJob(base:string,key:string,id:string,bucket?:R2Bucket) {
  return (await query(base,key,id,bucket)).record;
}

type Receipt = { fingerprint:string; id?:string };
const recent = new Map<string,Receipt>();
async function read(name:string,bucket?:R2Bucket): Promise<Receipt|undefined> {
  if (!bucket) return recent.get(name);
  const row = await bucket.get(name);
  return row ? await new Response(row.body).json() as Receipt : undefined;
}
async function receiptKey(p:Settings,key:string,requestId:string) {
  return "rp-video/requests/"+await hash((await scope(p,key))+"\0"+requestId);
}
export async function lookup(base:string,key:string,requestId:string,bucket?:R2Bucket) {
  const old = await read(await receiptKey(settingsOf(base),key,requestId),bucket);
  return {supported:Boolean(bucket||old),job:old?.id ? await getJob(base,key,old.id,bucket) : null};
}
export async function create(base:string,key:string,input:H3CreateJobPayload,requestId:string,bucket?:R2Bucket,studio=false) {
  const p = settingsOf(base);
  const args = submission(p,input,requestId);
  const name = await receiptKey(p,key,requestId);
  const receipt:Receipt = {fingerprint:await hash(JSON.stringify(input))};
  const lock = bucket ? await bucket.put(name,JSON.stringify(receipt),{onlyIf:{etagDoesNotMatch:"*"}}) : !recent.has(name);
  if (!lock) {
    const old=await read(name,bucket);
    if (old && old.fingerprint !== receipt.fingerprint) invalid("相同提交标识的参数不同，请重新创建任务。");
    if (!old?.id) throw new H3ApiError(409,"video_uncertain","这条请求可能已经受理，请先核对官网记录。");
    const record = await getJob(base,key,old.id,bucket);
    return {job:{...record,prompt:input.prompt,preset:input.preset,seconds:input.seconds},replayed:true};
  }
  if (!bucket) {
    if (recent.size >= 256) recent.delete(recent.keys().next().value!);
    recent.set(name,receipt);
  }
  let id:string;
  try {
    const data=await request(p,key,args.path,args.body,args.headers,args.action);
    id=await localId(p,key,taskID(data),bucket,studio);
  } catch(e) {
    if (e instanceof H3ApiError && e.code==="provider_rejected") {
      if (bucket) await bucket.delete(name);
      else recent.delete(name);
      throw e;
    }
    if (e instanceof H3ApiError && e.code==="video_uncertain") throw e;
    throw new H3ApiError(502,"video_uncertain","暂时无法确认视频平台是否已接单，请先核对官网记录，避免重复扣费。");
  }
  receipt.id=id;
  if (bucket) await bucket.put(name,JSON.stringify(receipt)).catch(()=>undefined);
  return {job:job(id,"pending",{...input, seconds: input.seconds ?? p.times[0]}),replayed:false};
}

export async function media(base:string,key:string,id:string,kind:string,range?:string|null,method="GET",ifRange?:string|null,bucket?:R2Bucket) {
  if (kind!=="video") throw new H3ApiError(404,"no_poster","该平台未提供封面。");
  const result=await query(base,key,id,bucket);
  if (!result.record.has_video) throw new H3ApiError(409,"not_ready","视频尚未完成。");
  if (typeof result.inline === "string") {
    const native=(Uint8Array as any).fromBase64;
    const bytes=native ? native(result.inline) : Uint8Array.from(atob(result.inline),ch=>ch.charCodeAt(0));
    const headers={"Content-Type":"video/mp4","Content-Length":String(bytes.byteLength)};
    return new Response(method==="HEAD" ? null : bytes,{headers});
  }
  let target=safe(result.url);
  for(let i=0;i<5;i++) {
    // Send credentials only to the exact provider content resource, never to a redirect or to a CDN.
    const privateContent=i===0 && target.origin+target.pathname===result.protectedPath;
    const headers=new Headers(privateContent ? apiHeaders(result.p.provider,key) : {});
    if(range) headers.set("Range",range);
    if(range && ifRange) headers.set("If-Range",ifRange);
    const options={headers,redirect:"manual",signal:AbortSignal.timeout(120000)} as const;
    let res=await fetch(target.href,{...options,method});
    if(method==="HEAD" && [403,404,405,501].includes(res.status)){
      await res.body?.cancel();
      res=await fetch(target.href,options);
    }
    if(res.status===416 || (res.ok && isMediaType("video",res.headers.get("Content-Type")))) return res;
    await res.body?.cancel();
    const next=res.headers.get("Location");
    if(!next || ![301,302,303,307,308].includes(res.status)) break;
    target=safe(new URL(next,target).href);
  }
  return upstream("无法下载视频，请在平台核对视频有效期或访问权限。");
}
