import { contribute, definePack, PACK_READ_POINT } from "@permitzip/bim-pack/runtime";
import { exploreStates } from "./explorer";
import { abstractEgress } from "./safety-fixtures";

export const SECURITY_PACK = definePack(
  { id: "security", name: "Security", version: "0.1.0", kernel: "^1.14.0" },
  [contribute(PACK_READ_POINT, [{
    id: "security.abstract_egress",
    label: "Abstract egress fixture checks",
    run: () => exploreStates(abstractEgress),
  }])],
);
