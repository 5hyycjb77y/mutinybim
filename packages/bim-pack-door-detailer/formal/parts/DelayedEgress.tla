---------------------------- MODULE DelayedEgress ----------------------------
(* A delayed-egress controller: a generic controller class in the lock's
   power path, not a specific product. STATED: a nuisance delay of 0, 1, 2
   or 3 s, and a total delay (15 or 30 s) that includes the nuisance delay.
   Once the nuisance delay has passed, initiation can't be withdrawn; the
   controller then stays released until a manual reset. The local alarm
   pulses during the nuisance delay, is steady during the countdown and is
   off once released; the remote alarm stays on until reset. Loss of power
   releases. Manual-reset mode only, on a discrete 0.5 s clock.
   INFERRED: on power return the controller arms again. Whether a released
   controller stays released over a restart is not established; the
   opening's restart qualification deliberately exposes it.
   CancelAfterCommit models the initiating contact miswired to the reset or
   control input; it is not a claim about any product's behaviour. *)
EXTENDS Naturals
CONSTANTS NuisanceTicks, ReleaseTicks, CancelAfterCommit
VARIABLES powered, phase, elapsed
ASSUME /\ NuisanceTicks \in {0,2,4,6} /\ ReleaseTicks \in Nat \ {0}
       /\ NuisanceTicks < ReleaseTicks /\ CancelAfterCommit \in BOOLEAN
Init == phase = "armed" /\ elapsed = 0
Released == ~powered \/ phase = "released"
LocalAlarm == IF ~powered THEN "off" ELSE
              CASE phase = "nuisance" -> "pulsing"
                [] phase = "countdown" -> "steady"
                [] OTHER -> "off"
RemoteAlarm == ~powered \/ phase \in {"countdown", "released"}
Initiate ==
  IF powered /\ phase = "armed"
  THEN phase' = (IF NuisanceTicks = 0 THEN "countdown" ELSE "nuisance") /\ elapsed' = 0
  ELSE UNCHANGED <<phase, elapsed>>
LetGo ==
  IF phase = "nuisance" THEN phase' = "armed" /\ elapsed' = 0
  ELSE IF CancelAfterCommit /\ phase = "countdown"
       THEN phase' = "armed" /\ elapsed' = 0
       ELSE UNCHANGED <<phase, elapsed>>
Reset == powered /\ phase = "released" /\ phase' = "armed" /\ elapsed' = 0
PowerLost == phase' = "armed" /\ elapsed' = 0
PowerReturn == phase' = "armed" /\ elapsed' = 0
Tick ==
  IF powered /\ phase \in {"nuisance", "countdown"}
  THEN /\ elapsed' = elapsed + 1
       /\ phase' = IF elapsed + 1 >= ReleaseTicks THEN "released"
                    ELSE IF elapsed + 1 >= NuisanceTicks THEN "countdown" ELSE phase
  ELSE UNCHANGED <<phase, elapsed>>
=============================================================================
