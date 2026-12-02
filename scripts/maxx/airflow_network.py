"""Compare single-sided two-way large-opening flow with the simple ventilation object."""
import json
import sqlite3
from engine import run_case, series, write_json
from events import schedule
from thermal import BAY,KEY,OUT,RUN,base,box,put

def configure_network(d, kind):
    del d["ZoneVentilation:WindandStackOpenArea"]
    del d["ZoneInfiltration:DesignFlowRate"]["Leakage "+BAY]
    put(d,"AirflowNetwork:SimulationControl","Station airflow",airflownetwork_control="MultizoneWithoutDistribution",
        wind_pressure_coefficient_type="SurfaceAverageCalculation",building_type="LowRise",
        azimuth_angle_of_long_axis_of_building=75,ratio_of_building_width_along_short_axis_to_width_along_long_axis=17935/33400)
    put(d,"AirflowNetwork:MultiZone:Zone","Bay pressure",zone_name=BAY,ventilation_control_mode="NoVent")
    front=next(k for k in d["FenestrationSurface:Detailed"] if k.endswith("_front-1"))
    put(d,"AirflowNetwork:MultiZone:Component:DetailedOpening","Moving aperture",
        air_mass_flow_coefficient_when_opening_is_closed=.0001,air_mass_flow_exponent_when_opening_is_closed=.65,
        type_of_rectangular_large_vertical_opening_lvo_="NonPivoted",number_of_sets_of_opening_factor_data=2,
        opening_factor_1=0,discharge_coefficient_for_opening_factor_1=.60,
        width_factor_for_opening_factor_1=0 if kind=="bifold" else 1,height_factor_for_opening_factor_1=1 if kind=="bifold" else 0,start_height_factor_for_opening_factor_1=0,
        opening_factor_2=1,discharge_coefficient_for_opening_factor_2=.60,width_factor_for_opening_factor_2=1,height_factor_for_opening_factor_2=1,start_height_factor_for_opening_factor_2=0)
    put(d,"AirflowNetwork:MultiZone:Surface","Apron aperture",surface_name=front,leakage_component_name="Moving aperture",ventilation_control_mode="Constant")
    put(d,"AirflowNetwork:MultiZone:Surface:Crack","Background crack",air_mass_flow_coefficient_at_reference_conditions=.04,air_mass_flow_exponent=.65)
    openings = d["FenestrationSurface:Detailed"]
    front_wall = openings[front]["building_surface_name"]
    rear_wall = next((o["building_surface_name"] for name, o in openings.items() if name.endswith("_rear-1")), None)
    if rear_wall is None:
        # Station 0's first rear bay wall spans the same x interval as the apron host.
        front_x, front_y, _ = box(d[KEY][front_wall])
        exterior_walls = ((name, box(wall)) for name, wall in d[KEY].items()
                          if wall["zone_name"] == BAY and wall["surface_type"] == "Wall"
                          and wall["outside_boundary_condition"] == "Outdoors")
        rear_wall = next((name for name, (x, y, _) in exterior_walls
                          if x == front_x and y[0] == y[1] and y != front_y), None)
        if rear_wall is None:
            raise ValueError("Station 0 has no exterior bay wall opposite the first apron door")
    for idx,surface in enumerate((front_wall, rear_wall)):
        put(d,"AirflowNetwork:MultiZone:Surface",f"Exterior crack {idx}",surface_name=surface,leakage_component_name="Background crack")
    put(d,"EnergyManagementSystem:Sensor","DoorFraction",output_variable_or_output_meter_index_key_name="Door event",output_variable_or_output_meter_name="Schedule Value")
    put(d,"EnergyManagementSystem:Actuator","Aperture",actuated_component_unique_name=front,
        actuated_component_type="AirFlow Network Window/Door Opening",actuated_component_control_type="Venting Opening Factor")
    put(d,"EnergyManagementSystem:Program","MoveDoor",lines=[{"program_line":"SET Aperture = DoorFraction"}])
    put(d,"EnergyManagementSystem:ProgramCallingManager","Door control",energyplus_model_calling_point="BeginTimestepBeforePredictor",programs=[{"program_name":"MoveDoor"}])
    for n in list(d["Output:Variable"]):
        if "Ventilation" in d["Output:Variable"][n]["variable_name"] or "Infiltration" in d["Output:Variable"][n]["variable_name"]:del d["Output:Variable"][n]
    for i,var in enumerate(["AFN Surface Venting Window or Door Opening Factor","AFN Linkage Node 1 to Node 2 Mass Flow Rate","AFN Linkage Node 2 to Node 1 Mass Flow Rate"]):
        put(d,"Output:Variable","AFN "+str(i),key_value="*",variable_name=var,reporting_frequency="Timestep")
    return front


def afn(kind,scenario):
    weather=RUN/"weather";sizing=json.loads((OUT/"sizing.json").read_text())
    d,_=base(weather,1.2*sizing["bayW"])
    event=schedule(d,kind,scenario,False,json.loads((OUT/"doors.json").read_text()),.6)
    front = configure_network(d, kind)
    folder,diagnostic=run_case("afn-"+kind+"-"+scenario,d,weather/"vortex.epw")
    with sqlite3.connect(folder/"eplusout.sql") as db:
        temps=series(db,BAY,"Zone Mean Air Temperature",3)
        gas=sum(v for key in ("Bay Gas Coil","MAU Coil") for _,v in series(db,key,"Heating Coil NaturalGas Energy",3))/3.6e6
        names=db.execute("SELECT DISTINCT KeyValue,Name FROM ReportDataDictionary WHERE Name LIKE 'AFN %'").fetchall()
        def keyed(prefix):
            row=next((key for key,name in names if name==prefix and key.upper()==front.upper()),None)
            if row is None:raise ValueError(str(names))
            return series(db,row,prefix,3)
        factor=keyed("AFN Surface Venting Window or Door Opening Factor")
        actual_integral=sum(v for _,v in factor)*60*4.267**2
        if abs(actual_integral-event["openAreaSeconds"])>0.15: raise ValueError(f"AFN schedule integral {actual_integral} vs {event}")
        flow=keyed("AFN Linkage Node 2 to Node 1 Mass Flow Rate")
    return dict(door=kind,scenario=scenario,minimumC=min(v for t,v in temps if t>=event["start"]),gasKWh=gas,openingAreaSeconds=actual_integral,peakInflowKgS=max(v for _,v in flow),**diagnostic)

if __name__=="__main__":
    data=[]
    for k in ("bifold","sectional"):
        ref=afn(k,"none");run=afn(k,"single")
        run["incrementalGasKWhPerCall"]=run["gasKWh"]-ref["gasKWh"];data.extend([ref,run])
    write_json(OUT/"airflow-network.json",data)
