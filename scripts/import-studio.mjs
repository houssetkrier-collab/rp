// Refresh only the isolated backend. Run against the pinned rph-h3-worker checkout with pnpm deps installed.
import { createRequire } from "node:module";
import { readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { execFileSync } from "node:child_process";
const src = resolve(process.argv[2] || "../rph-h3-worker");
const req = createRequire(join(src, "package.json"));
const { buildSync } = createRequire(req.resolve("wrangler"))("esbuild");
const revision = execFileSync("git", ["-C", src, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const result = buildSync({
  stdin: {
    contents: [
      'export { studio, studioReady } from "./src/films.ts";',
      'export { H3ApiError } from "./src/h3-client.ts";',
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
