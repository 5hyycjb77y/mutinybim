# The Grain Leg · №178

**Try Too fast first.** The two end speeds both drop a point at 875 mm, well inside the 805–925 mm chute. At the middle setting the point crosses the hood at x = 925 mm, **95.034375 mm above** its crest. Lower the midpoint from 2 to 1.8 m/s and run again. Or keep the speed and move the hood to 980 mm. Either change clears the declared throw.

## Running and filming

Open the supplied **Grain-Leg-178.html** as a local file. No service, network or model downloads. WebGL 2 gives four views; if unavailable, the page shows an explicitly labelled 2D throw and keeps the proof controls. Drag to orbit, wheel to zoom, reselect a station to reset. Changing any input invalidates the displayed answer and disables Copy JSON until **Run checks**. The manual-copy drawer contains exactly the checked string.

- **Play the reel** or append `?clip`: clean 14-second camera sequence. Head pulley (0–5.5 s), terminal (5.5–8.15 s), loader extending (8.15–13.7 s), final hold to 14 s. The cut to the top is intentional. Use one 14-second pass for capture.
- `?clip&at=1.43` locks the release shot; `?clip&at=12.33` locks the hatch shot. Add `&preset=carry` for the overshoot marker. Use `window.grainLeg.seek(frame/fps)` to render a specific time. No motion timers. The proof has no clock input.
- The head runs at 44% display rate, holding the middle speed. The loader follows one illustrative reach/slew diagonal. Its proof covers the complete independent reach × slew rectangle, not just this diagonal.

## Opus handoff

Base `claude/moves-answer` at `99672179e7ae3288f2f5247f7e17f70c55f5b9db`. Local branch `codex/moves-grain-leg`. New files only in `tools/grain-leg/`. No kernel, exports, catalog, generated docs, or package changes. No DCO, upstream PR, publication, or integration here. The loose source files and add-only patch encode the same change; use just one.

The shared round-26 graph census reconfirmed 348 fully covered + 12 declared, but its 58 named cases **do not include** these five. The separate `catalog.ts` / `statusOf` lookup reports all five as fully covered at that pin. Link them to **№178** as examples of the *following limited questions*, with no new census credit:

| Row | Existing basis → question used | Design result | Not established |
|---|---|---|---|
| M242 | CHAIN, GEAR, ROLL, WRAP → ideal equal-radius 1:1 apron, 40 slats | Pitch 247.699 mm; curved chord 236.851 mm > 230 mm slat | Tooth timing, plate-to-plate solid contact |
| M243 | CHAIN, H → one screw lead and concentric radial invariant over 360° | Ø400 mm × 400 mm pitch × 6 m; gap 15 mm ≥ 12 mm | Flexure, runout, product loading |
| M245 | CHAIN, GEAR, WRAP, FLEX → unequal sheaves and bucket corner envelope, plus expressly **declared** point throw | Head / boot / cheek gaps 53.895 / 50.586 / 40 mm > 0; full throw 875–895 mm | Actual grain release, impacts, slip, capacity, straight-leg wall sweep |
| M237 | CHAIN, ROLL, WRAP, FLEX → 40 m centreline, 35° section | Route 81.7593 m ≤ 81.8 m; rise 137.658 mm > 100 mm; width 793.193 mm ≤ 850 mm | Sag, take-up design, bulk or idler dynamics |
| M276 | Native r25-m276 finite rollers, stock, traction, guides + a planar graph for coamings | Both strokes 0–3 m within stop, 15.101283 m per belt; reach 8–14 m × ±14°, minimum four-edge gap ≥ 1.213 m | Transfer gear, arm collision, vessels moving, out-of-plane clearance |

The leg uses 30 m centres and Ø1.0 / 0.8 m drums. A closed run with 157 buckets gives 400.176858 mm pitch rather than nominal 400 mm. The measured-in-model envelope is a rectangular 300 mm wide bucket, 175 mm tangential half-span and 215 mm radial rise. Clearance uses the far corner, not the bucket centre. The illustration is cut away. The native M276 fixture allows at most 4 m of stroke: two serial synchronised 3 m slides supply 6 m, each with its own independent stock, roller lands and loads. The coaming opening is a declared 10 × 10 m rectangle, not a hull survey. The end spout is Ø800 mm at deck level.

## What the second reader accepts

