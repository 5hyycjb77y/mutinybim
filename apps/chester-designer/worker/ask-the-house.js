// Ask the house: a Cloudflare Worker. Not deployed: Mike deploys it (ASK-THE-HOUSE.md has the steps).
//
// POST { request, house } -> { reply, options: [{ pitch, actions: [...] }] }
//   request: her words (at most 1,000 characters).
//   house:   the app's summary (src/ask.ts summarize): rooms, sizes, pieces, finishes, the walls between rooms.
//
// The Worker never edits anything and never sees the model file. It asks Claude for up to three options written as the
// app's own actions (move, turn, place, finish, remove); her browser runs each one through Mutiny's check before she
// sees it.
//
// Secret:   ANTHROPIC_API_KEY             (wrangler secret put ANTHROPIC_API_KEY)
// Binding:  ASK_USAGE                     (a KV namespace: today's asks and tokens; without it every ask is refused)
// Vars:     ORIGIN                        (the Pages origin, e.g. https://chester-designer.pages.dev)
//           MODEL                         (default claude-sonnet-5-5)
//           DAILY_REQUESTS, DAILY_TOKENS  (the caps; Mike sets them. Until he does: 0, which refuses every ask)
//           MAX_TOKENS                    (one answer's ceiling, default 4000)
//           FALLBACKS                     ("default" to let the API re-run a declined ask on its recommended model; "off" to skip)
//           REQUIRE_ACCESS                ("off" only for a local `wrangler dev`; otherwise a Cloudflare Access sign-in is required)
// No npm dependencies: plain fetch to the Messages API.

const VERBS = ["move", "turn", "place", "finish", "remove"];
const N = { type: ["number", "null"] }, S = { type: ["string", "null"] };
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "options"],
  properties: {
    reply: { type: "string", description: "One or two plain sentences back to her." },
    options: {
      type: "array",
      description: "Up to three distinct options.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["pitch", "actions"],
        properties: {
          pitch: { type: "string", description: "One line, in a designer's words, that sells the idea." },
          actions: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["do", "piece", "kind", "room", "target", "swatch", "x", "y", "turn"],
              properties: {
                do: { type: "string", enum: VERBS },
                piece: { ...S, description: "move / turn / remove / finish a piece: the piece's name exactly as in the summary." },
                kind: { ...S, description: "place: one of the summary's kinds." },
                room: { ...S, description: "place / finish walls or floor: a room name exactly as in the summary." },
                target: { type: "string", enum: ["walls", "floor", "piece", "none"], description: "finish: what gets the finish; \"none\" for every other step." },
                swatch: { ...S, description: "finish: a swatch name from the summary's list for that target." },
                x: { ...N, description: "move / place: plan x in metres, inside the room's box. place: null lets the house find the best spot." },
                y: { ...N, description: "move / place: plan y in metres." },
                turn: { ...N, description: "turn / place: degrees; 0, 90, 180 or 270." },
              },
            },
          },
        },
      },
    },
  },
};

const SYSTEM = `You are the house at 519 Chester, talking with the interior designer who owns you and is renovating you. She tells you what she wants; you answer with up to three distinct options she can walk into.

Each option is a short list of steps, using only these:
- move a piece to x, y (metres on the plan, inside a room's box);
- turn a piece (0, 90, 180 or 270 degrees; at 0 its front faces +x);
- place a new piece of one of the listed kinds in a room (leave x and y null and the house finds the best spot);
- finish a room's walls, a room's floor, or a piece, with a listed swatch;
- remove a piece.
Use piece names, room names, kinds and swatch names exactly as the summary gives them; set every field a step doesn't use to null (target to \"none\"). You can't move or remove walls, doors or windows yet: if she asks for that, say so in the reply and offer what you can do now.

After you answer, the house's own engineering checks every step: walls, doors, other furniture, everyone's clearances. An option that breaks a rule is shown to her with the reason, so choose spots with room around them. Make the three options genuinely different. Write the reply and pitches in plain words, as a designer would: no BIM or CAD terms, no element ids. Sizes in feet and inches. Use only what the summary says; if it doesn't say, say so.`;

const PRIVATE = /https?:\/\/|www\.|data:image\/|"(lat|latitude|lon|lng|longitude|coord\w*|owner\w*|address|listing\w*|realtor|mls)"\s*:/i;

const today = () => new Date().toISOString().slice(0, 10);
const json = (body, status, cors) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...cors } });

