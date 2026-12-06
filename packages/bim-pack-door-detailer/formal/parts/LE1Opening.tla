----------------------------- MODULE LE1Opening -----------------------------
(***************************************************************************)
(* LE-1 built from parts: an accessible low-energy opening. A synthetic,   *)
(* generic opening: hardware classes only.                                 *)
(*                                                                         *)
(* Security side:      Panel + Strike on their own Supply.                 *)
(* Accessibility side: Sequencer + LowEnergyOperator on their own Supply.  *)
(* This module is the wiring. The sides meet at three dry contacts:        *)
(*   exit request  inside plate -> controller REX, isolated from the       *)
(*                 sequencer's inside input                                *)
(*   released      strike release -> sequencer wait, and in series on      *)
(*                 the operator's ACTUATE line                             *)
(*   entry permit  controller's entry-permit relay -> in series with the   *)
(*                 outside plate                                           *)
(* The wait modes (the default, NativeGate, TimerOrConfirm, EdgeWait and  *)
(* AckWait) are competing designs, chosen by constants.                    *)
(***************************************************************************)
EXTENDS Integers

CONSTANTS
  StrikeTime, EntryWindow, ExitUnlock,  \* panel
  OpDelay, WaitLimit, CXHold,           \* sequencer
  NativeGate, TimerOrConfirm, EdgeWait, AckWait, \* sequencer wait mode
  LatchClear, FullOpen, HoldOpen,       \* leaf and operator
  ActuateGated,          \* design: "released" in series with ACTUATE
  FireOnCX,              \* alternative: fire on the sequencer's fire input, not the operator's own
  MiswireOutsideToExit,  \* fault: outside plate wired to the exit-request input
  DropExitRequests       \* fault: a powered panel loses a new exit request (breaks A1)

ASSUME /\ \A c \in {StrikeTime, EntryWindow, ExitUnlock, WaitLimit, LatchClear} : c \in Nat \ {0}
       /\ OpDelay \in Nat /\ FullOpen \in Nat /\ LatchClear <= FullOpen /\ HoldOpen \in Nat
       /\ MiswireOutsideToExit \in BOOLEAN /\ ActuateGated \in BOOLEAN /\ DropExitRequests \in BOOLEAN
       /\ NativeGate \in BOOLEAN /\ FireOnCX \in BOOLEAN /\ CXHold \in Nat \ {0}
       /\ TimerOrConfirm \in BOOLEAN /\ EdgeWait \in BOOLEAN /\ AckWait \in BOOLEAN
       /\ ~(TimerOrConfirm /\ NativeGate) /\ ~(EdgeWait /\ (TimerOrConfirm \/ NativeGate))
       /\ ~(AckWait /\ (EdgeWait \/ TimerOrConfirm \/ NativeGate))

VARIABLES
  strikeLeft, entryLeft, exitReq, cause, secPower,  \* panel and security supply
  cx, cxCount, pressedBy, cxLockLeft,               \* sequencer
  motor, pos, held, accPower,                       \* operator and accessibility supply
  manual, fire,                                     \* the world at the door
  faulted  \* ghost: a security-supply fault has happened during this door cycle

vars == <<strikeLeft, entryLeft, exitReq, cause, secPower, faulted,
          cx, cxCount, pressedBy, motor, pos, held, accPower, manual, fire, cxLockLeft>>
secVars == <<strikeLeft, entryLeft, exitReq, cause, secPower, faulted>>
accVars == <<cx, cxCount, pressedBy, motor, pos, held, accPower, cxLockLeft>>
panelVars == <<strikeLeft, entryLeft, exitReq, cause>>
seqVars   == <<cx, cxCount, pressedBy, cxLockLeft>>
opVars    == <<motor, pos, held>>

-----------------------------------------------------------------------------
(* The parts and the contacts between them *)

SecSupply == INSTANCE Supply WITH on <- secPower
AccSupply == INSTANCE Supply WITH on <- accPower

Pnl == INSTANCE Panel WITH powered <- secPower, DropRequests <- DropExitRequests
Stk == INSTANCE Strike WITH FailSecure <- TRUE, coil <- Pnl!StrikeRelay

Released    == Stk!Released     \* the "released" contact
EntryPermit == Pnl!EntryRelay   \* the entry-permit contact

(* The enable input carries the entry permit; R1 is only read under NativeGate.
   Under the default design the enable input is an external maintained enable. *)
Seq == INSTANCE Sequencer WITH powered <- accPower, enableIn <- EntryPermit,
                               fireIn <- (FireOnCX /\ fire), confirm <- Released

CXRelay1        == Seq!R1
FireRelaysHeld  == Seq!FireHeld
SequenceReady   == Seq!Ready
OperatorCommand == Seq!R2

GatePasses == Released \/ ~ActuateGated   \* the series "released" contact on ACTUATE

Op == INSTANCE LowEnergyOperator WITH powered <- accPower, fireInput <- (fire /\ ~FireOnCX),
        manualUse <- manual, actuate <- (OperatorCommand /\ GatePasses),
        maintain <- FireRelaysHeld

DoorAtRest     == Op!AtRest
StartPermitted == Op!CanStart /\ GatePasses

(* Abstraction: while fire is on the operator's own input, plates start no
   sequence (the operator would refuse the command anyway). *)
PlatesHeard == ~fire \/ FireOnCX

(* The outside plate reaches the sequencer's outside input through the entry
   permit in series, or, under NativeGate, through the sequencer's own R1
   gate. A miswire bypasses both. *)
OutsideReachesSequencer ==
  \/ (IF NativeGate THEN Seq!OutsideEnabled ELSE EntryPermit)
  \/ MiswireOutsideToExit

Init ==
  /\ SecSupply!Init /\ Pnl!Init /\ faulted = FALSE
  /\ AccSupply!Init /\ Seq!Init /\ Op!Init
  /\ manual = FALSE /\ fire = FALSE

-----------------------------------------------------------------------------
(* Security side *)

(* The external inside wait observes the Released contact, not the panel's
   request. A rising edge after the press pulses the sequencer's inside input. *)
EdgeRelease ==
  /\ cx' = (IF EdgeWait /\ cx = "edge-low" /\ ~Released THEN "delaying" ELSE cx)
  /\ cxCount' = (IF EdgeWait /\ cx = "edge-low" /\ ~Released THEN 0 ELSE cxCount)
  /\ UNCHANGED pressedBy

Card ==
  /\ DoorAtRest /\ Pnl!Grant
  /\ UNCHANGED <<secPower, faulted>> /\ EdgeRelease
  /\ UNCHANGED <<motor, pos, held, accPower, cxLockLeft, manual, fire>>

HonourExit ==
  /\ Pnl!Honour
  /\ UNCHANGED <<secPower, faulted>>
  /\ IF AckWait /\ exitReq = "inside" /\ cx = "ack-request" /\ accPower
     THEN /\ cx' = "ack-pending" /\ cxCount' = 0 /\ UNCHANGED pressedBy
     ELSE EdgeRelease
  /\ UNCHANGED <<motor, pos, held, accPower, cxLockLeft, manual, fire>>

DropExit ==
  /\ Pnl!Drop
  /\ UNCHANGED <<secPower, faulted>> /\ UNCHANGED accVars /\ UNCHANGED <<manual, fire>>

SecPowerLoss ==
  /\ SecSupply!Lose /\ Pnl!PowerLost
  /\ faulted' = (faulted \/ motor # "off" \/ cx # "idle")
  /\ cx' = (IF EdgeWait /\ cx = "edge-high" THEN "edge-low" ELSE cx)
  /\ UNCHANGED <<cxCount, pressedBy, motor, pos, held, accPower, cxLockLeft, manual, fire>>

SecPowerReturn ==
  /\ SecSupply!Restore
  /\ UNCHANGED panelVars /\ UNCHANGED faulted /\ UNCHANGED accVars /\ UNCHANGED <<manual, fire>>

-----------------------------------------------------------------------------
(* Accessibility side *)

(* One press closes the sequencer's inside input and, isolated, the panel's
   exit-request input. *)
InsidePlate ==
  /\ PlatesHeard /\ DoorAtRest
  /\ IF AckWait
     THEN /\ accPower /\ cx = "idle"
          /\ cx' = "ack-request" /\ cxCount' = 0 /\ pressedBy' = "inside" /\ UNCHANGED cxLockLeft
     ELSE IF EdgeWait
     THEN /\ accPower /\ cx = "idle"
          /\ cx' = (IF Released THEN "edge-high" ELSE "edge-low")
          /\ cxCount' = 0 /\ pressedBy' = "inside" /\ UNCHANGED cxLockLeft
     ELSE Seq!PressInside
  /\ Pnl!Request("inside")
  /\ faulted' = FALSE  \* a new attempt never inherits another attempt's fault
  /\ UNCHANGED secPower /\ UNCHANGED opVars /\ UNCHANGED <<accPower, manual, fire>>

OutsidePlate ==
  /\ PlatesHeard /\ DoorAtRest /\ OutsideReachesSequencer
  /\ Seq!PressOutside
  /\ IF MiswireOutsideToExit THEN Pnl!Request("outside") ELSE UNCHANGED panelVars
  /\ faulted' = FALSE
  /\ UNCHANGED secPower /\ UNCHANGED opVars /\ UNCHANGED <<accPower, manual, fire>>

AccPowerLoss ==
  /\ AccSupply!Lose /\ Seq!PowerLost /\ Op!Cancel
  /\ faulted' = (faulted /\ ~(motor' = "off" /\ pos = 0))
  /\ UNCHANGED panelVars /\ UNCHANGED <<secPower, manual, fire>>

AccPowerReturn ==
  /\ AccSupply!Restore
  /\ UNCHANGED seqVars /\ UNCHANGED opVars /\ UNCHANGED secVars /\ UNCHANGED <<manual, fire>>

-----------------------------------------------------------------------------
(* The world at the door *)

ManualOpen ==
  /\ (DoorAtRest \/ (motor = "stopped" /\ ~accPower /\ pos = 0 /\ ~manual)) /\ manual' = TRUE
  /\ UNCHANGED secVars /\ UNCHANGED accVars /\ UNCHANGED fire

ManualClose ==
  /\ manual /\ manual' = FALSE
  /\ UNCHANGED secVars /\ UNCHANGED accVars /\ UNCHANGED fire

(* Fire cancels any sequence. On the operator's own input it cancels powered
   motion; on the sequencer's fire input it holds R2, so the operator starts if
   the gate passes. *)
FireOn ==
  /\ ~fire /\ fire' = TRUE
  /\ Seq!Cancel
  /\ IF FireOnCX THEN Op!StartNow(GatePasses) ELSE Op!Cancel
  /\ faulted' = (faulted /\ ~DoorAtRest /\ ~(motor' = "off" /\ pos = 0))
  /\ UNCHANGED secPower /\ UNCHANGED panelVars /\ UNCHANGED <<accPower, manual>>

