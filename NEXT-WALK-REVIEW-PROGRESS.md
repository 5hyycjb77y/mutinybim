# 519 Chester · Walk review

Reviewed fork `codex/chester-next-walk` at `ebd51ccef32ad840e49efcaea0c46219487eee72`, after `b5c2188f` and `9b5f2c37`, from `69ed537d`. This review commit preserves the failing cases. Use `git rev-parse HEAD` on the review branch for its SHA.

## Done

- **Pass** — swept checks cover the slit, rotated host, wide opening, solid wall, sampled steps and jamb crossings. The route test follows individual glide increments. The new empty-house control rejects an unsupported destination.
- **Fail** — the floor adapter drops authored holes. Two independent assertions reproduce a tap landing inside a stairwell and a direct crossing over it. The synthetic slab has room to go around.
- **Pass** — stored poses preserve headings through reload and discard extra fields. **Fail** — a transient storage read failure followed by a successful write silently erases the earlier named view.
- **Not proven** — these tests do not drive the camera, evaluate door motion, exercise a large scene on a GPU or measure frame rate. The private room-pair sweep is reported separately by the author.
- **Privacy and labels** — this diff adds no screen, Share or snapshot output. Viewpoints retain local plan positions and angles on the device. Tests verify extra metadata is dropped. Live number labels and image privacy remain unverified until UI integration.

## Ran

`jest --runInBand apps/chester-designer/src/__tests__/walk` passed all 16 original tests. With the review suite, 17 passed and 3 failed. All fixtures are synthetic.

## Next

Recheck slab holes against each finish layer, and preserve prior views when the store cannot be read. Replay the same tests on the repaired track.

## Needs a human

Check touch controls at 375 px, contrast in both themes, saved viewpoint restoration and sustained frame rate on the target tablet. The browser preview was unavailable for this review.
