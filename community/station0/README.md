# Station 0 in a polar vortex

**Read** · Station 0 is a synthetic hall sized like Station 9's apparatus bay (a public open-data model of a real fire hall). It has five drive-through lanes at 4,880 mm centres, a depth of 17,935 mm, a clear height of 7,700 mm and square door frames 4,267 mm on each side.

**Design** · The model adds a two-storey wing. MutinyBIM solves the moving parts of two kinds of bay door and measures each door's clear opening as it travels. EnergyPlus uses that opening to simulate outdoor airflow, bay temperature and heating through a three-day cold snap.

## Run the notebook

[![Open in Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/5hyycjb77y/mutinybim/blob/b76626aa0d132e996739ad93aea0a55efead943d/community/station0/station0.ipynb)

**Design** · Open the notebook, choose **CPU** in **Runtime → Change runtime type**, and select **Runtime → Run all**. It uses a fresh workspace, clones the fork's `dot/station0-colab` branch, checks the pinned study sources, runs `npm ci` and checks the EnergyPlus 26.1 archive's SHA-256 before extracting it. It then runs `npm run maxx:polar-vortex` and displays five headlines, the door opening table and two small charts. The run prints the paths to the result files and logs. [Notebook file](station0.ipynb)

## Evidence and limits

| Label | Station 0 |
| --- | --- |
| **Ran** | The default model produced 13 watertight zones and 10 hosted vehicle doors. Both native door sweeps ran. EnergyPlus 26.1 completed the closed-door design day and the 72-hour closed run with zero severe errors. The design-day bay load was 29.19 kW, compared with 29.65 kW in the independent heat balance. |
| **Ran** | At 1.2× heater capacity with the curtain off, the single bifold call produced a −21.0 °C minimum in the simple airflow model and −0.02 °C in the pressure network. The baseline airflow models remain unreconciled. |
| **Design** | The site and weather are synthetic. Door timing, leakage and curtain effectiveness are assumptions. The sectional track is approximate. Temperature minima and recovery times depend on the zone timestep and airflow formulation. |
| **Design** | Field measurements of leakage, door timing, curtain performance and operating loads are outstanding. The well-mixed bay temperature cannot establish floor-level temperatures or freeze damage. The sweep clearance bound applies to the specified parked box. |

**Read** · The pressure-network variant uses `rear-1` to locate its rear crack. **Ran** · The independent X2 Cloud Linux run reproduced the default study on Node 24.22.3 and found that removing the rear doors stopped pressure-network input assembly before EnergyPlus launched. [Study report](../../REPORT.md) · [X2 rerun at `942402a`](https://github.com/5hyycjb77y/mutinybim/blob/942402aa283846742e16aafb517ae3de1b243266/REPRO.md)

## Pinned dependencies

**Read** · The study runs on the fork's integration at `e1e119b7db0fde2ea46c9ec2dae76dde3b4d4891`. It depends on the following unmerged work and the integration fixes. [Integration record](https://github.com/5hyycjb77y/mutinybim/blob/e1e119b7db0fde2ea46c9ec2dae76dde3b4d4891/SETUP.md)

| Dependency · Read | Integrated source SHA |
| --- | --- |
| Shared analytical space boundaries and collinear joins, [PR #335](https://github.com/permitzip/mutinybim/pull/335) | `0312dfaa21f1a810aa769563b7c93c484cf39630` |
| Thermal analysis contract and epJSON compiler, [PR #355](https://github.com/permitzip/mutinybim/pull/355) and its prerequisites | `7c4c92f3dca85ac9f074505317bd75edd1fccd78` |
| Schema-3 parts kernel and motion coordination, [r4f](https://github.com/5hyycjb77y/mutinybim/commit/01a9d55db87030d0e9bc7e9eb9943961c3fe0323) | `01a9d55db87030d0e9bc7e9eb9943961c3fe0323` |

**Read** · The badge follows the one-click notebook layout of the community mixer at `bf6fbf86e6c9a225083eef781f240c382dc775b3`. [Mixer README](https://github.com/5hyycjb77y/mutinybim-mixer/blob/bf6fbf86e6c9a225083eef781f240c382dc775b3/README.md)

**Design** · The licence for this package is pending.

**Design** · [MutinyBench task-set draft](bench/README.md) and [five good first ideas](IDEAS.md).
