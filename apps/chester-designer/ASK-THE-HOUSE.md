# Ask the house

She types what she wants ("warm it up and give me somewhere to read"). The house comes back with up to three options. Each option is a short list of the app's own steps: move, turn, place, finish, remove.

**How an option reaches her:**

1. The app sends her words and a summary of the house to a Cloudflare Worker.
2. The Worker asks Claude and returns the options.
3. The Worker never edits anything.
4. Her browser runs every option on a copy of her house, through `house.ts apply()`: Mutiny's full check of walls, doors, other furniture and everyone's clearances.
5. An option the house refuses is shown with the refusal in plain words ("The dining table sits 9 ⅝ in into the sofa").
6. A passing option shows as a card.

**What a card shows:** the pitch, a plan, what changes, anything new that's worth a look, and a **rough** price.

**What she can do with a card:**
- **Try it** puts the option in an A/B/C slot and walks her into it, facing what changed. It is one Undo step, and **Back to mine** takes it back.
- **Keep** makes the option her design.

The feature is **off** unless the build is given `--ask`:

| Build | What she gets |
|---|---|
| `build.mjs` | No Ask the house tab. This is the hosted default today. |
| `build.mjs --ask mock` | Practice answers from `src/ask-mock.ts`: no key, no network. Two options pass, and one (the dining table set down on the sofa) is refused. Use it for testing. |
| `build.mjs --ask https://<worker>/ask` | The real thing, once the Worker below is deployed. |

## What leaves her browser

`POST <url>`, `Content-Type: application/json`, about 4 KB:

```json
{ "request": "Warm it up and give me somewhere to read",
  "house": {
    "units": "Plan x and y in metres (x east, y north); turn in degrees; …",
    "rooms":   [{ "name": "Family / kitchen", "sqft": 357, "size": "…", "box": [x0, y0, x1, y1], "windows": 3, "doors": 2, "walls": "Soft white paint", "floor": "Oak boards" }],
    "between": [{ "rooms": ["Family / kitchen", "Living / dining"], "length_m": 4.1, "doors": 0 }],
    "pieces":  [{ "name": "sofa", "room": "Family / kitchen", "x": 7.02, "y": 13.41, "turn": 0, "size_cm": [213, 97] }],
    "kinds":   ["Sofa", "Armchair", "…"],
    "swatches": { "walls": ["…"], "floors": ["…"], "pieces": ["…"] },
    "worth_a_look": ["The wall is 3 ⅛ in into the dining table's chair pull-out."] } }
```

**Privacy:** the summary never carries the town, the coordinates, the owner or a listing. There are three locks:
1. `summarize()` never reads the site record.
2. `privacyScrub()` then deletes any key that could hold a place, an owner or a link. It blanks any string that holds a link or an email, or any of the site's own values.
3. The Worker refuses any summary that still carries a link or a coordinate field, and sends nothing to Claude.

`scripts/test-ask.mts` plants a made-up town, coordinates, an owner and listing links in the house. It checks that none of them survives.

The model file itself never leaves her browser.

## What comes back

`{ "reply": "…", "options": [{ "pitch": "…", "actions": [{ "do": "finish", "target": "walls", "room": "Family / kitchen", "swatch": "Warm lime plaster" }, …] }] }`, or `{ "error": "…" }` in plain words.

The Worker trims the answer to at most 3 options of 12 steps. The app checks every step's shape again. A step that doesn't make sense refuses its option in words; it is not dropped silently.

## The Worker: `worker/ask-the-house.js` (not deployed)

- Plain JS, no npm dependencies.
- One `fetch` to the Messages API, with structured output (`output_config.format`, a JSON schema of the steps) and `effort: "medium"`.
- The model is **`claude-sonnet-5-5`** unless `MODEL` says otherwise.
- `FALLBACKS=default` turns on the API's server-side fallback. If Claude declines an ask, the API re-runs it on its recommended model in the same call, under the `server-side-fallback-2026-07-01` beta header. Set `FALLBACKS=off` to drop it.

### Names

| Kind | Name | What it is |
|---|---|---|
| Secret | `ANTHROPIC_API_KEY` | Mike's key. Set it with `wrangler secret put`. Never in the repo, the app or `dist/`. |
| KV binding | `ASK_USAGE` | Today's asks and tokens, under the key `usage:YYYY-MM-DD` (UTC), kept 3 days. **Without it every ask is refused (503).** |
| Var | `ORIGIN` | The Pages origin, e.g. `https://chester-designer.pages.dev`. Any other `Origin` gets 403. |
| Var (cap) | `DAILY_REQUESTS` | Asks per day. **Defaults to 0, which refuses every ask: Mike sets it.** |
| Var (cap) | `DAILY_TOKENS` | Input + output tokens per day. **Defaults to 0: Mike sets it.** |
| Var | `MAX_TOKENS` | The ceiling for one answer, thinking included (default 4000). |
| Var | `MODEL` | Default `claude-sonnet-5-5`. |
| Var | `FALLBACKS` | `default` (default) or `off`. |
| Var | `REQUIRE_ACCESS` | Leave it unset. `off` only for a local `wrangler dev`. |

