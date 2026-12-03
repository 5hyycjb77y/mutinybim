export type SafetyFixture = "counter" | "egress" | "allocation";

export interface TlaFiles {
  readonly moduleName: string;
  readonly tla: string;
  readonly cfg: string;
}

/** The two closed fixtures have independent, symbolic TLA+ specifications.
 * One Next disjunct per event lets TLC enumerate separately labelled moves.
 */
export function emitSafetyTla(fixture: SafetyFixture): TlaFiles {
  switch (fixture) {
    case "counter":
      return {
        moduleName: "SecurityCounter",
        tla: String.raw`---- MODULE SecurityCounter ----
EXTENDS Naturals
VARIABLE n
Init == n = 0
Hold == UNCHANGED n
Increment == n < 2 /\ n' = n + 1
Reset == n' = 0
Next == Hold \/ Increment \/ Reset
WithinBounds == n \in 0..2
====
`,
        cfg: "INIT Init\nNEXT Next\nINVARIANT WithinBounds\n",
      };
    case "egress":
      return {
        moduleName: "SecurityEgress",
        tla: String.raw`---- MODULE SecurityEgress ----
VARIABLES free, released, moving, faulted
vars == <<free, released, moving, faulted>>
Ready == <<TRUE, FALSE, FALSE, FALSE>>
Confirmed == <<TRUE, TRUE, FALSE, FALSE>>
Motion == <<TRUE, TRUE, TRUE, FALSE>>
RestOnFault == <<TRUE, FALSE, FALSE, TRUE>>
At(v) == free = v[1] /\ released = v[2] /\ moving = v[3] /\ faulted = v[4]
Select(v) == free' = v[1] /\ released' = v[2] /\ moving' = v[3] /\ faulted' = v[4]
Init == At(Ready)
Hold == UNCHANGED vars
Confirm == At(Ready) /\ Select(Confirmed)
Cycle == At(Confirmed) /\ Select(Motion)
Settle == vars \in {Confirmed, Motion} /\ Select(Ready)
Fault == Select(RestOnFault)
Recover == At(RestOnFault) /\ Select(Ready)
Next == Hold \/ Confirm \/ Cycle \/ Settle \/ Fault \/ Recover
FreeEgress == free
ReleaseBeforeMotion == moving => released
FaultRest == faulted => (free /\ ~moving)
RestoredEgress == faulted => ((ENABLED Recover) /\ ~(ENABLED (Recover /\ ~(free' /\ ~moving' /\ ~faulted'))))
FaultResponse == (ENABLED Fault) /\ ~(ENABLED (Fault /\ ~(faulted' /\ free' /\ ~moving')))
====
`,
        cfg: "INIT Init\nNEXT Next\nINVARIANT FreeEgress\nINVARIANT ReleaseBeforeMotion\nINVARIANT FaultRest\nINVARIANT FaultResponse\nINVARIANT RestoredEgress\n",
      };
    case "allocation":
      return {
        moduleName: "SecurityAllocation",
        tla: String.raw`---- MODULE SecurityAllocation ----
EXTENDS Naturals
VARIABLES grant, a, b
vars == <<grant, a, b>>
Init == grant = 0 /\ a = FALSE /\ b = FALSE
Hold == UNCHANGED vars
Select(i) == grant = 0 /\ grant' = i /\ UNCHANGED <<a, b>>
Take == grant # 0 /\ ~a /\ ~b /\ a' = (grant = 1) /\ b' = (grant = 2) /\ UNCHANGED grant
GiveBack == (a \/ b) /\ grant' = 0 /\ a' = FALSE /\ b' = FALSE
Clear == grant # 0 /\ ~a /\ ~b /\ grant' = 0 /\ a' = FALSE /\ b' = FALSE
Next == Hold \/ Select(1) \/ Select(2) \/ Take \/ GiveBack \/ Clear
MutualExclusion == ~(a /\ b)
AuthorizedState == (a => grant = 1) /\ (b => grant = 2)
====
`,
        cfg: "INIT Init\nNEXT Next\nINVARIANT MutualExclusion\nINVARIANT AuthorizedState\n",
      };
    default: throw new RangeError("Choose the counter, allocation or egress fixture.");
  }
}
