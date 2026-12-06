----------------------------- MODULE ELR1Opening -----------------------------
(* STATED wiring: separate lock and accessibility supplies; the controller's
   strike output -> EPT -> the ELR exit device. The device's latch monitor ->
   the sequencer's release wait and, in series, the operator's ACTUATE line.
   That the monitor proves full latch clearance is INFERRED (EarlyMonitor is
   the fault where it signals at coil energization).
   Panel, Supply, Sequencer and LowEnergyOperator are used unchanged. *)
EXTENDS Integers
CONSTANTS StrikeTime, EntryWindow, ExitUnlock,
          OpDelay, WaitLimit, CXHold, NativeGate, TimerOrConfirm,
          FullOpen, HoldOpen, LatchClear, RetractionTicks, ServiceBound,
          EarlyMonitor, BypassGate, InitialEPTBroken, AllowEPTFault,
          AllowMidCyclePowerLoss, FireBypass, ExtraDeadbolt
ASSUME /\ LatchClear \in Nat \ {0} /\ FullOpen \in Nat /\ LatchClear <= FullOpen
       /\ ServiceBound \in Nat \ {0}
       /\ \A b \in {EarlyMonitor,BypassGate,InitialEPTBroken,AllowEPTFault,
                      AllowMidCyclePowerLoss,FireBypass,ExtraDeadbolt} : b \in BOOLEAN
VARIABLES secPower, accPower, fire, broken, manual,
          strikeLeft, entryLeft, exitReq, cause,
          cx, cxCount, pressedBy, cxLockLeft,
          motor, pos, held, age, dogged, awaiting, elapsed
vars == <<secPower,accPower,fire,broken,manual,strikeLeft,entryLeft,exitReq,cause,
          cx,cxCount,pressedBy,cxLockLeft,motor,pos,held,age,dogged,awaiting,elapsed>>
panelVars == <<strikeLeft,entryLeft,exitReq,cause>>
seqVars == <<cx,cxCount,pressedBy,cxLockLeft>>
opVars == <<motor,pos,held>>
elrVars == <<age,dogged>>
Sec == INSTANCE Supply WITH on <- secPower
Acc == INSTANCE Supply WITH on <- accPower
Pnl == INSTANCE Panel WITH powered <- secPower, DropRequests <- FALSE
EPT == INSTANCE PowerTransfer WITH feed <- secPower, broken <- broken
Elr == INSTANCE ExitDeviceELR WITH powered <- EPT!Available,
          retract <- (Pnl!StrikeRelay /\ (IF FireBypass THEN TRUE ELSE ~fire)),
          bar <- manual, earlyMonitor <- EarlyMonitor, MechanicalDogAllowed <- FALSE
Seq == INSTANCE Sequencer WITH powered <- accPower, enableIn <- Pnl!EntryRelay,
          fireIn <- FALSE, confirm <- Elr!Monitor
Gate == IF BypassGate THEN TRUE ELSE Elr!Monitor
Op == INSTANCE LowEnergyOperator WITH powered <- accPower,
          fireInput <- (IF FireBypass THEN FALSE ELSE fire), manualUse <- manual,
          actuate <- (Seq!R2 /\ Gate), maintain <- FALSE
AtRest == Op!AtRest /\ cx = "idle"
Init == /\ Sec!Init /\ Acc!Init /\ Pnl!Init /\ Seq!Init /\ Op!Init /\ Elr!Init
        /\ fire = FALSE /\ broken = InitialEPTBroken /\ manual = FALSE
        /\ awaiting = FALSE /\ elapsed = 0
Card == /\ AtRest /\ ~fire /\ ~awaiting /\ Pnl!Grant
        /\ UNCHANGED <<secPower,accPower,fire,broken,manual,seqVars,opVars,awaiting,elapsed>>
        /\ Elr!InputChanged
OutsidePlate == /\ AtRest /\ ~fire /\ Pnl!EntryRelay /\ Seq!PressOutside
                /\ awaiting' = TRUE /\ elapsed' = 0
                /\ UNCHANGED <<secPower,accPower,fire,broken,manual,panelVars,opVars,elrVars>>
InsidePlate == /\ AtRest /\ ~fire /\ Seq!PressInside /\ Pnl!Request("inside")
               /\ awaiting' = TRUE /\ elapsed' = 0
               /\ UNCHANGED <<secPower,accPower,fire,broken,manual,opVars,elrVars>>
HonourExit == /\ Pnl!Honour
              /\ UNCHANGED <<secPower,accPower,fire,broken,manual,seqVars,opVars,awaiting,elapsed>>
              /\ Elr!InputChanged
DropExit == /\ Pnl!Drop
            /\ UNCHANGED <<secPower,accPower,fire,broken,manual,seqVars,opVars,elrVars,awaiting,elapsed>>
