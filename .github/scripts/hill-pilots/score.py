"""Score a single time series only. Never infers coverage or authorizes a change."""
import argparse, json, math, re, statistics
from pathlib import Path

PIN = "4d33d169ff344c1d11a22afe84a83efd3d66baa9"
PRIMARY = {"ordinary":"cold_exit","fault":"red","fittings":"warm_exit","inline":"warm_exit","settings":"warm_exit"}
GUARDS = {"ordinary":["warm_exit","first_pass"],"fault":["repaired_exit"],"fittings":["cold_exit"],"inline":["cold_exit"],"settings":["cold_exit"]}
ORDERS = {"screen":["AB","BA"],"confirm":["BA","AB","BA","AB"]}

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def score(rows, phase, variant, workload, metric):
    require(phase in ORDERS and workload in PRIMARY, "Unknown workload or phase")
    require(bool(re.fullmatch({"ordinary":"B","fault":"B","fittings":"I","inline":"I","settings":"S"}[workload]+r"[A-Za-z0-9_-]+", variant)), "Variant and workload disagree")
    primary = metric == PRIMARY[workload]
    require(primary or metric in GUARDS[workload], "Unknown metric")
    orders = ORDERS[phase]
    require(len(rows) == 2*len(orders), "Incomplete series or extra attempts")
    require(isinstance(rows[0].get("job"),str) and rows[0]["job"].strip(), "Missing hosted job")
    require(re.fullmatch("[0-9a-f]{64}", str(rows[0].get("patch",""))), "Patch digest missing")
    stock, treatment, deltas, pct, losses = [], [], [], [], []
    wins = {"AB":0,"BA":0}
    for i,order in enumerate(orders):
        pair = {}
        for j,arm in enumerate(order):
            r = rows[2*i+j]
            expected = dict(pin=PIN, phase=phase, variant=variant, workload=workload, metric=metric,
                            job=rows[0]["job"], patch=rows[0]["patch"], pair=i+1, arm=arm)
            require(type(r.get("pair")) is int and all(r.get(k)==v for k,v in expected.items()), "Mixed series or wrong order")
            ms=r.get("ms")
            require(r.get("valid") is True and type(ms) in (int,float) and math.isfinite(ms) and ms>0, "Unvalidated or invalid observation")
            pair[arm]=ms
        a,b = pair["A"],pair["B"]
        d=a-b
        stock.append(a)
        treatment.append(b)
        deltas.append(d)
        pct.append(100*d/a)
        wins[order]+=int(d>0)
        if -d > max(1000, .15*a):
            losses.append(i+1)
    m=statistics.median
    threshold=max(1000,.1*m(stock)) if workload in ("ordinary","fault") else max(500,.03*m(stock))
    guard_limit=max(250,.05*m(stock))
    ok=not losses
    if primary:
        ok=ok and m(deltas)>=threshold and min(wins.values())>=1 and sum(wins.values())>=(2 if phase=="screen" else 3)
    else:
        ok=ok and m(deltas)>=-guard_limit
    return dict(phase=phase,variant=variant,workload=workload,metric=metric,orders=orders,primary=primary,
                job=rows[0]["job"],patch=rows[0]["patch"],stock_ms=stock,candidate_ms=treatment,
                savings_ms=deltas,savings_pct=pct,median_saving_ms=m(deltas),median_saving_pct=m(pct),
                median_abs_deviation_ms=m([abs(d-m(deltas)) for d in deltas]),worst_loss_ms=max(0,-min(deltas)),
                wins=wins,hold_pairs=losses,minimum_saving_ms=threshold if primary else None,
                max_median_slowdown_ms=None if primary else guard_limit,timing_gate="met" if ok else "hold")

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    for name in ("phase","variant","workload","metric","path"):
        p.add_argument(name)
    args=p.parse_args()
    observations=[json.loads(line) for line in Path(args.path).read_text().splitlines() if line.strip()]
    print(json.dumps(score(observations,args.phase,args.variant,args.workload,args.metric),indent=2,allow_nan=False))
