const Sequencer = require("@jest/test-sequencer").default;
module.exports = class extends Sequencer {
  sort(tests) {
    const host = t => Number(t.path.endsWith("/host-entries-light.test.ts"));
    return [...tests].sort((a,b) => (host(a)-host(b))*(process.env.HOST_LAST==="1"?1:-1));
  }
};
