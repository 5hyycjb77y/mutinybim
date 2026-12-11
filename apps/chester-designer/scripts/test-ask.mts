// Ask the house, end to end in Node, no browser, no key, no network:
//   ~/tools/node-v22.23.5-darwin-arm64/bin/node --import tsx apps/chester-designer/scripts/test-ask.mts [model.json]
// 1. The summary carries no town, coordinates, owner or listing, even from a house that still has them.
// 2. The mock's three options run through house.ts apply(): two land, the one that sets a table on the sofa is refused.
// 3. readAnswer refuses a malformed step in words and caps options and steps.
// 4. The Worker: caps, CORS, origin, signed-in check and the summary guard, against a stubbed Claude and a fake KV.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { boot, House } from "../src/house";
import { summarize, readAnswer, tryOption, privacyScrub } from "../src/ask";
import { mockAnswer } from "../src/ask-mock";
import { roughWords } from "../src/rough-price";

const here = path.dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] ?? path.resolve(here, "../../../../CHESTER-REAL/model/chester-dressed.model.json");
await boot();
let pass = 0; const ok = (what: string) => { pass++; console.log(`  ok  ${what}`); };

// ---- 1. privacy: plant a made-up place, coordinates, an owner and a listing, then summarize ----
const model = JSON.parse(fs.readFileSync(file, "utf8"));
const site = Object.values<any>(model.elements).find(e => e.kind === "site") ?? (model.elements["site-test"] = { id: "site-test", kind: "site" });
site.location = { label: "Fakeburg Heights, Nowhereshire", latitudeDeg: 12.3456, longitudeDeg: -65.4321, elevationMm: 0, timeZoneOffsetHours: 0 };
const room = Object.values<any>(model.elements).find(e => e.kind === "space" && e.bounds?.outline);
room.owner = "Jane Example"; room.listingUrl = "https://listing.example/519";
const firstPart = Object.values<any>(model.elements).find(e => e.kind === "part"); firstPart.mark = "https://photos.example/sofa.jpg";
const h = new House(model);
const s = summarize(h), text = JSON.stringify(s);
for (const bad of ["Fakeburg", "Nowhereshire", "12.35", "65.43", "12.3456", "Jane Example", "listing.example", "photos.example", "http", "latitude", "longitude", "owner"])
  assert.ok(!text.includes(bad), `summary leaked ${bad}`);
ok(`summary (${(text.length / 1024).toFixed(1)} KB) carries no town, coordinates, owner, listing or link`);
assert.ok(s.rooms.length > 3 && s.pieces.length > 5 && s.between.length > 0, "summary has rooms, pieces and walls between rooms");
ok(`summary has ${s.rooms.length} rooms, ${s.pieces.length} pieces, ${s.between.length} shared walls`);
const scrubbed = privacyScrub({ name: "Den at Fakeburg Heights", note: "see www.realtor.example", n: 12.35, lat: 1 }, ["Fakeburg Heights", "12.35"]);
assert.deepEqual(scrubbed, { name: "a room", note: "", n: 0 });
ok("privacyScrub blanks site words, links and coordinate keys");

