// SPDX-License-Identifier: Apache-2.0
// Usage: node tools/mechanisms/generate-corpus.mjs <Neon corpus report .md> > tools/mechanisms/corpus.json
// Pulls the 360-row CSV out of Neon's markdown report, strips the markdown escapes (\+, \-, \_ …)
// before parsing, and writes a typed catalog (see catalog.ts). Neon's text is data, not checked fact.
import { readFileSync } from "node:fs";

const HEADER = "id,name,domain,family,pairs,dof,chain,driver,context,check,class,notes,source";
const unescape = (s) => s.replace(/\\([\\`*_{}[\]()#+\-.!:|<>~=&])/g, "$1");

/** RFC 4180-style split of one line: quoted fields may hold commas and doubled quotes. */
function splitCsv(line) {
  const out = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

/** wikipedia | standards-storefront | government | other, from the source URL alone. */
export function sourceQuality(url) {
  const u = new URL(url), host = u.hostname.replace(/^www\./, ""), path = u.pathname;
  if (host.endsWith("wikipedia.org")) return "wikipedia";
  if (host.endsWith(".gov") || host.endsWith(".mil") || host === "wbdg.org" || host === "legacy.wbdg.org") return "government";
  if (host === "webstore.ansi.org" || host.startsWith("store.")) return "standards-storefront";
  if (host === "asme.org" && path.startsWith("/codes-standards/")) return "standards-storefront";
  if (host === "nfpa.org" && /^\/(codes-and-standards|product)\//.test(path)) return "standards-storefront";
  if (host === "astm.org" && /^\/[a-z]\d/.test(path)) return "standards-storefront";
  return "other";
}

const text = readFileSync(process.argv[2], "utf8");
const lines = text.split("\n").map((l) => unescape(l.replace(/\s+$/, "")));
const start = lines.indexOf(HEADER);
if (start < 0) throw new Error("CSV header not found");
const rows = [];
for (const line of lines.slice(start + 1)) {
  if (!/^M\d{3},/.test(line)) { if (rows.length) break; else continue; }
  const f = splitCsv(line);
  if (f.length !== 13) throw new Error(`${f[0]}: ${f.length} fields`);
  const [id, name, domain, family, pairs, dof, chain, driver, , , cls, notes, source] = f;
  rows.push({
    id, name, domain, family, pairs: pairs.split("+"), dof: Number(dof), chain, driver, class: cls,
    envelopeOverride: notes.includes("[Envelope override"), source, sourceQuality: sourceQuality(source),
  });
}
process.stdout.write(JSON.stringify({ generatedFrom: "FROM-NEON-MECHANISM-CORPUS-2026-12-12.md", rows }, null, 0).replace(/\},\{/g, "},\n{") + "\n");
