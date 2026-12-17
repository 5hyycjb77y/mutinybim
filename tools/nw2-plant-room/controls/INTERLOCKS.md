# AHU start card · virtual simulator interface

**Design only. No PCB drawn, no KiCad export compared, no mains, and no actual fan, damper, alarm or motor. This is not a wiring diagram or a safety system.** Every condition below is a Boolean test input in the toy.

| Virtual state | False condition | Consequence | Basis |
|---|---|---|---|
| Intake switch made | Blade below 75°, or exact motion receipt isn't current and Clear | Virtual fan inhibited | M226, 209 mm shaft preset; verified 0–90°, 45 mm closed-form minimum along the full bar/journal sweep. At the threshold, projected opening is over 64%, at least 14 percentage points above the declared 50%. |
| Damper end switch made | Simulated damper is unconfirmed | Virtual fan inhibited | Declared logic only. The geometry witness used a parked opposed-blade damper. It does not prove end-switch travel. |
| Alarm and smoke normal | Either virtual input is abnormal or absent | Virtual fan off; virtual damper permit removed | Declared toy behavior; no M191 return proof, alarm wiring, actual timing or release application. |
| Overload healthy | Virtual overload is tripped or absent | Virtual fan off | Declared toy behavior; no protection claim. |

The toy combines the virtual auxiliary inputs into one checkbox. The simulator interface data records each independently for the future tabletop mock-up. Mechanical authorization expires as soon as fixture geometry or envelope provenance changes. No permissive is issued for Blocked, extents-only Not proven, or stale answers. An apparent mark on a switch is not a claim that a real sensor, motor, alarm input, or actuator will behave this way.

## Handoff for Backplane

DESIGN.json and the expected net list name **virtual signal breakouts only**. The file intentionally lacks a wired 24 V relay circuit, actuator power path, ratings, protection, fail-safe claims or mains. Enclosure fixture gross dimensions: 85 × 60 × 32 mm, connector face +Y. The nominal board is 60 × 40 mm. Native space preview refused at this gross size (below 1 ft²); the fallback is a gross native reference solid. Usable clearances, lid component heights, cable bend reach and cutouts have not been measured. Do not report FITS until the real mock-up body and installation datum are checked.
