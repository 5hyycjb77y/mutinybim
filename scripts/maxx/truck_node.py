"""Station 0 lumped nodes and their EnergyPlus EMS representation."""
from dataclasses import dataclass
from math import exp, expm1

from thermal import BAY, put

TRUCKS = ("Truck1", "Truck2")
INITIAL_C = 15
RETURN_HEAT_S = 20 * 60
MELT_S = 60 * 60
ICE_TO_WATER_J_KG = 2_100 * 38 + 334_000
WATER_J_KG_K = 4_186


@dataclass(frozen=True)
class TruckInputs:
    capacity_mj_k: float = 6
    area_m2: float = 100
    inside_w_m2_k: float = 6
    outside_w_m2_k: float = 25
    engine_kw: float = 10
    ice_kg: float = 50

    @property
    def capacity(self):
        return self.capacity_mj_k * 1e6

    def coefficients(self, seconds):
        return tuple(-expm1(-self.area_m2 * h * seconds / self.capacity)
                     for h in (self.inside_w_m2_k, self.outside_w_m2_k))


def advance(temperature, boundary, decay, capacity_j_k, seconds, away):
    """Reference step for a held boundary, returning temperature and signed watts."""
    delta = (boundary - temperature) * (1 - decay)
    watts_into_truck = capacity_j_k * delta / seconds
    return (temperature + delta, 0 if away else -watts_into_truck,
            watts_into_truck if away else 0)


def decay_factor(inputs, coefficient, seconds):
    return exp(-inputs.area_m2 * coefficient * seconds / inputs.capacity)


def exchange_lines(truck, inputs, seconds):
    """Emit the exact constant-boundary update and its equal-and-opposite rate."""
    indoors, outdoors = inputs.coefficients(seconds)
    return [
        f"SET {truck}Bay = 0",
        f"SET {truck}Outside = 0",
        f"IF {truck}Away == 1",
        f"  SET Delta = (TruckOutdoor - {truck}T) * {outdoors:.16f}",
        f"  SET {truck}Outside = Delta * {inputs.capacity / seconds:.12f}",
        "ELSE",
        f"  SET Delta = (TruckBayLag - {truck}T) * {indoors:.16f}",
        f"  SET {truck}Bay = 0 - Delta * {inputs.capacity / seconds:.12f}",
        "ENDIF",
        f"SET {truck}T = {truck}T + Delta",
    ]


def program(document, name, point, lines):
    put(document, "EnergyManagementSystem:Program", name,
        lines=[{"program_line": line} for line in lines])
    put(document, "EnergyManagementSystem:ProgramCallingManager", name,
        energyplus_model_calling_point=point, programs=[{"program_name": name}])


def request_output(document, key, name):
    put(document, "Output:Variable", f"{key} {name}",
        key_value=key, variable_name=name, reporting_frequency="Timestep")


def add_trucks(document, inputs, seconds, deployments):
    """Deployments are nonoverlapping [departure, return) intervals for each truck."""
    for sensor, key, name in (
        ("TruckBayAir", BAY, "Zone Mean Air Temperature"),
        ("TruckOutdoor", "Environment", "Site Outdoor Air Drybulb Temperature"),
    ):
        put(document, "EnergyManagementSystem:Sensor", sensor,
            output_variable_or_output_meter_index_key_name=key, output_variable_or_output_meter_name=name)
    request_output(document, "Environment", "Site Outdoor Air Drybulb Temperature")
    variables = ["TruckClock", "TruckBayLag"]
    initialize = ["SET TruckClock = 0", f"SET TruckBayLag = {INITIAL_C}"]
    lines = ["IF WarmupFlag == 0"]
    for truck in TRUCKS:
        initialize.extend([f"SET {truck}T = {INITIAL_C}", f"SET {truck}IceLeft = 0",
                           f"SET {truck}EngineLeft = 0"])
        variables.append(f"{truck}EngineLeft")
        for suffix, quantity, unit in (
            ("T", "temperature", "C"), ("Away", "away", ""), ("Outside", "outdoor exchange", "W"),
            ("IceLeft", "ice remaining", "kg"), ("IceMelted", "ice melted", "kg"),
        ):
            variable = f"{truck}{suffix}"
            variables.append(variable)
            name = f"{truck} {quantity}"
            fields = {"units": unit} if unit else {}
            put(document, "EnergyManagementSystem:OutputVariable", name, ems_variable_name=variable,
                type_of_data_in_variable="Averaged", update_frequency="ZoneTimestep", **fields)
            request_output(document, "EMS", name)

        for term in ("Bay", "Engine", "Melt"):
            equipment = f"{truck} {term}"
            put(document, "OtherEquipment", equipment, fuel_type="None",
                zone_or_zonelist_or_space_or_spacelist_name=BAY, schedule_name="AlwaysOn",
                design_level_calculation_method="EquipmentLevel", design_level=0,
                fraction_latent=0, fraction_radiant=0, fraction_lost=0)
            put(document, "EnergyManagementSystem:Actuator", f"{truck}{term}",
                actuated_component_unique_name=equipment, actuated_component_type="OtherEquipment",
                actuated_component_control_type="Power Level")
            request_output(document, equipment, "Other Equipment Total Heating Rate")

        lines.append(f"SET {truck}Away = 0")
        for start, end in deployments[truck]:
            lines.extend([
                f"IF (TruckClock >= {start}) && (TruckClock < {end})",
                f"  SET {truck}Away = 1",
                "ENDIF",
                f"IF TruckClock == {end}",
                f"  SET {truck}EngineLeft = {RETURN_HEAT_S}",
                f"  SET {truck}IceLeft = {truck}IceLeft + {inputs.ice_kg}",
                "ENDIF",
            ])
        lines.extend(exchange_lines(truck, inputs, seconds))
        # The engine pulse and shed ice exchange directly with the bay.
        lines.extend([
            f"SET {truck}Engine = 0",
            f"IF {truck}EngineLeft > 0",
            f"  SET {truck}Engine = ({truck}EngineLeft - {seconds / 2}) * {1000 * inputs.engine_kw / RETURN_HEAT_S:.12f}",
            f"  SET {truck}EngineLeft = {truck}EngineLeft - {seconds}",
            "ENDIF",
            f"SET {truck}Melt = 0",
            f"SET {truck}IceMelted = 0",
            f"IF (TruckBayLag >= 0) && ({truck}IceLeft > 0)",
            f"  SET {truck}IceMelted = @MIN {truck}IceLeft {inputs.ice_kg * seconds / MELT_S:.12f}",
            f"  SET {truck}IceLeft = {truck}IceLeft - {truck}IceMelted",
            f"  SET MeltPerKg = {ICE_TO_WATER_J_KG} + {WATER_J_KG_K} * TruckBayLag",
            f"  SET {truck}Melt = 0 - {truck}IceMelted * MeltPerKg / {seconds}",
            "ENDIF",
        ])
    lines.extend([f"SET TruckClock = TruckClock + {seconds}", "ENDIF"])
    put(document, "EnergyManagementSystem:GlobalVariable", "Truck state",
        variables=[{"erl_variable_name": name} for name in variables])
    program(document, "InitializeTrucks", "AfterNewEnvironmentWarmUpIsComplete", initialize)
    program(document, "UpdateTrucks", "BeginZoneTimestepBeforeInitHeatBalance", lines)
    program(document, "SampleTruckBay", "EndOfZoneTimestepBeforeZoneReporting",
            ["SET TruckBayLag = TruckBayAir"])
