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
