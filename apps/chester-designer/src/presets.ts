// The pieces she can name by kind: "Does it fit?" and Ask the house both build from these. Metres.
export type Preset = { shape: "box" | "round" | "L" | "U"; across: number; deep: number; height: number; front: number; sitAround?: boolean; prefer: "wall" | "middle" };
export const PRESETS: Record<string, Preset> = {
  "Sofa": { shape: "box", across: 2.13, deep: 0.97, height: 0.86, front: 0.6, prefer: "wall" },
  "Loveseat": { shape: "box", across: 1.6, deep: 0.9, height: 0.85, front: 0.6, prefer: "wall" },
  "Armchair": { shape: "box", across: 0.85, deep: 0.85, height: 0.8, front: 0.6, prefer: "wall" },
  "Sectional (L)": { shape: "L", across: 2.8, deep: 2.0, height: 0.85, front: 0.6, prefer: "wall" },
  "Queen bed": { shape: "box", across: 1.52, deep: 2.03, height: 0.6, front: 0.9, prefer: "wall" },
  "King bed": { shape: "box", across: 1.93, deep: 2.03, height: 0.6, front: 0.9, prefer: "wall" },
  "Round dining table": { shape: "round", across: 1.2, deep: 1.2, height: 0.75, front: 0.6, sitAround: true, prefer: "middle" },
  "Dining table": { shape: "box", across: 1.8, deep: 0.9, height: 0.75, front: 0.6, prefer: "middle" },
  "Sideboard": { shape: "box", across: 1.83, deep: 0.46, height: 0.8, front: 0.9, prefer: "wall" },
  "U-desk": { shape: "U", across: 1.8, deep: 1.5, height: 0.76, front: 0.9, prefer: "wall" },
  "Bookcase": { shape: "box", across: 0.9, deep: 0.35, height: 2.0, front: 0.6, prefer: "wall" },
};
