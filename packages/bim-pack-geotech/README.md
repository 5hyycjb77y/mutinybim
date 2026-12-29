# `@permitzip/bim-pack-geotech`

Opt-in MutinyBIM add-on for soil borings. A boring keeps what was logged at the hole. Sections draw it as a vertical log at its real position, and the cover over each contact is read from the proposed ground, so an edit to the grade changes the cover and never the contact.

```bash
MUTINYBIM_OPT_IN_ADDONS=@permitzip/bim-pack-geotech npm run mcp
```

## What a boring holds

Only measurements: its position, collar elevation and datum, total depth, layers, samples, every water reading with its date and method, why the hole stopped, and the source log. Each length keeps the unit it was logged in (`m`, `ft` or `ftUS`, the US survey foot).

Nothing is interpreted. There is no layer between holes, no chosen water level, and no fill for a stretch nobody logged.

## Rules it follows

- **Depths run down the hole.** Only vertical holes are handled. A sloped one is refused by name.
- **Datum.** A collar in the site's vertical datum is placed through project zero's elevation in that datum. A site stores an unset elevation as 0, so a site with a named datum and a zero shift isn't tied. In another datum the boring needs a `conversion` with its source. A collar in `project` elevations needs neither. Where the two can't be compared, the section prints why in place of the log, and the check `geotech.boring_not_placed` reports it.
- **Cover** is from finished ground marked `proposed`. With no such ground over the hole, or two surfaces that disagree there, cover is not known.
- **Gaps** stay gaps. A contact is drawn only where two logged layers meet.
- **Sections** print each hole's offset, measured square to the section line. Holes that would print over each other are one log, the nearest that can be placed, and it names the others. Holes a little further apart can still overprint each other's labels at a small scale.
- **Names** are unique. Undoing a rename can still bring a name back that was used since, and the check `geotech.boring_name_shared` reports it.

## Commands, reads and script kit

| Command | Kit function | Does |
| --- | --- | --- |
| `geotech.place_boring` | `geotechKit.placeBoring` | Adds a boring with its log |
| `geotech.revise_boring` | `geotechKit.reviseBoring` | Replaces the whole log of a boring, which keeps its position |

| Read | Input | Output |
| --- | --- | --- |
| `geotech.borings` | `{}` or `{ id }` | `{ borings, unreadable }`: intervals, contacts, water readings, elevations and cover |
| `geotech.showcase_commands` | `{ levelId, idPrefix?, origin? }` | `{ commands }`: two synthetic borings and a section through them |

## Example

```bash
node node_modules/tsx/dist/cli.mjs packages/bim-pack-geotech/examples/run-grade-change.ts --out mutinybim-examples
```

It raises proposed grade by a metre over one synthetic boring, prints the contact and cover, and writes the section before and after as SVG.

## Not here

Reading borings from a file, cone soundings, wells, trial pits, lab tests, settlement, bearing and footing checks, sloped holes, water standing above the ground, 3D bodies and IFC. An IFC export lists borings among the records it left out.
