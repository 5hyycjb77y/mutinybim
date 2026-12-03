# Station 9 browser viewer

**Read.** The benchmark README records a known gap in the analytical envelope for four of the five bay doors. The viewer draws all five opening records directly from the public export and leaves the analytical check untouched.

**Ran.** Built `tools/s9-viewer/` on `dot/s9-viewer` from `710702bf73c8e21d1c08f4fe317477a47eff0f6b`, the assigned benchmark revision. Chromium rendered 47 exterior walls, five bay doors, 175 generic MEP segments, and 55 unnamed space footprints.

## Open the viewer

**Design.** Open `index.html` with the adjacent JS files in place, or serve this directory with any static server. The browser needs WebGL and a connection to jsDelivr. Three.js is pinned to `0.160.1` with SHA-384 Subresource Integrity. The mesh is JSON loaded as a classic script, so the viewer needs no build, npm install, or local fetch API.

**Ran.** The tested entry point was `http://127.0.0.1:8769/`, served from the viewer directory using Python 3.12.14.

```bash
python3 -m http.server 8769 --bind 127.0.0.1 --directory tools/s9-viewer
```

**Ran.** Drag and arrow keys orbited the model. Scroll and the zoom button changed the view, and Reset view restored the default. All four layer switches changed rendered pixels. Canvas clicks picked each of the five highlighted doors, as well as a wall, an MEP segment, and a space. Bay buttons selected doors by letter. The inspector showed the element ID, kind, and evidence tag. Hiding Doors cleared the door selection, disabled the bay buttons, and removed doors from picking.

## Data and size

**Read.** The public export and answer key carry the five bay door records and their scheduled dimensions. The benchmark data is CC BY 4.0 and credits the City of Winnipeg and the design team of record.

**Design.** `python3 tools/s9-viewer/convert.py` regenerates `mesh.js` from the digest-pinned export and the answer key. The converter allows exterior wall geometry, the five bay door panels, unnamed space footprints, and selected ventilation centerlines rounded to 250 mm and drawn at a fixed width. MEP has a single generic classification. The asset carries only numeric geometry, a viewer ID, kind, a controlled evidence tag, and a letter for each of the five bays. Semantic source IDs are replaced with opaque viewer IDs. For fields with several evidence tags, the inspector uses the least certain tag. It displays `unrecorded` when the fields used for that geometry supply no recognized tag.

**Ran.** The compressed export matched the answer-key SHA-256. Regeneration was byte-for-byte reproducible. An audit checked the output schema, unique IDs, numeric geometry, allowed evidence tags, and five matching 4.267 × 4.267 m bay panels. Browser requests covered the HTML, the two JS files, and pinned Three.js. I inspected both screenshots of the derived viewer and checked their PNG metadata for embedded text. The local viewer and screenshots use about 0.38 MB. The CDN adds 0.67 MB uncompressed, for about 1.05 MB combined.

## Screenshots

- **Ran.** [Overview with bay door C selected](overview.png)
- **Ran.** [Space and MEP layers with walls and doors hidden](layers.png)

## Browser verification

**Ran.** Chromium 156.0.8078.79 with Playwright 1.62.0 tested the served page at desktop and 390 px mobile widths, including the dark theme. The Cloud browser test context allowed the CDN certificate after the default context reported a certificate-authority error. SRI stayed enabled. Chromium loaded the pinned asset and rejected a substituted response in a separate test, showing the viewer’s load-error message. Node 24.22.3 passed the viewer JavaScript syntax check.

## What I did not check

**Ran.** The managed browser blocked direct `file://` navigation, so browser verification covered the HTTP entry point. It did not cover other browser engines, physical mobile hardware, or the benchmark's analytical and heavy tiers. I used the public export and answer key for evidence and did not inspect the tender PDFs.
