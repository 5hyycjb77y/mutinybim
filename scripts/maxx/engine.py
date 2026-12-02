"""Run a verified EnergyPlus case and read its zone-timestep output."""
import fcntl
import hashlib
import json
import os
import re
import subprocess

from thermal import EPLUS, RUN

SUCCESS = re.compile(r"EnergyPlus Completed Successfully--\s*(\d+) Warning;\s*(\d+) Severe")


def run_case(name, document, weather, design=False):
    folder = RUN / "runs" / name
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / "run.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        control = next(iter(document["SimulationControl"].values()))
        control.update(run_simulation_for_sizing_periods="Yes" if design else "No",
                       run_simulation_for_weather_file_run_periods="No" if design else "Yes")
        if not design:
            control["do_zone_sizing_calculation"] = "No"
        text = json.dumps(document, sort_keys=True)
        path = folder / "study.epJSON"
        path.write_text(text)
        fingerprint = hashlib.sha256(text.encode() + weather.read_bytes() +
                                     (b"D" if design else b"W") + b"26.1.0-6f2e40d102").hexdigest()
        completed = folder / "inputs.sha256"
        err_path = folder / "eplusout.err"
        sql = folder / "eplusout.sql"
        result = None
        if (os.environ.get("MAXX_FORCE_RUN") != "1" and completed.is_file() and
                completed.read_text() == fingerprint and sql.is_file() and err_path.is_file()):
            result = SUCCESS.search(err_path.read_text())
        if result is None:
            completed.unlink(missing_ok=True)
            command = [str(EPLUS), "-d", str(folder), "-w", str(weather)]
            if design:
                command.append("-D")
            with (folder / "console.log").open("w") as console:
                task = subprocess.run([*command, str(path)], stdout=console, stderr=subprocess.STDOUT)
            err = err_path.read_text() if err_path.is_file() else ""
            result = SUCCESS.search(err)
            if task.returncode or result is None or int(result[2]) or not sql.is_file():
                diagnostic = "\n".join(line for line in err.splitlines()
                                       if any(flag in line for flag in ("** Severe", "**  Fatal", "**   ~~~")))
                raise RuntimeError(f"{name} failed. See {folder}/console.log\n{diagnostic[-2000:]}")
            completed.write_text(fingerprint)
        return folder, {"warnings": int(result[1]), "severe": int(result[2])}


def series(connection, key, name, env):
    query = """SELECT (t.Day-1)*1440+t.Hour*60+t.Minute, r.Value
      FROM ReportData r JOIN ReportDataDictionary d USING(ReportDataDictionaryIndex) JOIN Time t USING(TimeIndex)
      JOIN EnvironmentPeriods e USING(EnvironmentPeriodIndex) WHERE upper(d.KeyValue)=upper(?) AND d.Name=?
      AND e.EnvironmentType=? AND IFNULL(t.WarmupFlag,0)=0 ORDER BY t.TimeIndex"""
    return list(connection.execute(query, (key, name, env)))


def write_json(path, data):
    path.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")
