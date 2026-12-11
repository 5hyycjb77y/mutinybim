# Tell Mike: her notes, with her design attached

The **Tell Mike** button sits at the end of the bottom bar. She types a note and presses one button. What comes back to
you is one dated file: her note on top, then the same design that **Save to file** writes (the current house and her
options A/B/C).

- **Off by default: a download.** The button reads **Save for Mike**. It downloads `519-chester-note-for-mike-<date>-<time>.json`, and she emails or texts it to you, like Save to file. Nothing leaves her browser on its own.
- **On: straight to you.** Build with a Worker's URL and the button reads **Send to Mike**. It POSTs the same file there. If the Worker can't be reached or says no, the app downloads the file instead and tells her to send it.

```bash
~/tools/node-v22.23.5-darwin-arm64/bin/node apps/chester-designer/scripts/build.mjs --feedback https://chester.<your-domain>/tell
```

**Open file** reads a note file back like any design file, so you see exactly what she saw.

## What the app sends

`POST <url>`, `Content-Type: application/json`, with cookies (`credentials: "include"`, so Cloudflare Access can see
she is signed in):

```json
{ "app": "519-chester-designer", "version": 1, "savedAt": "2026-12-12T15:04:00.000Z",
  "current": { "modelId": "chester", "elements": { "…": "…" }, "connections": [] },
  "options": { "A": { "state": { "…": "…" }, "note": "Sofa by the window", "savedAt": "…" } },
  "note": { "text": "The sofa feels too far from the fire.", "room": "Family / kitchen", "looking": "walking through",
            "sentAt": "2026-12-12T15:04:00.000Z" } }
```

- `note.text` is capped at 5,000 characters in the app.
- The house is the baked one, so it holds no town, coordinates, links or photos. It is about 300 KB, plus each option she keeps (so up to about 1.2 MB).
- Any 2xx counts as sent. Anything else, or no answer, and she gets the file.

## What the Worker needs

1. **Somewhere to keep the notes.** An R2 bucket (for example `chester-notes`) bound as `NOTES`. Each note is one object named by its date, so the bucket reads as a dated list.
2. **A ping to you (optional).** Cloudflare Email Routing's `send_email` binding (`MAIL`) can email you a one-line "New note from 519 Chester" with the note's text. The design stays in R2; the email carries no attachment. It sends only to an address you verified in Email Routing.
3. **Who may call it.** Put it behind the same Cloudflare Access application as the site. The simplest way is the same hostname: put the site on a custom domain and add the Worker as a route on `chester.<your-domain>/tell*`. Access already covers it, and there's no CORS. If the Worker lives on its own hostname, add that hostname to the same Access application, and keep the CORS lines below. The Worker also refuses any request without `Cf-Access-Jwt-Assertion`.
4. **Limits.** Refuse anything over 3 MB. A rate-limiting rule on the route (WAF → Rate limiting rules, say 20 an hour) keeps a leaked link from filling the bucket.
5. **No keys.** It calls no paid API, so there's no secret to hold.

## A Worker that does that (about 35 lines; not deployed)

```js
// tell-mike worker: POST a note file -> R2 (and an optional email ping). Bindings: NOTES (R2), MAIL (send_email, optional).
// Vars: ORIGIN (the site's origin, only if the Worker is on another hostname), MAIL_TO, MAIL_FROM.
import { EmailMessage } from "cloudflare:email";

export default {
  async fetch(req, env) {
    const cors = env.ORIGIN ? { "Access-Control-Allow-Origin": env.ORIGIN, "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type", "Vary": "Origin" } : {};
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    if (req.method !== "POST") return new Response("POST only", { status: 405, headers: cors });
    if (!req.headers.get("Cf-Access-Jwt-Assertion")) return Response.json({ error: "Not signed in." }, { status: 401, headers: cors });
    const body = await req.text();
    if (body.length > 3_000_000) return Response.json({ error: "Too big." }, { status: 413, headers: cors });
    let j; try { j = JSON.parse(body); } catch { return Response.json({ error: "Not a note." }, { status: 400, headers: cors }); }
    if (j?.app !== "519-chester-designer" || typeof j?.note?.text !== "string" || !j.current?.elements)
      return Response.json({ error: "Not a note." }, { status: 400, headers: cors });
    const key = `${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    await env.NOTES.put(key, body, { httpMetadata: { contentType: "application/json" } });
    if (env.MAIL && env.MAIL_TO && env.MAIL_FROM) {
      const text = j.note.text.slice(0, 2000).replace(/\r?\n/g, "\r\n");
      const raw = `From: ${env.MAIL_FROM}\r\nTo: ${env.MAIL_TO}\r\nSubject: New note from 519 Chester\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${text}\r\n\r\nRoom: ${j.note.room ?? "?"}\r\nDesign: R2 ${key}\r\n`;
      try { await env.MAIL.send(new EmailMessage(env.MAIL_FROM, env.MAIL_TO, raw)); } catch { /* the note is kept either way */ }
    }
    return Response.json({ ok: true, key }, { headers: cors });
  },
};
```

`wrangler.toml` for it:

```toml
name = "tell-mike"
main = "worker.js"
compatibility_date = "2026-12-01"
r2_buckets = [{ binding = "NOTES", bucket_name = "chester-notes" }]
send_email = [{ name = "MAIL", destination_address = "<your verified address>" }]
routes = [{ pattern = "chester.<your-domain>/tell*", zone_name = "<your-domain>" }]
[vars]
MAIL_TO = "<your verified address>"
MAIL_FROM = "notes@<your-domain>"
```

To read a note: download the object from R2 (dashboard or `wrangler r2 object get chester-notes/<key> --file note.json`) and use **Open file** in the app.

Turning it on is your call: it's a build flag, and it stays a download until you pass it.
