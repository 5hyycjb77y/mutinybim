# Ask the house: what a Cloudflare Worker needs (ready when Mike decides)

The old play page answered "Ask the house" with `claude -p` on this Mac. The hosted app has no Mac behind it, so the
feature is **off** in the hosted build. The box isn't drawn at all unless the build is given a URL:

```bash
~/tools/node-v22.23.5-darwin-arm64/bin/node apps/chester-designer/scripts/build.mjs --ask https://ask.<your-domain>/ask
```

## What the app sends

`POST <url>`, `Content-Type: application/json`:

```json
{ "question": "Will a 7 ft sofa fit under the front window?",
  "house": { "rooms": [{ "name": "Family / kitchen", "sqft": 357 }],
             "pieces": [{ "name": "sofa", "room": "Family / kitchen", "at": { "x": 5.66, "y": 13.41 }, "turn": 0 }],
             "problems": ["The sofa sits 4 ½ in into the wall."] } }
```

It expects `{ "answer": "..." }` back (or `{ "error": "..." }`). Only the summary goes: the room names, sizes, pieces
and the check's plain words. The model file itself never leaves her browser, and the summary carries no town or
coordinates.

## What the Worker needs

1. **An Anthropic API key that Mike holds.** Store it as a Worker secret (`wrangler secret put ANTHROPIC_API_KEY`). It is never in the app, the repo or `dist/`.
2. **Who may call it.** Put the Worker behind the same Cloudflare Access application as the Pages site. Or check the `Cf-Access-Jwt-Assertion` header, and refuse anything without it.
3. **CORS.** Allow only the Pages origin.
4. **Limits.** Cap the question (about 1,000 characters) and the house summary (about 20 KB). Rate-limit it (for example 30 asks an hour) so a leaked link can't run up the bill.
5. **The model and the words.** A short system prompt: "You are the house at 519 Chester. Answer a designer in plain words; no BIM or CAD terms; sizes in feet and inches with cm; if the house data doesn't say, say so." Pick the model when you turn it on (a current Sonnet is plenty).

## A Worker that does that (about 40 lines; not deployed)

```js
// ask-the-house worker: POST { question, house } -> { answer }. Secrets: ANTHROPIC_API_KEY. Vars: ORIGIN, MODEL.
export default {
  async fetch(req, env) {
    const cors = { "Access-Control-Allow-Origin": env.ORIGIN, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type" };
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    if (req.method !== "POST") return new Response("POST only", { status: 405, headers: cors });
    if (!req.headers.get("Cf-Access-Jwt-Assertion")) return Response.json({ error: "Not signed in." }, { status: 401, headers: cors });
    const body = await req.text();
    if (body.length > 24000) return Response.json({ error: "That's too much to ask at once." }, { status: 413, headers: cors });
    const { question, house } = JSON.parse(body);
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: env.MODEL, max_tokens: 600,
        system: "You are the house at 519 Chester. Answer an interior designer in plain words: no BIM or CAD terms. Give sizes in feet and inches, with cm. Use only the house data given; if it doesn't say, say so.",
        messages: [{ role: "user", content: `House: ${JSON.stringify(house)}\n\nQuestion: ${String(question).slice(0, 1000)}` }],
      }),
    });
    if (!r.ok) return Response.json({ error: "The house couldn't think just now." }, { status: 502, headers: cors });
    const j = await r.json();
    return Response.json({ answer: j.content?.map(c => c.text ?? "").join("").trim() }, { headers: cors });
  },
};
```

Rate limiting is a Cloudflare setting (WAF → Rate limiting rules on the Worker's route), not code.

Turning it on is Mike's call: it spends his API key.
