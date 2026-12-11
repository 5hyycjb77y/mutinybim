# 519 Chester x-ray film: GPU render package (BRIEF)

**What:** a 25 s film (600 frames, 24 fps, 1920×1080) of 519 Chester, a 1983 slab-on-grade rancher, built from its
MutinyBIM twin. The walls and roof turn to glass, and the house's hidden systems light up. It closes on two things
Mutiny found. The audiences are the interior designer and the MutinyBIM Discord.

The cut to approve is `chester-xray-preview.mp4`, beside this package. It was captured in the app's own viewer from the
same timeline. **Do not run this on the Mac.** It is staged for Colab, on a T4 (OptiX) with Blender 4.2 LTS.

## The film

| Frames | Time | What happens | Card |
|---|---|---|---|
| 0–71 | 0–3 s | Exterior at dusk, front-left, slow push | `title`: 519 Chester |
| 72–131 | 3–5.5 s | Walls, roofs, ceilings, windows and doors fade to glass as the camera rises | |
| 132–257 | 5.5–10.7 s | 10 circuits grow from the garage panel, one at a time, each in its own colour. Devices light when their wire arrives; the two disconnected heaters show grey | `circuits` |
| 258–359 | 10.7–15 s | Circuits dim. The copper line set runs from the outdoor unit up the east wall into the attic, then the 2 air handlers appear, then 12 supply ducts and registers (warm) and 2 returns (cool) | `ducts` |
| 360–461 | 15–19.2 s | The glass goes solid again and the camera comes down to the outdoor unit. The 14 in valve-side zone shows in red, with the bump-out's overlap pulsing | `hp`: fails, 7⅛ in |
| 462–539 | 19.2–22.5 s | Glass again, high over the house; the circuits come back up and the panel pulses | `load`: about 89 A on 125 A |
| 540–599 | 22.5–25 s | Glass back to solid and the overlays fade; the camera pulls out to the front-right at dusk | `end`: 519 Chester · built in MutinyBIM |

The camera path is the `camera` key list in `xray-scene.json`: frame, eye, target and vertical fov, eased between
keys. The per-frame values are in `timeline[i].cam`.

## Contents

- `xray-shell.glb`, `xray-interior.glb`, `xray-site.glb`, `xray-equip.glb`: the house, exported from the app's own
  viewer (roofs and ceilings on) and split into layers. glTF lands in model metres: X east, Y north, Z up.
  - **shell** fades to glass: walls, openings, roofs, ceilings, and the house's outside parts (gutters, chimney, brick,
    meter, mast).
  - **interior** stays solid: floors, furniture, kitchen, the existing kitchen plumbing.
  - **site** stays solid: drive, walk, lawn, beds, fences, gates.
  - **equip** stays solid: the heat-pump outdoor unit, its pad, disconnect, line-set cover, and the bump-out.
  - Every mesh sits under a node that carries its `elementId` from the twin; furniture sits under `visual-asset:<part>`
    nodes, in the interior layer only.
