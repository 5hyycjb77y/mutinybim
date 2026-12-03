import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { emitSafetyTla } from "@permitzip/bim-pack-security";

const [fixture, directory] = process.argv.slice(2);
if (!directory || !["counter", "egress", "allocation"].includes(fixture)) {
  throw new Error("Usage: node --import tsx packages/bim-pack-security/scripts/emit-fixture.mjs <counter|egress|allocation> <directory>");
}
const { moduleName, tla, cfg } = emitSafetyTla(fixture);
await mkdir(directory, { recursive: true });
await writeFile(join(directory, moduleName + ".tla"), tla);
await writeFile(join(directory, moduleName + ".cfg"), cfg);
