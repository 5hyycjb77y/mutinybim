// SPDX-License-Identifier: Apache-2.0
import { run, replay } from "./model.mjs";

// One wire representation, both on a browser worker and in the synchronous
// fallback. The clipboard gets the exact string handed to the reader here.
export function prove(fixture) {
  try {
    const solved = run(fixture);
    const bytes = JSON.stringify(solved);
    const result = replay(JSON.parse(bytes),fixture);
    if (!result.ok) throw Error(result.error);
    return { result, bytes, digest:solved.digest };
  } catch(e) {
    return { error:String(e) };
  }
}
