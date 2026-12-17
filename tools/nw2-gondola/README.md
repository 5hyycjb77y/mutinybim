# Night Works II · The Gondola · №182

Open the offline HTML and pick **Witness pose**. The lit cradle clips the C-17 fin at low luff although both endpoints clear. **High luff** proves the full sweep; **Limited proof** explicitly stops with an empty clear prefix. The luff and hanger controls invalidate the receipt until you run proof again. Add `?clip` to play the capture shot; reduced motion gets a manual key pose.

Base: `99672179e7ae3288f2f5247f7e17f70c55f5b9db`, fork round 26. No kernel, catalog or editor changes. The proof and its independent reader are the stock **tier-pave** modules. The panel copies exactly their input-bound `mutiny.spatial/2` witness, not application presentation. Native part example is separately runnable through core tools. The pin supplies the original Mutiny provider, wordmark and dark/light tokens, but not the newer `initialStudioPreset` prop; built-in Mutiny theme is used.

## Proof ledger

| Row | Implemented test | What to record in the census |
| --- | --- | --- |
| M104 | Fixed roof-car corner, 0°–90° single slew, rigid world-aligned cradle and boom, listed fixed parapets, screen and C-17 fin. 15° luff and 1.2 m ideal hanger: endpoints conservatively separated ≥ 300 mm; collision certified at 43.92334°–43.94531°. 38° luff: Clear full range. 22° with zero subdivision: Not proven, depth-limit. | Link №182 for this ideal fixed-station travel slice. No full roof-car loop, arbitrary slew/hoist program, descent or rope dynamics. |
| M105 | Analytic differential-hoist tilt (atan(|lag| / 6)) with declared horizontal spacing. 40 mm lag passes ≤1°; 140 mm fails. Separate rigid davit and finial, tier passes the independent reader with a later contact box at 40.95703°–41.13281°. | Link №182 as two scoped controls. This is not a fully coupled twin-rope suspension model. |
| M106 | R8 m rigid cradle on 90° curve, upper face Z3.75 m under fixed Z4 m soffit: 250 mm nominal; tier proves ≥150 mm. | Link №182 for fixed soffit gap only. No wheel/rail capacity or sway verdict. |
| M107 | Ideal 2.25 m equal mirror links, q=25°–40° at fixed station: end reaches ≥3 m and gondola clears the listed setback lip by native tier proof. | Link №182 for the gondola envelope only. No moving links proven, no dynamic reach or field rating. |
| M108 | Declared captures at 0/12/24/36 m; largest gap 12 m. Omit 24 m: 24 m and short. | Link №182 as declared socket-spacing illustration only, not an engagement/contact proof. |

The fixture rotates the brief's framing so the corner sweep occupies a visual quadrant outside the parapet. C-17 is placed on a synthetic crown outrigger; that and decorative facade fins are contextual graphics. The mechanical certificate covers the listed boxes only, not the decorative supports. The main independent acceptance result is **mid-sweep overlap despite clear endpoints**, not first-contact precision. Park/drop labels name slew endpoints with the hanger held at the declared draw; there is no proven vertical descent in the front-end sweep.

## Re-run

From the repository with dependencies already installed:

```sh
node tools/nw2-gondola/build.mjs out/Gondola-182.html
node tools/nw2-gondola/browser-qa.mjs out/Gondola-182.html out/evidence
node --import tsx tools/nw2-gondola/qa.mjs out/evidence
node --import tsx tools/nw2-gondola/native-qa.mjs out/evidence/native.json
node packages/bim-script/scripts/write-examples.mjs
```

Output parent directories must exist. Optional `PLAYWRIGHT=/path/to/playwright/index.mjs` and `CHROMIUM=/path/to/chromium` use an existing browser. Tier cradle closed form for verifying the preview coordinates is ((L\cos\beta\cos\theta,L\cos\beta\sin\theta,h+L\sin\beta-p)), the standard matrix product (R_z(\theta)R_y(-\beta)(L,0,0)^	op) with base height (h) and plumb payout (p), not fallback clearance proof. Analytic podium contact uses its near corner before end contact: (0.95\cos\theta-1.10\sin\theta=0.07) m, yielding 38.05456736° in the first quadrant. The exact-fork direct single-axis bracket encloses it. No full-app/hosted/main-on-Mac check or physical phone/hardware test was run.

## Native integration

The test creates one native arm and its obstacle, submits as a disposable model through check → preview → apply, saves revision 1 and exports the reports. In preview the contact pair is Blocked, but the unavailable linked inventory withholds first contact and parked clearance. Direct replay of the saved model with explicitly empty links yields the bracket shown in `evidence/native.json` and zero unresolved bodies. Never copy that first-contact claim to a model with unknown linked inventory. Main's #883 remains a separate Opus cross-check; the smaller tier witness is a later penetration, not a disagreement or confirmation of a first-contact bracket.

The native example adds one 320 × 320 × 45 mm synthetic card space (larger footprint than a miniature enclosure because the native space kernel rejects <1 ft²), reports the connector face/lid datum and does not run card fit. `controls/` is an educational light-indicator circuit intent with proof-bound inputs represented as software. It is not a safety circuit or field wiring direction. Expected pin connectivity comes from JSON, not a KiCad export.
