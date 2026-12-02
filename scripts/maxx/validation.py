"""Check the first opening minute independently and compare one-factor variations."""
import json
import math
import sqlite3

from engine import series, write_json
from events import AREA
from thermal import BAY, OUT, RUN


def validate():
    checks = json.loads((OUT / "checks.json").read_text())
    cases = [row for row in checks if row["scenario"] == "single"]
    nominal = {"wind": 25, "cd": 0.6, "wallUFactor": 1, "tph": 60}

    def case(**changes):
        inputs = {**nominal, **changes}
        matches = [row for row in cases if all(row[key] == value for key, value in inputs.items())]
        if len(matches) != 1:
            raise ValueError(f"Expected one completed validation case for {inputs}, found {len(matches)}")
        return matches[0]

    reference = case()
    rows = json.loads((OUT / "doors.json").read_text())["bifold"]["rows"]
    opening = sum(
        (b["seconds"] - a["seconds"]) * (a["areaM2"] + b["areaM2"]) / 2
        for a, b in zip(rows, rows[1:])
    )
    active_area = (opening + (60 - rows[-1]["seconds"]) * rows[-1]["areaM2"]) / 60
    start = reference["start"]
    with sqlite3.connect(RUN / "runs" / reference["id"] / "eplusout.sql") as db:
        def read(variable, minute):
            return dict(series(db, BAY, variable, 3))[minute]

        tzone = read("Zone Mean Air Temperature", start)
        tamb = read("Zone Outdoor Air Drybulb Temperature", start + 1)
        wind = read("Zone Outdoor Air Wind Speed", start + 1)
        measured = read("Zone Ventilation Mass Flow Rate", start + 1)

    height, discharge, effectiveness = 4.267 / 2, nominal["cd"], 0.30
    wind_flow = effectiveness * active_area * wind
    stack_flow = discharge * active_area * math.sqrt(2 * 9.81 * height * (tzone - tamb) / (tzone + 273.15))
    density = 95000 / (287.05 * (tamb + 273.15))
    combined = math.hypot(wind_flow, stack_flow)
    predicted = density * combined
    formula = dict(areaM2=active_area, localWindMS=wind, previousBayC=tzone, outdoorC=tamb,
                   cw=effectiveness, cd=discharge, headM=height, rhoKgM3=density,
                   windM3s=wind_flow, stackM3s=stack_flow, combinedM3s=combined,
                   predictedKgS=predicted, observedKgS=measured, differencePercent=100 * (predicted / measured - 1))

    sensitivity = []
    for key, low, high in (("wind", 10, 40), ("cd", 0.5, 0.65), ("wallUFactor", 0.75, 1.25)):
        a, b = case(**{key: low}), case(**{key: high})
        sensitivity.append(dict(input=key, low=low, high=high,
                                minTemperatureSpanK=abs(a["minimumC"] - b["minimumC"]),
                                gasSpanKWh=abs(a["incrementalGasKWhPerCall"] - b["incrementalGasKWhPerCall"]),
                                recoverySpanMin=abs(a["recoveryMin"] - b["recoveryMin"])))
    metrics = ("tph", "minimumC", "recoveryMin", "incrementalGasKWhPerCall", "peakDoorKgS", "severe")
    convergence = []
    for tph in (60, 20, 6):
        row = case(tph=tph)
        with sqlite3.connect(RUN / "runs" / row["id"] / "eplusout.sql") as db:
            fractions = series(db, "Door event", "Schedule Value", 3)
        area_seconds = sum(value for _, value in fractions) * (3600 / tph) * AREA
        convergence.append({**{key: row[key] for key in metrics}, "solverAreaSeconds": area_seconds})
    data = {
        "airflow": formula,
        "ranking": sorted(sensitivity, key=lambda row: -row["minTemperatureSpanK"]),
        "convergence": convergence,
    }
    write_json(OUT / "validation.json", data)
    return data


if __name__ == "__main__":
    validate()
