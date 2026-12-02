"""Design-day loads, closed weather run and independent bay heat balance."""
import csv
import json
import math
import sqlite3
from engine import run_case,series,write_json
from thermal import BAY,KEY,OUT,RUN,area,base,box

def sizing():
    weather=RUN/"weather"; d,proof=base(weather)
    folder,errors=run_case("sizing",d,weather/"vortex.epw",True)
    with sqlite3.connect(folder/"eplusout.sql") as db:
        peaks=dict(db.execute("SELECT ZoneName,CalcDesLoad FROM ZoneSizes WHERE LoadType='Heating'"))
        inf=series(db,BAY,"Zone Infiltration Mass Flow Rate",1)
    bay=peaks[BAY.upper()]
    weather_folder,weather_errors=run_case("closed-ideal-72h",d,weather/"vortex.epw")
    with sqlite3.connect(weather_folder/"eplusout.sql") as db:
        temps=series(db,BAY,"Zone Mean Air Temperature",3); leakage=series(db,BAY,"Zone Infiltration Mass Flow Rate",3)
        supply=series(db,"IdealLoads_"+BAY,"Zone Ideal Loads Supply Air Sensible Heating Rate",3)
    if len(temps)!=4320: raise ValueError("Missing minute samples in closed weather run: "+str(len(temps)))
    with (OUT/"closed-72h.csv").open("w") as f:
        w=csv.writer(f,lineterminator="\n");w.writerow(["elapsed_min","bay_air_c"]);w.writerows(temps)
    # Independent heat balance using authored layer conductivities and nominal ACH.
    A=dict(wall=0.,roof=0.,ground=0.,door=0.,shared=0.)
    for face in d[KEY].values():
        if face["zone_name"]!=BAY:continue
        bc=face["outside_boundary_condition"];typ=face["surface_type"]
        if bc=="Outdoors": A["wall" if typ=="Wall" else "roof"]+=area(face)
        elif bc=="Ground": A["ground"]+=area(face)
        elif bc=="Surface": A["shared"]+=area(face)
    for door in d["FenestrationSurface:Detailed"].values():
        if d[KEY][door["building_surface_name"]]["zone_name"]!=BAY:continue
        points=list(zip(*[tuple(door[f"vertex_{j}_{k}_coordinate"] for k in "xyz") for j in range(1,5)]))
        A["door"]+=math.prod(max(p)-min(p) for p in points if max(p)>min(p))
    A["wall"]-=A["door"]
    U={k.split(".")[-1]:v["uValueWPerM2K"] for k,v in json.loads((OUT/"building.json").read_text())["assemblies"].items()}
    perimeter=sum(max(hi-lo for lo,hi in box(s)[:2]) for s in d[KEY].values() if s["zone_name"]==BAY and s["surface_type"]=="Wall" and s["outside_boundary_condition"]=="Outdoors")
    rho=95000/(287.05*(273.15+15)); vol=d["Zone"][BAY]["volume"]
    terms={"wall":U["wall"]*A["wall"]*53,"roof":U["roof"]*A["roof"]*53,"closedDoors":1.4*A["door"]*53,
           "slab":U["ground"]*A["ground"]*11,"insulatedEdge":0.10*perimeter*53,"fromWing":-U["partition"]*A["shared"]*5,
           "leakage":rho*1006*vol*0.15/3600*53,"temperedMakeup":rho*1006*0.15*3}
    hand=sum(terms.values())
    data=dict(diagnostic=errors,weatherDiagnostic=weather_errors,geometry=proof,peaksW=peaks,bayW=bay,areasM2=A,
              handTermsW=terms,handW=hand,handDifferencePercent=100*(hand/bay-1),bayVolumeM3=vol,exposedPerimeterM=perimeter,
              closedWeather=dict(samples=len(temps),hours=len(temps)/60,minC=min(t for _,t in temps),maxC=max(t for _,t in temps),
                                 meanLeakageKgS=sum(v for _,v in leakage)/len(leakage)))
    write_json(OUT/"sizing.json",data)
    return data

if __name__=="__main__":
    sizing()
