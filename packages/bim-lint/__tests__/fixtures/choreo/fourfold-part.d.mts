// Declarations for the vendored Station 9 proxy door (fourfold-part.mjs, byte-identical to stageB/bay-door at e0f15834).
export declare const PROXY: Record<string, { value: number; label: string }>;
export declare function values(): { opening_width: number; leaf_height: number; leaf_thickness: number; seal_gap: number; fold_limit: number; maker_projection: number; maker_side: number; maker_back: number };
export declare function leafPolygons(thetaDeg: number, p?: ReturnType<typeof values>): Record<"west_jamb" | "west_fold" | "east_jamb" | "east_fold", Array<[number, number]>>;
export declare function closedForm(thetaDeg: number): { leaf_width: number; clear_width: number; projected_area_m2: number };
export declare function fourfoldDefinition(): unknown;
export declare const LEAVES: ReadonlyArray<{ id: string; name: string }>;
