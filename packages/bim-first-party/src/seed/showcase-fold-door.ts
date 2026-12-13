// SPDX-License-Identifier: Apache-2.0
/**
 * G-450: three synthetic bays, each with one half of a four-fold door (two 1066.8 mm leaves,
 * the far edge riding a head track), checked with checks.move kind "chain". Invented
 * dimensions; no real vehicle, project or site.
 *
 *  Bay A  track 40 mm into the bay, nothing in the way          → Clear, 0–88°
 *  Bay B  same door, a hose cabinet inside the fold             → Blocked by HC-1
 *  Bay C  track 20 mm out of the bay: the leaves bind near 78.9° → Not proven past the bind
 *
 * Those are the answers on the bays alone. In the whole Showcase, records with no spatial
 * bound (civil feature lines, openings) hold A at Not proven and withhold B's bracket.
 *
 * Every part is drawn at the closed pose (0°), which is the chain check's start pose.
 */
import { partDefinition, type Command, type PartTypeDefinition } from "@permitzip/bim-kernel";

const pt = (x: number, y: number) => ({ x, y });
const sheetId = "sheet-g450-fold-door";
const viewId = "view-g450-fold-door";
const groupId = "group-g450-fold-door";
/** Plan origin of bay A's jamb hinge; bays B and C repeat every 4 m along x. */
export const FOLD_DOOR_ORIGIN = { x: 250_000, y: 276_000 } as const;
export const FOLD_DOOR_LEAF_MM = 1066.8;
const BAY_PITCH = 4000;
const HEIGHT = 4267.2;
const THICK = 50;

export interface FoldDoorBay {
  readonly bay: "A" | "B" | "C";
  /** Head track offset into the bay, mm. */
  readonly trackMm: number;
  readonly hinge: { readonly x: number; readonly y: number };
  readonly jambLeafId: string;
  readonly farLeafId: string;
}
export const FOLD_DOOR_BAYS: readonly FoldDoorBay[] = (["A", "B", "C"] as const).map((bay, k) => ({
  bay, trackMm: bay === "C" ? -20 : 40,
  hinge: { x: FOLD_DOOR_ORIGIN.x + k * BAY_PITCH, y: FOLD_DOOR_ORIGIN.y },
  jambLeafId: `showcase-fold-${bay.toLowerCase()}-leaf-1`, farLeafId: `showcase-fold-${bay.toLowerCase()}-leaf-2`,
}));
export const FOLD_DOOR_CABINET_ID = "showcase-fold-b-cabinet";

function block(typeName: string, length: number, depth: number, height: number, centerX: number): PartTypeDefinition {
  return partDefinition("Synthetic four-fold bay", {
    typeName, category: "generic", typeParams: [], typeValues: {}, instanceParams: [], connectors: [],
    geometry: [{ kind: "box", center: [centerX, 0, 0], size: [length, depth, height] }],
    symbol: [{ kind: "rect", center: [centerX, 0], size: [length, depth] }],
    tagFields: ["mark"],
    source: { kind: "builtin", libraryVersion: "four-fold-proof-1" },
  });
}

/** The closed-pose angle of the far leaf: its far edge sits on the track at y = e. */
export const farLeafClosedDeg = (trackMm: number) => Math.asin(trackMm / FOLD_DOOR_LEAF_MM) * 180 / Math.PI;

export function showcaseFoldDoorSheet(): readonly Command[] {
  const leaf = block("Door leaf", FOLD_DOOR_LEAF_MM, THICK, HEIGHT, FOLD_DOOR_LEAF_MM / 2);
  const jamb = block("Jamb", 300, 600, HEIGHT, 0);
  const cabinet = block("Hose cabinet", 300, 300, 1200, 0);
  const ids: string[] = [];
  const cmds: Command[] = [
    { type: "create_group", groupId, name: "G-450 Four-Fold Door Proof", description: "Synthetic bays; show on proof sheet only.", defaultVisibility: "hide" },
  ];
  for (const b of FOLD_DOOR_BAYS) {
    const tag = b.bay.toLowerCase(), jambId = `showcase-fold-${tag}-jamb`;
    cmds.push(
      { type: "place_part", partId: jambId, typeId: `${jambId}-type`, partType: jamb, levelId: "L1", position: pt(b.hinge.x - 210, b.hinge.y), mark: `JAMB-${b.bay}` },
      { type: "place_part", partId: b.jambLeafId, typeId: `${b.jambLeafId}-type`, partType: leaf, levelId: "L1", position: pt(b.hinge.x, b.hinge.y), mark: `FD-${b.bay}1` },
      { type: "place_part", partId: b.farLeafId, typeId: `${b.farLeafId}-type`, partType: leaf, levelId: "L1",
        position: pt(b.hinge.x + FOLD_DOOR_LEAF_MM, b.hinge.y), rotationDeg: farLeafClosedDeg(b.trackMm), mark: `FD-${b.bay}2` },
    );
    ids.push(jambId, b.jambLeafId, b.farLeafId);
  }
  const bayB = FOLD_DOOR_BAYS[1]!;
  cmds.push({ type: "place_part", partId: FOLD_DOOR_CABINET_ID, typeId: `${FOLD_DOOR_CABINET_ID}-type`, partType: cabinet, levelId: "L1",
    position: pt(bayB.hinge.x + 550, bayB.hinge.y + 650), mark: "HC-1" });
  ids.push(FOLD_DOOR_CABINET_ID);
  const { x, y } = FOLD_DOOR_ORIGIN;
  cmds.push(
    { type: "assign_elements_to_group", ids, groupId },
    {
      type: "create_view", viewId, name: "Four-fold door bays in plan", viewType: "floor_plan",
      crop: { min: pt(x - 800, y - 700), max: pt(x + 2 * BAY_PITCH + 2600, y + 1500) },
      props: { level: "Level 1", discipline: "architecture", scale: 50, groupDisplay: { [groupId]: "show" } },
    },
    { type: "create_sheet", sheetId, number: "G-450", name: "FOUR-FOLD DOOR TRAVEL", discipline: "general", group: "Coordination", sortOrder: 8450, titleBlock: "ansi_b_mutinybim" },
    {
      type: "create_text_note", itemId: "note-g450-fold-door", ownerId: sheetId,
      at: { x: 28, y: 20 }, width: 295, textSize: 3.2,
      paragraphs: [
        { runs: [{ text: "SYNTHETIC FOUR-FOLD DOOR BAYS", bold: true }] },
        { runs: [{ text: "Each bay holds one half of a four-fold door: a jamb leaf and a far leaf whose edge rides a head track. Run the four-fold-bay-door example, or checks.move with kind \"chain\" on FD-A1/FD-A2, FD-B1/FD-B2 or FD-C1/FD-C2, from 0° to 88°." } ] },
        { runs: [{ text: "On the bays alone, bay A is Clear. In bay B the jamb leaf meets HC-1 partway, so it is Blocked with a first-contact bracket. Bay C's track sits 20 mm out of the bay: the leaves bind near 78.9°, so the fold is Not proven past the bind." }] },
        { runs: [{ text: "In the whole Showcase, records with no spatial bound (civil feature lines, openings) could be anywhere, as on G-440: bay A reads Not proven and bay B stays Blocked but withholds its bracket." }] },
        { runs: [{ text: "The proof covers rigid leaves on their hinge lines and track. It lists one assumption: each part is drawn at the closed pose. It does not authorize physical motion." }] },
      ],
    },
    { type: "place_viewport", viewportId: "vp-g450-fold-door", sheetId, viewId, center: { x: 175, y: 130 }, scale: 50, title: "none" },
  );
  return cmds;
}
