import { serializeStudioBuilding } from "@permitzip/bim-pack-security";
import { specimen, source } from "../__tests__/fixtures/studio.ts";
process.stdout.write(JSON.stringify(serializeStudioBuilding(specimen(), source)) + "\n");
