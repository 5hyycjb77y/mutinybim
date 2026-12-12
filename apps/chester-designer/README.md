# 519 Chester: the designer's app

A photorealistic, plain-language design tool for the interior designer who owns 519 Chester. She designs in pictures and words: rooms, pieces, finishes, light. MutinyBIM keeps the room true underneath: sizes, clearances and clashes.

- It runs on main's realistic viewer (#882): PBR materials, physical sky, cascaded sun shadows, first-person walk, GLB furniture.
- The kernel and its checks run in her browser.
- It is a static site. To build and deploy it, see `DEPLOY.md`.

## What she gets

- **Rooms.** Every room with its size. Pick one to look at it, or **Walk in** to stand in it: W A S D to walk, drag or click to look, Esc to stop. She spawns on an open spot at least 45 cm from any piece, facing the longest view; if the walker drops below the floor it tries the next spot. **Look around** goes back to the orbit view, and **Roof off / on** lifts the roof and ceilings in that view (they are always on while walking).
- **Walls.** Which walls hold the house up, and what opening one up would take. The plan colours every wall: likely holds up the ceiling, might carry some, holds nothing up, and the bedroom's wall that came out once (dashed). Click one, in the plan or the view, for its card: why, in one line, and the beam it would take.
  - **Which walls carry load** (`src/walls.ts`, design-level, unverified): ceiling joists span the short way between the outside walls (a garage counts as outdoors) and a hip roof sits on the outside walls. An inside wall across the joists, where without it they'd span past a 2×6's reach (about 16 ft), is likely bearing. A **The roof** switch flips to trusses, which make inside walls carry little or nothing.
  - **The beam** (`src/beam.ts`): the structural pack's `simpleBeam` over the opening, with the strip of ceiling and roof resting on the wall (half the joist span each side) and a snow + dead load she can see and change (40 + 25 lb/sq ft to start). It picks the cheapest common beam (doubled 2×8s up to triple LVLs) that passes bending, shear, L/240 sag and L/360 under snow, and says what each end puts on its post.
  - **Take it out:** the wall and its doors go through `house.ts apply()`, the rooms it joined become one under one ceiling, and a bearing wall gets its beam as a part, just above the ceiling (up in the attic, so the ceiling stays flat). The card shows before and after plans, the loads, the beam, and a price through the kernel's cost kit (`src/price.ts`, a ballpark rate list held only in her browser). **Walk the room** stands her back from the opening. Every card says "Needs an engineer's stamp and a permit before anyone cuts."
  - **Put it back:** the bedroom's old wall goes back and the room splits in two.
- **Kitchen.** The U as built (sink under the north window, range and fridge on the east wall, a peninsula to the family room), then **Make it real cabinets**: every cabinet, appliance, counter and wall cabinet goes in as a real Mutiny part through `house.apply()`, so Mutiny checks it (on the first try it caught the sink run 0.9 in too long, so the run re-flows before it lands).
  - **Cabinets** on 3 in steps (oak face-frame) or a flat-pack line on metric frame sizes. Appliances by (sample) model number: `RNG-30-SI`, `RNG-36-GS`, `REF-30-TF`, `DW-24-BI`.
  - **Swap to a 36 in range** re-flows the run: the nearest cabinet steps down on its own sizes (the 18 in drawer base becomes 12 in), a filler strip takes what the steps can't, and Mutiny checks the result. Click any piece in a drawing or the view to change its width or model.
  - **How it works** (`src/kitchen.ts`, design guidance, not a code check): the work triangle (each leg 4–9 ft, 13–26 ft in all), landing space (sink 24 + 18 in, range 15 + 12, fridge 15 on the handle side), aisles (42 in, 48 for two cooks), the walk past the peninsula (36 in), the dishwasher within 36 in of the sink, and door, drawer and appliance swings that hit each other.
  - **Elevations** draw themselves from the model: each run as she'd stand in front of it, with the window, the uppers and hood, and the widths. Pieces the checks flag are outlined.
  - **A rough price** through the cost kit (`priceKitchen`, ballpark rates held in her browser): cabinets, counter, appliances.
