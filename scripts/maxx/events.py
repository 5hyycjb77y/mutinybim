"""Conserve area-seconds when turning door travel into EnergyPlus minute schedules."""

START = 30 * 3600
DEPARTURES = {"single":[START],"three":[START+i*40*60 for i in range(3)],
              "night":[START+i*40*60 for i in range(12)],"none":[]}
DWELL = 90
RETURN = 20 * 60
AREA = 4.267**2

def schedule(doc,kind,scenario,curtain,curves,cd,return_seconds=RETURN):
    from thermal import BAY,put
    rows=curves[kind]["rows"]; times=[r["seconds"] for r in rows]; areas=[r["areaM2"]/AREA for r in rows]
    duration=times[-1]; stop=2*duration+DWELL
    # Each minute gets the exact integral of the piecewise linear sweep samples.
    event=list(zip(times,areas))+[(duration+DWELL,areas[-1])]+[(stop-t,a) for t,a in reversed(list(zip(times,areas))[:-1])]
    fractions=[0.0]*(72*60)
    for call in DEPARTURES[scenario]:
        for start in (call,call+return_seconds):
            for (s,a),(e,b) in zip(event,event[1:]):
                s+=start;e+=start
                for m in range(int(s//60),int(e//60)+1):
                    l=max(s,m*60);r=min(e,(m+1)*60)
                    if r<=l: continue
                    slope=(b-a)/(e-s)
                    fractions[m]+=(r-l)*(a+slope*((l+r)/2-s))/60
    data=[]
    for day in range(3):
        data.extend([{"field":f"Through: 1/{day+1}"},{"field":"For: AllDays"},{"field":"Interpolate: Average"}])
        values=fractions[1440*day:1440*(day+1)]
        for i,v in enumerate(values,1):
            if i==1440 or v!=values[i]:
                data.extend([{"field":f"Until: {i//60:02d}:{i%60:02d}"},{"field":v}])
    data.extend([{"field":"Through: 12/31"},{"field":"For: AllDays"},{"field":"Until: 24:00"},{"field":0}])
    put(doc,"Schedule:Compact","Door event",schedule_type_limits_name="Fraction",data=data)
    put(doc,"Output:Variable","Measured door schedule",key_value="Door event",
        variable_name="Schedule Value",reporting_frequency="Timestep")
    put(doc,"ZoneVentilation:WindandStackOpenArea","Active front door",zone_or_space_name=BAY,
        opening_area=AREA*(0.5 if curtain else 1),opening_area_fraction_schedule_name="Door event",
        opening_effectiveness=0.30,effective_angle=165,height_difference=4.267/2,
        discharge_coefficient_for_opening=cd,minimum_indoor_temperature=-100,maximum_indoor_temperature=100,
        minimum_outdoor_temperature=-100,maximum_outdoor_temperature=100,delta_temperature=-100,maximum_wind_speed=40)
    calls=DEPARTURES[scenario]
    return dict(openAreaSeconds=sum(fractions)*60*AREA*(0.5 if curtain else 1),n=len(calls),start=START/60,
                lastClose=(calls[-1]+return_seconds+stop)/60 if calls else None)
