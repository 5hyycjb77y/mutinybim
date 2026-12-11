# 519 Chester bookcases, proof v2b: GPU render package (BRIEF)

This package renders one option, **Option A v2 on a 52 in opening**, in Cycles: 24 fps for 6.6 s (158 frames), 1280×720 by default.

**The shot.** Two maxed-out 8½ in bookcase leaves stand on the living-room wall, one each side of the cased opening to the hall:
- The **TV leaf** is 54½ × 92½ in. It slides 53¾ in and closes the whole opening on its own, stopping centred, so the TV ends up dead centre.
- The **book leaf** is 53¼ in. It stays parked in this shot.
- The motion runs open, then closed, then open.
- The browser preview of the same motion is `bookcases-option-A-v2b.mp4`.

Mike approved the v2 proofs; he signs off this render.

## Contents (small on purpose: it has to move without anyone at the Mac)

- **`room-A2.glb`:** the house without the two leaves, exported from the app's viewer with the roofs and ceilings off. It has been slimmed: duplicates merged, meshes joined per material, and every texture turned into a JPEG of 512 px or less. There is no Draco and no Basis.
- **`leaf-A2-0.glb`:** the TV leaf, in its parked pose.
- **`leaf-A2-1.glb`:** the book leaf, in its parked pose.
- **`motion.json`:** the slide for each leaf. The TV leaf moves 1.365 m; the book leaf has `travelM: 0`. It also holds the camera (standing in the living room, aimed at the opening's centre), a stand-in room light, and the eased timeline. The moves are the ones Mutiny's travel checks ran on (`bookcases-v2b-travel.json`).
- **`bookcases_anim.py`, `bookcases_denoise.py`, `colab_bookcases.py`:** the same runner as the first package.

## Run (Colab GPU runtime; watch `nvidia-smi -l 5` in Colab's Terminal)

1. Unzip to Drive, for example `MyDrive/chester-render/bookcases-v2b/`.
2. Measure first. Render 20 frames each with 1, 2 and 3 workers, and note the frames/hour line each prints:

       !python /content/drive/MyDrive/chester-render/bookcases-v2b/colab_bookcases.py --pkg /content/drive/MyDrive/chester-render/bookcases-v2b \
           --out /content/drive/MyDrive/chester-render/bookcases-v2b/out-w1 --options A2 --last 19 --workers 1

   Repeat with `--workers 2` and `--workers 3`, each into its own `--out`.
3. Full run, with the best worker count: `--options A2 --workers 2 --out .../out`. This writes `out/bookcases-A2-cycles.mp4`. Re-running resumes from where it stopped.

Built in, from Mike's 4 Dec notes (unmeasured until step 2):
- 2–3 workers per GPU, splitting frames odd/even, each with its own temp dir and the same seed.
- A background thread uploads finished frames to Drive.
- Frames render noisy as multilayer EXR with the albedo and normal passes, then get one batch denoise at the end.
- A check that no frame is missing before the denoise.
- One short line printed per frame, and no images through the bridge.

## Labels

- This is a design riff, not engineered.
- The camera and the light are stand-ins, and the materials are the app's catalogue looks.
- The opening is 52 in, worked out from Mike's corner tape (56 in each side) and the model's wall run. **The opening itself isn't taped yet.**
- Privacy: 519 Chester only. No town, coordinates, names or photos are in any file here.
