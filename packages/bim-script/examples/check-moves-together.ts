// SPDX-License-Identifier: Apache-2.0
/**
 * A door and a trolley moving at once, on one clock, on Showcase sheet G-451.
 *
 * TROLLEY-A sets off as DOOR-A starts to open 50 degrees. When the door takes
 * 2 seconds they never meet. When it takes 5, the trolley's front reaches the
 * leaf after 1.98 seconds and 992 mm. Checked one after the other, neither
 * timing can be told from the other.
 *
 * It changes nothing. The Showcase holds things a check can't read yet, so
 * the good timing reads "not-proven" there with no contact found. In a model
 * it can read all of, it reads "clear".
 *
 * Run it: `npm run example -- check-moves-together`.
 */
import { checks, defineScript, units } from "@permitzip/bim-script";

const s = (seconds: number) => units.of("time", seconds, "s");
const angle = (deg: number) => units.of("angle", deg, "deg");

export default defineScript({
  kind: "layout",
  notes: { publicNote: "Checked the door and the trolley on Showcase sheet G-451 moving at the same time, with a quick door and a slow one." },
  // A check that hasn't read everything can't say what is in the way.
  reads: { all: true },
  parameters: {},
  async run(ctx) {
    const parts = ctx.model.ofKind("part");
    const [door, trolley] = ["DOOR-A", "TROLLEY-A"].map((mark) => parts.find((part) => part.mark === mark));
    if (!door || !trolley) {
      ctx.report("Open Showcase", "Use the door and the trolley on G-451 for this check.");
      return;
    }
    const restsOn = ["showcase-moves-floor"];
    for (const openS of [2, 5]) {
      const answer = await checks.move(ctx, { kind: "together", movers: [
        { kind: "turn", partId: door.id, localAxis: [0, 0, 1], moments: [{ at: s(0), travel: angle(0) }, { at: s(openS), travel: angle(50) }], restsOn },
        // Half a metre a second.
        { kind: "slide", partId: trolley.id, localAxis: [0, 1, 0], moments: [{ at: s(0), travel: units.mm(0) }, { at: s(4.2), travel: units.mm(2100) }], restsOn },
      ] });
      const hit = answer.contacts[0], mark = (id?: string) => parts.find((part) => part.id === id)?.mark ?? id ?? null;
      ctx.report(`The door opens in ${openS} seconds`, {
        state: answer.state, meets: hit ? [mark(hit.partId), mark(hit.obstacleId)] : null, contactCount: answer.contacts.length,
        apartBeforeS: hit?.freeToS ?? null, metByS: hit?.atS ?? null, touchingThen: hit?.touchingAtS ?? null, unresolvedCount: answer.unresolved.length,
      });
    }
  },
});
