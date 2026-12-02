"""Station-specific geometry checks, boundary conditions and actual zone equipment."""
import collections
import copy
import itertools
import json
import math
from pathlib import Path

RUN = Path(".maxx")
OUT = Path("maxx-out")
EPLUS = RUN / "energyplus/energyplus"
KEY = "BuildingSurface:Detailed"
BAY = "Zone_001_bay"
AXES = "xyz"
MONTHS = "january february march april may june july august september october november december".split()

def vertices(surface):
    return [tuple(p["vertex_"+k+"_coordinate"] for k in AXES) for p in surface["vertices"]]

def box(surface):
    coords=list(zip(*vertices(surface)))
    return tuple((min(c),max(c)) for c in coords)

def rectify(doc):
    """Split coincident opposing rectangular faces on common edges, preserving area and winding."""
    surfaces=doc[KEY]; bounds={k:box(v) for k,v in surfaces.items()}
    patches={}; by_box=collections.defaultdict(list); renames={}
    for name,wall in surfaces.items():
        bounds0=bounds[name]
        axis=next(k for k,(a,b) in enumerate(bounds0) if a==b)
        u,v=[k for k in range(3) if k!=axis]
        cuts=[set(bounds0[u]),set(bounds0[v])]
        for peer,b in bounds.items():
            if surfaces[peer]["zone_name"]==wall["zone_name"] or b[axis]!=bounds0[axis]: continue
            ranges=[(max(bounds0[k][0],b[k][0]), min(bounds0[k][1],b[k][1])) for k in (u,v)]
            if all(hi>lo+1e-7 for lo,hi in ranges):
                for c,r in zip(cuts,ranges): c.update(r)
        intervals=[list(itertools.pairwise(sorted(c))) for c in cuts]
        tiles=list(itertools.product(*intervals)); renames[name]=[]
        for i,uv in enumerate(tiles):
            key=name if len(tiles)==1 else f"{name}_piece_{i+1}"
            geom=copy.deepcopy(wall); new=[]
            for old in vertices(wall):
                p=list(old)
                for k,r in zip((u,v),uv): p[k]=r[int(old[k]==bounds0[k][1])]
                new.append({"vertex_"+c+"_coordinate":n for c,n in zip(AXES,p)})
            if wall["surface_type"]=="Wall":
                first=next(j for j,p in enumerate(new) if p["vertex_z_coordinate"]>new[(j+1)%4]["vertex_z_coordinate"])
                new=new[first:]+new[:first]
            geom["vertices"]=new
            patches[key]=geom; by_box[box(geom)].append(key); renames[name].append(key)
    pairs=0
    for group in by_box.values():
        if len(group)==1:
            if patches[group[0]]["outside_boundary_condition"]=="Surface": raise ValueError("Unpaired "+str(group))
            continue
        if len(group)!=2: raise ValueError("Overlapping zones "+str(group))
        a,b=group
        for n,peer in ((a,b),(b,a)):
            patches[n].update(outside_boundary_condition="Surface", outside_boundary_condition_object=peer, sun_exposure="NoSun",wind_exposure="NoWind")
        pairs+=1
    for name,o in doc.get("FenestrationSurface:Detailed",{}).items():
        pts=[tuple(o[f"vertex_{j}_{k}_coordinate"] for k in AXES) for j in range(1,5)]
        parents=[n for n in renames[o["building_surface_name"]] if all(all(lo-1e-6<=x<=hi+1e-6 for (lo,hi),x in zip(box(patches[n]),p)) for p in pts)]
        if len(parents)!=1: raise ValueError("Opening needs geometry review: "+name)
        o["building_surface_name"]=parents[0]
        # Preserve aperture area. A 1 mm numerical sill avoids coincident bottom edges
        # in EnergyPlus solar clipping after the building rotation.
        floor=box(patches[parents[0]])[2][0]
        if min(p[2] for p in pts)==floor:
            pts=[(x,y,z+0.001) for x,y,z in pts]
        first=next(j for j,p in enumerate(pts) if p[2]>pts[(j+1)%4][2])
        for j,p in enumerate(pts[first:]+pts[:first],1):
            for k,x in zip(AXES,p): o[f"vertex_{j}_{k}_coordinate"]=x
    for n,names in renames.items():
        if not math.isclose(area(surfaces[n]),sum(area(patches[k]) for k in names),abs_tol=1e-7): raise ValueError("Face area changed: "+n)
    doc[KEY]=patches
    return {"originalFaces":len(surfaces),"tiledFaces":len(patches),"reciprocalPairs":pairs,"containedOpenings":len(doc.get("FenestrationSurface:Detailed",{}))}

