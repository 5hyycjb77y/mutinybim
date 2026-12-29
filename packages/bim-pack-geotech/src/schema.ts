import { z } from "zod";
import { LOG_UNITS, STOP_REASONS, type BoringLog } from "./log";

/** Printed as it reads: nothing invisible in it, so two names that look the same are the same. */
const words = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\p{C}\p{Zl}\p{Zp}]*$/u, "can't hold line breaks or invisible characters");
const unit = z.enum(LOG_UNITS);
const length = z.number().finite().min(-1_000_000).max(1_000_000);

/** The strict shape of a log. What its numbers may say is `boringLogProblems`. */
export const boringLogSchema: z.ZodType<BoringLog> = z.strictObject({
  name: words(120),
  tiltDeg: z.number().finite(),
  collar: z.strictObject({
    elevation: length,
    unit,
    datum: words(120),
    conversion: z.strictObject({ to: words(120), add: length, unit, source: words(400) }).optional(),
  }),
  depthUnit: unit,
  totalDepth: length,
  layers: z.array(z.strictObject({ top: length, bottom: length, description: words(2000), code: words(60).optional() })).max(2000),
  samples: z.array(z.strictObject({ id: words(120), type: words(120).optional(), top: length, bottom: length.optional(), result: words(400).optional() })).max(5000),
  water: z.array(z.strictObject({ depth: length.nullable(), date: words(40), method: words(400), note: words(400).optional() })).max(5000),
  stopped: z.strictObject({ reason: z.enum(STOP_REASONS), note: words(400).optional() }),
  source: z.strictObject({ document: words(400), page: words(60).optional(), loggedBy: words(120).optional() }),
});
