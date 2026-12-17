# The Car Tower · Moves №181

**Can you get C4 out under B2?** In the High Street garage the two top pallets lift as they shuffle. Both parked positions fit. At peak pickup the tall rack is 130 mm past the underside of the beam. The nominal drawing makes the problem visible; a separate reader checks the witness.

## Run

With the round-26 fork at `99672179e7ae3288f2f5247f7e17f70c55f5b9db`, this folder in `tools/` and workspace dependencies installed:

```sh
node tools/car-tower/build.mjs car-tower.html
node --import tsx tools/car-tower/qa.mjs
# Optional evidence capture: Python Playwright + a WebGL 2 Chromium.
# Set CHROMIUM to the executable if it isn't Playwright's installed browser.
python3 tools/car-tower/browser-qa.py car-tower.html evidence
node --import tsx tools/car-tower/qa.mjs evidence/standard.json evidence/rack.json evidence/graze.json > evidence/native.json
```

Open the generated HTML directly in a modern browser. No server, fonts, model downloads, remote services or runtime package installation. The Three.js licence is inside. A browser worker solves and checks without locking the controls; if local workers are unavailable the same check runs in-page. The browser build resolves only the two used kernel symbols from their native defining files. The Node checks use the ordinary workspace imports instead.

- **Try this:** Roof rack → Beam → Peak. Toggle **C4 box** to distinguish the tested shape from its skin. Drag to orbit, use a mouse wheel or + / − to zoom, arrows to orbit, Home to reset. Try 40, 50 then 60 mm pickup and press **Check travel** each time. The same 2,050 mm car goes Clear → Not proven → Blocked.
- **Play / scrub:** the grid run stops at the chosen contact witness or the end of the verified prefix; an unrestricted scrub is the proposed motion, not a green light. Orange marks one proved contact cell, not the full impact interval or first contact. Green marks the clear prefix. Both parked poses are also checked independently. Other camera programs can play their full travel.
- **Capture:** append `?clip` to play a clean nine-second loop. Escape returns to controls. Use `?clip&frame=3140` (integer ms) for the wide money shot and `?clip&frame=5350` for contact. Every camera move and actuator samples one RAF/performance clock; the clip runs the independent robot program to full lift while C4 reaches peak, holds, then reverses. No simulated motion past impact in the clip. The interactive desk instead synchronizes all stations to the same normalized scrub position.
- **Check the evidence:** Copy JSON hands off precisely the serialized receipt that was reparsed by the second reader. The readonly selection is the fallback. Changes expire the receipt immediately, including in-flight answers. Each reader is called against a fresh reconstruction of the receiving fixture, not just the question found inside a receipt.

## What the cuts prove

All dimensions are invented. This is an edge-only model, not an editor feature or a new solver. Each station has its own local frame. Cameras share a yard for context, not an assertion of a connected end-to-end transport route. The top of the garage, rack, neighbouring envelopes and beam members are independent of the skyline, columns, paint and light rigs. Pit camera sections away the near-side intake.

| ID | Scope and relation | Result in the supplied presets | Existing basis / proposed link |
|---|---|---|---|
| M130 | 4.8 × 1.9 m centred car, 360° against four walls of a 7 m square, gap > 0. Turntable Ø5.5 m. | Clear. Half diagonal 2,581.18 mm; wall gap 918.82 mm at worst orientation. | Catalog envelope override; full-turn native joint graph. Link №181. |
| M129 | Two-stage pit scissor. Deck 0 to 3 m relative to lower landing, both stop offsets ≤ 0.5 mm in absolute value. | Met at both stops. Native scissor also certifies the lowering program and ram range. | Catalog CHAIN/ROLL; scissor and two endpoint sine checks in one graph. Link №181. |
| M127 | Strict gap > 0 against beams and neighbours, both C3 and C4 moving simultaneously. | Clear / Blocked / Not proven as below. | Catalog CHAIN/GEAR/ROLL/WRAP/DOF2; two prismatic frames on one declared quadratic path, plus endpoint graphs. Link №181. |
| M128 | Independent aisle 0–4 m, lift 0–6 m, yaw ±20°, shuttle 0–1.5 m. Carriage, platen, loaded tray against beam and rack, gap > 0. | Full box Clear. Tallest tray: beam margin 250 mm, rack margin 176.9 mm by projected support. | Catalog CHAIN/GEAR/ROLL/WRAP/SPATIAL-ROW. Native M128 paving template. Link №181. |
| M125 | Two-post declared deck stroke ≥ 0 and ≤ 1.9 m. | Met including both limits. | Catalog CHAIN/ROLL/WRAP; prismatic graph with two stops. Link №181. |
| M126 | Four tied strokes with declared 0/1/3/2 mm linear differential take-up at full rise. Six pair differences, absolute value ≤ 4 mm. | Met; 3 mm maximum across all six pairs and the full stroke. | Catalog CHAIN/ROLL/WRAP; four prismatic frames, twelve signed checks. Link №181. |

