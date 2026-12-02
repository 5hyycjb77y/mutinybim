# Station 0 MutinyBench draft

**Design** · Six read-only requests for the repository owner. Each row names the input in `model` and `elements`, the expected result and tolerance in `expected_outcome` and `check_positive`, and the artifact comparison in `notes`. The answer and trace checks use MutinyBench's native fields. The named wrong answers are draft controls.

**Read** · Issue #220 describes the benchmark proposal. PR #336 adds the canary row and support for external request sets. This draft follows the request layout on upstream main and the canary convention at the PR head. [Issue #220](https://github.com/permitzip/mutinybim/issues/220) · [PR #336](https://github.com/permitzip/mutinybim/pull/336)

| Source · Read | Commit |
| --- | --- |
| Upstream main and MutinyBench | `0f94189f810d4545c91a6d3ff4cd81b9ec015fcd` |
| PR #336 harness and request format | `6471a914afc33d9e5d132d78ed2ae954a0a792ac` |
| Station model and fixture results | `e1e119b7db0fde2ea46c9ec2dae76dde3b4d4891` |

**Design** · Run the notebook to rebuild the host artifacts. For the native-log case, give the contributor the Study checkout for this run. Its logs are under `.maxx/runs/sizing/eplusout.err` and `.maxx/runs/closed-ideal-72h/eplusout.err`. For the other cases, give the contributor the file identified in the request. Supply the request text and its inputs only.

**Read** · With the PR #336 code installed, the following command loads the set from an absolute path. The PR parser skips the canary row.

```sh
npm run mutinybench -- list --requests /absolute/path/to/requests.station0.jsonl
```

**Design** · The grading draft pairs the harness's reply and trace checks with a comparison to the regenerated artifact for each row. Reply patterns check the labels and units. Numeric checks use absolute tolerances. The artifact comparisons establish which values belong to which scenario, including successful completion of both native runs in S0-04.

**Read** · The current harness starts model examples and exposes them through MCP. The Station 0 requests also need host files and native solver output. **Design** · Full agent runs and built-in control scripts remain future integration work. The draft leaves `verified` false and `reference_script` empty for every request.