- `xray-scene.json`: the scene and timeline. This is the one source for both the preview and this render.
  - `layers`: the element id → layer map.
  - `circuits`: each with a colour, devices and runs (orthogonal polylines in metres).
  - `off`: the disconnected heaters.
  - `panel`.
  - `hvac`: `ahus`, `supplies`, `returns`, `lineset`.
  - `findings`: `hp` (the zone, the overlap, the unit, Mutiny's message) and `load`.
  - `cards`, `camera`, and `timeline` (600 rows).
- `cards/<id>.png`: the six text cards, 1920×1080 and transparent. The app's driver drew them from `xray-scene.json`,
  so they are the preview's exact words.
- `xray_anim.py`: the Blender script, one worker per process.
  - It imports the layers and drops their lights and cameras.
  - It gives the shell its own materials, each with a mix of its own surface and an "x-ray" surface (transparent, with
    a cool glow at grazing angles), and drives the mix per frame.
  - It builds the circuits, line set and ducts as beveled curves that grow along their length, and the devices,
    panel, air handlers, registers and red zone as small emissive boxes.
  - Lighting: a dusk sky, a low sun and one warm disc per room.
- `xray_denoise.py`: one batch OIDN pass with albedo and normal, plus a soft fog glow.
- `xray_cards.py`: lays the cards over the frames, with alphas from the timeline (Pillow, no Blender).
- `colab_xray.py`: the runner. It handles workers, the missing-frame check, the denoise, the cards and ffmpeg.

## Run

1. Unzip to Drive, for example `MyDrive/chester-render/xray/`.
2. Start a T4 GPU runtime. In Colab's Terminal, run `nvidia-smi -l 5` and keep it open.
3. **Draft first** (every 4th frame, 960×540, 16 samples). It checks the light and the glass look:

       !python /content/drive/MyDrive/chester-render/xray/colab_xray.py --pkg /content/drive/MyDrive/chester-render/xray \
           --out /content/drive/MyDrive/chester-render/xray/out --draft --workers 2

   Too dark or too bright: re-run with `--exposure 0.5` or `-0.5` into a fresh `--out`. Glass edges too strong or too
   faint: change `--xray` (default 0.35).
4. **Measure** 20 frames with 1, 2 and 3 workers, each into its own empty `--out`, and note the frames/hour lines:

       !python .../colab_xray.py --pkg ... --out .../m-w1 --last 19 --workers 1

5. **Full run** with the best worker count. The output is `out/chester-xray-cycles.mp4`. Re-running resumes; a
   reclaimed runtime loses nothing already copied to Drive.

Built in, from Mike's 4 Dec notes and the bookcases package:

- 2–3 workers per GPU, frames split by index (odd/even with 2), each worker with its own temp dir.
- The same seed everywhere.
- A background upload thread per worker.
- Noisy multilayer EXRs, denoised in one batch at the end. Never mix per-frame-denoised and batch-denoised frames in one
  cut.
- A missing-frame check before the denoise.
- One short line per frame and per stage.

## Estimated T4 time (not measured)

These are estimates from chester-p2-render's T4 numbers (OptiX, Blender 4.2.3): drafts at 600×400 with 32 samples took
2.5–4.2 s, and finals at 2400×1600 with ≤1024 adaptive samples took about 400 s.

- **One frame:** 1920×1080 at 64 adaptive samples, with deep transparency under the glass, should take **about
  15–30 s**.
- **Full run, 600 frames:** about **2.5–5 h on one worker**. With 2 workers, budget **about 2–4 h**.
- **Denoise and cards:** about 15–25 min more.
- **Draft:** 150 frames, about 10–20 min.

Colab can reclaim a T4 session before the full run ends. The runner resumes, so just start it again. Measure first
(step 4) and trust that over this table.

## Honesty labels

**Ran (on the twin, when `xray-scene.mts` built the scene; it stops if either result moves):**

- **Mutiny's clash report:** "X-BUMP is 0'-7 1/8" into X-HP's valve side, service: 14 in (maker)". The 14 in is the
  MXHSA3652AV1 maker's minimum on the valve and electrical side.
- **The app's house-load estimate:** 88.8 A on the 125 A service. This is CEC 8-200, a design estimate. It counts basic
  6.0 kW, heat pump 7.3 kW (MCA 30.5 A × 240 V), range 6.0 kW, and other loads 2.0 kW (dryer and tank at 25 %).

**Real (from the twins):**

- The house, roofs, windows, doors, floors, furniture and kitchen.
- The outdoor unit at the maker's size, on its pad, with the disconnect, line-set cover and bump-out. Their spots come
  from photos, so tape them before moving anything.
- Each device's room. The kitchen devices sit at their twin spots.
- From the HVAC job: the register count per room, 2 air handlers and 2 returns.

**Schematic, not surveyed:**

- No breaker is field-mapped yet. The 10 circuits are the known devices grouped the way a 1983 panel usually splits
  them, and every wire route is drawn, not traced.
- The panel's spot on the garage's inside wall.
- The air handlers' attic spots, every duct route and register spot, and the line set's attic route.
- The rooms the HVAC job names but the model lacks:
  - "office" is drawn in the model's second bedroom;
  - "pantry" is drawn in the kitchen;
  - the laundry register is put on the 12k unit, because the job doesn't say which.
- The look: the dusk sun and sky (not tied to a date or place), the room lights, and the glass. The materials are the
  viewer's own.

**Privacy:** "519 Chester" only. No town, street, coordinates, names, prices, invoice or serial numbers, and no photos.
The GLBs come from the app's privacy-checked build.