def area(surface):
    return math.prod(hi-lo for lo,hi in box(surface) if hi>lo)

def put(d,kind,name,**fields):
    d.setdefault(kind,{})[name]=fields

def fan(d,name,src,dst,flow,pressure=110):
    put(d,"Fan:ConstantVolume",name,availability_schedule_name="AlwaysOn",fan_total_efficiency=0.65,
        pressure_rise=pressure,maximum_flow_rate=flow,motor_efficiency=0.9,motor_in_airstream_fraction=1,
        air_inlet_node_name=src,air_outlet_node_name=dst)

def coil(d,name,src,dst,capacity):
    put(d,"Coil:Heating:Fuel",name,availability_schedule_name="AlwaysOn",fuel_type="NaturalGas",
        burner_efficiency=0.85,nominal_capacity=capacity,air_inlet_node_name=src,air_outlet_node_name=dst)

def equipment(kind,name,seq):
    return dict(zone_equipment_object_type=kind,zone_equipment_name=name,zone_equipment_cooling_sequence=seq,
                zone_equipment_heating_or_no_load_sequence=seq)

def make_up(d,capacity):
    flow=0.15
    # Fixed outdoor air delivery for the study with equal powered exhaust; gas coil tempers to 12 C.
    put(d,"Schedule:Constant","MauSupply",schedule_type_limits_name="Temperature",hourly_value=12)
    put(d,"OutdoorAir:Node","MAU Outdoor")
    fan(d,"MAU Supply Fan","MAU Outdoor","MAU Fan Out",flow)
    fan(d,"MAU Exhaust Fan","MAU Exhaust","MAU Exhaust Out",flow)
    coil(d,"MAU Coil","MAU Fan Out","MAU Supply",15000)
    put(d,"ZoneHVAC:OutdoorAirUnit:EquipmentList","MAU Equipment",component_1_object_type="Coil:Heating:Fuel",component_1_name="MAU Coil")
    put(d,"ZoneHVAC:OutdoorAirUnit","MAU",availability_schedule_name="AlwaysOn",zone_name=BAY,outdoor_air_flow_rate=flow,
        outdoor_air_schedule_name="AlwaysOn",supply_fan_name="MAU Supply Fan",supply_fan_placement="BlowThrough",
        exhaust_fan_name="MAU Exhaust Fan",exhaust_air_flow_rate=flow,exhaust_air_schedule_name="AlwaysOn",unit_control_type="TemperatureControl",
        high_air_control_temperature_schedule_name="MauSupply",low_air_control_temperature_schedule_name="MauSupply",outdoor_air_node_name="MAU Outdoor",
        airoutlet_node_name="MAU Supply",airinlet_node_name="MAU Exhaust",supply_fanoutlet_node_name="MAU Fan Out",outdoor_air_unit_list_name="MAU Equipment")
    conn=next(c for c in d["ZoneHVAC:EquipmentConnections"].values() if c["zone_name"]==BAY)
    supply=conn["zone_air_inlet_node_or_nodelist_name"]
    put(d,"NodeList","Bay Supplies",nodes=[{"node_name":supply},{"node_name":"MAU Supply"}])
    conn["zone_air_inlet_node_or_nodelist_name"]="Bay Supplies"
    exhaust=["MAU Exhaust"]
    original=d["ZoneHVAC:EquipmentList"][conn["zone_conditioning_equipment_list_name"]]["equipment"][0]
    supplemental=equipment(original["zone_equipment_object_type"],original["zone_equipment_name"],2)
    if capacity is not None:
        d["ZoneHVAC:IdealLoadsAirSystem"].pop(supplemental["zone_equipment_name"])
        exhaust.append("Heater Return")
        # Air flow is fixed across capacity variants to isolate coil capacity.
        fan(d,"Bay Recirculation Fan","Heater Return","Heater Fan Out",2.5,80)
        coil(d,"Bay Gas Coil","Heater Fan Out",supply,capacity)
        put(d,"ZoneHVAC:UnitHeater","Bay Heater",availability_schedule_name="AlwaysOn",air_inlet_node_name="Heater Return",
            air_outlet_node_name=supply,supply_air_fan_object_type="Fan:ConstantVolume",supply_air_fan_name="Bay Recirculation Fan",
            maximum_supply_air_flow_rate=2.5,heating_coil_object_type="Coil:Heating:Fuel",heating_coil_name="Bay Gas Coil",
            supply_air_fan_operation_during_no_heating="No")
        supplemental=equipment("ZoneHVAC:UnitHeater","Bay Heater",2)
    d["ZoneHVAC:EquipmentList"][conn["zone_conditioning_equipment_list_name"]]["equipment"]=[equipment("ZoneHVAC:OutdoorAirUnit","MAU",1),supplemental]
    put(d,"NodeList","Bay Exhausts",nodes=[{"node_name":n} for n in exhaust])
    conn["zone_air_exhaust_node_or_nodelist_name"]="Bay Exhausts"