FireOff ==
  /\ fire /\ fire' = FALSE
  /\ UNCHANGED secVars /\ UNCHANGED accVars /\ UNCHANGED manual

-----------------------------------------------------------------------------
(* Time. Every part ticks together. *)

ControllerTick ==
  /\ ~(AckWait /\ cx = "ack-pending" /\ Released /\ accPower)
  /\ Pnl!Tick
  /\ IF AckWait /\ cx \in {"ack-request", "ack-pending"}
     THEN /\ cxLockLeft' = IF cxLockLeft > 0 THEN cxLockLeft - 1 ELSE 0
          /\ IF cxCount + 1 >= WaitLimit
             THEN cx' = "idle" /\ cxCount' = 0 /\ pressedBy' = "none"
             ELSE cx' = cx /\ cxCount' = cxCount + 1 /\ UNCHANGED pressedBy
     ELSE IF cx \in {"edge-low", "edge-high"}
     THEN /\ cxLockLeft' = IF cxLockLeft > 0 THEN cxLockLeft - 1 ELSE 0
          /\ IF cxCount + 1 >= WaitLimit
             THEN cx' = "idle" /\ cxCount' = 0 /\ pressedBy' = "none"
             ELSE cx' = (IF secPower /\ strikeLeft' > 0 THEN "edge-high" ELSE "edge-low")
                  /\ cxCount' = cxCount + 1 /\ UNCHANGED pressedBy
     ELSE Seq!Tick
  /\ UNCHANGED <<secPower, accPower, manual, fire>>

