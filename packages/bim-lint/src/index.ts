export * from "./types";
export * from "./engine";
export * from "./block";
export { effectiveLintConfig, planRuleSettings, ruleSettingsEntryProblem, ruleSettingSources, rulesTurnedOff, severitySetBy, storedRuleOverrides, type RuleTurnedOff, type RuleSettingPatch, type RuleSettingsChange, type RuleSettingsPlan } from "./settings";
export { ALL_RULES, LINT_RULE_POINT, activeLintRules, lintRuleRank, withLintRank } from "./rules";
export { LOAD_RULE_FIX, loadRuleAt } from "./rules/packs/requirements";
export {
  RULESET_PACKS,
  effectiveRuleParams,
  findingId,
  inspectLintRules,
  mergeRuleOverrides,
  resolveRuleConfig,
  resolveRuleParams,
  citesCodeClause,
  ruleOverrideProblems,
  severityLowered,
  ruleParamDefaults,
  ruleParamProblem,
  ruleSourceOf,
  rulesFor,
  type ExtensibleRuleConfig,
  type RuleConfigEntry,
  type RuleContext,
  type RuleDef,
  type RuleOverride,
  type RuleOverrideMap,
  type RuleParamDef,
  type RuleParamEntry,
  type RuleParamType,
  type RuleParamValue,
  type RuleSettingSource,
  type RuleScope,
} from "./rules/registry";
export * from "./rules/format";
export { isSiteSlabName, mountingOf, type Mounting } from "./rules/packs/placement";
export { measurePair, penetration, distance, loftConvex, prismConvex, boxConvex, growAabb, verticalSpan, type Aabb, type Convex, type P3, type PairMeasure } from "./geometry/convex";
export { convexBoundary, plateSolid, planarGap, type PlanarPlate, type PlanarGap } from "./geometry/planar-fit";
export { memberFrame, stationRange, frameBox, framePoint, frameStations, engagedInterval, engagedEdge, deepestOverlap, type MemberFrame, type Ranges as MemberRanges, type Axis as MemberAxis } from "./geometry/member";
export { UniformGrid } from "./spatial/grid";
export { aabbOfPoints, aabbOverlap } from "./geometry/convex";
export { elementShape, elementName, convexHull2 } from "./shapes";
export { pointInPolygon, type BodyRecord, type Surface } from "./index-state";
export { compareSharedSiteClashes } from "./shared-site-clashes";