def base(weather,capacity=None):
    d=json.loads((RUN/"station.epJSON").read_text())
    proof=rectify(d)
    d.update(json.loads((weather/"environment.json").read_text()))
    for loads in ("People","Lights","ElectricEquipment"): d.pop(loads,None)
    for ideal in d["ZoneHVAC:IdealLoadsAirSystem"].values():
        ideal.pop("design_specification_outdoor_air_object_name",None)
        ideal.pop("outdoor_air_inlet_node_name",None)
    for outdoor in d["DesignSpecification:OutdoorAir"].values(): outdoor.update(outdoor_air_flow_per_person=0,outdoor_air_flow_per_zone_floor_area=0)
    d["Sizing:Parameters"]["Sizing:Parameters 1"].update(heating_sizing_factor=1,cooling_sizing_factor=1)
    put(d,"Site:GroundTemperature:BuildingSurface","Winter soil",**{m+"_ground_temperature":4 for m in MONTHS})
    put(d,"Schedule:Constant","WingHeat",schedule_type_limits_name="Temperature",hourly_value=20)
    put(d,"ThermostatSetpoint:DualSetpoint","Wing setpoints",heating_setpoint_temperature_schedule_name="WingHeat",cooling_setpoint_temperature_schedule_name="CoolingSetpoint")
    for t in d["ZoneControl:Thermostat"].values():
        z=t["zone_or_zonelist_name"]
        if z!=BAY: t["control_1_name"]="Wing setpoints"
        put(d,"ZoneInfiltration:DesignFlowRate","Leakage "+z,zone_or_zonelist_or_space_or_spacelist_name=z,schedule_name="AlwaysOn",
            design_flow_rate_calculation_method="AirChanges/Hour",air_changes_per_hour=0.15 if z==BAY else 0.2,
            constant_term_coefficient=1,temperature_term_coefficient=0,velocity_term_coefficient=0,velocity_squared_term_coefficient=0)
    # Line bridge at the insulated exposed slab edge; design psi applies over this constant winter boundary.
    # Assign perimeter by ground-contact exterior walls, excluding shared walls and upper floors.
    for z in d["Zone"]:
        faces=[s for s in d[KEY].values() if s["zone_name"]==z and s["surface_type"]=="Wall" and
               s["outside_boundary_condition"]=="Outdoors" and box(s)[2][0]==0]
        length=sum(max(hi-lo for lo,hi in box(s)[:2]) for s in faces)
        if length:
            put(d,"OtherEquipment","Slab edge "+z,fuel_type="None",zone_or_zonelist_or_space_or_spacelist_name=z,
                schedule_name="AlwaysOn",design_level_calculation_method="EquipmentLevel",design_level=-0.10*length*((15 if z==BAY else 20)+38),
                fraction_latent=0,fraction_radiant=0,fraction_lost=0)
    make_up(d,capacity)
    put(d,"Output:SQLite","Study SQL",option_type="SimpleAndTabular")
    for i,(key,name) in enumerate([(BAY,"Zone Mean Air Temperature"),(BAY,"Zone Ventilation Current Density Volume Flow Rate"),
                                  (BAY,"Zone Ventilation Mass Flow Rate"),(BAY,"Zone Ventilation Sensible Heat Loss Energy"),
                                  (BAY,"Zone Infiltration Mass Flow Rate"),("Bay Gas Coil","Heating Coil NaturalGas Energy"),
                                  ("MAU Coil","Heating Coil NaturalGas Energy"),("Bay Gas Coil","Heating Coil Heating Energy"),
                                  ("*","Zone Ideal Loads Supply Air Sensible Heating Rate"),(BAY,"Zone Outdoor Air Wind Speed"),
                                  (BAY,"Zone Outdoor Air Drybulb Temperature")]):
        if capacity is None and (key=="Bay Gas Coil" or "Ventilation" in name): continue
        put(d,"Output:Variable",f"Study {i}",key_value=key,variable_name=name,reporting_frequency="Timestep")
    return d,proof