PlantTick(openTarget, closeTarget, blocked, stopContact, clearStop) ==
  Op!Tick(openTarget, closeTarget, blocked, stopContact, clearStop)

AttemptFaultTick == faulted' = (faulted /\ ~(motor' = "off" /\ pos' = 0 /\ cx' = "idle"))

Tick ==
  /\ ControllerTick
  /\ PlantTick(IF pos + 1 >= FullOpen THEN FullOpen ELSE pos + 1,
               IF pos <= 1 THEN 0 ELSE pos - 1, FALSE, FALSE, FALSE)
  /\ AttemptFaultTick

(* Per-request acknowledgement, including a panel release after the honour. *)
AckHonourBeforeRelease ==
  /\ AckWait /\ secPower /\ exitReq = "inside" /\ cx = "ack-request" /\ accPower /\ ~Released
  /\ exitReq' = "none" /\ cause' = "inside" /\ cx' = "ack-pending" /\ cxCount' = 0
  /\ UNCHANGED <<strikeLeft, entryLeft, secPower, faulted, pressedBy, motor,
                  pos, held, accPower, cxLockLeft, manual, fire>>
AckPanelRelease ==
  /\ AckWait /\ secPower /\ cx = "ack-pending" /\ ~Released
  /\ strikeLeft' = ExitUnlock /\ cause' = "inside"
  /\ UNCHANGED <<entryLeft, exitReq, secPower, faulted, cx, cxCount, pressedBy,
                  motor, pos, held, accPower, cxLockLeft, manual, fire>>