**How the caps work:**
- When a cap is reached, she sees "The house has thought enough for today. Ask again tomorrow." (429).
- An ask is counted before Claude is called, so failed asks count too.
- Tokens are added after each answer.
- KV is eventually consistent, so two asks in the same second can both get in. That's fine for a cap of this kind; it is not a billing guarantee.
- Also set a monthly spend limit on the key in the Claude Console; that is the hard stop.

**What one ask costs (design, not measured):** about 3–4k tokens in and up to 4k out. On `claude-sonnet-5-5` ($2 / $10 per million tokens) that is about 1 to 5 cents.

| Asks per day | Suggested `DAILY_TOKENS` |
|---|---|
| 40 | 400000 (between about $1 and $4 a day, depending on the in/out split) |

### Deploy (Mike; nothing here has been deployed)

You need `wrangler`, which this Mac doesn't have. Run it on a machine that has it, or `npx wrangler` (`npx` is frozen on this Mac). Run everything from `apps/chester-designer/worker/`.

1. Sign in to Cloudflare:

   ```bash
   npx wrangler login
   ```

2. Make the usage store:

   ```bash
   npx wrangler kv namespace create ASK_USAGE
   ```

   Copy the `id` it prints into `wrangler.toml`, replacing `REPLACE-with-the-id-from-wrangler-kv-namespace-create`.

3. In `wrangler.toml`, set:
   - `ORIGIN` to the Pages origin;
   - `DAILY_REQUESTS` and `DAILY_TOKENS` to your caps (e.g. `40` and `400000`).

4. Add the key. Wrangler prompts for it, so it is never on the command line:

   ```bash
   npx wrangler secret put ANTHROPIC_API_KEY
   ```

5. Deploy:

   ```bash
   npx wrangler deploy
   ```

   It prints the Worker's URL, e.g. `https://chester-ask-the-house.<account>.workers.dev`.

6. Put the Worker behind the **same Cloudflare Access application** as the Pages site (Zero Trust → Access → Applications → add the Worker's hostname). The Worker refuses any request without `Cf-Access-Jwt-Assertion`. That header check is only a second lock: Access in front of the Worker is what keeps it private.

7. Rebuild the app with the URL and upload `dist/` as in `DEPLOY.md`:

   ```bash
   ~/tools/node-v22.23.5-darwin-arm64/bin/node apps/chester-designer/scripts/build.mjs --ask https://chester-ask-the-house.<account>.workers.dev/ask
   ```

   The page and the Worker must share the Access sign-in, so she signs in once.

8. Try one ask yourself. In the Cloudflare dashboard, KV → `ASK_USAGE` should show today's `usage:` key, with `requests: 1`.

**To turn it off:** set `DAILY_REQUESTS` to `0` and run `npx wrangler deploy` again, or rebuild the app without `--ask`.

## Testing

The whole flow, in Node, with no key and no network. Claude is stubbed, and KV is in memory:

```bash
~/tools/node-v22.23.5-darwin-arm64/bin/node --import tsx apps/chester-designer/scripts/test-ask.mts
```

It checks:
- the summary's privacy;
- the three mock options through Mutiny (two pass, one is refused in words);
- malformed answers;
- the Worker's CORS, Access, summary guard, both daily caps, and that it fails closed without KV.

In the browser:

```bash
~/tools/node-v22.23.5-darwin-arm64/bin/node apps/chester-designer/scripts/build.mjs --ask mock
```

Then serve it with `scripts/serve.mjs` and open the **Ask the house** tab.

## What's rough, and what's next

- **Prices** come from Mutiny's quantities and a **sample price book** (US $, installed, wide ranges), not the cost kit's party price books.
  - New pieces are counted by Mutiny's takeoff (`takeoffTotals`).
  - Wall and floor areas come from the model's own geometry.
  - The card always says "rough". DESIGNER-ASKS I-11 says what a real finish takeoff needs.
- **Walls can't move yet.** The Worker tells Claude to say so and offer what it can do. Moment 2 (Walls on the table) adds that step.
- **A placed piece is a plain box** in Realistic (DESIGNER-ASKS I-09).
- **Options are whole-house copies in A/B/C**, not hosted branches (DESIGNER-ASKS I-10). The `branches` kit needs a model server, and this app is static.
