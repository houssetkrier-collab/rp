// Refresh only the isolated backend. Run against the pinned rph-h3-worker checkout with pnpm deps installed.
import { createRequire } from "node:module";
import { readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { execFileSync } from "node:child_process";
import { videoCatalog } from "./video-catalog.mjs";
const src = resolve(process.argv[2] || "../rph-h3-worker");
const req = createRequire(join(src, "package.json"));
const { build } = createRequire(req.resolve("wrangler"))("esbuild");
const revision = execFileSync("git", ["-C", src, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const result = await build({
  // Bind the two RP-only adapters without writing to the standalone checkout.
  plugins: [{ name: "rp-video", setup(builder) {
    builder.onResolve({ filter: /^rp-runninghub$/ }, () => ({ path: "runninghub", namespace: "rp" }));
    builder.onResolve({ filter: /^rp-platforms$/ }, () => ({ path: "video-platforms", namespace: "rp" }));
    builder.onResolve({ filter: /^rp-catalog$/ }, () => ({ path: "video-catalog", namespace: "rp" }));
    builder.onResolve({ filter: /^\.\/h3-client\.ts$/ }, args => /[\\/]films\.ts$/.test(args.importer)
      ? { path: "video-client", namespace: "rp" } : undefined);
    builder.onLoad({ filter: /[\\/]src[\\/]films\.ts$/ }, async args => {
      let source = (await readFile(args.path, "utf8")).replace(/\r\n/g, "\n");
      const patch = (from, to, label) => {
        if (!source.includes(from)) throw Error("Missing films.ts patch anchor: " + label);
        source = source.replace(from, to);
      };
      patch(
        "  uploadH3Asset,\n  cancelH3Job,\n} from \"./h3-client.ts\";",
        "  uploadH3Asset,\n  cancelH3Job,\n  describeSource,\n  isExternalBase,\n  normalizeStudioLinkId,\n} from \"./h3-client.ts\";",
        "imports"
      );
      patch(
        "  if (\n    needs.length > 4 ||\n    blobs.length + needs.length + (body.continuity !== false && length > n ? 1 : 0) > maxImages\n  )\n    fail(\"参考图或接拍帧超出预设容量，请减少素材或关闭接拍\");",
        "  if (\n    (preset as { linksOnly?: boolean }).linksOnly &&\n    (blobs.length > 0 || needs.length > 0 || (body.continuity !== false && length > n))\n  )\n    fail(\"该平台仅支持公开图片链接，请移除参考图并关闭接拍\");\n  if (\n    needs.length > 4 ||\n    blobs.length + needs.length + (body.continuity !== false && length > n ? 1 : 0) > maxImages\n  )\n    fail(\"参考图或接拍帧超出预设容量，请减少素材或关闭接拍\");",
        "linksOnly"
      );
      patch(
        "    source: new URL(base).host,",
        "    source: describeSource(base),",
        "sourceHost"
      );
      patch(
        "        (e.code === \"provider_rejected\" ||\n          e.code === \"h3_auth_failed\" ||",
        "        (e.code === \"provider_rejected\" ||\n          e.code === \"invalid_card\" ||\n          e.code === \"rh_busy\" ||\n          e.code === \"invalid_job\" ||\n          e.code === \"h3_auth_failed\" ||",
        "nonChargeErrors"
      );
      patch(
        "    if (op === \"link\" && p.pending.kind === \"video\" && isH3JobId(b.job)) {\n      const i = p.pending.clip,\n        values = bindings(p, i);\n      const s = await unlock(c, r);\n      const job = await getH3Job(s.base, s.card, b.job);\n      if (\n        (job.client_request_id && job.client_request_id !== p.pending.key) ||\n        job.prompt !== values.prompt ||\n        job.preset !== p.clips[i].preset ||\n        p.log.some((x) => String(x.job) === String(b.job))\n      )\n        fail(\"任务与当前分镜不符，无法关联\");\n      p.job = { id: b.job, clip: i, ...values, since: currentTime() };\n      settle(p, \"linked\", b.job);",
        "    if (op === \"link\" && p.pending.kind === \"video\" && (isH3JobId(b.job) || (typeof b.job === \"string\" && b.job.trim().length > 0 && b.job.trim().length <= 512))) {\n      const i = p.pending.clip,\n        values = bindings(p, i);\n      const s = await unlock(c, r);\n      const linkedId = await normalizeStudioLinkId(s.base, s.card, b.job);\n      const job = await getH3Job(s.base, s.card, linkedId);\n      const external = isExternalBase(s.base);\n      if (\n        (job.client_request_id && job.client_request_id !== p.pending.key) ||\n        (!external && (job.prompt !== values.prompt || job.preset !== p.clips[i].preset)) ||\n        p.log.some((x) => String(x.job) === String(linkedId))\n      )\n        fail(\"任务与当前分镜不符，无法关联\");\n      p.job = { id: linkedId, clip: i, ...values, since: currentTime() };\n      settle(p, \"linked\", linkedId);",
        "linkAction"
      );
      return { contents: source, loader: "ts", resolveDir: join(src, "src") };
    });
    builder.onLoad({ filter: /.*/, namespace: "rp" }, async args => ({
      contents: await readFile(new URL("./" + args.path + (args.path === "video-catalog" ? ".mjs" : ".ts"), import.meta.url), "utf8"),
      loader: "ts", resolveDir: join(src, "src")
    }));
  } }],
  stdin: {
    contents: [
      'export { studio, studioReady } from "./src/films.ts";',
      'export { H3ApiError } from "./src/h3-client.ts";',
      'export * as rh from "rp-runninghub";',
      'export * as video from "rp-platforms";',
      'export { provider, models } from "./src/providers.ts";',
      'export { standalone } from "./src/standalone.ts";'
    ].join("\n"),
    resolveDir: src, loader: "ts"
  },
  absWorkingDir: src, platform: "browser", target: "es2022", charset: "utf8",
  format: "iife", globalName: "RPFilmStudio", bundle: true, write: false
});
const bundle = result.outputFiles[0].text.replace("/__h3/addon.js", "/h3-video.js")
  .replace(/^  var (COOKIE_MAX_AGE_SEC|MAX_VIDEO_BYTES|MAX_POSTER_BYTES|textEncoder2) = .*;\n/gm, "")
  .replace("需设置 ACCESS_TOKEN", "需设置 RP_SYNC_PASSWORD 或 H3_ACCESS_TOKEN");
const file = new URL("../page/_worker.js", import.meta.url);
const worker = await readFile(file, "utf8");
const from = "// BEGIN RP FILM STUDIO", to = "// END RP FILM STUDIO";
if (worker.indexOf(from) < 0 || worker.indexOf(to) < worker.indexOf(from)) throw Error("Missing bundle markers");
await writeFile(file, worker.slice(0, worker.indexOf(from)) + from +
  "\n// Generated via scripts/import-studio.mjs from houssetkrier-collab/rph-h3-worker@" + revision +
  "\n" + bundle + worker.slice(worker.indexOf(to)));

// Keep the deployed drawer self-contained, including offline copies.
const drawer = new URL("../page/h3-video.js", import.meta.url);
const ui = await readFile(drawer, "utf8");
const start = "/* RP_VIDEO_CATALOG */", end = "/* END_VIDEO_CATALOG */";
if (!ui.includes(start) || !ui.includes(end)) throw Error("Missing RP video catalog markers");
await writeFile(drawer, ui.slice(0, ui.indexOf(start)) + start + "\n  const videoCatalog = " + JSON.stringify(videoCatalog, null, 2).replaceAll("\n", "\n  ") + ";\n  " + ui.slice(ui.indexOf(end)));