AckDry3 ==
  /\ AckWait /\ cx = "ack-pending" /\ cxCount < WaitLimit /\ Released /\ accPower
  /\ cx' = "delaying" /\ cxCount' = 0
  /\ UNCHANGED <<strikeLeft, entryLeft, exitReq, cause, secPower, faulted,
                  pressedBy, motor, pos, held, accPower, manual, fire, cxLockLeft>>

Next ==
  \/ Card \/ HonourExit \/ DropExit \/ SecPowerLoss \/ SecPowerReturn
  \/ InsidePlate \/ OutsidePlate \/ AccPowerLoss \/ AccPowerReturn
  \/ ManualOpen \/ ManualClose \/ FireOn \/ FireOff \/ Tick \/ AckHonourBeforeRelease \/ AckPanelRelease \/ AckDry3

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
(* Properties. NoMotorAgainstLockedStrike is conditioned on ~faulted: a
   security-supply fault during the door cycle is exempt (LE1LibraryOpening
   adds the unconditional form). *)

NoMotorAgainstLockedStrike == (motor = "opening" /\ pos < LatchClear /\ ~faulted) => Released
NoMotorStartWhileLocked == [][(motor # "opening" /\ motor' = "opening") => Released]_vars
NoReleaseFromOutsideWithoutCard == Released => cause \in {"card", "inside"}
AllowedReleaseCauseWhileAccessibilityOff == (~accPower /\ Released) => cause \in {"card", "inside"}
NoPoweredOpenDuringFire == fire => motor # "opening"
NoCommandedReleaseWithoutSecurityPower == ~secPower => ~Released
ManualUseActionEnabledAtRest == DoorAtRest => ENABLED ManualOpen
AccessibilityLossDoesNotCreateOrExtendRelease ==
  [][(accPower /\ ~accPower') =>
       (strikeLeft' <= strikeLeft /\ (~Released => ~(secPower' /\ strikeLeft' > 0))
        /\ secPower' = secPower /\ cause' = cause /\ entryLeft' <= entryLeft)]_vars

(* AckWait only: an acknowledgement is pending only after a powered honour of
   an inside request. *)
AckPendingOnlyAfterHonour ==
  [][(AckWait /\ cx # "ack-pending" /\ cx' = "ack-pending") =>
       (secPower /\ exitReq = "inside" /\ exitReq' = "none")]_vars

(* Fault controls for the AckWait design; they are not in Next. *)
BadRearm ==
  /\ AckWait /\ cx = "delaying" /\ pressedBy = "inside"
  /\ cx' = "ack-replay" /\ UNCHANGED <<strikeLeft, entryLeft, exitReq, cause,
      secPower, faulted, cxCount, pressedBy, motor, pos, held, accPower, manual, fire, cxLockLeft>>
BadRefire ==
  /\ AckWait /\ cx = "ack-replay" /\ cx' = "delaying" /\ cxCount' = 0
  /\ UNCHANGED <<strikeLeft, entryLeft, exitReq, cause, secPower, faulted,
      pressedBy, motor, pos, held, accPower, manual, fire, cxLockLeft>>
BadNoRelease ==
  /\ AckWait /\ cx = "ack-pending" /\ cxCount < WaitLimit /\ ~Released /\ accPower
  /\ cx' = "delaying" /\ cxCount' = 0
  /\ UNCHANGED <<strikeLeft, entryLeft, exitReq, cause, secPower, faulted,
      pressedBy, motor, pos, held, accPower, manual, fire, cxLockLeft>>
=============================================================================