The fixture compiler builds nine native `mutiny.spatial/3` graph questions plus the two existing M276 proofs. No new solver. The zero-import assembly reader uses the unchanged native graph and M276 readers supplied by the host, **not** a callback to the solver. It checks replay against the expected questions derived from the selected fixture, re-derives the answer and the middle observation and checks both seals. The compiler is shared, so algebra mistakes there are not ruled out by replay alone. The independent scalar controls below address this separately.

This is a `tideglass.grain-leg/1` envelope, not a new spatial wire schema. Its declared digest hashes schema, input and answer only, in the spatial/2 separation style. A second digest covers the canonical packet including proofs. Neither is a signature. For a received string use `readRun(JSON.parse(json), expectedFixture)` from `model.mjs`; the trusted fixture must **not** come from that string. A reader accepting a Blocked or Not proven packet has not certified full travel.

The sweep orders *held* releases by u, **not** a single accelerating throw. At each u, v = 1.75 + 4u(1−u)(vMid−1.75) m/s. Launch is horizontal from the top bucket lip at x = 175 mm. Set g = 9.81 m/s² and drop 784.8 mm. No drag or particle interactions. The glowing curve is the point law; visual grain, hull, lamps, deck machinery and dust are not collision geometry.

| Preset | vMid | Midpoint | Native clear prefix in u |
|---|---:|---|---|
| Design | 1.800 | Clear, x = 895 mm | 0–1 |
| Too fast | 2.000 | Blocked: x = 975 mm, over hood | 0–0.14599609375 |
| Too slow | 1.250 | Blocked: x = 675 mm, short of lip | 0–0.0966796875 |
| Graze | 1.875 | Not proven: strict hood boundary unresolved | 0–0.49951171875 |

The last three have an **EMPTY clear prefix for the singleton midpoint**. A failed singleton's directly evaluated point/height interval is a failure witness, not a clearance. The graze supplies no verified midpoint value. The terminal edges are separate successful singleton questions. Prefix ends are conservative subdivisions, not claims to locate first contact. Equality at the nominal 12 mm screw gap likewise remains unresolved when outward intervals straddle the threshold. Try 9 mm or ±26° to fail a different row.

## Reproduce at the pin

From an installed checkout with the normal workspace dependencies:

```sh
node tools/grain-leg/build.mjs Grain-Leg-178.html
node --import tsx tools/grain-leg/qa.mjs > grain-qa.json
# Optional reproduction of browser evidence: Playwright resolvable by Node;
# CHROMIUM_BIN may be omitted with the Playwright Chromium installed.
CHROMIUM_BIN=/path/to/chromium node --import tsx tools/grain-leg/browser-qa.mjs Grain-Leg-178.html grain-evidence
```

- Native side: 73 JSON roundtrips, including all 61 speed slider positions (11 Clear, 48 Blocked, 2 Not proven), four presets and eight targeted controls. 18 scalar comparisons and 30 tamper rejections, including 28 re-sealed changes and 7 freshly solved valid answers to the wrong questions. See **qa.json** for exact timings and intervals.
- Browser: real offline file in headless Chromium / SwiftShader, four cameras, all inputs, 390 × 844 CSS viewport, keyboard edit, stale rejection, Copy success and denial via test doubles, fallback selection, deterministic frame return, WebGL failure path. No claim about native phone GPU, permission prompts, sustained capture FPS, the full repo suite or a live Tideglass build.

### Closed-form checks

- Horizontal projection: Galileo, *Two New Sciences*, Fourth Day, Theorem I (parabolic trajectory). From x = x₀ + vt and drop = gt²/2, fall time = 0.4 s. At the fast midpoint the crest is reached after (0.925−0.175)/2 = 0.375 s. Height above it = 0.7848 − 4.905(0.375)² m.
- Open sheaves: `packages/bim-lint/src/geometry/joint-graph-witness.ts`, **beltLength**. With δ = R−r, independently evaluate 2√(D²−δ²) + π(R+r) + 2δ asin(δ/D). For equal drums this reduces to 2D+2πR. Slat chord = 2R sin(pitch/(2R)). Far bucket corner = hypot(R+rise, half-span).
- Four quarter wraps: `r25-m276-witness.ts`, **conveyorQuestion**. The sums of straight spans and arcs give 2(W+H)−(2−π/2)Σr. W = 4+q, H = 3.6−q and Σr = 0.23 m. The four-edge side gap is bounded by 5−0.4−14 sin(14°). Scalar trigonometry is confined to comparison and drawing; the proof uses native outward graph arithmetic.

All values are synthetic. No commissioning, machinery safety, throughput or site-fit decision.