Egress == /\ ~ExtraDeadbolt /\ manual' = TRUE
          /\ awaiting' = FALSE /\ elapsed' = 0
          /\ UNCHANGED <<secPower,accPower,fire,broken,panelVars,seqVars,opVars,elrVars>>
ReleaseBar == /\ manual /\ manual' = FALSE
              /\ UNCHANGED <<secPower,accPower,fire,broken,panelVars,seqVars,opVars,elrVars,awaiting,elapsed>>
SecurityLoss == /\ (IF AllowMidCyclePowerLoss THEN TRUE ELSE AtRest)
                /\ Sec!Lose /\ Pnl!PowerLost /\ Elr!PowerLost
                /\ awaiting' = FALSE /\ elapsed' = 0
                /\ UNCHANGED <<accPower,fire,broken,manual,seqVars,opVars>>
SecurityReturn == /\ Sec!Restore
                  /\ awaiting' = FALSE /\ elapsed' = 0
                  /\ UNCHANGED <<accPower,fire,broken,manual,panelVars,seqVars,opVars>>
                  /\ Elr!InputChanged
AccessLoss == /\ Acc!Lose /\ Seq!PowerLost /\ Op!Cancel
              /\ awaiting' = FALSE /\ elapsed' = 0
              /\ UNCHANGED <<secPower,fire,broken,manual,panelVars,elrVars>>
AccessReturn == /\ Acc!Restore
                /\ UNCHANGED <<secPower,fire,broken,manual,panelVars,seqVars,opVars,elrVars,awaiting,elapsed>>
OpenEPT == /\ AllowEPTFault /\ ~broken /\ broken' = TRUE /\ Elr!PowerLost
           /\ UNCHANGED <<secPower,accPower,fire,manual,panelVars,seqVars,opVars,awaiting,elapsed>>
RepairEPT == /\ broken /\ AtRest /\ broken' = FALSE
             /\ UNCHANGED <<secPower,accPower,fire,manual,panelVars,seqVars,opVars,awaiting,elapsed>>
             /\ Elr!InputChanged
FireOn == /\ ~fire /\ fire' = TRUE
          /\ IF FireBypass THEN UNCHANGED <<seqVars,opVars,elrVars>>
             ELSE Seq!Cancel /\ Op!Cancel /\ Elr!PowerLost
          /\ awaiting' = FALSE /\ elapsed' = 0
          /\ UNCHANGED <<secPower,accPower,broken,manual,panelVars>>
FireOff == /\ fire /\ fire' = FALSE
           /\ UNCHANGED <<secPower,accPower,broken,manual,panelVars,seqVars,opVars,awaiting,elapsed>>
           /\ Elr!InputChanged
Tick == /\ UNCHANGED <<secPower,accPower,fire,broken,manual>>
        /\ Pnl!Tick /\ Seq!Tick /\ Elr!Tick
        /\ Op!Tick(IF pos < FullOpen THEN pos + 1 ELSE pos,
                   IF pos > 0 THEN pos - 1 ELSE 0,FALSE,FALSE,FALSE)
        /\ awaiting' = IF motor' = "opening" THEN FALSE ELSE awaiting
        /\ elapsed' = IF awaiting /\ motor' # "opening"
                      THEN (IF elapsed < ServiceBound THEN elapsed + 1 ELSE elapsed) ELSE 0
        /\ UNCHANGED <<secPower,accPower,fire,broken,manual>>
Next == \/ Card \/ OutsidePlate \/ InsidePlate \/ HonourExit \/ DropExit
        \/ Egress \/ ReleaseBar \/ SecurityLoss \/ SecurityReturn
        \/ AccessLoss \/ AccessReturn \/ OpenEPT \/ RepairEPT \/ FireOn \/ FireOff \/ Tick
Spec == Init /\ [][Next]_vars
TypeOK == /\ secPower \in BOOLEAN /\ accPower \in BOOLEAN /\ fire \in BOOLEAN
          /\ broken \in BOOLEAN /\ manual \in BOOLEAN /\ dogged \in BOOLEAN
          /\ age \in 0..RetractionTicks /\ pos \in 0..FullOpen
          /\ motor \in {"off","opening","holding","closing","stopped"}
          /\ elapsed \in 0..ServiceBound /\ awaiting \in BOOLEAN
FreeEgress == ENABLED Egress
NoMotorAgainstHeldLatch == (motor = "opening" /\ pos < LatchClear) => Elr!Released
FireStopsOperator == fire => motor # "opening"
FireCancelsRetraction == fire => ~Elr!Coil
SecureAtRest == (~Pnl!StrikeRelay /\ ~manual) => Elr!Holds
RequestServedByBound == (awaiting /\ elapsed = ServiceBound /\ secPower /\ accPower /\ ~fire) => motor = "opening"
NewStrokeStartsAtZero == [][(~Elr!Coil /\ Elr!Coil') => age' = 0]_vars
=============================================================================
