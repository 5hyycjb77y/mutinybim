// SPDX-License-Identifier: Apache-2.0
import { readDurationText } from "@permitzip/bim-units";

/**
 * Hours from a fire rating as people write it. A reading that is too low or too high lets the wrong listing pass, so
 * this takes one duration and checks everything else in the text against a short list of things known to say nothing
 * about how long it is. Anything not on the list (another number, a number word, a range word, a second unit, an
 * unusual hyphen) gives no hours. To read more wordings, add to the lists; nothing else here guesses.
 */

// A number and unit as `readDurationText` takes them, which checks each one found.
const DURATION = /(?:(?:\d+(?:\.\d+)?|\.\d+)(?:[ -]\d+\/\d+)?|\d+\/\d+) ?(?:- ?)?(?:minutes?|mins?|hours?|hrs?|h)(?![a-z\d_])/gi;

/** Numbers that name a document, not a time. Each must end at a space, punctuation or the end of the text. */
const LISTING = new RegExp(String.raw`(?<![^ (,;:/])(?:${[
  String.raw`(?:UL )?des(?:ign|\.)? (?:no\.? |# ?)?[A-Z]\d{3}`, String.raw`UL (?:no\.? |# ?)?[A-Z]\d{3}`, String.raw`#?[UV]\d{3}`, // UL designs. A bare F120 or R120 is a rating somewhere else.
  String.raw`(?:UL )?(?:system )?(?:no\.? )?[A-Z]{1,2}-[A-Z]{1,2}-\d{4}`, String.raw`GA(?: file)?(?: no\.?)? [A-Z]{2} \d{4}`, // Firestop systems and gypsum association files.
  "UL (?:263|1479)", "ASTM E ?(?:119|814)", String.raw`(?:I[BR]C (?:section |table )?|table )R?\d{3,4}(?:\.\d+)*(?:\(\d\))?`,
].join("|")})(?=$|[ ,;:)]|\.(?: |$))`, "gi");

/** Words that go with a rating and leave its length alone. "Or", "to", "each", "both" and "maximum" are left out on purpose. */
const SAFE = new Set((
  "fire rated rating resistance resistive frr minimum required construction assembly enclosure separation barrier partition protection listed listing " +
  "existing new access tower lobby shaft shafts wall walls floor floors ceiling roof stair stairs stairway stairwell exit corridor chase hoistway elevator duct plumbing mechanical electrical " +
  "room garage dwelling unit tenant party demising occupancy interior exterior bearing nonbearing loadbearing gypsum board concrete masonry cmu block brick wood steel metal stud framed " +
  "smoke firewall area system typ typical gyp bd gwb drywall storage continuous proposed resistant code table horizontal vertical building structural structure column beam " +
  "partitions barriers assemblies enclosures ceilings corridors corr conc mtl mech elec elev assy const shaftwall " +
  "per of for at the in is and with by ul astm ibc irc"
).split(" "));
/** Words and signs that say nothing about the time as they stand here, and might apart: a lone "=" or "@", "(E)" for existing and "(N)" for new. */
const PHRASES = /\b(?:not less than|at least|f-rat(?:ed|ing)|(?:as|where) shown|see plans?|tested to|type [a-dx]|or (?:approved )?equal|(?:non[- ])?(?:load[- ])?bearing)\b|\bf\.r\.(?:r\.)?(?!\w)|(?<= )[=@](?= )|\([en]\)/gi;
/** Two things, which a lone "1/2" beside them may rate one each. A floor/ceiling and a roof/ceiling are one assembly. */
const PAIR = /[a-z]\/[a-z]| and /i;
const ONE_ASSEMBLY = /(?<![\w/])(?:floor|roof)\/ceiling(?![\w/])/gi;
/** Stands for the duration, and for a listing, once each is found. */
const TIME = "\u0001";
const NAME = "\u0002";

/** Hours in one written duration, or null where its number can be taken two ways. */
function plainHours(text: string): number | null {
  const read = readDurationText(text);
  if (read.s !== "minutes") return null;
  // "2/2 hr" and "3/2 hr" are two ratings, or a slip. "1/3 hr" and "2/3 hr" can be either. Halves and quarters are the parts of an hour people write.
  const fraction = /(\d+\/\d+)/.exec(text)?.[1];
  if (fraction && (read.unit === "min" || !["1/2", "1/4", "3/4"].includes(fraction))) return null;
  // "2 min." is more likely a minimum of 2.
  if (/mins?\.?$/i.test(text) && read.minutes > 0 && read.minutes < 5) return null;
  return read.minutes / 60;
}

/** Hours from a rating ("1 HR", "2-1/2 hr", "90 min", "2-hour shaft enclosure"), or null: no unit, no duration, or anything beside it that could change it. */
export function ratingHours(text: string): number | null {
  const line = text.trim().replace(/\s+/g, " ");
  if (readDurationText(line).s === "minutes") return plainHours(line);
  if (line.includes(TIME) || line.includes(NAME)) return null;
  const found: { readonly hours: number | null; readonly text: string }[] = [];
  let rest = line.replace(LISTING, NAME).replace(/\u0002(?:(?:,| or| and) \u0002)+/g, NAME).replace(DURATION, (m) => { found.push({ hours: plainHours(m), text: m }); return TIME; });
  const [first, again] = found;
  // The same time said twice: "2 hr (120 min)".
  if (found.length === 2 && first?.hours === again?.hours) rest = rest.replace(`${TIME} (${TIME})`, TIME);
  const [before, after, ...more] = rest.split(TIME);
  if (!first || first.hours === null || first.hours > 24 || before === undefined || after === undefined || more.length) return null;
  // Nothing may touch the number but a space, punctuation or a word's own hyphen.
  if (!/(?:^|[ (:,;]|[a-z]-)$/i.test(before) || !/^(?:$|[ ,;:)]|\.(?:[ ,;:)]|$)|-[a-z]|\/\u0002)/i.test(after)) return null;
  // A dash at either end joined it to something that isn't there.
  if (/^[ (]*[-\u2013\u2014]/.test(before) || /[-\u2013\u2014] ?$/.test(after)) return null;
  if (/^\d+\/\d/.test(first.text) && (PAIR.test(before) || PAIR.test(after.replace(ONE_ASSEMBLY, "")))) return null;
  // A few minutes among other words are more likely a minimum size: "rated, 6 min. concrete".
  if (first.hours > 0 && first.hours < 0.25) return null;
  // "Min" is short for "minimum" too.
  if (found.length === 1 && /mins?$/i.test(first.text) && !/\brat(?:ed|ing)[ :(,-]*$/i.test(before) && !/^[ .),-]*(?:fire|rat(?:ed|ing))\b/i.test(after)) return null;
  // Beside the time, "min" with no number of its own is "minimum".
  const words = `${before.replace(/(^|[ (:,;])min\.? $/i, "$1")} ${after.replace(/^\.? min(?=$|[ .,;:)])/i, "")}`.replace(PHRASES, " ").split(/[ ,;:.()\u2013\u2014/-]+/);
  return words.every((w) => w === "" || w === NAME || SAFE.has(w.toLowerCase())) ? first.hours : null;
}
