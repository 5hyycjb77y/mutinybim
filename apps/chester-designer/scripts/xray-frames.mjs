// Local capture server for the x-ray film: serves the built app (dist/), the film's scene (xray-scene.json from
// xray-scene.mts) and the in-page driver, and writes whatever the driver posts (preview frames, text-card PNGs, the
// layer GLBs). Local only (127.0.0.1).
//   node apps/chester-designer/scripts/xray-frames.mjs <port> <work dir: holds xray-scene.json> <out dir>
// GET /xray-scene.json, GET /xray-driver.js; POST /frame?name=<sub/dir/file> with a data: URL body writes <out>/<name>.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, "../dist");
const [port = "5341", work, outArg] = process.argv.slice(2);
if (!work || !outArg) { console.error("usage: xray-frames.mjs <port> <work dir> <out dir>"); process.exit(2); }
const out = path.resolve(outArg);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json", ".wasm": "application/wasm", ".glb": "model/gltf-binary", ".css": "text/css" };
fs.mkdirSync(out, { recursive: true });

http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://x"), p = decodeURIComponent(url.pathname);
  const send = (file, type) => { res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" }); fs.createReadStream(file).pipe(res); };
  if (req.method === "POST" && p === "/frame") {
    const name = path.normalize(url.searchParams.get("name") ?? "frame.png");
    const dst = path.resolve(out, name);
    if (!dst.startsWith(out + path.sep)) { res.writeHead(400); res.end("bad name"); return; }
    const chunks = []; req.on("data", c => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8"), b64 = body.slice(body.indexOf(",") + 1);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.writeFileSync(dst, Buffer.from(b64, "base64"));
      res.end("ok");
    });
    return;
  }
  if (p === "/xray-scene.json") return send(path.join(path.resolve(work), "xray-scene.json"), TYPES[".json"]);
  if (p === "/xray-driver.js") return send(path.join(here, "xray-driver.js"), TYPES[".js"]);
  const file = path.join(dist, p.endsWith("/") ? p + "index.html" : p);
  if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
  send(file, TYPES[path.extname(file)] ?? "application/octet-stream");
}).listen(Number(port), "127.0.0.1", () => console.log(`x-ray capture: http://127.0.0.1:${port}/ (posts → ${out})`));
