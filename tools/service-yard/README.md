# The Service Yard · Moves round 20 · toys №76–79

Offline synthetic proof bench for four steering families. No BIM model is written. No physical vehicle is controlled. The plan is illustrative; the solver receipt and the independent reader are the evidence.

```sh
npm ci
node tools/service-yard/build.mjs /tmp/service-yard.html
node --import tsx tools/service-yard/qa.mjs /tmp/service-yard.html
```

Open the single HTML file, pick a vehicle, and try **Met**, **Witnessed failure**, or **Not proven**. Move a slider after a check: the old result and its Copy button are invalidated. Copy JSON passes the same parsed serialization that the second reader checked; the read-only text area is available without Clipboard API access.

## Proof scope

- **№76 / M141, all-wheel and crab:** equal steer angles give fixed-yaw translation. The non-crab branch commands axle-center angles and derives four actual wheel directions through their contact velocities. The stop applies to each wheel, not just the two virtual axle angles.
- **№77 / M143, articulated:** no-slip steady turn about one shared hinge. Both body rectangles sweep the path. The axle-orbit radius difference measures rear offtracking; an authored change of hinge angle stops with `hinge-transition`. It does not teleport the rear body or imply the hinge can move through obstacles.
- **№78 / M277, differential:** wheel-rate inputs give the constant unicycle twist. An in-place spin still sweeps the hull corners. The mid-spin obstacle is missed by both parked ends.
- **№79 / M279, Mecanum:** rectangular wheel placement, 45° ideal X rollers. Either all four wheel speeds must satisfy the compatible rolling constraints, or an authored body twist is inverted to individual wheel speeds. Saturation names the failing wheel; marginal comparisons can remain unknown. Slip, traction, motor torque, loads and floor friction are assumptions, not checks.

Vehicle coordinates are mm, radians, and seconds; x forward, y left, positive yaw counterclockwise. Each segment's time in the transcript is local to that segment; the ranges summarize elapsed program time. The turning row compares the outer diameter of the smallest **steady full circle** attained in the declared turning segments to the requested maximum. It includes every body corner, not just pivot travel. It does not search for a tighter possible maneuver; a straight-only program has no turning answer. The continuous obstacle proof uses explicit, exact rectangular footprints and obstacles in 2D, not a model inventory or a 3D fit test. A cell is clear only when separation holds throughout its closed interval. A blocked answer names a geometry pair and a strictly intersecting pose, not earliest contact. Grazing or exhausted coverage stays **Not proven** unless another pose independently witnesses penetration. A verified kinematic range and a collision-free prefix can differ.

The solver uses outward bounds and its own reduced trigonometric series; the zero-import witness reader independently recomputes kinematics, per-cell geometry and all checksums. `mutiny.spatial/2` declared digests name the inputs and answer; the stored digest additionally seals the exact transcript and numerical evidence. Pass the current input as a second argument to the reader to bind a receipt to the scene being checked.

## Analytic references and controls

- [Lynch and Park, *Modern Robotics*, §3.3.3: exponential coordinates](https://modernrobotics.northwestern.edu/nu-gm-book-resource/3-3-3-exponential-coordinates-of-rigid-body-motion/) is the constant-twist pose basis. For an independent scalar control use the half-angle chord: `Δp = R(ψ₀+ωt/2) · t·sinc(ωt/2) · (vx,vy)`.
- [*Modern Robotics*, §§13.3.1 and 13.2](https://modernrobotics.northwestern.edu/chapters/chapter13/) gives the differential and Mecanum velocity maps. For the differential test, r=100 mm, track=500 mm, wheel speeds (2,4) rad/s give 300 mm/s, 0.4 rad/s and a 1,500 mm reference diameter. For the Mecanum test, r=100 mm and axle half-spans totaling 600 mm, rates (2,10,6,6) give (600,200,0.5).
- [Alonzo Kelly, *Wheeled Mobile Robot Kinematics*](https://publications.ri.cmu.edu/storage/publications/pub_files/2010/8/WMR_Kinematics.pdf) derives the wheel-contact velocity constraint. For M141's symmetric 1,000 mm axle offsets with opposite 0.4 rad axle steer, the reference orbit diameter is `2,000/tan(0.4)`, while the actual body outer circle is larger.
- [Kohlmeyer, University of Pretoria, steady-state articulated turning geometry](https://repository.up.ac.za/bitstream/handle/2263/26245/dissertation.pdf?isAllowed=y&sequence=1#page=20) is the two-radius geometry control. The axle circle radius difference in the no-slip hinge model reduces to `|b−a|·|tan(α/2)|`. A symmetric hinge has zero axle-circle difference, but still has two actual footprints to sweep.

This is a scratch Moves handoff, not a production Showcase/MCP vertical-slice PR. Integration and DCO come from the maintainer workflow, not this toy.
