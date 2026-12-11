# 519 Chester bookcases: GPU render package (BRIEF)

**What:** a short Cycles animation for each living-room bookcase option: the leaves go open, then closed, then open
again (B, the pivot doors, goes closed, open, closed). It runs at 24 fps for 6.6 s, which is 158 frames per option.
The options are 1 (Mike's), A, B and C. The browser preview of the same motion is in `../bookcases-option-*.mp4`.

**Do not run this on the Mac.** It is staged for Mike's Colab, on a T4 or L4 GPU runtime.

## Contents

- `room-<k>.glb`: the house without the moving leaves. It was exported from the app's own viewer, with roofs and
  ceilings off and the cased opening's stand-in door leaf hidden.
- `leaf-<k>-<n>.glb`: each moving leaf on its own, in its parked pose.
- `motion.json`: each leaf's move.
  - A slide has a direction and a travel in metres.
  - A swing has a pivot and degrees.
  - It also holds the camera (standing in the living room, looking at the opening), a stand-in room light, and the
    eased timeline.
  - The moves are the ones Mutiny's travel checks ran on (`CHESTER-REAL/model/bookcases/bookcases-travel.json`).
- `bookcases_anim.py`: renders one option's frames in Blender, one worker per process.
- `bookcases_denoise.py`: one batch-denoise pass over the noisy EXRs, using OIDN with albedo and normal passes.
- `colab_bookcases.py`: the runner. It handles the workers, the missing-frame check, the denoise and ffmpeg.

## Run

1. Unzip to Drive, for example `MyDrive/chester-render/bookcases/`.
2. Start a GPU runtime. In Colab's Terminal, run `nvidia-smi -l 5` and keep it open.
3. **Measure first.** Render 20 frames with 1, 2 and then 3 workers, and note the frames/hour line each prints:

       !python /content/drive/MyDrive/chester-render/bookcases/colab_bookcases.py --pkg /content/drive/MyDrive/chester-render/bookcases \
           --out /content/drive/MyDrive/chester-render/bookcases/out-w1 --options 1 --last 19 --workers 1

   Then run it with `--workers 2` and `--workers 3`, each into its own `--out`. Check that the GPU reads around 99 %
   in `nvidia-smi` while it renders. It dips between frames, during the CPU phases.
4. **Full run** with the best worker count:

       !python .../colab_bookcases.py --pkg ... --out .../out --options 1,A,B,C --workers 2

   Each option yields `out/bookcases-<k>-cycles.mp4`. Re-running resumes, because frames already on Drive are
   skipped.

## Built in from Mike's 4 Dec notes

These come from the `colab-gpu-render-tuning` notes. The speed-ups are estimates until measured.

- **Workers:** 2–3 per GPU, splitting the frames odd/even. Each worker has its own temp dir (`/dev/shm` when
  present), and every worker uses the same seed, so the noise doesn't shimmer between odd and even frames.
- **Async upload:** a background thread copies each finished frame to Drive, and the worker joins it before it exits.
- **Batch denoise:** the frames render noisy as multilayer EXR with denoising passes (bigger files, more upload), and
  get denoised in one pass at the end. Never mix per-frame-denoised and batch-denoised frames in one cut.
- **Cell output:** one short line per frame and per stage, because the bridge dies on big cell output. Never display
  images through the bridge.

## Honesty labels

- This is a design riff, not engineered.
- The camera and the room light are stand-ins.
- The materials are the app's catalogue looks. Books are coloured blocks, and the wheels are blocks.
- The opening is 48 in wide in the model, but the photos look like 60–72 in. That is the first tape item.
- Privacy: 519 Chester only. No town, coordinates, names or photos are in any file here.
