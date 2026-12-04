/**
 * Batch 15: the opening library's row shapes. An opening chains a door type, a frame type, a hardware set, a security
 * type, a weathering set and a finish set; each of those owns component lines, and each line names one component of
 * one component family with a quantity per opening. Performance and application sets say which door and frame types
 * go together for a purpose. Every field is the workbook's own text; a blank field is "".
 */

export interface DoorTypeRow {
  readonly code: string;
  readonly description: string;
  readonly material: string;
  readonly construction: string;
  readonly fireRating: string;
  readonly acoustic: string;
  readonly modelBasis: string;
  readonly defaultFrame: string;
  readonly status: string;
}

export interface FrameTypeRow {
  readonly code: string;
  readonly description: string;
  readonly material: string;
  readonly construction: string;
  readonly acoustic: string;
  readonly status: string;
}

export interface HardwareSetRow {
  readonly code: string;
  readonly description: string;
  readonly lockFunction: string;
  readonly lockManufacturer: string;
  readonly lockModel: string;
  readonly lockFinish: string;
  readonly hingeQty: string;
  readonly hingeManufacturer: string;
  readonly hingeModel: string;
  readonly closerQty: string;
  readonly closerManufacturer: string;
  readonly closerModel: string;
  readonly closerFinish: string;
  readonly exitDevice: string;
  readonly protectionPlate: string;
  readonly otherHardware: string;
}

export interface SecurityTypeRow {
  readonly code: string;
  readonly description: string;
  /** Device roles. The devices themselves are out of scope: each role keeps the workbook's answer, never a device. */
  readonly monitoring: string;
  readonly credential: string;
  readonly secondCredential: string;
  readonly exitRequest: string;
  readonly electrifiedLock: string;
  readonly lockModel: string;
  readonly wireTransfer: string;
  readonly defaultSet: string;
  readonly parent: string;
  readonly status: string;
}

export interface WeatheringSetRow {
  readonly code: string;
  readonly description: string;
  readonly threshold: string;
  readonly weatherstripping: string;
  readonly bottom: string;
  readonly lifecycle: string;
  readonly assignment: string;
  readonly procurement: string;
}

export interface FinishSetRow {
  readonly code: string;
  readonly description: string;
  readonly doorFinish: string;
  readonly frameFinish: string;
  readonly hardwareFinish: string;
}

export interface SecurityOptionRow {
  readonly code: string;
  readonly description: string;
  readonly appliesTo: string;
  readonly defaultStatus: string;
}

export interface PerformanceSetRow {
  readonly code: string;
  readonly description: string;
  readonly targetStc: string;
  readonly doorType: string;
  readonly frameType: string;
  readonly fireVariant: string;
  readonly status: string;
  readonly recordStatus: string;
}

export interface ApplicationSetRow {
  readonly code: string;
  readonly description: string;
  readonly doorType: string;
  readonly frameType: string;
  readonly expectedSet: string;
  readonly expectedWeathering: string;
  readonly role: string;
  readonly status: string;
}

/** How the workbook marks a component's product claim; none of them is a verified product. */
export type EvidenceMark = "workbook-reference-unverified" | "not-an-exact-product-reference" | "generic-basis-not-a-named-product";

export interface ComponentRow {
  readonly code: string;
  readonly family: string;
  readonly description: string;
  readonly unit: string;
  readonly manufacturer: string;
  readonly model: string;
  readonly finish: string;
  readonly status: string;
  readonly includeBase: string;
  readonly separatePrice: string;
  readonly evidence: string;
}

/** The records that own component lines. */
export type Owner = "door_type" | "frame_type" | "hardware_set" | "security_type" | "weathering_set" | "finish_set" | "security_option" | "performance_set";

export interface ComponentMappingRow {
  readonly owner: Owner;
  readonly ownerCode: string;
  readonly component: string;
  /** Per opening; null when the workbook gives no number. */
  readonly quantity: number | null;
}

/** The workbook's register of manufacturer models: what family each is, and whether it is current, legacy or in conflict. */
export interface ModelRegisterRow {
  readonly model: string;
  readonly manufacturer: string;
  readonly family: string;
  readonly standing: string;
  readonly procurement: string;
}

/** The office standard's lock for each use, cylindrical and mortise. */
export interface FunctionMatrixRow {
  readonly use: string;
  readonly cylindrical: string;
  readonly mortise: string;
  readonly defaultUse: string;
}
