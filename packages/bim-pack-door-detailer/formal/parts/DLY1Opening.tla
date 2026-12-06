----------------------------- MODULE DLY1Opening -----------------------------
(* DLY-1: a delayed-egress opening, its own category. A fail-safe mag lock
   is fed through a delayed-egress controller and a latching fire relay.
   Immediate FreeEgress is a known FAILED qualification of this category,
   not silently renamed. All properties are STATED design intent for a
   synthetic generic opening: hardware classes only, no product is cited and
   no real door is described. The power-return behaviour is an open gap
   (see DelayedEgress). One Tick = 0.5 s; weak fairness of Tick is time
   progress, not wall-clock scheduling. *)
EXTENDS Naturals
CONSTANTS NuisanceTicks, ReleaseTicks, RequiredTicks, AllowedNuisanceTicks, CancelAfterCommit, FireBypassed
VARIABLES supplyOn, fire, fireLatch, pressure, doorClosed, phase, elapsed,
          owed, age, releaseRecorded
vars == <<supplyOn,fire,fireLatch,pressure,doorClosed,phase,elapsed,owed,age,releaseRecorded>>
timerVars == <<phase,elapsed>>
watchVars == <<owed,age,releaseRecorded>>
Power == INSTANCE Supply WITH on <- supplyOn
Fire == INSTANCE FireAlarmRelay WITH latched <- fireLatch
Fed == supplyOn /\ (IF FireBypassed THEN TRUE ELSE Fire!PowerPass)
Timer == INSTANCE DelayedEgress WITH powered <- Fed
Lock == INSTANCE MagLock WITH coil <- (Fed /\ ~Timer!Released)
Init == Power!Init /\ Fire!Init /\ Timer!Init /\ fire = FALSE /\ pressure = FALSE
        /\ doorClosed = TRUE /\ owed = FALSE /\ age = 0 /\ releaseRecorded = FALSE
Press ==
  /\ ~pressure /\ pressure' = TRUE /\ Timer!Initiate
  /\ owed' = (owed \/ phase' = "countdown")
  /\ age' = IF phase = "armed" THEN 0 ELSE age
  /\ UNCHANGED <<supplyOn,fire,fireLatch,doorClosed,releaseRecorded>>
LetGo ==
  /\ pressure /\ pressure' = FALSE /\ Timer!LetGo
  /\ age' = IF phase = "nuisance" THEN 0 ELSE age
  /\ UNCHANGED <<supplyOn,fire,fireLatch,doorClosed,owed,releaseRecorded>>
ManualOpen ==
  /\ doorClosed /\ Lock!Released /\ doorClosed' = FALSE
  /\ UNCHANGED <<supplyOn,fire,fireLatch,pressure,timerVars,watchVars>>
Close ==
  /\ ~doorClosed /\ doorClosed' = TRUE
  /\ UNCHANGED <<supplyOn,fire,fireLatch,pressure,timerVars,watchVars>>
ManualReset ==
  /\ ~fire /\ ~fireLatch /\ ~pressure /\ doorClosed /\ Timer!Reset
  /\ owed' = FALSE /\ age' = 0 /\ releaseRecorded' = FALSE
  /\ UNCHANGED <<supplyOn,fire,fireLatch,pressure,doorClosed>>
PowerLoss ==
  /\ Power!Lose /\ Timer!PowerLost
  /\ owed' = FALSE /\ age' = 0 /\ UNCHANGED releaseRecorded
  /\ UNCHANGED <<fire,fireLatch,pressure,doorClosed>>
PowerReturn ==
  /\ Power!Restore /\ Timer!PowerReturn
  /\ UNCHANGED <<fire,fireLatch,pressure,doorClosed,watchVars>>
FireOn ==
  /\ ~fire /\ fire' = TRUE /\ Fire!Trip
  /\ IF FireBypassed THEN UNCHANGED <<timerVars,watchVars>>
     ELSE Timer!PowerLost /\ owed' = FALSE /\ age' = 0 /\ UNCHANGED releaseRecorded
  /\ UNCHANGED <<supplyOn,pressure,doorClosed>>
FireOff == /\ fire /\ fire' = FALSE
           /\ UNCHANGED <<supplyOn,fireLatch,pressure,doorClosed,timerVars,watchVars>>
FireReset ==
  /\ fireLatch /\ Fire!Reset /\ Timer!PowerReturn
  /\ UNCHANGED <<supplyOn,fire,pressure,doorClosed,watchVars>>
Tick ==
  /\ Timer!Tick
  /\ owed' = (owed \/ phase' = "countdown" \/ phase' = "released")
  /\ age' = IF phase \in {"nuisance","countdown"}
             THEN IF age < RequiredTicks THEN age + 1 ELSE age ELSE age
  /\ releaseRecorded' = (releaseRecorded \/ phase' = "released")
  /\ UNCHANGED <<supplyOn,fire,fireLatch,pressure,doorClosed>>
Next == \/ Press \/ LetGo \/ ManualOpen \/ Close \/ ManualReset
        \/ PowerLoss \/ PowerReturn \/ FireOn \/ FireOff \/ FireReset \/ Tick
Spec == Init /\ [][Next]_vars /\ WF_vars(Tick)
TypeOK == /\ supplyOn \in BOOLEAN /\ fire \in BOOLEAN /\ fireLatch \in BOOLEAN
          /\ pressure \in BOOLEAN /\ doorClosed \in BOOLEAN
          /\ phase \in {"armed","nuisance","countdown","released"}
          /\ elapsed \in 0..ReleaseTicks /\ age \in 0..RequiredTicks
          /\ owed \in BOOLEAN /\ releaseRecorded \in BOOLEAN
FreeEgress == doorClosed => ENABLED ManualOpen
FireRelease == Fire!Release => Lock!Released
PowerLossRelease == ~supplyOn => Lock!Released
SecureAtRest == (doorClosed /\ Fed /\ phase = "armed") => Lock!Holds
Irrevocable == (owed /\ Fed) => phase \in {"countdown","released"}
ReleaseByDeadline == owed /\ age >= RequiredTicks => Lock!Released
NoEarlyTimedRelease == (owed /\ Fed /\ age < RequiredTicks) => phase # "released"
AlarmUntilReset == (owed /\ Fed) => Timer!RemoteAlarm
NuisanceBound == (phase = "nuisance") => elapsed < AllowedNuisanceTicks
NuisanceAlarm == (Fed /\ phase = "nuisance") => Timer!LocalAlarm = "pulsing"
ManualResetRequired == releaseRecorded => Lock!Released
EventuallyReleased == owed ~> Lock!Released
=============================================================================
