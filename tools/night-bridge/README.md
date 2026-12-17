# №180 · The Night Bridge

A synthetic five-crossing watch for Tideglass. Moving-bridge fixture only. No kernel,
catalogue, package manifest, editor, or hosted-app edits.

**Try it:** open the built `night-bridge.html` directly. Tap **40 s early**, then
**Witness**. In the on-time run the ship takes another 40 s to reach the same
crossing. Choose **At limit** to see a clear ship passage that does *not* certify
the tower mechanism. Move a slider to revoke the old receipt, then **Check all
five**. **Checked JSON** shows precisely the bytes fed to the second reader.

## Build and run from the fork root

Baseline: `claude/moves-answer` at `99672179e7ae3288f2f5247f7e17f70c55f5b9db`.
Use the repository's installed toolchain (tsx, esbuild and three).

```sh
node tools/night-bridge/build.mjs night-bridge.html
node --import tsx tools/night-bridge/qa.mjs evidence > night-bridge-qa.json
node --import tsx tools/night-bridge/matrix.mjs > night-bridge-matrix.json
# Optional, with Python Playwright and Chromium installed:
python3 tools/night-bridge/browser-qa.py night-bridge.html evidence
```

If needed, set `CHROME_BIN` to the local Chromium executable. The browser run is
offline. It tests the three checked JSON strings against the receipts emitted by
`qa.mjs`, if present, plus slider invalidation, the two copy routes, the fallback
drawing, 390 px touch and the capture reel. No network service is required by
the page. There are no downloaded art assets.

## Cameras, time and capture

* **Sail** follows the hull at 12× through the five stations; **Open** isolates
  the selected station's opening at 4×. The checked interval is 0–680 s from
  02:00, regardless of the shorter camera pass. A witnessed collision arrests
  the early sail at 60 s. The scrubber always shows the commanded poses and
  is not a physical simulation after impact.
* Select a station, **Mast abeam**, **Chase** or **Plan**. **Detail** on M174
  inspects the rack, or the tip during a witnessed approach. Drag to orbit.
  The canvas supports left/right arrows (1 s), Home and space.
* Append `?clip` for a self-running 13 s bascule reel, `?clip&run=early` for
  the failure cut, or `?run=boundary` for an interactive skew stop. Escape
  leaves the reel. Capture with a 16:9 WebGL 2 viewport. A 2D backup indicates
  when WebGL 2 is unavailable; it is not the intended capture camera.
* Capture exact frames via `window.bridge180.clipAt(frameNumber / fps)` after
  the page loads; `bridge180.replay()` resumes the loop. The image, vessel,
  lights, cloud, water and camera are functions of the playhead. The operating
  desk uses requestAnimationFrame and performance.now, with no idle render loop.
* `bridge180.read()` returns checked JSON or an empty string while stale.
  `bridge180.verify(text)` checks the supplied bytes against **current** orders.
  The Reader is a local reproducibility check, not a cryptographic signature.

## What is actually checked

Coordinates in metres: X across a 40 m channel, Y upstream, Z up. The mast starts
on station 0 at X = +2.25 m. Hull: 8 × 32 m, 14 m forward of the mast, 18 m aft.
A solid 720 mm square mast extends from deck Z = 3 to 32 m. The hull and
wheelhouse are conservative boxes. Orders use integer seconds, speed in mm/s
and tower skew in mm. The closed/open controls put each bridge and the vessel
at the actual journey endpoints, not at a fictitious closed-bridge passage.
A second parked control puts the mast directly under the fully open bascule.

For each crossing, the same clock drives the span and ship through a piecewise
linear graph path split at departure and both stroke endpoints. Each segment
stores its time, opening and underway time. Graph interval replay, not frame
sampling, checks three ship bodies against the declared span bodies. The
bascule end girder and mast are solid boxes. Overlapping bound-only boxes cannot
prove contact. Bow lead must be **strictly positive**, in mm, when the mechanism
reaches its end stop. That deadline is a separate requirement: a late opening
need not cause contact. A blocked order can therefore have a clear passage.

