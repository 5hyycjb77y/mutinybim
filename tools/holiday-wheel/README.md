# Winter Wheel

An offline Moves prototype inspired by Covent Garden Market and Rotary Square in London, Ontario. The layout is imagined. The clock displays local market time. No public deployment or RoW game change is needed.

## Run

In a checkout with the repository's locked dependencies installed, run

```sh
node tools/holiday-wheel/build.cjs /tmp/Winter-Wheel.html
```

Open the file in a WebGL 2 browser. The default build is a silent rehearsal. An optional second argument points to a local RoW radio directory with tracks.json and the non-explicit DJ Transit cut. Only the track listed under both stations is accepted. The local file will embed the recording. Keep that export private and outside Git.

- **Wheel** lets you orbit the square, read the market clock, scrub the turn and compare three crate positions. Try In path, View contact, Home and Next stop. The 0° and 30° stops miss the crate. An intermediate pose hits it. The contact interval is a witness, not the onset of contact.
- **Stage & show** starts a fresh build the first time you enter. Place the deck and truss towers. The lighting bar cannot pass the transport brace until it is moved backstage. Lift the bar, finish the stage and assemble the wheel. Move the crate away in Wheel mode if necessary. Press Start show and tap each cue on gold or use Space. The six cues are eight beats apart in a 56-beat excerpt. Reset build starts over.
- **Save checked evidence** exports the wheel witness. Use checkTierWitness with the receiving fixture to reject stale results. Do not accept a digest alone.

## Editable stage in Mutiny

In this fork, run `npm run example -- road-show` for a disposable example. In Script Kit, open the road-show example and use the same model for subsequent actions. Preview edits before accepting them.

1. Choose **Place the kit once** on an empty model. Inspect the 12 shared-type panels, four towers, guide, brace and bar. The bar should meet the brace during its vertical sweep.
2. **Recheck without edits** reads current geometry. **Park brace backstage** proposes one saved position change only if the horizontal check is clear. Unknown linked inventory can prevent that change. The browser alone does not attest inventory completeness.
3. Preview the new lift result, accept the brace move, then reopen the model and recheck. Undo the move or choose **Return brace to transport** to restore the obstruction. The bar always stays at its modeled height. The check sweeps 4.02 m up from its current position.

The 1,900 mm guide and matching shoe datum sit at x = −3,497 mm. The model leaves 12 mm on each side of the guide and 175 mm beyond each end of the 1,550 mm stroke. Check the full stage for clashes separately from the lift. The deck still has soft clearance warnings.

For independent replay, pass the same measured request to `checks.move(ctx, request)` and `straightMoveInput(request)` from `@permitzip/bim-script`. Give the latter result to `checkStraightMove` with the matching snapshot and inventory. Reconstructing endpoints from display text can change the move key.

This is a separate native example. The offline scene does not load edits from this model yet. Neither the stock envelopes nor a clear motion check certify a structure or lifting operation.

## Integration boundary

The private example module lives at `packages/bim-moves/src/examples/holiday-wheel.ts`. It uses the solver and independent reader from the opt-in fork at `317ade4d`. Nothing is added to the public package entry point.

- `cabinPoses(degrees)` accepts 0 through 360 and returns stable cabin IDs and local centres in metres, ordered east, up, minus north. Cabins stay plumb. The anchor and heading are host inputs, separate from this function. No RoW map anchor is assigned.
- `wheel(northM, range)` and `stageLift(parked, range)` declare separate checks in east, north, up. Wheel angles are degrees and bar positions are metres. `check(fixture)` returns the replayed summary plus its witness. Check again after editing geometry. Edge overlap without a centre witness can remain unresolved.
- The show runs on media time or a local rehearsal clock. Timing and scores are game rules. The eventual RoW adapter owns its clock, playback, placement, UI and collision registration.
- The checker covers only upright cabin boxes versus one crate and the lighting bar box versus one brace. The scene is decorative. No full-site, structural, load, dynamic, assembly safety, self-collision or real-operation claims follow. No saved model writes or commissioned equipment are involved.

Visual references include [Tourism London's market photo](https://www.londontourism.ca/guides/the-ultimate-travelling-foodie-crawl-in-downtown-london-ontario) and the [market's theatre listing](https://coventmarket.com/merchants/original-kids-theatre-company/). The scene is built from original procedural geometry. No photos or radio recordings are checked in.