/** Cut Claude's answer to the app's shape: at most three options, twelve steps each, known verbs and fields only. */
export function tidy(answer) {
  const keep = ["do", "piece", "kind", "room", "target", "swatch", "x", "y", "turn"];
  const options = (Array.isArray(answer?.options) ? answer.options : []).slice(0, 3).map(o => ({
    pitch: String(o?.pitch ?? "").slice(0, 160),
    actions: (Array.isArray(o?.actions) ? o.actions : []).slice(0, 12).filter(a => VERBS.includes(a?.do))
      .map(a => Object.fromEntries(keep.filter(k => a[k] !== null && a[k] !== undefined && !(k === "target" && a[k] === "none")).map(k => [k, a[k]]))),
  }));
  return { reply: String(answer?.reply ?? "").slice(0, 400), options };
}

export default {
  async fetch(req, env) {
    const cors = { "Access-Control-Allow-Origin": env.ORIGIN ?? "", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" };
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method !== "POST") return json({ error: "POST only." }, 405, cors);
    if (!env.ORIGIN || req.headers.get("Origin") !== env.ORIGIN) return json({ error: "Not from her app." }, 403, cors);
    if (env.REQUIRE_ACCESS !== "off" && !req.headers.get("Cf-Access-Jwt-Assertion")) return json({ error: "Not signed in." }, 401, cors);
    if (!env.ASK_USAGE || !env.ANTHROPIC_API_KEY) return json({ error: "The house isn't set up to answer yet." }, 503, cors);

    const raw = await req.text();
    if (raw.length > 24000) return json({ error: "That's too much to ask at once." }, 413, cors);
    let body; try { body = JSON.parse(raw); } catch { return json({ error: "The house couldn't read that." }, 400, cors); }
    const request = typeof body?.request === "string" ? body.request.trim().slice(0, 1000) : "";
    if (!request || !body.house || typeof body.house !== "object") return json({ error: "Ask the house something." }, 400, cors);
    // The app strips these before sending; this is the second lock. Nothing that could name the place goes to Claude.
    const house = JSON.stringify(body.house);
    if (PRIVATE.test(house)) return json({ error: "The house summary carried something private, so it wasn't sent." }, 400, cors);

    // Caps: asks and tokens per day (UTC), counted in KV. Unset caps are 0: nothing is spent until Mike sets them.
    const key = `usage:${today()}`;
    const used = JSON.parse((await env.ASK_USAGE.get(key)) ?? '{"requests":0,"tokens":0}');
    if (used.requests >= Number(env.DAILY_REQUESTS ?? 0) || used.tokens >= Number(env.DAILY_TOKENS ?? 0)) return json({ error: "The house has thought enough for today. Ask again tomorrow." }, 429, cors);
    used.requests++;
    await env.ASK_USAGE.put(key, JSON.stringify(used), { expirationTtl: 3 * 86400 });

    const fallbacks = (env.FALLBACKS ?? "default") !== "off";
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json", ...(fallbacks ? { "anthropic-beta": "server-side-fallback-2026-07-01" } : {}) },
      body: JSON.stringify({
        model: env.MODEL || "claude-sonnet-5-5",
        max_tokens: Number(env.MAX_TOKENS ?? 4000),
        system: SYSTEM,
        messages: [{ role: "user", content: `The house:\n${house}\n\nWhat she asks:\n${request}` }],
        output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
        ...(fallbacks ? { fallbacks: "default" } : {}),
      }),
    });
    const j = await r.json().catch(() => null);
    const spent = (j?.usage?.input_tokens ?? 0) + (j?.usage?.output_tokens ?? 0) + (j?.usage?.cache_creation_input_tokens ?? 0);
    if (spent) { used.tokens += spent; await env.ASK_USAGE.put(key, JSON.stringify(used), { expirationTtl: 3 * 86400 }); }
    if (!r.ok || !j) return json({ error: "The house couldn't think just now." }, 502, cors);
    if (j.stop_reason === "refusal") return json({ error: "The house can't help with that one." }, 502, cors);
    if (j.stop_reason === "max_tokens") return json({ error: "The house ran out of room to answer. Try asking for less at once." }, 502, cors);
    const text = (j.content ?? []).filter(c => c.type === "text").map(c => c.text).join("");
    let answer; try { answer = JSON.parse(text); } catch { return json({ error: "The house's answer came back garbled." }, 502, cors); }
    return json(tidy(answer), 200, cors);
  },
};
