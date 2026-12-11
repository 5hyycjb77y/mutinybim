# Render this view (push 2, moment 5)

She frames a view in the app; a GPU turns it into a magazine still: a draft in seconds, the final in minutes, by day, at dusk and with the lights on.

## In the app

- **Render this view** (the bar): saves one file of exactly what she sees.
  - It holds the viewer's own GLB (`viewer.exportGlb()`): finishes, furniture, any wall taken out and its beam.
  - The job rides inside the GLB, in `asset.extras.chesterRenderJob` (`src/render-job.ts`): the camera, the Light tab's sun, the dusk and after-dark suns for the same day, and the rooms with their ceiling heights.
  - Any glTF viewer opens the file.
- **Render before and after** (the Walls card, after a wall comes out): two files from the same camera and sun.
  - It saves the design as it is, then briefly shows the house before the change, saves that, and puts the view back.
  - The pair share a key, so the runner lays them side by side.
- Both save through Save to file's path (`store.ts saveBlob`): a download, nothing uploaded. The app stays static.
- A Chester job is about 25 MB, almost all textures. Capture takes about 2 s per file.

## On Colab (never Blender on the Mac)

Files in `scripts/render/`:

| File | What it does |
|---|---|
| `render_job.py` | Blender script: one job, one mood, one quality → PNG + sidecar JSON. It imports the GLB and drops the viewer's lights and contact-shadow plane. Glass passes shadow rays, and it adds a ground plane, a NOAA-style sun and a physical sky, then runs Cycles with AgX. |
| `colab_render.py` | The runner: every job's drafts first (600×400, 32 samples), then the finals (2400×1600, up to 1024 adaptive samples), for day, dusk and lights-on. It writes a before/after sheet per pair, prints one short line per still, and keeps Blender's logs in files. It installs Blender 4.2 LTS if `/content/blender` is missing. |
| `selftest_job.py` | Makes a synthetic before/after job pair, so the runner can be tested with no app at hand. |

Steps for Mike:

1. Put the job files in a Drive folder, e.g. `MyDrive/chester-render/jobs/`, and `render_job.py` and `colab_render.py` in `MyDrive/chester-render/`.
2. In Colab, choose **Runtime → Change runtime type → T4 GPU**.
3. Mount Drive:

   ```python
   from google.colab import drive; drive.mount('/content/drive')
   ```

4. Run the renders:

   ```python
   !python /content/drive/MyDrive/chester-render/colab_render.py --jobs /content/drive/MyDrive/chester-render/jobs --out /content/chester-stills
   !cp -r /content/chester-stills /content/drive/MyDrive/chester-render/
   ```

5. The stills are `<job>-<mood>-<quality>.png` with a `.json` sidecar beside each (camera, sun, device, GPU, seconds, stand-ins), plus `pair-<key>-<mood>-<quality>.png`.

Options: `--moods day` for one mood; `--qualities draft` to check framing only.

Keep cell output small: never display the images in the notebook, because the colab-mcp bridge dies on big output.

## Moods

- **day**: her sun from the Light tab, no lamps.
- **dusk**: the same day, a quarter hour before sunset, with the room lights on.
- **lights-on**: an hour and a half after sunset; room lights only, under a flat dark-blue sky.

The room lights are stand-ins: one warm 2700 K ceiling disc per room, about 4 W per m² (Blender watts). The model has no light fixtures (DESIGNER-ASKS N-05). The garage gets none. Every sidecar lists its stand-ins.

## What a still is not

- **Not the kernel's materials.** The viewer's GLB carries three.js PBR (baked textures, clearcoat, sheen, transmission), not the MaterialDef names lane 4's `render.py` maps to procedural surfaces. Glass is found by transmission.
- **Not a sun from coordinates.** The hosted house has no coordinates, so the sun is the app's own 5° latitude band in sun time: right for where light falls, not to the minute.