- **Circuits.** Mapping the house's existing electrical on a phone, then asking what it can take (`CHESTER-CIRCUITS-README.md` beside `CHESTER-REAL/`). Every answer is a "design check — your electrician decides".
  - **Panel:** the breakers as the door labels them (number, amps, 1- or 2-pole, GFCI/AFCI/tandem), spaces used and free.
  - **Flip a breaker:** pick one, then tap everything on the plan that went dead; tap an empty spot to add what the plan lacks (kind, height, room).
  - **Circuits:** per breaker, the rooms, devices, load, % of the breaker and the watts left under 80 %, with plain check items (counter receptacles, GFCI, AFCI, shared neutrals, dedicated loads sharing).
  - **House load:** CEC Rule 8-200(1)(a) against the 125 A service, line by line, with its assumptions editable.
  - **What if:** a fixture or appliance in a room (laundry buttons for heat-pump and electric dryers, a laundry receptacle, a washer circuit): which circuit could take it, or the new circuit it needs, the panel spaces and the service after.
  - Kept on the phone; Save map / Open a map; Send the map to Mike; Save to file and Tell Mike carry it too. `scripts/circuits-bake.mts` folds a map into a model copy as Mutiny electrical elements.
- **Pieces.** Drag any piece in the view to move it. Turn it a quarter, take it out, or **Find it a better spot**.
- **Does it fit?** Pick a piece (sofa, beds, tables, sideboard, U-desk, or any size you type in cm). Pick the room it needs in front and the room it goes in. The house tries every spot on a 20 cm grid at every quarter turn. Each try runs Mutiny's full check for that piece: walls, doors, other furniture, everyone's clearances and its own. The answer is a plan with every spot that works and the best one marked: back to a wall, or in the middle for a table. **Put it there** places it as a real Mutiny part. About 2 s for a big room.
- **Finishes.** Swatches on the architecture add-on's real PBR materials, each a single kernel command:
  - the walls of the chosen room: the face that looks into that room;
  - the room's floor (per room in the dressed model; if the room shares one big slab, the panel says the floor is shared with other rooms);
  - any selected piece.
- **Light.** A time-of-day and time-of-year scrub. The sun moves through the realistic sky and shadows.
- **Options A / B / C.** Keep up to three versions. **Side by side** shows their plans and what each still has to look at. **Open** one to keep working on it.
- **Undo, Redo, Start over.**
- **Save to file, Open file.**
- **Render this view.** One file of exactly what she sees, with the camera and the Light tab's sun inside, for a path-traced still on Colab: a draft in seconds, the final in minutes, by day, at dusk and with the lights on. After a wall comes out, **Render before and after** saves both from the same camera. See `RENDER.md`.
- **Tell Mike.** A note plus her design as it stands, in one dated file she emails or texts. Built with `--feedback <url>`, it goes straight to Mike's Worker instead (`FEEDBACK.md`).

Every change is checked before it lands. A move, a turn or a new piece that makes a new clash or squeezes a clearance is refused, and the refusal comes back in plain words: "That doesn't fit · The sofa sits 1 9/16 in into the trestle top." She can still **Do it anyway**. Problems the house already had are listed under **Worth a look**.

No BIM words reach her. Marks, kernel names and `0'-4 1/2"` become "the sofa", "the wall" and "4 ½ in" (`src/words.ts`).

## How it's built

