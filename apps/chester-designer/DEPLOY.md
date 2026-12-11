# Deploying the 519 Chester designer app (for Mike)

The app is a static site: HTML, JavaScript, a few `.wasm` files, the baked house and the furniture GLBs. No server, no
database, no keys. Her edits stay in her browser and come back to you as a file.

## 1. Build `dist/`

From the `chester-app` worktree (branch `claude/chester-app`), with the Node that lives in `~/tools`:

```bash
~/tools/node-v22.23.5-darwin-arm64/bin/node apps/chester-designer/scripts/build.mjs
```

It needs no `npm install`: it uses the repo's own esbuild from `node_modules`.

It does four things:
- picks the newest of `CHESTER-REAL/model/chester-dressed.model.json` (lane 1) and `chester-base.model.json`;
- attaches lane 2's GLBs from `CHESTER-REAL/assets/`;
- bundles the app;
- runs the privacy check.

The last lines say what went in. If the privacy check finds anything, the build stops with exit code 1 and lists what it found.

Options:
- `--model <file>`: bake a particular model.
- `--assets <dir>`: take the GLBs from another folder.
- `--ask <url>`: turn on Ask the house (see `ASK-THE-HOUSE.md`). It is off unless you pass this.
- `--feedback <url>`: Tell Mike posts to your Worker instead of saving a file (see `FEEDBACK.md`). Off unless you pass this.

## 2. Try it on this Mac first

```bash
~/tools/node-v22.23.5-darwin-arm64/bin/node apps/chester-designer/scripts/serve.mjs
```

Open http://127.0.0.1:5241/. It is served exactly as Pages will serve it. It binds to 127.0.0.1 only.

## 3. Cloudflare Pages

Make a Pages project with **Direct Upload**. There is no Git integration: the build needs the shared `CHESTER-REAL` folder, which is not in the repo.

| Setting | Value |
|---|---|
| Upload | the **contents** of `apps/chester-designer/dist/` (`index.html` at the top level) |
| Framework preset | None |
| Build command | none (you upload a built folder) |
| Build output directory | `/` (the uploaded folder itself) |
| Production branch | whatever you like; one deployment is the whole site |

With wrangler, if you'd rather not drag and drop (you would need wrangler installed, which this Mac doesn't have):

```bash
npx wrangler pages deploy apps/chester-designer/dist --project-name chester-designer
```

The site must be served from the **root** of its domain (`https://<project>.pages.dev/`), not a sub-path. The house names its furniture as `/chester/furniture/<piece>.glb` (the path agreed with lane 2).

**Keep it private.** Put the Pages project behind **Cloudflare Access** (Zero Trust → Access → Applications → Self-hosted, the `*.pages.dev` hostname). Use a one-time-PIN policy that allows only her email and yours. The site also sends `X-Robots-Tag: noindex`, but Access is what keeps it private.

## 4. Headers

`dist/_headers` is already in the upload. Pages reads it, and it sets:

| Path | Header |
|---|---|
| `/*.wasm` (`manifold.wasm`, `draco/draco_decoder.wasm`) | `Content-Type: application/wasm` (the browser refuses to stream-compile wasm without it) |
| `/chester/furniture/*.glb` | `Content-Type: model/gltf-binary`, cached for a week |
| `/*.hdr` | `Content-Type: image/vnd.radiance`, cached for a week (none ship today; this is ready for an HDRI sky) |
| `/*.mjs` (the fragments worker) | `Content-Type: text/javascript` |
| `/house.json` | `Cache-Control: no-cache`, so a rebuilt house reaches her on the next load |
| everything | `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow` |

## 5. What she does with it

- She opens the link.
- Her changes are kept in that browser (IndexedDB) on every edit.
- **Save to file** downloads `519-chester-design-<date>.json`, holding the current house and her options A/B/C. She emails or texts it to you.
- **Tell Mike** downloads `519-chester-note-for-mike-<date>.json`: her note plus the same design. Open file reads it too.
- **Open file** reads one back: yours, or hers on another computer.
- The file is a plain Mutiny model plus her options. `current` opens in the full editor or the `mutiny` CLI as it is.

A new deploy doesn't touch what is kept in her browser. She keeps working on her copy. **Start over** brings her the newly deployed house.

## What's in `dist/`

| Item | What it is | Size |
|---|---|---|
| `index.html` | the page | |
| `app.js` + `chunk-*.js` | the app, MutinyBIM's kernel and the realistic viewer | |
| `manifold.wasm` | the solid geometry engine | |
| `fragments-worker.mjs` | the viewer's worker | |
| `draco/` | the furniture's mesh decoder, self-hosted so nothing is fetched from a third party | |
| `house.json` | the baked house (stripped) and a 5° sun band | |
| `chester/furniture/` | 19 GLBs and `LICENSES.md` (CC0 / Apache-2.0, one line per file) | about 19 MB |
| `_headers` | the Pages headers | |

About 36 MB in all.
