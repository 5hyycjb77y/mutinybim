// Frame capture for the bookcase animations: serves the built app (dist/) with a chosen option's house.json, the move
// timeline, and the in-page driver, and writes the PNG frames the driver posts. Local only (127.0.0.1).
//   node apps/chester-designer/scripts/bookcases-frames.mjs <port> <houses dir: house-1.json …> <frames out dir>
// GET /house.json → the selected option's house (POST /select?k=1|A|B|C picks it); GET /travel.json → the timeline
// (CHESTER-REAL/model/bookcases/bookcases-travel.json); GET /bookcases-driver.js → the driver; POST /frame?name=x.png
// with a data: URL body writes <out>/x.png. Then ffmpeg (see BOOKCASES.md) turns the frames into MP4 and GIF.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, "../dist");
const [port = "5317", houses, out, travelName] = process.argv.slice(2); // travelName: bookcases-v2-travel.json for proof v2
const travel = path.resolve(here, "../../../..", "CHESTER-REAL", "model", "bookcases", travelName ?? "bookcases-travel.json");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".json": "application/json", ".wasm": "application/wasm", ".glb": "model/gltf-binary", ".css": "text/css" };
let pick = "1";
fs.mkdirSync(out, { recursive: true });

http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://x"), p = decodeURIComponent(url.pathname);
  const send = (file, type) => { res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" }); fs.createReadStream(file).pipe(res); };
  if (req.method === "POST" && p === "/select") { pick = url.searchParams.get("k") ?? "1"; res.end(pick); return; }
  if (req.method === "POST" && p === "/frame") {
    const name = path.basename(url.searchParams.get("name") ?? "frame.png");
    const chunks = []; req.on("data", c => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8"), b64 = body.slice(body.indexOf(",") + 1);
      fs.mkdirSync(path.join(out, path.dirname(url.searchParams.get("name") ?? "")), { recursive: true });
      fs.writeFileSync(path.join(out, path.dirname(url.searchParams.get("name") ?? "."), name), Buffer.from(b64, "base64"));
      res.end("ok");
    });
    return;
  }
  if (p === "/house.json") return send(path.join(houses, `house-${pick}.json`), TYPES[".json"]);
  if (p === "/travel.json") return send(travel, TYPES[".json"]);
  if (p === "/bookcases-driver.js") return send(path.join(here, "bookcases-driver.js"), TYPES[".js"]);
  const file = path.join(dist, p.endsWith("/") ? p + "index.html" : p);
  if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
  send(file, TYPES[path.extname(file)] ?? "application/octet-stream");
}).listen(Number(port), "127.0.0.1", () => console.log(`bookcases frames: http://127.0.0.1:${port}/ (option ${pick}; frames → ${out})`));
