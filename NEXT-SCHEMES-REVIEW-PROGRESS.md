# 519 Chester · Schemes independent review

Base `69ed537df38af78335fc1ba93cc614bd654e9756`. Reviewed fork checkpoint `e5cbbf8f4fbce3a84508f8a1ef2a0a57a45522ef` on `codex/chester-next-schemes`. Review branch `codex/chester-next-schemes-review`.

## Done

- **Pass** — six original tests in three suites covered renumbering, missing and duplicate targets, detached openings, ordering, local fork independence, legacy exports and privacy. In a separate private replay, all selectors resolved and removing only the bookcase opening produced a no-match error.
- **Fail** — two new tests expose false matches. The 30 mm probe leaps over a separate 19 mm strip. The midpoint test also accepts a doorway split between Hall and Laundry. Both would place a bookcase at an ambiguous target. The full-width and empty-house controls pass.
- **Pass by inspection** — the scheme payload allows listed choices and hides custom names. No model IDs or site data appear in those fields. Tape notes remain a separate opt-in risk. The shared reader groups dimensions under source labels. The kitchen heading combines “Modelled” and “Measured layout”, which could suggest a stronger provenance than the data supports.
- **Not proven** — the starter tests inspect recipe data only. The active gallery, badge evidence, application, undo, camera stability and Share hookup were pending at this checkpoint.

## Replay and next steps

Ran `jest --runInBand apps/chester-designer/src/__tests__/scheme` before adding the review suite. Also ran `jest --runInBand apps/chester-designer/src/__tests__/share` with all twelve tests passing across five suites. Ran `jest --runInBand apps/chester-designer/src/__tests__/scheme-review.test.ts` and reproduced two failures and one passing control. Next, check both sides along the clear span at the host faces, reject intervening rooms, and replay on the supplied house.

## Needs a human

Confirm the intended partition. Check phone touch at 375 px, both themes, same-spot comparison and frame rate on the target iPad. No browser or device measurements in this review.
