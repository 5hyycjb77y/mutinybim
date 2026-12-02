"""Write a three-day EPW and matching epJSON environment objects."""
import argparse
import csv
import json
from pathlib import Path

def write_weather(folder: Path, wind_kmh: float = 25):
    folder.mkdir(parents=True, exist_ok=True)
    speed = wind_kmh / 3.6
    # Design assumptions: constant dry/dew point, pressure, IR and zero solar.
    day = dict(month=1, day_of_month=1, day_type="WinterDesignDay",
               maximum_dry_bulb_temperature=-38, daily_dry_bulb_temperature_range=0,
               humidity_condition_type="DewPoint", wetbulb_or_dewpoint_at_maximum_dry_bulb=-40,
               barometric_pressure=95000, wind_speed=speed, wind_direction=315,
               rain_indicator="No", snow_indicator="No", solar_model_indicator="ASHRAEClearSky", sky_clearness=0)
    period = dict(begin_month=1, begin_day_of_month=1, end_month=1, end_day_of_month=3,
                  day_of_week_for_start_day="Monday", use_weather_file_holidays_and_special_days="No",
                  use_weather_file_daylight_saving_period="No", use_weather_file_rain_indicators="No",
                  use_weather_file_snow_indicators="No")
    (folder / "environment.json").write_text(json.dumps({"SizingPeriod:DesignDay": {"Vortex sizing": day},
                                                         "RunPeriod": {"72 hour vortex": period}}, indent=2)+"\n")
    with (folder / "vortex.epw").open("w", newline="") as f:
        f.write("LOCATION,Synthetic prairie,NA,CAN,Design,999999,52,-106,-6,500\n"
                "DESIGN CONDITIONS,0\nTYPICAL/EXTREME PERIODS,0\nGROUND TEMPERATURES,0\n"
                "HOLIDAYS/DAYLIGHT SAVINGS,No,0,0,0\nCOMMENTS 1,Synthetic constant vortex\n"
                "COMMENTS 2,72 hours without solar gains\nDATA PERIODS,1,1,Vortex,Monday,1/1,1/3\n")
        writer = csv.writer(f, lineterminator="\n")
        for day_number in range(1, 4):
            for hour in range(1, 25):
                writer.writerow([2018,1,day_number,hour,60,"?9"*22,-38,-40,81,95000,0,0,165,0,0,0,0,0,0,0,
                                 315,round(speed,5),8,8,20,77777,0,999999999,2,0.05,0,99,0.2,0,0])
    return folder / "vortex.epw"

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path(".maxx/weather"))
    parser.add_argument("--wind-kmh", type=float, default=25)
    args = parser.parse_args()
    write_weather(args.output, args.wind_kmh)