| File | What it does |
|---|---|
| `src/house.ts` | The kernel in the browser. It ports the import-mutiny kit to main: `apply()` runs commands on a copy, checks with `evaluateClashReport`, and lands them only if nothing new touches what moved. It also holds undo and redo, and the piece builder. |
| `src/fit.ts` | Does it fit? The sweep checks one piece only (`ids: [piece]`), which is fast. |
| `src/finishes.ts` | Swatches; which face of each wall looks into a room (the viewer's own side rule); the slab under a room. |
| `src/sun.ts` | Sun position from a 5° latitude band in sun time. Realistic mode takes its sun from a named preset, so the scrub sets that preset's angles. |
| `src/words.ts` | Plain words. |
| `src/plan.ts` | The small drawn plans. |
| `src/walls.ts` | Which walls carry load: a design-level call per wall from the plan. Pure, tested. |
| `src/kitchen.ts` | The kitchen: the catalogue, re-flowing a run on its sizes, the checks, the elevations. Pure, tested. |
| `src/kitchen-model.ts` | Chester's three runs, a Mutiny part per piece, the kitchen read back out of the model, its price. |
| `src/circuits.ts` | Circuits: the map, per-circuit loads and flags, the CEC 8-200 house load, what-ifs, Chester's seed. Pure, tested. |
| `src/circuits-ui.ts` | The Circuits tab. |
| `src/circuits-model.ts` | A map as Mutiny commands: the panel, device parts, a service link per breaker. |
| `scripts/circuits-bake.mts` | Fold an exported map into a copy of the house and run Mutiny's electrical check on it. |
| `src/beam.ts` | The beam over an opening, sized with `simpleBeam`. Pure, tested. |
| `src/price.ts` | The beam's ballpark price through the kernel's cost kit. |
| `src/chester.ts` | What the app knows that the model doesn't: the bedroom's old wall. |
| `src/store.ts` | IndexedDB, Save and Open file. |
| `src/render-job.ts` | Render this view: packs the job (camera, sun, moods, rooms) into the viewer's GLB. Pure, tested. |
| `scripts/render/` | The Colab runner and its Blender script (`RENDER.md`). |
| `src/feedback.ts` | Tell Mike: the note box, the dated file, the optional POST. |
| `scripts/fix-model.mts` | F1: puts the sofa back on its photo spot and reports Mutiny's check before and after. |
| `src/ask.ts` | Ask the house: the summary that goes to the Worker (with the privacy scrub), reading its answer, and trying each option on a copy through `apply()`. |
| `src/ask-mock.ts` | The practice answers for `--ask mock`. |
| `src/rough-price.ts` | A rough price for an option: Mutiny's takeoff and geometry, a sample price book. |
| `src/presets.ts` | The kinds of piece she can name (Does it fit? and Ask the house). |
| `worker/` | The Ask the house Cloudflare Worker and its `wrangler.toml` (not deployed). |
| `scripts/test-ask.mts` | Ask the house end to end in Node: privacy, the mock options through Mutiny, the Worker's caps. |
| `scripts/build.mjs` | Bake, strip, attach GLBs, bundle, privacy check. |
| `scripts/privacy.mjs` | The check. It can also run alone on any `dist/`. |
| `scripts/serve.mjs` | A plain static server for testing. |
| `scripts/walls-report.mts` | Every wall's call and the beams, in the terminal. |
| `scripts/kitchen-smoke.mts` | Build the kitchen, swap the range, switch to flat-pack, all through `apply()` in Node. |
| `scripts/walls-smoke.mts` | Take the demo walls out in Node. |
| `scripts/smoke.mts` | The kit end to end in Node: `node --import tsx apps/chester-designer/scripts/smoke.mts <model.json>`. |

## Privacy

The baked house carries no town, coordinates, owner names, listing links or photos.

- `build.mjs` deletes the site's location record. It also deletes any string holding a link, an embedded image, or any part of the site's place name or coordinates. It reads those values from the source model, so they are never written into this repo.
- For the sun, the app gets only the latitude rounded to 5°, which says nothing about where the house is.
- `privacy.mjs` then scans every file in `dist/`, including the GLBs' JSON, and fails the build if any of those values, a coordinate field, a link or embedded image in the house, or any image file remains.
- "519 Chester" is the only name it shows.

## Gaps found in #882 (engine-shaped; candidates for the upstream shortlist)

1. **Walk mode and teleport.** `ModelViewer3D.teleportCamera` called while walking calls `gameWalk.stop()`. Its exit hook runs `finishGameWalk()`, so walk mode switches off, and then the walker restarts half on (`active` true while `gameWalkOn` is false). Called while orbiting, it flies there, and a walk started mid-flight starts in the wrong place, even below the floor. The app works around it (`walkInto` in `src/app.ts`).
2. **No free sun in realistic mode.** The realistic pipeline reads its sun from `SCENE_LIGHTING_PRESETS[preset]`, and `setSun()` only moves the legacy light, which CSM zeroes. The app sets the active preset's angles at runtime. A `setSunAngles(az, el)` would be cleaner.
3. **Draco decoder from a CDN** (lane 2 also found a Draco worker bug: esbuild `keepNames` wraps three's `DRACOWorker` in `__name`, so the editor's minified build can't decode; this app is bundled without `keepNames`). `VisualAssetManager.configureDecoders` defaults to gstatic. The viewer has no option to pass a path, so the app patches the prototype to use its own `/draco/`.

## Not done yet

- **Ask the house** is behind a build flag and off in the hosted build. `--ask mock` gives practice answers with no key; the Worker (`worker/`, not deployed) and its deploy steps are in `ASK-THE-HOUSE.md`.
- The build takes `chester-dressed` when present (roof, 11 ceilings, per-room floors), else `chester-base`.

## Model notes (F1, 11 Dec)

- **Fixed by `scripts/fix-model.mts`.** The 8 Dec house had the sofa dragged 4 ft 5 in west, through the walk-in closet's 4 ½ in south wall and into the closet (that was the "4 ½ in into a wall"). The script puts it back on its photo spot (`chester-family.ts`, x 23 ft on the cedar wall), 12 mm off the wall, and stops if anything else sits in a closet. Mutiny's check went from 3 things worth a look to 1.
- **The room names are right.** "Family / kitchen" is the north room with the hearth, the kitchen U and the pocket door from the entry; the sofa, chair, coffee table and dining table are its furniture in the 7 Dec photos. "Living / dining" (the south bay) holds only the trestle because nobody has furnished it yet.
- **Left for her:** the wall is 3 ⅛ in into the dining table's chair pull-out. That is the table where the photos have it, so it is a design call, not a model fault.
- A walk spawned between the coffee table and the tub chair fell through to y −2.3 m (no floor collider there). The app avoids furniture now, but the gap may be worth a look in the viewer.

### Apply dated Tape readings locally

Use the Tape tab's version 1 JSON export and a native model export with the same model ID.
Keep the tape, model, and bindings private. Preview first, then save to a **new** file:

```sh
node --import tsx apps/chester-designer/scripts/apply-tape.mts tape.json model.json --dry-run
node --import tsx apps/chester-designer/scripts/apply-tape.mts tape.json model.json measured.model.json
```

The report shows before, tape and after in mm. The latest reading for each measurement wins;
conflicting latest readings, stale captured dimensions, unknown targets and edits that don't fit
are refused with reasons. Nothing overwrites the input or an existing output. The checks are
for the model edit, not an installation, survey or code approval.

The Tape tab's opening readings bind to the named openings. Other spans (such as the kitchen
sink run or the wall from casing to corner) are **not** automatically full walls or room widths.
When the endpoints really do match, supply `--map bindings.json`, an object keyed by measurement ID.
For example, a synthetic full wall reading might bind as
`{"wall-span":{"elementId":"example-wall","dimension":"wall.length","anchor":"start"}}`.
Wall lengths keep the named end fixed. `space.x` / `space.y` apply only to manually drawn rectangular
Spaces and require `anchor: "min"` or `"max"`; `space.ceiling` changes a Space's declared height;
`ceiling.height` changes a flat ceiling's modeled height above its level. These last two are distinct.
`opening.width` and `opening.height` can bind a native opening by exact ID.

### Changes

Open **Changes** to compare the saved or working design with the house served today and its
initial Circuits map. Expand a group for the full list. The before/now checks compare the
two designs as a whole; they do not isolate one edit. A named finding gets **flagged here**.
A displayed estimate uses the Circuits inputs: adding furniture does not wire it to a panel.
Ceiling checks look at modeled outline validity and height limits, not structural adequacy.
Clearances are the local hard, clearance and dedicated-space findings, not proof of motion.
**Print one-page summary** opens the browser print dialog, including Save as PDF where available.
The page shows counts plus one example per group, not a truncated list pretending to be complete.

To carry applied Tape readings, use the same input files and bindings as above with an output
design file and the optional flag:

```sh
node --import tsx apps/chester-designer/scripts/apply-tape.mts observations.json model.json new-design.json --design
```

Use **Open file** on the new design. Without the flag the default is still a bare model.
The optional design receipts contain only target, dimension, observation date, revision,
model ID and the old/new values. Only matching baseline and current dimensions count.
Earlier bare files do not establish Tape provenance. Entering readings and previewing
a bookcase are not edits. A single edit may appear in both its geometry and Tape groups.
