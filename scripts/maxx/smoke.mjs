// Run the thermal PR's Office fixture itself, including its hosted window.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
const out = path.resolve(".maxx/smoke");
fs.mkdirSync(out, { recursive: true });
const fixture = fs.readFileSync("packages/bim-pack-thermal/__tests__/epjson-compiler.test.ts", "utf8");
const prefix = fixture.split('\ndescribe("')[0];
if (!prefix.includes("function buildThermalModel(")) throw Error("Office fixture moved");
fs.writeFileSync(path.join(out, "office.ts"), prefix.replace('from "../src"', 'from "../../packages/bim-pack-thermal/src"')
  + '\nimport {writeFileSync} from "node:fs";\nwriteFileSync(".maxx/smoke/office.epJSON",compileModelToEpJson(buildThermalModel()).jsonText);\n');
execFileSync(process.execPath, ["--import", "tsx", path.join(out, "office.ts")], { stdio: "inherit" });
execFileSync(".maxx/energyplus/energyplus", ["-D","-d",out,path.join(out,"office.epJSON")], { stdio: "inherit" });