All six are already **fully** in the pinned catalog. Add toy links only; no coverage upgrade. The graph-census handlist explicitly names M128, not the other five as dedicated fixtures. For those five this model asks the narrower questions above using existing engines. It does not re-certify any gearing, chains, cable wraps, transmission forces, friction, motor capacity, deflection, controls or cross-station transfers. The M126 trim is a declared kinematic law, not calculated cable stretch. No kernel, index, catalog, MCP, script kit, Showcase, editor or user project changes.

## Grid receipt

Three levels, four 2.6 m bays on each, 2.55 m vertical pitch. A4, B2 and C2 are empty at the start (B2 is also the distinct ID on the **overhead beam**). C3→C2 and C4→C3. Nine 4.8 × 1.9 m vehicle boxes; nine 2.16 × 5 m pallets at 120 mm thick. Six I-beams each have independent lower flange, web and cap solids. Beam undersides are 2,100 mm above each deck.

There are 468 endpoint pairs per pose: 18×18 payload/pallet-to-beam checks and 36×4 checks between car/pallet groups. Deck-to-own-car and beam-to-beam are not clearance pairs. The sweep retains all 132 pairs that can change or involve either moving assembly. The remainder are stationary and checked in the parked poses. M127 graph coordinates are metres, with positive Z up. In the renderer [x,y,z] becomes [x,z,−y].

| Preset | Height + pickup | Nominal B2 gap at parked ends | Checked shuffle |
|---|---|---|---|
| Standard | 1,450 + 180 mm | 650 mm | Clear. Whole program; 470 mm at peak. |
| Roof rack | 2,050 + 180 mm | 50 mm | Blocked. Clear prefix 0–7.421875%; one B2/C4 contact cell 25–50%, point (2,600, 0, 7,208) mm. |
| Grazing | 1,920 + 180 mm | 180 mm | Not proven. Clear prefix 0–49.609375%, then “clearance unresolved”. No invented result after the stop. |

The grid uses quadratic Bernstein controls (0,0), (−1.3,2L), (−2.6,0) in metres: shift −2.6t, pickup 4Lt(1−t). Height is the complete car envelope; the tallest height includes a roof load. Sensible edits are 1,450–2,050 mm envelope and 40–260 mm pickup, both in 10 mm steps. The entire box, not a decorative mesh, is declared solid. The contact cell is selected preferentially around maximum pickup; the sample point is checked against each solid, not estimated from pixels.

M129 uses 2,500 mm arms. Datum is 1,250 mm below the basement deck. Base pins 100 mm above datum, platform offset 150 mm. Landing heights 1,250 / 4,250 mm. See `scissor.ts` stage-equality lemma: H = b+nL sin θ+d and ram length = |P−Q|. The M128 template retains the joint ranges, widens tray-and-load to the 4.8 × 1.9 m footprint plus 50 mm tray thickness, and uses an 8.6–8.8 m beam over the aisle. Its rack back starts at 3.3 m. `qa.mjs` includes the analytical comparisons: de Casteljau vs expanded quadratic, Euclid I.47 turntable radius, endpoint maxima for linear strokes, scissor stage and ram equations, and rotated-rectangle support at the yaw limit.

## Reader boundaries

`tideglass.car-tower/1` groups seven native `mutiny.spatial/3` joint graphs, one native `mutiny.spatial/2` paving receipt and one native `mutiny.scissor/1` receipt. These are the formats on the pinned fork, not relabelled copies. The scene's declared SHA-256 includes questions and answers only; its storage seal covers the native evidence too. The native paving split between declared and stored digests is retained. The scissor format's own full-receipt seal is untouched.

The three native mathematical readers import nothing. The scene reconstructs the nine expected questions and dispatches to those readers; it is not a fourth mathematical checker. Native interval arithmetic and solver trigonometry are unchanged. The existing scissor reader, unlike the solver, widens host sin/cos/atan enclosures by eight ULPs. The two-sided landing inequalities are therefore also checked with a pinned scalar graph. Display transforms use browser math for illustration only. No field, certification, first-impact or physical-device claim.
