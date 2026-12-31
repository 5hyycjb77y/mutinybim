import type { PackManifest } from "@permitzip/bim-pack/runtime";

export const FABRIC_PACK_ID = "fabric" as const;

export const FABRIC_MANIFEST: PackManifest = {
  id: FABRIC_PACK_ID,
  name: "Tensile Fabric (Cable Net)",
  version: "0.1.0",
  kernel: "^1.15.0",
  description:
    "Cable-net form-finding by the linear Force Density Method (opt-in). Not a fabric membrane solver; does not model wind, stretch, or cutting patterns.",
};

export const FABRIC_CALC = {
  forceDensity: "fabric.force_density",
} as const;

export const FABRIC_SHEET = {
  cableNet: "fabric.cable_net_calc",
} as const;

export const FABRIC_READ = {
  showcaseCommands: "fabric.showcase_commands",
} as const;
