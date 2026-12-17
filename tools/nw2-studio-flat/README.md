# The Studio Flat · Moves №185

A synthetic 4 × 7 m cutaway in Mutiny's native light/dark theme. Open the delivered HTML offline, or run from a checkout after staging the supplied patch:

```sh
node tools/nw2-studio-flat/build.mjs Studio-Flat-185.html
node --import tsx tools/nw2-studio-flat/qa.mjs Studio-Flat-185-qa.json
node --import tsx tools/nw2-studio-flat/native-qa.mjs Studio-Flat-185-native.json
PLAYWRIGHT_PATH=/path/to/playwright/index.mjs CHROMIUM_PATH=/path/to/chromium \
  node tools/nw2-studio-flat/browser-qa.mjs Studio-Flat-185.html .
```

## Read the proof in order

| Preset | Setback | Bed path | Auxiliary result |
|---|---:|---|---|
| Original | 1300 mm | **Blocked**, parked ends both Clear, interval witness 46.40625–47.8125°, proved Clear prefix from down through 39.375° | Both-down desk support clashes in a frozen pose; healthy declared force and nominal latch met |
| Moved shade | 1910 mm | **Clear** over all 0–90° | Desk stowed |
| Near boundary | 1630 mm | **Not proven**, depth limit on the axis-aligned interval separation | Tired force short, delayed declared latch short |

The model uses a **square** 400 × 400 × 240 mm pendant shade instead of a round one so the native and Tier checks use the same exact solids. The 2.0 × 1.6 × 0.3 m bed is a union of touching 100 mm radial sections for the Tier proof; shading, surface details, bevels, and lamp hardware are cosmetic. A shift of 610 mm instead of the brief's 400 mm supplies positive separation for the particular bounding proof; the narrower change is not silently called Clear. Toward 90° the actual parked gap is 950 mm, not more than 1 m.

The Tier witness describes penetration through a named interval, **not** the first contact. The native one-axis kit check separately finds a **39.9806213–39.9813080°** first-contact bracket in the 0° → 90° direction, with ~1250 mm / ~950 mm at the endpoints. The closed form verifies its bracket: the high tip first reaches 1.8 m when `0.4 + 2 sin θ + 0.15 cos θ = 1.8`, and that tip x is inside the shade. This agrees with Tier's clear prefix and later overlap witness; it does not compare the two reported intervals as though both were first-contact brackets. This local run used the pinned checkout, not a replay on separately fetched main. Opus can run native editor Stop at contact with the same bed geometry, local axis `[0,-1,0]` through `[-1000,0,150]` mm, then compare the trace against the supplied output. The animation moves from 90° downward and clips at the witnessed pose, not at directional first contact.

## Census recommendations for Opus

- **M288 link №185 for scoped rigid travel** and an ideal hand-effort illustration. The force band is separate from copied Tier receipts: a declared net torque `2 m × (60 + 22 cos θ) N` gives 60–82 N, with the tired control adding `30 cos θ` and peaking at 112 N. No spring sizing, dynamics, wear test or real force measurement.
- **M289 link №185 as a declared latch-timing example**, with met/short cases across the last 10° of bed angle. No load-bearing leg, gas strut, or self-leveling closure proof.
- **M290 link №185 for scoped 3D travel.** Three single-driver phases certify listed rigid bodies against two fixed obstacles and keep the bookcase/rail datums coincident at the handoffs. The cargo is a retained envelope, not individually checked books; no moving-to-moving test or assurance clear of every room object.
- **M291 link №185 for a static counterexample to the declared interlock.** The desk support is fixed for that query. No simultaneous two-body sweep or physical interlock hardware.
- **M301 and M306 are stretch illustrations only.** The range checks compare declared 110 mm gap and 190 mm lift with 100 mm / 180 mm thresholds. Do not promote either to a proof of whole recliner linkage behaviour.

Only the named render models are tested. No fabricated furniture, human safety certification, combined load case, live hosted editor or physical iPhone run. The HTML passes offline Chromium; use **Play cutaway** or **See contact**. Open `?clip` for the timed reveal; reduced motion jumps straight to the witness. The scene keeps the 3D layer cosmetic and rejects stale copied receipts after edits.
