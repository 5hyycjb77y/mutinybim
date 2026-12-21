// SPDX-License-Identifier: Apache-2.0
// Loaded after the real setup, in the coverage runs only. Do not load any
// application module when the suite should be reading sources alone.
const path = require("node:path");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const file = path.relative(process.cwd(), expect.getState().testPath);
const bare = JSON.parse(process.env.PILOT_BARE).includes(file);
const firstParty = require.resolve(path.resolve("packages/bim-first-party/src/index.ts"));
function check() {
  assert.equal(Boolean(require.cache[firstParty]), !bare, file);
  if (bare) return [];
  const { FIRST_PARTY_ADDONS } = require(firstParty);
  const { installedFirstPartyPacks } = require("@permitzip/bim-kernel/packs");
  const installed = installedFirstPartyPacks();
  assert.ok(FIRST_PARTY_ADDONS.length > 0);
  for (const pack of FIRST_PARTY_ADDONS) assert.ok(installed.includes(pack), file);
  return installed.map(pack => pack.manifest.id).sort();
}
const before = check();
afterAll(() => {
  const after = check();
  fs.writeFileSync(path.join(process.env.PILOT_OBSERVATIONS, encodeURIComponent(file) + ".json"),
    JSON.stringify({ file, before, after }), { flag: "wx" });
});
