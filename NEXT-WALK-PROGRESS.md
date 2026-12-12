# 519 Chester · Walk

Base `69ed537df38af78335fc1ba93cc614bd654e9756`. Checkpoints list the previous SHA because each entry ships in the commit it describes. Use `git log --oneline 69ed537d..HEAD` for the final SHA. Tests below use focused Jest with `--runInBand` under `apps/chester-designer/src/__tests__/walk-`.

## W1 · Doorways and collision

- Done after `69ed537d` — an indexed, swept camera envelope that keeps slit walls solid, clips passable door openings only on their host, checks ground support and slides on contact.
- Ran 9 tests. All passed after moving the test cache off the full working volume. Synthetic cases include the D-18a slit, a 56½ × 80 in opening in the bookcase wall, reversed diagonal hosts, thresholds and a step sequence.
- Next — local viewpoints, routing, input, viewer integration and door animation.
- Needs a human — measure frame rate on an iPad. These camera constraints do not evaluate accessibility or egress.

## W2 · Stand here

- Done after local `152cb6ce` / fork `b5c2188f` — local-only named views preserve heading, pitch and position. The saved record stores no model, element or site metadata.
- Ran 12 tests across two suites. All passed, including reload, malformed data and denied storage.
- Next — find walkable routes to floor taps and room names.
- Needs a human — confirm the preferred names for frequently used views.
