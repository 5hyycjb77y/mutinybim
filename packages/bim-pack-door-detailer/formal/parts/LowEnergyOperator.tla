-------------------------- MODULE LowEnergyOperator --------------------------
(* A low-energy swing operator on a door closer: a generic low-energy
   operator class, not a specific product. It starts only from rest, holds
   at full open, then closes. Travel targets come from the caller, so a
   physics refinement can pass its own.
   TO MEASURE: the response to an obstruction; no source here states it. *)
EXTENDS Naturals

CONSTANTS FullOpen, HoldOpen

VARIABLES
  motor,      \* "off", "opening", "holding", "closing", "stopped"
  pos,        \* leaf position, 0 = closed
  held,       \* hold-open ticks left
  powered,    \* input: the operator's supply
  fireInput,  \* input: the operator's own fire input is active
  manualUse,  \* input: someone is using the leaf by hand
  actuate,    \* input: the ACTUATE line is closed by a command this tick
  maintain    \* input: ACTUATE is held closed, which keeps the leaf open

AtRest   == motor = "off" /\ pos = 0 /\ ~manualUse
CanStart == powered /\ ~fireInput /\ AtRest

Init == motor = "off" /\ pos = 0 /\ held = 0

(* Supply loss, or the operator's own fire input: powered motion stops and
   the closer takes the leaf closed (STATED). *)
Cancel ==
  /\ motor' = IF motor \in {"opening", "holding", "closing"} /\ pos = 0 THEN "off"
              ELSE IF motor \in {"opening", "holding"} THEN "closing" ELSE motor
  /\ held' = 0 /\ UNCHANGED pos

(* ACTUATE closes with an event rather than on a tick: start at once if able. *)
StartNow(closed) ==
  /\ motor' = IF closed /\ CanStart THEN "opening" ELSE motor
  /\ held' = 0 /\ UNCHANGED pos

(* One tick of travel. blocked holds the leaf where it is; stopContact stops
   the motor against it; clearStop releases a stopped motor. *)
Tick(openTarget, closeTarget, blocked, stopContact, clearStop) ==
  IF blocked
  THEN pos' = pos /\ held' = held /\ motor' = (IF stopContact THEN "stopped" ELSE motor)
  ELSE IF motor = "stopped"
       THEN pos' = pos /\ held' = (IF clearStop THEN 0 ELSE held)
            /\ motor' = (IF clearStop THEN (IF pos = 0 THEN "off" ELSE "closing") ELSE motor)
       ELSE IF actuate /\ CanStart
            THEN motor' = "opening" /\ UNCHANGED <<pos, held>>
            ELSE IF motor = "opening"
                 THEN pos' = openTarget
                      /\ motor' = (IF openTarget = FullOpen THEN "holding" ELSE "opening")
                      /\ held' = (IF openTarget = FullOpen THEN HoldOpen ELSE held)
                 ELSE IF motor = "holding"
                      THEN pos' = pos
                           /\ motor' = (IF held = 0 /\ ~maintain THEN "closing" ELSE "holding")
                           /\ held' = (IF held > 0 THEN held - 1 ELSE 0)
                      ELSE IF motor = "closing"
                           THEN pos' = closeTarget
                                /\ motor' = (IF closeTarget = 0 THEN "off" ELSE "closing")
                                /\ held' = (IF closeTarget = 0 THEN 0 ELSE held)
                           ELSE UNCHANGED <<motor, pos, held>>
=============================================================================
