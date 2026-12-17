// SPDX-License-Identifier: Apache-2.0
// Exact kernel exports used by the native engines, without initializing the
// browser editor's registry. qa.mjs also replays through the normal barrel.
export { canonicalJson } from "../../packages/bim-kernel/src/canonical.ts";
export { sha256HexOf } from "../../packages/bim-kernel/src/authorship/canonical.ts";
