# Eleven Yards operator test card — simulation only

The page calls `simulatedGate` from `model.mjs`, not an external device. No I/O, PLC, wiring or operating file is emitted. This is not an installation or safety approval.

| Test | Required |
|---|---|
| Request booster flip | Park brake input true; no simulated lift already moving; exact checked fixture current; flip, widened-window and two nominal docking-path witnesses independently re-read as Clear; chute centre X in [−1.190, −1.110] m; explicit simulated keeper-pin input true; remaining synthetic reactions nonnegative and within declared limits; load at or below 10,600 kg. |
| Request chute swing | Booster not moving (no statement about entire swing/dock sequence). |
| Drum controls | Choose charge, mix, agitate or discharge. Mix/agitation requests use the stated speed bands; an accelerated illustrative batch indicates whether the count is within 70–100. |

The 80 mm keeper window is proved by one strictly larger fixed stowed box spanning all allowed translations. The latch input is supplied by the user, not inferred from a rendering or certified for hardware. Bounds, state and witnesses are provided by the model; never substitute rendered bodies or a stale browser display. The reel's wrong flip is explicitly a *ghost* replay, not an allowed simulated command. Physical fail-safe measures, position feedback, worn pins, braking, actuation and installation are outside the exercise.
