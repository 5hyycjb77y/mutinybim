"""Resolve a uniform comparative wind pressure on each bifold jamb leaf."""
import csv
import json
import math
import sqlite3

from thermal import OUT, RUN


def wind_loads():
    model = json.loads((RUN / "bifold.model.json").read_text())
    motion = json.loads((OUT / "doors.json").read_text())["bifold"]["rows"]
    door = model["elements"]["front-1"]
    leaf_width = door["width"] / 4 / 1000
    area = leaf_width * door["height"] / 1000

    with sqlite3.connect(RUN / "runs/sizing/eplusout.sql") as db:
        (front_azimuth,), = db.execute(
            "SELECT Azimuth FROM Surfaces WHERE upper(SurfaceName) LIKE '%_FRONT-1'"
        ).fetchall()
    weather = json.loads((RUN / "weather/environment.json").read_text())["SizingPeriod:DesignDay"]["Vortex sizing"]
    air_toward = (weather["wind_direction"] + 180) % 360
    density = weather["barometric_pressure"] / (287.05 * (273.15 + weather["maximum_dry_bulb_temperature"]))
    pressure_ref = 0.5 * density * weather["wind_speed"] ** 2
    cp = 1.2  # Design assumption for this isolated-leaf comparison.
    rows = []
    for pose in motion:
        for side in ("left", "right"):
            yaw = pose[side + "JambYawDeg"]
            # Solver azimuth is clockwise from north; the rigid-body yaw is counterclockwise.
            normal = (front_azimuth - yaw) % 360
            cosine = math.cos(math.radians(air_toward - normal))
            pressure = cp * pressure_ref * cosine * abs(cosine)
            force = pressure * area
            # Outward force closes each inward-folding jamb leaf. Positive moment opens it.
            rows.append(dict(seconds=pose["seconds"], travel=pose["fraction"], jamb=side,
                             yawDeg=yaw, outwardNormalAzimuthDeg=normal, netPressurePa=pressure,
                             normalForceN=force, openingMomentNm=-force * leaf_width / 2))
    with (OUT / "hinge-wind.csv").open("w") as stream:
        writer = csv.DictWriter(stream, fieldnames=rows[0].keys(), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    half = [row for row in rows if row["travel"] == 0.5]
    if len(half) != 2 or not all(math.isclose(abs(r["yawDeg"]), 45, abs_tol=1e-6) for r in half):
        raise ValueError("Half-open jamb leaves must be at their opposite solved 45-degree poses")
    return rows


if __name__ == "__main__":
    wind_loads()
