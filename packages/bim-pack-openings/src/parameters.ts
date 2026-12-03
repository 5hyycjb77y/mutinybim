/** The door field this add-on owns: the id of a hardware-set record, typed on each door. */
import type { PackParameterSet } from "@permitzip/bim-pack/runtime";
import { HARDWARE_SET_KEY, PARAMETER_SET_ID } from "./ids";

export const OPENINGS_PARAMETER_SET: PackParameterSet = {
  id: PARAMETER_SET_ID,
  label: "Door hardware (Openings)",
  parameters: [
    {
      key: HARDWARE_SET_KEY,
      label: "Hardware set (Openings)",
      classes: ["arch.door"],
      valueType: "text",
      maxLength: 40,
      group: "Openings",
      description: "The id of a hardware-set record saved in this model. Separate from the library's free-text Hardware set field.",
    },
  ],
};