// ---- 2. the mock's options through Mutiny ----
const clean = new House(JSON.parse(fs.readFileSync(file, "utf8")));
const answer = readAnswer(mockAnswer(summarize(clean), "warm it up and give me somewhere to read"));
assert.equal(answer.options.length, 3);
const tried = [];
for (const [i, o] of answer.options.entries()) {
  const t0 = performance.now(), t = await tryOption(clean, o, answer.shapeErrors.get(i)); tried.push(t);
  console.log(`      ${i + 1}. ${t.ok ? "passes" : "refused"} in ${Math.round(performance.now() - t0)} ms · ${o.pitch}`);
  for (const c of t.changed) console.log(`         changed: ${c}`);
  for (const p of t.problems) console.log(`         worth a look: ${p}`);
  if (t.refused) console.log(`         refused: ${t.refused}`);
  if (t.price) console.log(`         rough: ${roughWords(t.price)} (${t.price.lines.join("; ")})`);
}
assert.ok(tried[0].ok && tried[1].ok, "options 1 and 2 pass Mutiny's check");
assert.ok(!tried[2].ok && /dining table|sofa/i.test(tried[2].refused ?? ""), "option 3 is refused in words");
assert.ok(!/F-|part-|0'-/.test(tried[2].refused ?? ""), "the refusal is in plain words");
assert.ok(tried[1].price && tried[1].price.high > 0, "option 2 has a rough price");
ok("mock options: two pass, the table-on-the-sofa one is refused in plain words, prices are rough ranges");
assert.equal(JSON.stringify(clean.raw), JSON.stringify(JSON.parse(fs.readFileSync(file, "utf8"))), "trying options never touches her house");
ok("trying options leaves her house untouched");

// ---- 3. malformed answers ----
const junk = readAnswer({ options: [{ pitch: "x", actions: [{ do: "explode", piece: "sofa" }] }, { pitch: "y", actions: [] }, { pitch: "z", actions: Array(20).fill({ do: "remove", piece: "tree" }) }, { pitch: "4th" }] });
assert.equal(junk.options.length, 3); assert.equal(junk.options[2].actions.length, 12);
assert.match(junk.shapeErrors.get(0)!, /can't take/); assert.match(junk.shapeErrors.get(1)!, /nothing to do/);
const t0 = await tryOption(clean, junk.options[0], junk.shapeErrors.get(0)); assert.ok(!t0.ok && t0.refused);
const ghost = await tryOption(clean, { pitch: "g", actions: [{ do: "remove", piece: "grand piano" }] }); assert.equal(ghost.refused, "There's no grand piano in the house.");
ok("malformed or impossible steps are refused in words; at most 3 options of 12 steps");

// ---- 4. the Worker, with a stubbed Claude and an in-memory KV ----
const worker = (await import("../worker/ask-the-house.js")).default;
const kv = new Map<string, string>(); const KV = { get: async (k: string) => kv.get(k) ?? null, put: async (k: string, v: string) => void kv.set(k, v) };
const env: any = { ANTHROPIC_API_KEY: "test-key-not-real", MODEL: "claude-sonnet-5-5", ORIGIN: "https://chester.example", DAILY_REQUESTS: "2", DAILY_TOKENS: "100000", MAX_TOKENS: "4000", ASK_USAGE: KV };
let sent: any = null;
globalThis.fetch = (async (_url: string, init: any) => { sent = JSON.parse(init.body); return new Response(JSON.stringify({ stop_reason: "end_turn", usage: { input_tokens: 1200, output_tokens: 300 }, content: [{ type: "text", text: JSON.stringify(mockAnswer(s, "hi")) }] }), { status: 200 }); }) as any;
const call = (body: unknown, headers: Record<string, string> = {}) => worker.fetch(new Request("https://ask.example/ask", { method: "POST", headers: { "Content-Type": "application/json", Origin: env.ORIGIN, "Cf-Access-Jwt-Assertion": "jwt", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }), env);
let r = await call({ request: "open the kitchen", house: s }); let j: any = await r.json();
assert.equal(r.status, 200); assert.equal(j.options.length, 3); assert.equal(r.headers.get("Access-Control-Allow-Origin"), env.ORIGIN);
assert.equal(sent.model, "claude-sonnet-5-5"); assert.equal(sent.max_tokens, 4000); assert.equal(sent.output_config.format.type, "json_schema");
assert.ok(!JSON.stringify(sent).includes("test-key-not-real"), "the key is a header, never in the body");
ok("Worker returns three options, CORS for her origin only, structured output, token cap per answer");
assert.equal((await call({ request: "x", house: s }, { "Cf-Access-Jwt-Assertion": "" })).status, 401);
assert.equal((await call({ request: "x", house: s }, { Origin: "https://evil.example" })).status, 403);
assert.equal((await call({ request: "x", house: { ...s, note: "https://listing.example/519" } })).status, 400);
assert.equal((await call({ request: "x", house: { ...s, latitude: 1 } })).status, 400);
assert.equal((await call("{not json")).status, 400);
ok("Worker refuses: not signed in, another origin, a summary with a link or a coordinate, bad JSON");
r = await call({ request: "again", house: s }); assert.equal(r.status, 200);
r = await call({ request: "third", house: s }); j = await r.json(); assert.equal(r.status, 429); assert.match(j.error, /enough for today/);
ok(`Worker stops at DAILY_REQUESTS (${env.DAILY_REQUESTS}); usage today: ${[...kv.values()][0]}`);
kv.clear(); env.DAILY_REQUESTS = "50"; env.DAILY_TOKENS = "1000";
r = await call({ request: "one", house: s }); assert.equal(r.status, 200);
r = await call({ request: "two", house: s }); assert.equal(r.status, 429);
ok("Worker stops at DAILY_TOKENS");
delete env.ASK_USAGE; assert.equal((await call({ request: "x", house: s })).status, 503);
ok("Worker refuses when the usage store isn't bound (fails closed)");
console.log(`\n${pass} checks passed`);
