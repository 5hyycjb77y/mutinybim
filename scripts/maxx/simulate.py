"""Run the station's sizing, reference, event and sensitivity cases."""
import argparse
import concurrent.futures
import csv
import contextlib
import io
import tempfile
import gzip
import json
import os
import sqlite3
from thermal import BAY,OUT,RUN,base
from events import schedule
from weather import write_weather

from engine import run_case,series,write_json
from sizing import sizing

@contextlib.contextmanager
def trace_writer(path):
    # Readers can reuse a finished reference while another group regenerates the same case.
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as tmp:
        try:
            with gzip.GzipFile(filename="",mode="wb",fileobj=tmp,mtime=0) as gz:
                with io.TextIOWrapper(gz,encoding="utf-8",newline="") as text:
                    yield text
            tmp.flush()
            os.replace(tmp.name,path)
        finally:
            if os.path.exists(tmp.name): os.unlink(tmp.name)

def simulate(case):
    kind,scenario,factor,curtain,tph,cd,wind,wall_factor=case
    name=f"{kind}-{scenario}-{factor:g}-c{int(curtain)}-t{tph}-d{cd:g}-w{wind:g}-u{wall_factor:g}"
    weather=RUN/"weather" if wind==25 else RUN/f"weather-{wind}"
    sizing_data=json.loads((OUT/"sizing.json").read_text())
    d,_=base(weather,sizing_data["bayW"]*factor)
    d["Timestep"]["Timestep 1"]["number_of_timesteps_per_hour"]=tph
    if wall_factor!=1:
        # Only the exterior wall's insulation changes. Preserve the roof, slab, door and heat capacity.
        construction=d["Construction"]["Const_LayerSet_station.wall"]
        layer=next(k for k,v in construction.items() if "insulation" in v)
        mat=dict(d["Material"][construction[layer]])
        r=0.17+sum(d["Material"][v]["thickness"]/d["Material"][v]["conductivity"] for v in construction.values())
        orig=mat["thickness"]/mat["conductivity"]; new=r/wall_factor-(r-orig)
        mat["conductivity"]=mat["thickness"]/new
        d["Material"]["Sensitivity wall insulation"]=mat; construction[layer]="Sensitivity wall insulation"
    event=schedule(d,kind,scenario,curtain,json.loads((OUT/"doors.json").read_text()),cd)
    folder,diagnostic=run_case(name,d,weather/"vortex.epw")
    with sqlite3.connect(folder/"eplusout.sql") as db:
        temp=series(db,BAY,"Zone Mean Air Temperature",3)
        if len(temp)!=72*tph: raise ValueError(name+" invalid timestep count "+str(len(temp)))
        def vals(key,var):
            data=series(db,key,var,3)
            if len(data)!=len(temp): raise ValueError(name+" missing "+var+" "+key)
            return [v for _,v in data]
        gas=vals("Bay Gas Coil","Heating Coil NaturalGas Energy")
        mau=vals("MAU Coil","Heating Coil NaturalGas Energy")
        flow=vals(BAY,"Zone Ventilation Mass Flow Rate")
        site_wind=vals(BAY,"Zone Outdoor Air Wind Speed")
        fraction=vals("Door event","Schedule Value")
        opening_area=d["ZoneVentilation:WindandStackOpenArea"]["Active front door"]["opening_area"]
        measured_area_seconds=sum(fraction)*opening_area*3600/tph
        if abs(measured_area_seconds-event["openAreaSeconds"])>0.01:
            raise ValueError(f"{name} solver door area-time {measured_area_seconds} differs from {event['openAreaSeconds']}")
    total=sum(gas)+sum(mau)
    case_out=RUN/"traces";case_out.mkdir(exist_ok=True)
    with trace_writer(case_out/(name+".csv.gz")) as f:
        writer=csv.writer(f,lineterminator="\n");writer.writerow(["elapsed_min","bay_air_c","door_kg_s","unit_heater_gas_j","makeup_gas_j"])
        writer.writerows((t,round(v,6),round(m,6),round(a,2),round(b,2)) for (t,v),m,a,b in zip(temp,flow,gas,mau))
    window=[(t,v) for t,v in temp if t>=event["start"]] if event["n"] else temp
    minimum=min(v for _,v in window)
    close=event["lastClose"];recover=None
    if close is not None:
        recover=next((max(0,t-close) for t,v in window if t>=close and v>=14),None)
    return dict(id=name,door=kind,scenario=scenario,factor=factor,curtain=curtain,tph=tph,cd=cd,wind=wind,wallUFactor=wall_factor,
                warnings=diagnostic["warnings"],severe=diagnostic["severe"],minimumC=minimum,preCallC=next((v for t,v in reversed(temp) if t<=event["start"]),None),
                recoveryMin=recover,gasKWh=total/3.6e6,unitGasKWh=sum(gas)/3.6e6,mauGasKWh=sum(mau)/3.6e6,
                holds1K=minimum>=14,peakDoorKgS=max(flow),localWindMS=max(site_wind),peakMassStepMin=temp[flow.index(max(flow))][0],**event)

def cases(mode):
    curves=("bifold","sectional"); scenarios=("single","three","night")
    if mode=="calls":
        jobs=[(k,s,f,c,60,0.60,25,1) for k in curves for s in scenarios for f in (0.8,1,1.2) for c in (False,True)]
        jobs.extend(("bifold","none",f,False,60,0.60,25,1) for f in (0.8,1,1.2))
    else:
        jobs=[]
        for tph,cd,wind,u in [(60,.6,25,1),(20,.6,25,1),(6,.6,25,1),(60,.5,25,1),(60,.65,25,1),(60,.6,10,1),(60,.6,40,1),(60,.6,25,.75),(60,.6,25,1.25)]:
            for s in ("single","none"): jobs.append(("bifold",s,1.2,False,tph,cd,wind,u))
    for w in {c[6] for c in jobs if c[6]!=25}: write_weather(RUN/f"weather-{w}",w)
    with concurrent.futures.ThreadPoolExecutor(max_workers=int(os.environ.get("MAXX_WORKERS",2))) as pool: results=list(pool.map(simulate,jobs))
    for r in results:
        if not r["n"]: continue
        baseline=next(v for v in results if v["n"]==0 and all(v[k]==r[k] for k in ("tph","wallUFactor","wind","cd","factor")))
        r["incrementalGasKWhPerCall"]=(r["gasKWh"]-baseline["gasKWh"])/r["n"]
        r["baselineMinC"]=baseline["minimumC"]
    write_json(OUT/(mode+".json"),results)
    if mode=="calls":
        with (OUT/"scenarios.csv").open("w") as f:
            rows=[r for r in results if r["n"]]; w=csv.DictWriter(f,rows[0].keys(),lineterminator="\n");w.writeheader();w.writerows(rows)
        # Complete traces for all cases, including their no-call references, in one compressed CSV.
        with trace_writer(OUT/"scenario-traces.csv.gz") as dest:
            dest.write("scenario_id,elapsed_min,bay_air_c,door_kg_s,unit_heater_gas_j,makeup_gas_j\n")
            for r in results:
                with gzip.open(RUN/"traces"/(r["id"]+".csv.gz"),"rt") as src:
                    next(src);dest.writelines(r["id"]+","+line for line in src)

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("phase",choices=["sizing","calls","checks","trial"])
    arg=parser.parse_args().phase
    if arg=="sizing": sizing()
    elif arg=="trial": print(json.dumps(simulate(("bifold","single",1,False,60,.6,25,1)),indent=2))
    else: cases(arg)
