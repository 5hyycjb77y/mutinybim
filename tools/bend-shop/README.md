# The Bend Shop · Moves №193

This is a fictional rotary-draw workcell and modeled-piece geometry experiment, not a machine postprocessor. Open the built offline HTML and select **As drawn**, **Reverse order**, **Long roll**, **Missing boundary**, or the design-prerequisite controls. Inspect any axis by selecting its button in the three-bend program. **Play reel** runs the built-in short and **Part overlay** pulls the reconstructed and authored paths onto the bench. `?clip` autoplays unless reduced motion is requested. An active reel has its own program and status separate from the interactive receipt. For deterministic capture `window.bendShop193.seek(seconds)` stages one frame after two animation frames. Use t=6.22 for the strike, and t=16.50 for the inspection overlay.

## Reproduce at base 99672179

From the root, with ordinary repository dependencies already installed:

```sh
node --import tsx tools/bend-shop/native-qa.mjs
node --import tsx tools/bend-shop/qa.mjs /tmp/bend-evidence
node tools/bend-shop/build.mjs /tmp/Bend-Shop-193.html
CHROME_BIN=/path/to/chromium node tools/bend-shop/browser-qa.mjs /tmp/Bend-Shop-193.html /tmp/bend-evidence
node packages/bim-script/scripts/write-examples.mjs
```

The native script authors a numerical centreline from five editable vertices and emits the derived Y/B/C and separate stand/leg coupon. Only that coupon is placed in the model; this is not a native parametric tube-design editor. The offline workcell is a Three.js scene bundled with actual Moves graph solver and zero-import checker. Full-stage proofs use 42 mm solid-OD capsules for the formed straight legs. Arc chords use 6 capsules inflated by the analytical sagitta with collision witnessing disabled on the conservative arc envelopes. The other six bodies are fixed boxes; drawn fillets, stock, moving tooling, articulating guard and moving-vs-moving contact are not certified. At the C drive's drawn overbend, the forming segment is shown but not part of the rigid-tail proof. Short B, reversed setup and long B all operate against the same boxes.

The fixture derives Y as the tangent-to-tangent straight before each bend, B from consecutive plane normals and the current feed axis, and C from the nominal angle plus a declared fictional springback allowance. Reconstruction steps a frame by the table and re-derives two endpoints per arc. The CAD corner trims independently set back each raw vertex by `R tan(theta/2)`. Native and offline agree on every baseline row to 1e-9. The centreline directions and 60° middle angle were selected from scratch; no production tube or dimensions were used.

All UI/receipt limits apply only to the synthetic fixture. Separate native and graph receipts may give different amounts of cleared range before a blocked proof; in particular the graph starts with an EMPTY prefix for its point witness. A native first-contact interval on C is not evidence about the larger 2B workcell. Any small float differences between runtime engines can affect JSON bytes without changing the supported claims; the captured Node and Chromium instances here did match exactly.

See `controls/` for the exact mock, declared reserve calculation and exclusions.

## Director's Cut / pass 2

The last beat follows the same reconstructed tube (copper A-end band) out of the nominal final C fixture and onto a virtual checking bench. That continuous rigid transfer is staged, not studied by Moves. Capture t=16.52 s for the transfer or t=19.45 s for the reverse-route gauge; the full reel is 22.05 s. Select **Part overlay** for the tactile version with all six selectable clocks and separate drawn, rebuilt, and overlay views.

The six clocks are addressed T1–T6 in the original drawing frame. The reverse program walks them T6–T1: index reversal maps them back to the original tangent entry and exit, without fitting or rotating the answer to minimize error. Long-roll and forward keep T1–T6. **Gauge as drawn** can match the drawing while the selected workbench motion receipt remains Blocked. **Inject +0.25 mm feed error** changes only gauge reconstruction Y2; forward/long mark T3–T6 over tolerance and reverse marks T1–T4. The orange discrepancy whiskers are magnified ×45 visually; measured model deltas are in millimetres. The numbers characterize the CAD reconstruction under synthetic assumptions, not a real tube's material, shape, surface, or safe transfer.

Reproduce the separate raw-topology and frame-walk audit with `node tools/bend-shop/inspection-qa.mjs /tmp/bend-evidence`. The baseline model suite still produces 22 tamper refusals; the Chromium suite now separately tests receipt bytes, mobile gauge controls, the exact transfer/gauge frames, drawing comparison and the deliberate mismatch. The motion fixtures and native example are unchanged by this pass.
