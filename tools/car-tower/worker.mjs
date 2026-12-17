// SPDX-License-Identifier: Apache-2.0
import { prove } from "./proof.mjs";
self.onmessage = ({data}) => self.postMessage(prove(data));
