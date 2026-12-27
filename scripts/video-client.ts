// import-studio.mjs resolves the original H3 client in the pinned studio source tree.
import * as h3 from "./h3-client.ts";
import * as rh from "rp-runninghub";
import * as video from "rp-platforms";
export { H3ApiError, isH3JobId } from "./h3-client.ts";
export const isExternalBase = (base: string) => video.matches(base) || base === rh.base;
export const describeSource = (base: string) => video.matches(base) ? video.sourceHost(base) : new URL(base).host;
export async function normalizeStudioLinkId(base: string, key: string, rawId: unknown) {
  if (video.matches(base)) return video.normalizeTaskId(base, key, String(rawId ?? ""));
  if (base === rh.base) return rh.normalizeTaskId(String(rawId ?? ""));
  if (!h3.isH3JobId(rawId)) throw new h3.H3ApiError(400, "invalid_job", "任务编号无效");
  return rawId;
}
export function fetchH3Presets(...args: Parameters<typeof h3.fetchH3Presets>) {
  if (video.matches(args[0])) return Promise.resolve(video.presets(args[0]));
  return args[0] === rh.base ? rh.presets(args[1], Boolean(args[2] || args[3])) : h3.fetchH3Presets(...args);
}
export function uploadH3Asset(...args: Parameters<typeof h3.uploadH3Asset>) {
  const [base, key, asset] = args;
  if (video.matches(base)) return video.imageRef(base, asset.file, asset.filename);
  return base === rh.base ? rh.upload(key, asset.filename, () => asset.file.size, asset.file) : h3.uploadH3Asset(...args);
}
export function createH3Job(...args: Parameters<typeof h3.createH3Job>) {
  if (video.matches(args[0])) return video.create(args[0], args[1], args[2], args[3], undefined, true);
  return args[0] === rh.base ? rh.create(args[1], args[2], args[3]) : h3.createH3Job(...args);
}
export function getH3Job(...args: Parameters<typeof h3.getH3Job>) {
  if (video.matches(args[0])) return video.getJob(args[0], args[1], String(args[2]));
  return args[0] === rh.base ? rh.getJob(args[1], args[2]) : h3.getH3Job(...args);
}
export async function cancelH3Job(...args: Parameters<typeof h3.cancelH3Job>) {
  // Studio stops tracking subsequent segments when the provider has no remote cancel endpoint.
  if (video.matches(args[0]) || args[0] === rh.base) {
    return {
      id: args[2], status: "cancelled" as const, preset: "", prompt: "", workflow_id: "",
      width: null, height: null, seconds: null, sampler_steps: null, interpolate: null,
      progress: "", error: "", has_video: false, has_poster: false,
      created_at: "", started_at: "", finished_at: "", client_request_id: "",
    };
  }
  return h3.cancelH3Job(...args);
}
export function fetchH3Media(...args: Parameters<typeof h3.fetchH3Media>) {
  const [base, key, id, kind, , range, method, ifRange] = args;
  if (video.matches(base)) return video.media(base, key, String(id), kind, range, method, ifRange);
  return base === rh.base ? rh.media(key, id, kind, range, method, ifRange) : h3.fetchH3Media(...args);
}
