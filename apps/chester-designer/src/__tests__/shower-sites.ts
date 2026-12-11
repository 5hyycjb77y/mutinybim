// Test rooms for the shower engine (not a test file itself).
import type { RoomSite } from "../shower";

// The bath and ensuite of a house like 519 Chester's, from its plan (metres): the bath 77 × 103 in with its door on the
// west wall; the ensuite 77 × 77 ½ in, its door on the south wall and a window in its outside (north) wall.
export const BATH: RoomSite = {
  key: "bath", name: "Bath", rect: { x0: 4.47675, x1: 6.43509, y0: 10.32891, y1: 12.95781 },
  doors: [{ at: { x: 4.4196, y: 11.1252 }, width: 0.762, side: "w" }], windows: [], devices: [],
  walls: { n: { id: "wn", verdict: "unlikely", why: "Holds nothing up.", behind: "W.I.C." }, e: { id: "we", verdict: "likely", why: "Likely holds up the ceiling.", behind: "Entry / hall" }, s: { id: "ws", verdict: "unlikely", why: "Holds nothing up.", behind: "Coat closet" }, w: { id: "ww", verdict: "unlikely", why: "Holds nothing up.", behind: "Entry / hall" } },
  slabOnGrade: true,
};
export const ENSUITE: RoomSite = {
  key: "ensuite", name: "Ensuite", rect: { x0: 4.47675, x1: 6.43509, y0: 14.62659, y1: 16.59636 },
  doors: [{ at: { x: 5.45592, y: 14.56944 }, width: 0.7112, side: "s" }], windows: [{ at: { x: 5.4864, y: 16.67256 }, width: 0.762, side: "n" }], devices: [],
  walls: { n: { id: "en", verdict: "outside", why: "An outside wall.", behind: "" }, e: { id: "ee", verdict: "unlikely", why: "Holds nothing up.", behind: "Family / kitchen" }, s: { id: "es", verdict: "unlikely", why: "Holds nothing up.", behind: "W.I.C." }, w: { id: "ew", verdict: "unlikely", why: "Holds nothing up.", behind: "Primary bedroom" } },
  slabOnGrade: true,
};
