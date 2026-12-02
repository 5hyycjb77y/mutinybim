# What Station 0 suggests

| Idea (design) | Evidence | First step (design) |
| --- | --- | --- |
| Audit the assembly lineage of every analytical face. | Ran · A roof was geometrically present while its U-value disappeared. | Report the generating element, layer set, material data and fallback per face. |
| Attach a public engineering note to a single kit edit. | Ran · 76 model edits required 76 companion determinations. | Allow a note on a command batch and record its touched ids automatically. |
| Use a travel sweep to drive a ventilation schedule. | Ran · The two mechanisms have different instantaneous clear area and height in the same framed aperture. | Expose projected free aperture and throat height for every sweep state. |
| Export articulated parts using the maintainer's #357 exporter. | Read · Solved body transforms and pivots exist at every sweep state. | Request one glTF node per rigid body, its pivot as node origin, plus the travel sweep as a glTF animation. |
| Certify segmented tracks from their piecewise motion laws. | Ran · The coordination checker could not certify the sectional's clamped hinge angles between samples. | Split a sweep at formula breakpoints and bound each monotonic interval. |
| Make adjacent spaces share conserved analytical face patches. | Ran · The double-height bay produced a full-height/half-height surface pairing. | Split overlapping opposite faces on shared edges, transfer openings and assert equal paired areas before export. |
| Carry the provenance of each reported load component. | Ran · The fallback parser silently added 20% latent to a sensible-only fixture. | Return a measured, derived or missing status per component with native report units. |
| Compare airflow model forms under one operational event. | Ran · A pressure network and the simple wind/stack object gave substantially different minima for the same door area-seconds. | Accept one door motion input, run both airflow models, and report a range plus the calibration measurements needed. |
| Report when an operational event is shorter than the analysis timestep. | Ran · A 90-second hold and its door travel gave a 10.8 K spread in the reported minimum over the tested grids. | Carry event durations into the run manifest and return a convergence table alongside a transient peak. |
| Put directional loads on moving rigid bodies. | Ran · Opposite jamb leaves at the same opening fraction present different normals to the NW wind. | Expose a pose's body normal, area and centre of pressure beside its joint axis, so a load can be resolved in the joint frame. |
