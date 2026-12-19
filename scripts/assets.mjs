import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
const { Response } = createRequire(import.meta.url)("miniflare");
const files = new Set(["core.js", "client.js", "sync.js", "images.js", "gallery.js",
  "h3-video.js", "gallery.html", "config.json", "adapter/rp-hub-v2.js"]);
export async function assets(request) {
  const name = new URL(request.url).pathname.slice(1);
  if (!files.has(name)) return new Response(null, { status: 404 });
  const type = name.endsWith(".js") ? "application/javascript" : name.endsWith(".html") ? "text/html" : "application/json";
  return new Response(await readFile(new URL("../page/" + name, import.meta.url)), {
    headers: { "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-cache" },
  });
}
