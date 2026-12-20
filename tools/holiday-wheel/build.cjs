// SPDX-License-Identifier: Apache-2.0
// Run from the repository root. The output opens directly from disk, offline.
const fs = require("node:fs");
const path = require("node:path");
const esbuild = require("esbuild");
const out = process.argv[2];
if (!out) throw Error("Supply an output HTML path");
let html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
// Only the local preview can opt in to the user's radio directory. No network or autoplay.
if (process.argv[3]) {
  const dir = process.argv[3], id = "chump.06.beep-beep-im-a-bus";
  const catalog = JSON.parse(fs.readFileSync(path.join(dir,"tracks.json"),"utf8"));
  const track = catalog.tracks.find(t=>t.id===id);
  if (track?.explicit !== false || !catalog.stations["site-radio"].tracks.includes(id) ||
      !catalog.stations["chump-fm"].tracks.includes(id) || track.bpm!==145 || track.m4a!==id+".m4a")
    throw Error("Expected the non-explicit dual-listed 145 BPM radio cut");
  const audio = fs.readFileSync(path.join(dir,track.m4a)).toString("base64");
  html = html.replace("<!-- scene -->", '<audio id="radio" preload="auto" src="data:audio/mp4;base64,'+audio+'"></audio><!-- scene -->');
}
const license = fs.readFileSync(path.join(path.dirname(require.resolve("three")), "../LICENSE"), "utf8");
const js = esbuild.buildSync({
  entryPoints: [path.join(__dirname, "scene.ts")], bundle: true, platform: "browser",
  nodePaths: (process.env.NODE_PATH || "").split(path.delimiter).filter(Boolean),
  target: "es2022", minify: true, write: false, legalComments: "inline",
}).outputFiles[0].text;
fs.writeFileSync(out, html.replace("<!-- scene -->", () =>
  "<!-- Three.js\n" + license + "-->\n<script>" + js.replace(/<\/script/gi, "<\\/script") + "</script>"));