| Link to №180 | Synthetic station, motion and census basis | On-time evidence |
|---|---|---|
| M174 | Y 90, 45–85 s. 30 m rolling leaf, radius 6 m, 0–80°. Existing ideal bascule roll; separate R25 finite-flank coupon. | Clear, bow lead +5,250 mm. Ideal pitch travel 8.378 m on 9 m rack, sector ≤ 85°, assumed normal > 0 N. |
| M178 | Y 210, 70–110 s. 50 m rail span, lift 35 m. Paired slides, opposed weights, gear and equal-sheave timing wrap. | Clear, +87,000 mm. Commanded skew 20 mm ≤ 40 mm, timing belt 109.425 m ≤ 110 m. |
| M176 | Y 330, 130–170 s. 45 m centre-bearing deck turns +90° at X = −8 m; geared pitch arc of radius 1.5 m. | Clear, +98,000 mm. Positive separation from four edge dolphins throughout. |
| M177 | Y 450, 215–255 s. 45 m rim-bearing deck turns −90° at X = +12 m; geared pitch arc of radius 3.5 m. | Clear, +90,500 mm. Positive separation from its own four dolphins. |
| M179 | Y 570, 290–325 s. 25 m footbridge translates 30 m left via roll/gear rack. | Clear, +126,500 mm. At stop, right edge X = −20 m ≤ −8 m, outside the declared 16 m fairway. |

All five are **existing census rows**. Recommend a toy link for each, not a
status change. The graph-census hand list is not itself a replay of these five
specific crossings. All five timed fixtures here are newly composed; M174
directly reuses `idealBasculeGraph`, `proveSpan` and the respective readers.
M178/176/177/179 use the existing CHAIN, GEAR, WRAP or ROLL primitives. The
counterweight differential and skew are prescribed, not compliance under load.

## Three acceptance cases

* **On time**: cast off 02:00:40, 1.5 m/s, 20 mm commanded end skew.
  All five timed checks complete the full 680 s. All declared drive and gate
  requirements met.
* **40 s early**: change only cast-off to 02:00:00. At 02:01:00 the 30°
  tip-girder local point (29.5, 0, 0.5) is strictly inside the mast at world
  (2.156156758, 90, 25.183012702) m. It is 266.16 mm inside along X, **not**
  a penetration-depth claim. Continuous clear prefix ends at 57.578125 s.
  The 60 s witness is **not first contact**. Both endpoints and the parked
  open-leaf control clear. Gate lead −54,750 mm.
* **At limit**: on-time card with 40 mm skew. The outward-rounded interval
  straddles the ≤ 40 mm bound on the last strip. Only 0–34.86328125 m of
  35 m is verified. The final skew requirement remains unknown, not a failure
  inferred by sampling. The separate passage remains clear.
* Extra controls: at 41 mm the skew is short; a 36 s departure misses M174's
  deadline by 750 mm **without** a geometric hit. Exact gate equality must not
  return met.

## Receipt and replay boundary

`passage.mjs` issues 28 native `mutiny.spatial/3` graph receipts and the six
native R25 coupon strips. `reader.mjs` has no imports. The caller supplies
the pinned zero-import `readGraph` and `readSpanBinding` plus the repository's
canonical SHA-256. The manifest reader reconstructs summaries from individually
checked components and compares the expected graph questions with a fresh
expansion of the current sailing orders. Scene declarations are shared: this
is not a second physical model or an independent review of their adequacy.

The scene wrapper `tideglass.night-bridge/1` follows the /2 separation of
declared and stored seals without relabelling native /3 receipts. Travel hashes
the input and requested questions; obstacle/answer hashes the declared results.
The stored seal binds the proof bytes after canonicalization. Candidate proof
trees, drawing coordinates, wall-clock timings and pixels are not declaration
inputs. The QA adversary recomputes seals before 32 substantive mutations;
two further tests invalidate the seals themselves.

**Known limit on M174:** the R25 independent reader is hard-bounded to 1 m
radius and at most 30°. It accepts the separate 1 m / 30° / six-strip
calibration, never the large 6 m / 80° leaf. Full-scale finite tooth flanks
remain **Not proven**. Only ideal pitch engagement is included in the on-time
order. The visual teeth are explanatory marks. A resolved full-size profile
would require an extension beyond this scene-only assignment.

These are demonstrations, not design approval. Fixed banks, lighting, ladders,
paint, guard details, supports, approach decks and other scenery are not
exhaustive collision bodies. No first-impact timing, post-impact physics,
load capacity, machinery self-collision, weather, cable stretch, water dynamics
or navigation certification is asserted. No physical phone, live editor,
hosted MCP, graphics-driver matrix or full-repository test run was performed.
