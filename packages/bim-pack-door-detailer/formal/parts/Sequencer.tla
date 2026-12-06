------------------------------ MODULE Sequencer ------------------------------
(* A door-operator sequencer: a generic sequencer class between an access
   controller and a low-energy operator, not a specific product.
   One Tick = 0.5 s. R2 is the operator command; R1 the lock relay.
   Three ways of waiting for the lock before R2:
     default         wait for an external "released" level; give up after WaitLimit
     NativeGate      the sequencer's own gate: R1 enables the outside input, no release wait
     TimerOrConfirm  an operator-side delay abstraction: delay OR early confirmation
   Inputs are contacts. Which device closes them is the opening's wiring. *)
EXTENDS Naturals

CONSTANTS
  OpDelay,        \* D1: delay before R2, ticks
  WaitLimit,      \* external release-wait bound, ticks
  CXHold,         \* H1: R1 hold after an inside press, ticks
  NativeGate,
  TimerOrConfirm

VARIABLES
  cx,          \* "idle", "waiting" for release or confirmation, "delaying"
  cxCount,     \* ticks in the current phase
  pressedBy,   \* ghost: which plate started the sequence
  cxLockLeft,  \* R1 hold timer
  powered,     \* input: the sequencer's supply
  enableIn,    \* input: maintained access enable
  fireIn,      \* input: maintained fire
  confirm      \* input: the release level the sequencer waits for

R1             == powered /\ (enableIn \/ cxLockLeft > 0)
FireHeld       == powered /\ fireIn                  \* a maintained fire input holds R2 and R3
OutsideEnabled == IF NativeGate THEN R1 ELSE TRUE     \* NativeGate: the outside input needs R1

(* R2 is commanded on this tick. *)
Ready ==
  IF TimerOrConfirm THEN cx = "waiting" /\ (confirm \/ cxCount + 1 >= OpDelay)
  ELSE (cx = "waiting" /\ (confirm \/ NativeGate) /\ OpDelay = 0)
       \/ (cx = "delaying" /\ cxCount + 1 >= OpDelay)
R2 == FireHeld \/ Ready

Init == cx = "idle" /\ cxCount = 0 /\ pressedBy = "none" /\ cxLockLeft = 0

PressInside ==   \* the inside plate's input
  /\ powered /\ cx = "idle"
  /\ cx' = "waiting" /\ cxCount' = 0 /\ pressedBy' = "inside"
  /\ cxLockLeft' = IF NativeGate THEN CXHold ELSE cxLockLeft

(* The outside plate's input. The caller supplies whether the press arrives
   (series contacts, OutsideEnabled, or a miswire that bypasses both). *)
PressOutside ==
  /\ powered /\ cx = "idle"
  /\ cx' = "waiting" /\ cxCount' = 0 /\ pressedBy' = "outside"
  /\ UNCHANGED cxLockLeft

Cancel    == cx' = "idle" /\ cxCount' = 0 /\ pressedBy' = "none" /\ UNCHANGED cxLockLeft
PowerLost == cx' = "idle" /\ cxCount' = 0 /\ pressedBy' = "none" /\ cxLockLeft' = 0

Finish == cx' = "idle" /\ cxCount' = 0 /\ pressedBy' = "none"
Wait   == cx' = cx /\ cxCount' = cxCount + 1 /\ UNCHANGED pressedBy

Tick ==
  /\ cxLockLeft' = IF cxLockLeft > 0 THEN cxLockLeft - 1 ELSE 0
  /\ IF cx = "waiting"
     THEN IF TimerOrConfirm
          THEN IF Ready THEN Finish ELSE Wait
          ELSE IF confirm \/ NativeGate
               THEN cx' = (IF OpDelay = 0 THEN "idle" ELSE "delaying")
                    /\ cxCount' = 0
                    /\ pressedBy' = (IF OpDelay = 0 THEN "none" ELSE pressedBy)
               ELSE IF cxCount + 1 >= WaitLimit THEN Finish ELSE Wait
     ELSE IF cx = "delaying"
          THEN IF cxCount + 1 >= OpDelay THEN Finish ELSE Wait
          ELSE UNCHANGED <<cx, cxCount, pressedBy>>
=============================================================================
