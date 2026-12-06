-------------------------- MODULE LE1LibraryOpening --------------------------
(* Additive qualification of LE1Opening. No inherited state, action,
   setting or property is replaced. The design states the mid-cycle power
   hazard: the inherited NoMotorAgainstLockedStrike is explicitly conditioned
   on ~faulted. This stronger property makes the all-power-state wish
   testable. *)
EXTENDS LE1Opening

NoMotorAgainstHeldLatchAcrossPowerStates ==
  (motor = "opening" /\ pos < LatchClear) => Released
AllPowerExit == (~secPower /\ ~accPower /\ pos = 0 /\ ~manual) => ENABLED ManualOpen
=============================================================================
