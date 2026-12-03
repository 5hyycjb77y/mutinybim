# bim-pack-openings

An unofficial, opt-in add-on for MutinyBIM. Slice 1 adds door hardware sets, a door hardware schedule and a few
checks on doors. Every example and test uses made-up openings.

- It needs the Architecture add-on (doors, their operation and handing, and the "fire_resistance" rating kind).
  A pack set with Openings but without Architecture is refused up front.
- Its door field "Hardware set (Openings)" (`openings.hardware_set`) holds the id of a hardware-set record saved in
  the model. It is separate from the library's free-text "Hardware set" field (`arch.hardware_set`): library fields
  only reach a field registry when the library bundle is loaded, and free text typed there was never meant to name
  a record, so reading it would raise false "not found" findings.
- It is an out-of-tree add-on built only through the add-on contract, not a proposal to change MutinyBIM itself.

Licence: Apache-2.0 (see LICENSE).

## Basis and review

Slice 1 reads only rating tables saved in the model (and, for exit doors, exit tables). It ships no rating or exit
numbers of its own, and its test tables use invented values that match no code. Each check, and what it rests on:

- `openings.door_rating_mismatch` (error): the door's fire rating is below the minimum that the one rating table saved
  in this model gives for its host wall's rating. The basis is that table, whoever saved it.
- `openings.rating_not_checked` (info): the rating check couldn't run, and the finding says why: no rating kind
  loaded, a missing host, a wall rating that doesn't read, no table, more than one table, no row, or a table with a
  problem. It never guesses.
- `openings.door_rating_unreadable` (warning): the door's rating text doesn't read as a time, or reads as an hour count
  no rating reaches ("90" is read as 90 hours).
- `openings.rated_door_closing_latching` (error): a door that is rated, or sits in a rated wall, should close and latch
  by itself, so its hardware set needs a closing device and latching.
- `openings.rated_door_hold_open` (error): such a door should not be held open unless the hold-open lets go on a fire or
  smoke signal, so a mechanical hold-open fails.
- `openings.hardware_set_missing` (warning): every door names a hardware set saved in the model, once the model has any.
- `openings.hardware_handing_mismatch` (warning): a handed hardware set matches the door's handing, as the schedule
  shows it.
- `openings.hardware_operation_mismatch` (warning): pair hardware goes on pairs, and a pair has pair hardware.

Exit doors are doors where the designer has supplied the occupant load the door serves ("Occupant load served
(Openings)"). Their egress direction ("Egress direction (Openings)") is given in the same terms as the door's swing:
INWARD or OUTWARD. The minimum clear width, and whether the door must swing with egress, come from the one exit table
saved in the model, using the row for the door's occupant count.

- `openings.exit_swing_direction` (error): when the exit table says a door with this many occupants must swing with
  egress, a door that swings one way must swing the way people leave. A door that swings both ways passes.
- `openings.exit_clear_width` (error): the door's opening width is at least the exit table's clear width for its
  occupant count.
- `openings.exit_not_checked` (info): the exit check couldn't run, and the finding says why: a load that isn't a
  number, no table, more than one table, no row, a table problem, no egress direction, or a door that doesn't swing.

These checks are a drafting aid. Each needs licensed review before permit, bid or construction use: a design
professional decides what the project's rules are and saves the table that encodes them.

Open trade questions for slice 2:

1. Should panic hardware fail closing and latching on a rated door? Slice 1 counts it as latching.
2. A later rule for rated pairs that use flush bolts.
3. Closers per leaf on pairs (slice 1 reads one closing device per set).
4. Smoke-barrier doors, which come later.
5. Clear width: slice 1 compares the opening's nominal width. Stops, hardware and the leaf reduce the real clear
   width; should the exit table carry a deduction?