export { checkWitness, WITNESS_SCHEMA, type MoveWitness, type WitnessCheck } from "./geometry/moves-answer";
export { checkObstacleClaims, checkPaveClaims, type ObstacleClaims, type ObstacleVerdict, type PaveCellClaim, type PaveClaimsVerdict, type PaveObstacleClaims } from "./geometry/obstacle-witness";
export { checkPaveMove, DRAWN_AT_START, type PaveCellVerdict, type PaveMove, type PaveMoveAnswer, type PaveMoveCell } from "./move-pave";
export { MOVES_PRODUCER, driverKindOf, moveProofRecord, recheckImportedProof, type ImportedProofData, type MoveProofRecordData, type ProofElementData, type ProofScene, type ReceivingElement, type ReceivingModel, type ReceivingSolids, type RecheckRefusal, type RecheckedProof } from "./moves-ifc";
export { type FlexPart, type FlexLimit, type FlexDefeater, coilRadius, stackHeight, blobMembraneRadius, FLEX_DEFEATERS, flexDefeaters, flexWidth } from "./geometry/flex";
export { checkVehicleMove, turnedBox, STEER_RAMP, TANDEM_MIDPOINT, DOUBLE_REVERSE, SECOND_TRAILER, TILLER_LAW, TILLER_SCHEDULE, VEHICLE_MODEL, type VehicleMove, type VehicleMoveAnswer } from "./move-vehicle";
export { checkLatchMove, LATCH_RIGID, type LatchFinding, type LatchMove, type LatchMoveAnswer } from "./move-latch";
export { scanFolds, type Fold, type FoldScan, type SlopePiece } from "./geometry/chain-fold";
export { checkSweptPath, clothoidPoser, type ConverterDolly, CLOTHOID_TOL_MM, minRadius, routeOfftrack, secondTrailerOfftrack, steadySecondBehind, trailerOfftrack, TRAILER_TOL_MM, type PathObstacle, type PathResult, type PathSegment, type SecondTrailer, type Trailer, type Vehicle } from "./geometry/swept-path";
export { deriveVehicleSteer, solveVehicleSteer, type VehicleSteerWitness } from "./geometry/vehicle-steer";
export { readVehicleSteerWitness } from "./geometry/vehicle-steer-witness";
export type { VehicleSteerInput } from "./geometry/vehicle-steer-types";
export { chainedRun, followerRun, steadyHitch, steadySteeredHitch, steadyTillerHitch, tilleredLead, trailerLead } from "./geometry/follower";
export { certifyHandover, checkModalMove, composeModes, modeAssumptions, poseAtEnd, reachModes, type Handover, type HandoverEvidence, type HandoverSide, type ModalMove, type ModalMoveAnswer, type ModeGraph, type ModeGuard, type ModeReach, type GuardBound } from "./move-modes";
export { checkSequenceMove, checkSequenceWitness, handoffGap, sequenceBook, ONE_STEP_AT_A_TIME, SEQUENCE_SCHEMA, type SequenceMove, type SequenceMoveAnswer, type SequenceWitness, type SequenceHandoff, type SequenceVerdict, type SequenceReason } from "./move-sequence";
export { directionDependent, interruptAndReverse, interruptRun, mirrorClaims, mirrorSegments, type InterruptHalt, type Interrupted, type Reversed } from "./geometry/chain-reverse";
export { checkReverseWitness, type ReverseFault, type ReverseVerdict } from "./geometry/reverse-witness";
export { ADJACENT_MAY_TOUCH, checkChainMove, checkChainMoveCached, recheckObstacles, type ChainMoveCache, type ChainMoveExtra, type ChainMoveRun, DRAWN_AT_FROM, PUSH_PULL_RIGID, ROPE_FORCE_SIGN, ROPE_TAUT, ROPE_TRACTION, ropeTraction, type ChainClearance, type ChainContact, type ChainMove, type ChainMoveAnswer, type ChainPlane, type ChainSelfPairs } from "./move-chain";
export { deviationRequirements, pathDeviation, type DeviationRow, type PathDeviation } from "./geometry/path-deviation";
export { checkDeviationRows, type DeviationClaim, type DeviationRowClaim, type DeviationVerdict } from "./geometry/path-deviation-witness";
export { linkedMoveBounds, checkResolvedSliderTravel, checkStraightMove, checkTurnMove, isMoveAnswerCurrent, type MoveAnswer, type MoveLink, type MovePrefix, type MoveUncertainty, type StraightMove, type TurnMove, type TurnMoveAnswer, type TurnBracket } from "./moves";
export { checkLiftMove, groundHinge, liftAt, risingButt, risingButtMargin, swingClamp, swingClampHeight, CONVEX_PIECES, LIFT_FORM, type LiftAnswer, type LiftBody, type LiftClaims, type LiftContact, type LiftLaw, type LiftMove, type LiftObstacle, type LiftPiece, type LiftTravel, type LiftWitness } from "./geometry/lift";
export { checkLiftWitness, type LiftCheck, type LiftFault, type LiftWitnessIn } from "./geometry/lift-witness";
export { checkCrossedMove, recheckCrossed, type BoredWall, type CrossedAnswer, type CrossedOptions, type CrossedPiece, type CrossedRequirement, type CrossedRow, type CrossedSpec, type CrossedWitness } from "./geometry/crossed";
export { checkCrossedWitness, spatialDigest, LEGACY_CROSSED_SCHEMA, type CrossedVerdictC } from "./geometry/crossed-witness";
export { LEGACY_SPATIAL_SCHEMAS, portableAtan2Deg, portableSinCosDeg, SPATIAL_SCHEMA, type SpatialEnvelope, type SpatialKind } from "./geometry/spatial-schema";
export { cardanDrive, CARDAN_DEFAULTS, closedDouble, earReach, hookeOut, hookeRatio, type CardanDrive } from "./geometry/crossed-templates";
export { camCurrent, camFollowerAt, camLawAt, checkCamMove, recheckCam, CAM_ASSUMES, type CamAnswer, type CamFollower, type CamHousing, type CamOptions, type CamPiece, type CamRequirement, type CamSpec, type CamStop, type CamTrack, type CamWitness } from "./geometry/crossed-cam";
export { checkCamWitness, CAM_VARIANT, type CamFault, type CamVerdictC } from "./geometry/crossed-cam-witness";
export { barrelCam, BARREL_DEFAULTS, crossedValve, globoidalIndexer, GLOBOIDAL_DEFAULTS, pickAndPlace, PICK_DEFAULTS, riseReturn, VALVE_BASE, VALVE_PRESETS, type CrossedValve } from "./geometry/crossed-cam-templates";
export { checkGloboidMove, globoidCurrent, globoidDelta, globoidG, globoidLaw, globoidTurretAt, recheckGloboid, GLOBOID_ASSUMES, type GloboidAnswer, type GloboidOptions, type GloboidSpec, type GloboidStop, type GloboidWitness } from "./geometry/crossed-globoid";
export { checkGloboidWitness, GLOB_VARIANT, type GlobFault, type GlobVerdictC } from "./geometry/crossed-globoid-witness";
export { indexer, indexerEdgeFace, indexerRib, INDEXER_BASE, INDEXER_PRESETS, type Indexer } from "./geometry/crossed-globoid-templates";
export { checkReadingMove, checkValve, faucetArea, faucetCartridge, faucetEdgePlay, FAUCET_DEFAULTS, lensArea, VALVE_DEFAULTS, valveLift, valveThresholdPreload, type FaucetDims, type Reading, type ReadingAnswer, type ReadingRow, type ReadingWitness, type ValveDims } from "./geometry/readings";
export { checkReadingWitness, type ReadingVerdict, type ReadingWitnessIn } from "./geometry/readings-witness";
export { carriedEnclose, carriedExcess, carriedPoseAt, cellsForExcess, checkCarriedMove, jibHookAt, luffCylinderLength, slewingJib, CARRIED_CONVEX, CARRIED_FORM_CENTRED, CARRIED_SCHEMA, CARRIER_RIGID, LOAD_PLUMB, type CarriedAnswer, type CarriedBody, type CarriedClaims, type CarriedContact, type CarriedMove, type CarriedObstacle, type CarriedPiece, type CarriedTravel, type CarriedWitness, type Carrier, type CarrierDriver, type SlewingJibDims } from "./geometry/carried";
export { checkCarriedWitness, type CarriedCheck, type CarriedFault, type CarriedWitnessIn } from "./geometry/carried-witness";
export { cartEndBand, checkHandoff, handoffDigest, handoffVehicleTravel, HANDOFF_ASSUMES, HANDOFF_PAD, HANDOFF_SCHEMA, HANDOFF_STAGES, type HandoffAnswer, type HandoffClaims, type HandoffFixture, type HandoffRow, type HandoffStage, type HandoffStop, type HandoffWitness } from "./geometry/conveyor";
export { cartBandOwn, checkHandoffWitness, handoffSha, type HandoffCheck, type HandoffFault } from "./geometry/conveyor-witness";
export { SUITCASE_BASE, suitcaseScene, suitcaseVehicle, type SuitcaseSetup } from "./geometry/conveyor-templates";
export * from "./geometry/tier-pave";
export * from "./geometry/tier-pave-witness";
export * from "./geometry/tier-pave-templates";
export * from "./geometry/pave-nd";
export * from "./geometry/pave-nd-witness";
export * from "./geometry/pave-nd-templates";
export * from "./geometry/spatial-loop";
export { solveGraph, sampleGraph } from "./geometry/joint-graph";
export { readGraph, inspectGraph, type GraphRequest, type GraphSummary, type GraphWitness, type JointGraph, type Motion3 } from "./geometry/joint-graph-witness";
export { graphProofRecord, recheckImportedGraph, type GraphReceivingModel } from "./moves-ifc";
export { lanternCrossing, loopGraph, quayCrane, tideCam } from "./geometry/joint-graph-fixtures";
export { tierGraph, paveChainGraph, paveNdGraph, type GraphPairOptions } from "./geometry/joint-graph-atlas";
export { checkSpatialLoopWitness, sealSpatialLoop, type SpatialLoopCheck } from "./geometry/spatial-loop-witness";
export { cellBox, cellInner, envelopeRow, pave3, pave3Problem, PAVE3_ASSUMES, PAVE3_MAX_LEVEL, PAVE3_MAX_ROOTS, type CellKey, type Pave3Answer, type Pave3Cell, type Pave3Fixture, type Pave3Obstacle, type Pave3Request, type Pave3Row, type Pave3Witness } from "./geometry/pave3";
export { checkPave3Witness, type Pave3Check, type Pave3Fault, type Pave3WitnessIn } from "./geometry/pave3-witness";
export { axisOf, chainCellBox, chainCellFrames, chainCellInner, convexPolygon, envelopeRowChain, paveChain, paveChainProblem, PAVE_CHAIN_ASSUMES, PAVE_CHAIN_MAX_LEVEL, PAVE_CHAIN_MAX_ROOTS, type PaveChainAnswer, type PaveChainFixture, type PaveChainOptions, type PaveChainRequest, type PaveChainWitness, type PcAxis, type PcCell, type PcJoint, type PcObstacle, type PcPiece, type PcRow } from "./geometry/pave-chain";
export { checkPaveChainWitness, paveChainSha, type PaveChainCheck, type PaveChainFault, type PaveChainWitnessIn } from "./geometry/pave-chain-witness";
export { excavatorFixture, gantryFixture, wallJibFixture, EXCAVATOR_RANGES, EXCAVATOR_SITE, type ExcavatorSite } from "./geometry/pave-chain-templates";
export { checkEscapement, escapementCurrent, escapementDigest, escPsiAt, ESCAPEMENT_ASSUMES, ESCAPEMENT_SCHEMA, type EscapementAnswer, type EscapementFixture, type EscapementWitness, type EscCell, type EscRow, type EscStop } from "./geometry/escapement";
export { checkEscapementWitness, escapementSha, type EscapementCheck, type EscapementFault } from "./geometry/escapement-witness";
export { checkStrike, strikeCurrent, strikeDigest, strikeLanding, strikePoseAt, STRIKE_ASSUMES, STRIKE_BASE, STRIKE_PRESETS, STRIKE_SCHEMA, type StrikeAnswer, type StrikeCell, type StrikeFixture, type StrikeHour, type StrikeRow, type StrikeStop, type StrikeWitness } from "./geometry/strike";
export { checkStrikeWitness, strikeSha, type StrikeCheck, type StrikeFault } from "./geometry/strike-witness";
export { checkGoingTrain, goingTrainCurrent, goingTrainDigest, ratNumber, GOING_TRAIN_ASSUMES, GOING_TRAIN_BASE, GOING_TRAIN_PRESETS, GOING_TRAIN_SCHEMA, type GearMesh, type GoingTrainAnswer, type GoingTrainFixture, type GoingTrainWitness, type GoingRow, type GoingStop } from "./geometry/going";
export { checkGoingTrainWitness, checkWindingWitness, goingSha, type EscapementReader, type GoingTrainCheck, type GoingTrainFault, type WindingCheck, type WindingFault } from "./geometry/going-witness";
export { checkWinding, windingCurrent, windingDigest, windLandingClosedForm, WINDING_ASSUMES, WINDING_BASE, WINDING_PRESETS, WINDING_SCHEMA, type WindCell, type WindingAnswer, type WindingFixture, type WindingWitness, type WindRow, type WindStop } from "./geometry/going";
export { checkScissor, scissorCurrent, scissorDigest, scissorReduction, SCISSOR_ASSUMES, SCISSOR_BASE, SCISSOR_PRESETS, SCISSOR_SCHEMA, type ScissorAnswer, type ScissorBox, type ScissorCell, type ScissorDrive, type ScissorFixture, type ScissorPoint, type ScissorRow, type ScissorStop, type ScissorStopCell, type ScissorWitness } from "./geometry/scissor";
export { checkScissorWitness, scissorSha, type ScissorCheck, type ScissorFault } from "./geometry/scissor-witness";
export { cantileverSurfaceStrain, bendingSurfaceStrain, deratedEndurance, designMarginRow, factorProblem, fatigueRow, firstCycleYieldRow, grade, guidedLeafSurfaceStrain, marinSurface, materialProblem, materialRows, maxTurns, modelValidityRow, provenTurns, rainflow, reduceHistory, reduceStrainHistory, rowRefused, rowSense, stressFromStrain, vonMisesPlane, RAINFLOW_ASSUMES, type CycleResult, type DeratedEndurance, type LifeClaim, type MaterialRowsInput, type MinerRule, type RainflowCount, type RainflowCycle, type StrainHistory, type StressCycle } from "./geometry/elastic-rows";
export { certifyBox, checkNotchStage, declaredView, krawczyk, neckStrain, notchCompliance, notchDigests, notchH, notchHistories, notchKtSmith, notchRows, notchAssumes, notchStageCurrent, sameRoot, NOTCH_CELLS, NOTCH_GATES, NOTCH_PW_MODEL_ERROR, NOTCH_STAGE_ASSUMES, NOTCH_STAGE_SCHEMA, type KktSystem, type NotchDeclaredGates, type NotchCell, type NotchHinge, type NotchStageAnswer, type NotchStageFixture, type NotchStageWitness, type NotchStop } from "./geometry/notch-stage";
export { checkNotchStageWitness, notchSha, type NotchCheck, type NotchFault } from "./geometry/notch-stage-witness";
export { cantileverClaims, sealElastica, solveCantilever, ELASTICA_ASSUMES, ELASTICA_SCHEMA, MAX_LOAD_RATIO, SLENDER_MIN, type CantileverAnswer, type CantileverClaims, type CantileverProblem, type CantileverWitness, type SolveOptions } from "./geometry/elastica";
export { checkElasticaWitness, elasticaSha, type ElasticaCheck, type ElasticaFault } from "./geometry/elastica-witness";
export { leafRootStress, solveLeafStage, LEAF_STAGE_ASSUMES, type LeafStageAnswer, type LeafStageProblem, type LeafStageWitness, type StageOptions } from "./geometry/leaf-stage";
export { checkFlexspline, curvatureRemainder, curvatureRemainderC, flexsplineFixtureProblem, flexsplineStress, flexSha, FLEXSPLINE_ASSUMES, FLEXSPLINE_BASE, FLEXSPLINE_RUNS, FLEXSPLINE_SCHEMA, FLEXSPLINE_SCOPE, FLEXSPLINE_STUDY, FREE_SHAPE, PRESCRIBED_ONLY, type FlexClearance, type FlexContact, type FlexCycles, type FlexGate, type FlexHistory, type FlexPeaks, type FlexRemainder, type FlexRow, type FlexRowId, type FlexsplineAnswer, type FlexsplineFixture, type FlexsplineStress, type FlexsplineWitness, type FlexStop } from "./geometry/flexspline";
export { bucklingRow, census, censusRoots, charValue, constantForceRows, cubicRoots, forceCell, gSnap, h11Snap, krawSnap, landscape, loadControlKrawczyk, sealSnap, snapCore, snapParams, snapRows, solveBuckling, solveConstantForce, solveSnap, sSnap, stabOf, BUCKLING_ASSUMES, EFFECTIVE_LENGTH, SNAP_ASSUMES, SNAP_SCHEMA, type BucklingEnds, type BucklingProblem, type BucklingWitness, type ChainCell, type ConstantForceProblem, type ConstantForceWitness, type SnapProblem, type SnapRow, type SnapStrip, type SnapWitness } from "./geometry/snap";
export { checkSnapWitness, snapSha, type SnapCheck, type SnapFault } from "./geometry/snap-witness";
export { mousetrapClaims, mousetrapFixture, solveMousetrap, MOUSETRAP_ASSUMES, MOUSETRAP_BASE, MOUSETRAP_MATERIAL, MOUSETRAP_PRESETS, type MousetrapAnswer, type MousetrapClaims, type MousetrapFixture, type MousetrapKnobs, type MousetrapWitness } from "./geometry/snap-mousetrap";
export { checkFlexsplineWitness, flexWitnessSha, type FlexsplineCheck, type FlexsplineFault } from "./geometry/flexspline-witness";
export { metalCell, plateGate, solidPlateCentre, timoshenkoCentre, linearAnnulusForce, DIAPHRAGM_SCHEMA, type MetalDiaphragm, type MetalCell, type PlateGate } from "./geometry/diaphragm";
export { checkDiaphragmWitness, type DiaphragmCheck, type DiaphragmFault } from "./geometry/diaphragm-witness";
export { proveRegulator, type RegulatorAnswer, type RegulatorFixture, type RegulatorWitness, type RubberDiaphragm } from "./geometry/diaphragm-regulator";
export { COVERED_ON_DECLARED_DATA, DECLARED_DEFEATERS, curveEnclosure, declaredRows, recordProblem, type DeclaredCurve, type DeclaredCurveRecord, type DeclaredRow } from "./geometry/declared-curve";
export { proveValve, ringGate, valveGate, VALVE_SCHEMA, type ActuatorFixture, type DelugeFixture, type PinchFixture, type ValveAnswer, type ValveFixture, type ValveRecord, type ValveRow, type ValveWitness, type WeirFixture } from "./geometry/elastic-valves";
export { checkValveWitness, type ValveCheck, type ValveFault } from "./geometry/elastic-valves-witness";
export { aoddProblem, flankStrain, foldStrain, gradeRel, hourCells, pcProblem, peristalticProblem, proveAodd, provePc, provePeristaltic, strokeCells, AODD_ASSUMES, AODD_ROWS, PC_ASSUMES, PC_ROWS, PERISTALTIC_ASSUMES, PERISTALTIC_ROWS, PUMP_DEFEATERS, PUMP_SCHEMA, type AoddFixture, type DeclaredLife, type HoseRing, type PcFixture, type StatorSetRecord, type HoseRubber, type PeristalticFixture, type PumpAnswer, type PumpRow, type PumpStop, type PumpWitness } from "./geometry/elastic-pumps";
export { checkPumpWitness, pumpSha, type PumpCheck, type PumpFault } from "./geometry/elastic-pumps-witness";
export { checkPaddle, paddleAt, paddleProblem, paddleRows, paddleSha, BEYOND_MODEL, PADDLE_ASSUMES, PADDLE_BASE, PADDLE_SCHEMA, type PaddleAnswer, type PaddleAt, type PaddleFixture, type PaddleRow, type PaddleWitness } from "./geometry/paddle";
export { checkFlexsplineFreeWitness, checkPaddleWitness, checkSpiderWitness, softSha, type SoftCheck, type SoftFault } from "./geometry/elastic-soft-witness";
export { checkSpider, spiderProblem, spiderSha, windup, windupOn, SPIDER_RECORD, SPIDER_SCHEMA, SPIDER_USE, type SpiderAnswer, type SpiderCurve, type SpiderRecord, type SpiderRow, type SpiderUse, type SpiderWitness } from "./geometry/spider";
export { freeArc, freeSha, gapParts, solveFlexsplineFree, FIRST_ORDER_FREE, FREE_ASSUMES, FREE_BASE, FREE_SCHEMA, type FlexsplineFreeFixture, type FreeAnswer, type FreeClaims, type FreeRegime, type FreeRow, type FreeStop, type FreeWitness } from "./geometry/flexspline-free";
export { solveHeldWedge, type HeldWedgeInput, type HeldWedgeWitness } from "./geometry/held-wedge";
export { checkHeldWedgeWitness } from "./geometry/held-wedge-witness";
export { proveHeldTrack, type HeldTrackInput, type HeldTrackWitness } from "./geometry/held-track";
export { checkHeldTrackWitness } from "./geometry/held-track-witness";
export { proveHeldMode, type HeldModeInput, type HeldModeWitness } from "./geometry/held-mode";
export { checkHeldMode } from "./geometry/held-mode-witness";
export { proveFlexPave, flexBlindFixture, flexShadeFixture, type FlexPaveInput, type FlexBox } from "./geometry/flex-pave";
export { checkFlexPaveWitness } from "./geometry/flex-pave-witness";
export { proveFlexBelt, flexBeltFixture, type FlexBeltInput } from "./geometry/flex-belt";
export { checkFlexBeltWitness } from "./geometry/flex-belt-witness";
export { proveHeldCloser, HELD_CLOSER_PRESETS, type HeldCloserInput, type HeldCloserWitness } from "./geometry/held-closer";
export { checkHeldCloserWitness } from "./geometry/held-closer-witness";
export { proveFlexsplineRemainder, type FlexsplineRemainderInput } from "./geometry/flexspline-remainder";
export { checkFlexsplineRemainderWitness } from "./geometry/flexspline-remainder-witness";
export { proveSoftHand, SOFT_HAND_PRESETS, type SoftHandInput, type SoftHandWitness } from "./geometry/soft-hand";
export { checkSoftHandWitness } from "./geometry/soft-hand-witness";
export { proveSteerSlew, STEER_SLEW_PRESETS, type SteerSlewInput, type SteerSlewWitness } from "./geometry/steer-slew";
export { checkSteerSlewWitness } from "./geometry/steer-slew-witness";
export { proveMovingFlex, movingFlexAnchors, movingFlexEnvelope, movingFlexRequirements, MOVING_FLEX_PRESETS } from "./geometry/flex-moving-frame";
export { checkMovingFlexWitness, type MovingFlexFixture, type MovingFlexReceipt } from "./geometry/flex-moving-frame-witness";
export { proveOpposingHand, evaluateOpposingHandCell, OPPOSING_HAND_PRESETS, type OpposingHandFixture } from "./geometry/opposing-hand";
export { checkOpposingHandWitness } from "./geometry/opposing-hand-witness";
export { proveForceBalance, evaluateForceBalanceCell, FORCE_BALANCE_PRESETS, type ForceBalanceInput } from "./geometry/force-balance";
export { checkForceBalanceWitness } from "./geometry/force-balance-witness";
export { solveSealCompression, sealCompressionRow, type SealCompressionInput } from "./geometry/seal-compression";
export { verifySealCompression } from "./geometry/seal-compression-witness";
export { proveMovingContact, movingContactCell, fixedSpragConeControl, MOVING_CONTACT_PRESETS, type MovingContactInput, type MovingContactWitness } from "./geometry/moving-contact";
export { checkMovingContactWitness } from "./geometry/moving-contact-witness";
