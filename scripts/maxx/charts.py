"""Small report figures, drawn from the published timestep traces and case summaries."""
import csv
import gzip
import json
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

OUT=Path("maxx-out")
COLORS={"bifold":"#216174","sectional":"#a24836"}
plt.rcParams.update({"font.size":9,"axes.spines.right":False,"axes.spines.top":False,"figure.dpi":125})

def save(fig,name):
    path=OUT/name
    fig.tight_layout();fig.savefig(path,facecolor="white");plt.close(fig)
    if path.stat().st_size>=150000:raise ValueError(f"{path} exceeds the plot size budget")

def calls():
    rows=json.loads((OUT/"calls.json").read_text())
    selected={r["id"]:r for r in rows if r["scenario"]=="single" and r["factor"]==1.2 and not r["curtain"]}
    traces={k:([],[]) for k in selected}
    with gzip.open(OUT/"scenario-traces.csv.gz","rt") as f:
        for r in csv.DictReader(f):
            if r["scenario_id"] in selected and 1790<=int(r["elapsed_min"])<=1980:
                x,y=traces[r["scenario_id"]];x.append(int(r["elapsed_min"])-1800);y.append(float(r["bay_air_c"]))
    fig,ax=plt.subplots(figsize=(5.7,3.0))
    for k,(x,y) in traces.items():
        door=selected[k]["door"];ax.plot(x,y,color=COLORS[door],label=door.capitalize(),lw=1.7)
    ax.axhline(14,color="#777",ls=":",label="Recovery threshold")
    ax.set(xlabel="Minutes since departure",ylabel="Bay air temperature (°C)",title="One call with 1.2× bay heat")
    ax.grid(axis="y",alpha=.2); ax.legend(fontsize=8,ncol=2);save(fig,"single-call.png")
    fig,ax=plt.subplots(figsize=(5.7,3.1))
    for i,k in enumerate(("single","three","night")):
        for j,door in enumerate(COLORS):
            for c in (False,True):
                r=next(v for v in rows if v["scenario"]==k and v["door"]==door and v["curtain"]==c and v["factor"]==1.2)
                ax.bar(i-.30+.20*(j*2+int(c)),r["incrementalGasKWhPerCall"],width=.18,color=COLORS[door],
                       alpha=.48 if c else 1,label=f"{door.capitalize()}"+(" + curtain" if c else "") if i==0 else None)
    ax.set(xticks=[0,1,2],xticklabels=["One call","Three calls","Twelve calls"],ylabel="Incremental gas (kWh/call)",title="Door choice and a 50% effective-area curtain")
    ax.grid(axis="y",alpha=.18);ax.legend(fontsize=7,ncol=2);save(fig,"gas-per-call.png")

if __name__=="__main__":calls()
