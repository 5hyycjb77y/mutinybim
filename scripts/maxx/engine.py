"""Run a verified EnergyPlus case and read its zone-timestep output."""
import fcntl
import hashlib
import json
import re
import subprocess
from thermal import RUN,EPLUS

def run_case(name,document,weather,design=False):
    folder=RUN/"runs"/name; folder.mkdir(parents=True,exist_ok=True)
    with (folder/"run.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        control=next(iter(document["SimulationControl"].values()))
        control.update(run_simulation_for_sizing_periods="Yes" if design else "No",run_simulation_for_weather_file_run_periods="No" if design else "Yes")
        if not design: control.update(do_zone_sizing_calculation="No")
        text=json.dumps(document,sort_keys=True); path=folder/"study.epJSON"; path.write_text(text)
        fingerprint=hashlib.sha256(text.encode()+weather.read_bytes()+(b"D" if design else b"W")+b"26.1.0-6f2e40d102").hexdigest()
        completed=folder/"inputs.sha256"
        if not completed.is_file() or completed.read_text()!=fingerprint or not (folder/"eplusout.sql").exists():
            command=[str(EPLUS),"-d",str(folder),"-w",str(weather)]
            if design: command.append("-D")
            with (folder/"console.log").open("w") as f: task=subprocess.run([*command,str(path)],stdout=f,stderr=subprocess.STDOUT)
            err=(folder/"eplusout.err").read_text()
            if task.returncode or "EnergyPlus Completed Successfully" not in err:
                raise RuntimeError(name+"\n"+"\n".join(l for l in err.splitlines() if "** Severe" in l or "**  Fatal" in l or "**   ~~~" in l)[-2000:])
            completed.write_text(fingerprint)
    err=(folder/"eplusout.err").read_text()
    count=re.search(r"Completed Successfully--\s*(\d+) Warning;\s*(\d+) Severe",err)
    return folder,{"warnings":int(count[1]),"severe":int(count[2])}

def series(c,key,name,env):
    return [(r[0],r[1]) for r in c.execute("""SELECT (t.Day-1)*1440+t.Hour*60+t.Minute, r.Value
      FROM ReportData r JOIN ReportDataDictionary d USING(ReportDataDictionaryIndex) JOIN Time t USING(TimeIndex)
      JOIN EnvironmentPeriods e USING(EnvironmentPeriodIndex) WHERE upper(d.KeyValue)=upper(?) AND d.Name=?
      AND e.EnvironmentType=? AND IFNULL(t.WarmupFlag,0)=0 ORDER BY t.TimeIndex""",(key,name,env))]

def write_json(path,data):
    path.write_text(json.dumps(data,indent=2,allow_nan=False)+"\n")

