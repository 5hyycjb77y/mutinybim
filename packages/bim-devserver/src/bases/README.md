# Showcase bases

A showcase base is a named model you can open in the editor and prove a concept on. Each one is a different kind of
building, so a concept can show it holds beyond the campus:

| Base | Scale | Open it | What it's good for |
|---|---|---|---|
| Showcase Campus (`showcase`) | campus | `npm run demo` | every trade together, sheets, copies, proposals |
| 519 Chester (`chester`) | home | `npm run demo:chester` | a real house: rooms, furniture clearances, finishes, Realistic and walk mode, plain-word checks |
| Architecture overhaul, electrical plan, CAD details, enlarged plans | building, detail | `npm run demo:arch`, `demo:electrical`, `demo:details`, `demo:enlarged` | one trade's tools at a time |

The roster lives in `../showcase-bases.ts` (`SHOWCASE_BASES`). `node scripts/devserver.mjs <id>` opens any base; it is the same as
`BIM_DEV_MODEL=<id>`.

## Rules for a base

- **Built from commands or scripts, never a saved model file.** It rebuilds on every engine change, and a reviewer reads
  the diff. Chester is three `defineScript` stages (`chester/house.ts`, `finishes.ts`, `furniture.ts`) run by
  `modelFromScripts`.
- **Says what it shows and what it leaves out.** `shows` lists the concepts; `privacy` says what was stripped. A real
  building carries no town, coordinates, owner, listing or people, and no real security detail.
- **Cheap to build.** It's built in the test on every run. Chester builds in about 0.1 s.

## Add a proof

A proof is one row in a base's `proofs`: an `id`, the `concept` in a sentence, and a `check(model)` that returns
`{ ok, words }` in plain words. `__tests__/showcase-bases.test.ts` runs every proof.

- `status: "holds"`: the concept works on this base. The test fails if it stops working.
- `status: "gap"` with an `issue`: the engine can't do it yet. The test fails once it *passes*, so whoever closes the
  issue promotes the proof to `holds`. Chester's `chester.view-lighting` is one (#902).

Good proofs are the ones a reviewer can't argue with on a toy model: furniture that really doesn't fit, a door that
really swings into a counter, a view that really loses its lighting.

## Add a base

1. Write its builder: scripts with `modelFromScripts`, or commands like `bim-first-party/src/seed/showcase-data-hall.ts`.
2. Add a row to `SHOWCASE_BASES` with `shows`, `privacy` and at least one proof.
3. Add a `demo:<id>` script to the root `package.json`.

Bases in waiting: a manufacturing plant floor (equipment moves and pull-out clearances at plant scale), and Station 9,
a public fire hall tender (every trade at building scale, security devices as "out of scope" plates).
