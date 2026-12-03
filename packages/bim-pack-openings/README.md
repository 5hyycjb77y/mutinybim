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
