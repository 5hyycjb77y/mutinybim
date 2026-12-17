/**
 * Q-only pre-JSON recorder. Run behind the independent diagnostic harness,
 * never imported into a timed solver, candidate or its witness reader.
 */
import { createHash } from 'node:crypto';
import { types } from 'node:util';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
export const record = o => {
  if (o === null || typeof o !== 'object' || types.isProxy(o)) return false;
  const p = Object.getPrototypeOf(o);
  if (p === null) return true;
  const c = Object.getOwnPropertyDescriptor(p, 'constructor');
  return Object.getPrototypeOf(p) === null && typeof c?.value === 'function' && c.value.name === 'Object';
};
const die = why => { throw new TypeError(why); };

export function numberBits(x) {
  if (typeof x !== 'number') die('Number required');
  if (Number.isNaN(x)) return 'NaN'; // Number-level NaN payload is not a JS contract.
  const b = new ArrayBuffer(8);
  new DataView(b).setFloat64(0, x, false);
  return Buffer.from(b).toString('hex');
}
export function fromBits(bits) {
  if (typeof bits !== 'string' || !/^[a-f0-9]{16}$/.test(bits)) die('16 lowercase hex digits required');
  const b = Uint8Array.from(Buffer.from(bits, 'hex'));
  return new DataView(b.buffer).getFloat64(0, false);
}

// Typed-array view getters live on the common %TypedArray%.prototype.
const bufProto = Object.getPrototypeOf(Uint8Array.prototype);
const readSlot = (p, key, x) => Object.getOwnPropertyDescriptor(p, key).get.call(x);
const typedTags = Object.freeze({
  Uint8Array: 1, Uint8ClampedArray: 1, Int8Array: 1,
  Uint16Array: 2, Int16Array: 2, Float16Array: 2,
  Uint32Array: 4, Int32Array: 4, Float32Array: 4,
  Float64Array: 8, BigInt64Array: 8, BigUint64Array: 8, Buffer: 1,
});
const dataDescriptor = (o, k) => {
  const d = Object.getOwnPropertyDescriptor(o, k);
  if (!d || !own(d, 'value')) die('accessor cannot be captured without executing code');
  return d;
};
const arrayIndex = k => typeof k === 'string' && /^(0|[1-9]\d*)$/.test(k)
  && Number(k) < 0xffff_ffff && String(Number(k)) === k;
const share = b => types.isSharedArrayBuffer(b);
const exactView = value => {
  if (types.isDataView(value)) {
    const b = readSlot(DataView.prototype, 'buffer', value);
    if (share(b)) die('shared memory cannot freeze a stable diagnostic');
    const offset = readSlot(DataView.prototype, 'byteOffset', value);
    const n = readSlot(DataView.prototype, 'byteLength', value);
    return { kind: 'DataView', offset, bytes: Buffer.from(new Uint8Array(b, offset, n)) };
  }
  const b = readSlot(bufProto, 'buffer', value);
  if (share(b)) die('shared memory cannot freeze a stable diagnostic');
  const offset = readSlot(bufProto, 'byteOffset', value);
  const n = readSlot(bufProto, 'byteLength', value);
  const length = readSlot(bufProto, 'length', value);
  const kind = Buffer.isBuffer(value) ? 'Buffer' : readSlot(bufProto, Symbol.toStringTag, value);
  if (!own(typedTags, kind) || typedTags[kind] * length !== n) die('unknown or inconsistent typed view');
  return { kind, offset, length, bytes: Buffer.from(new Uint8Array(b, offset, n)) };
};
const indexPropertiesOnly = (x, length, excluded = []) => {
  for (const k of Reflect.ownKeys(x)) {
    if (!excluded.includes(k) && (!arrayIndex(k) || Number(k) >= length)) die('extended array or view not supported');
  }
};

/** Typed, unambiguous value tape. Array order/holes, undefined, null, signed zero and raw view bytes survive transport. */
export function encode(value) {
  const chain = new Set();
  const walk = x => {
    if (x === null) return ['null'];
    if (x === undefined) return ['undefined'];
    if (typeof x === 'number') return ['number', numberBits(x)];
    if (typeof x === 'bigint') return ['bigint', x.toString()];
    if (typeof x === 'boolean') return ['boolean', x];
    if (typeof x === 'string') return ['string', x];
    if (typeof x !== 'object' || types.isProxy(x)) die('unsupported value or proxy');
    if (chain.has(x)) die('cyclic value not supported');
    chain.add(x);
    try {
      if (Array.isArray(x)) {
        indexPropertiesOnly(x, x.length, ['length']);
        return ['array', Array.from({ length: x.length }, (_, i) => own(x, i) ? walk(dataDescriptor(x, i).value) : ['hole'])];
      }
      if (ArrayBuffer.isView(x)) {
        const v = exactView(x);
        if (v.kind === 'DataView') {
          indexPropertiesOnly(x, 0);
          return ['view', 'DataView', v.offset, v.bytes.toString('base64')];
        }
        indexPropertiesOnly(x, v.length);
        return ['typed', v.kind, v.offset, v.bytes.toString('base64'), Array.from({ length: v.length }, (_, i) => walk(x[i]))];
      }
      if (types.isArrayBuffer(x)) {
        indexPropertiesOnly(x, 0);
        return ['buffer', Buffer.from(new Uint8Array(x)).toString('base64')];
      }
      if (!record(x)) die('unsupported object; a reviewed adapter must explicitly project it');
      const keys = Reflect.ownKeys(x);
      if (keys.some(k => typeof k !== 'string')) die('symbol keys are not supported');
      return [Object.getPrototypeOf(x) === null ? 'null-object' : 'object', keys.sort().map(k => {
        const d = dataDescriptor(x, k);
        return [k, d.enumerable, walk(d.value)];
      })];
    } finally {
      chain.delete(x);
    }
  };
  return walk(value);
}

/** Reconstruct a value tape for transfer into an isolated, verified reader process. */
export function decode(tape, { maxBytes = 64 * 1024 * 1024 } = {}) {
  let allocated = 0;
  const bytes = n => {
    if (!Number.isSafeInteger(n) || n < 0 || (allocated += n) > maxBytes) die('tape allocation limit');
    return new ArrayBuffer(n);
  };
  const re = t => {
    if (!Array.isArray(t)) die('untyped input');
    switch (t[0]) {
      case 'null': return null;
      case 'undefined': return undefined;
      case 'boolean':
      case 'string': return t[1];
      case 'bigint': return BigInt(t[1]);
      case 'number': return t[1] === 'NaN' ? NaN : fromBits(t[1]);
      case 'array': {
        if (!Array.isArray(t[1]) || t[1].length > maxBytes / 8) die('array allocation limit');
        const a = new Array(t[1].length);
        t[1].forEach((element,i) => { if (element?.[0] !== 'hole') a[i] = re(element); });
        return a;
      }
      case 'object':
      case 'null-object': {
        if (!Array.isArray(t[1])) die('invalid record tape');
        const o = t[0] === 'object' ? {} : Object.create(null);
        for (const [key,enumerable,value] of t[1]) {
          if (typeof key !== 'string' || own(o,key) || typeof enumerable !== 'boolean') die('invalid object keys or metadata');
          Object.defineProperty(o,key,{value:re(value),enumerable,writable:true,configurable:true});
        }
        return o;
      }
      case 'buffer': {
        const raw = base64Bytes(t[1]), b = bytes(raw.length);
        new Uint8Array(b).set(raw);
        return b;
      }
      case 'view':
      case 'typed': {
        const name = t[1], offset = t[2], raw = base64Bytes(t[3]);
        if (!Number.isSafeInteger(offset) || offset < 0) die('invalid view offset');
        const b = bytes(offset+raw.length);
        new Uint8Array(b,offset,raw.length).set(raw);
        if (t[0] === 'view' && name === 'DataView') return new DataView(b,offset,raw.length);
        if (t[0] !== 'typed' || !own(typedTags,name) || raw.length % typedTags[name] !== 0 || offset % typedTags[name] !== 0)
          die('invalid typed view');
        if (name === 'Buffer') return Buffer.from(b,offset,raw.length);
        if (typeof globalThis[name] !== 'function') die('type unavailable on this reader');
        return new globalThis[name](b,offset,raw.length / typedTags[name]);
      }
      default: return die('unsupported typed input');
    }
  };
  const out = re(tape);
  if (JSON.stringify(encode(out)) !== JSON.stringify(tape)) die('typed input/bytes do not round-trip');
  return out;
}

export function exactBytes(value) {
  if (typeof value === 'string') return Buffer.from(value, 'utf8');
  if (types.isUint8Array(value)) return exactView(value).bytes;
  return die('raw capture requires explicitly selected UTF-8 text or Uint8Array bytes');
}
export function base64Bytes(s) {
  if (typeof s !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(s)) die('invalid base64 bytes');
  const b = Buffer.from(s, 'base64');
  if (b.toString('base64') !== s) die('noncanonical base64 encoding');
  return b;
}
export function rawStream(stage, raw) {
  if (typeof stage !== 'string' || !stage) die('source stage is required');
  const b = exactBytes(raw);
  return { stage, bytes: b.length, sha256: sha256(b), base64: b.toString('base64') };
}
export function verifyStream(stream) {
  if (!record(stream) || !Number.isSafeInteger(stream.bytes) || stream.bytes < 0
      || typeof stream.stage !== 'string' || !stream.stage || !/^[a-f0-9]{64}$/.test(stream.sha256)) die('bad stream envelope');
  const b = base64Bytes(stream.base64);
  if (b.length !== stream.bytes || sha256(b) !== stream.sha256) die('raw stream length or hash mismatch');
  return b;
}

/** Reject double-converted records and make each known stream's presence explicit. */
export function captureWitness({ id, family, rawValue, readerInput, dimensions, streams }) {
  if (!Array.isArray(readerInput) || typeof id !== 'string' || !id || typeof family !== 'string' || !family || !record(dimensions) || !record(streams)) die('bad witness evidence');
  const detail = {};
  for (const key of ['cellsAndOrder', 'coverage', 'uncertainty', 'verdict', 'reason', 'requested', 'verified', 'endpoints']) {
    if (!own(dimensions, key)) die('dimension not classified: ' + key);
    const d = dimensions[key];
    if (!record(d)) die('dimension is not a record: ' + key);
    if (d.applicability === 'not-applicable') {
      if (typeof d.reason !== 'string' || !d.reason) die('not-applicable needs basis: ' + key);
      detail[key] = { applicability: 'not-applicable', reason: d.reason };
    } else if (d.applicability === 'observed' && own(d, 'value')) {
      detail[key] = { applicability: 'observed', encoded: encode(d.value) };
    } else die('unobserved dimension: ' + key);
  }
  const only = {};
  for (const key of ['witness', 'inputDigest', 'answerDigest']) {
    if (!own(streams, key)) die('unclassified canonical stream: ' + key);
    const s = streams[key];
    if (!record(s)) die('stream is not a record: ' + key);
    if (s.applicability === 'not-applicable') {
      if (typeof s.reason !== 'string' || !s.reason) die('not-applicable needs basis: ' + key);
      only[key] = { applicability: 'not-applicable', reason: s.reason };
    } else if (s.applicability === 'observed' && own(s, 'raw')) {
      only[key] = { applicability: 'observed', ...rawStream(s.stage, s.raw) };
    } else die('unobserved canonical stream: ' + key);
  }
  return { schema: 'moves-q-witness/1', id, family, rawNumeric: encode(rawValue), readerInput: encode(readerInput), dimensions: detail, streams: only };
}

/**
 * An independent implementation of the paving finite JSON contract, for
 * resealing a controlled mutation only. Production trace bytes are captured,
 * never substituted by this function. Reject accessors and unevidenced shapes.
 */
export function finiteCanonical(value) {
  const active = new Set();
  const visit = x => {
    if (x === null || typeof x === 'boolean' || typeof x === 'string') return JSON.stringify(x);
    if (typeof x === 'number') {
      if (!Number.isFinite(x)) die('paving hash inputs must be finite');
      return JSON.stringify(x);
    }
    if (typeof x !== 'object' || types.isProxy(x) || active.has(x)) die('unmodeled finite JSON input');
    active.add(x);
    try {
      if (Array.isArray(x)) {
        indexPropertiesOnly(x, x.length, ['length']);
        return '[' + Array.from({ length: x.length }, (_, i) => visit(dataDescriptor(x, i).value)).join(',') + ']';
      }
      if (!record(x)) die('unmodeled finite JSON record');
      const entries = [];
      for (const k of Reflect.ownKeys(x)) {
        if (typeof k !== 'string') die('symbols not supported');
        const d = dataDescriptor(x, k);
        if (d.enumerable && d.value !== undefined) entries.push([k, d.value]);
      }
      // The stock key sorter constructs a JS object, so IntegerIndex entries
      // are emitted numerically before remaining lexically sorted property keys.
      entries.sort(([a], [b]) => {
        const ai = arrayIndex(a), bi = arrayIndex(b);
        return ai && bi ? Number(a) - Number(b) : ai ? -1 : bi ? 1 : (a < b ? -1 : a > b ? 1 : 0);
      });
      return '{' + entries.map(([k, v]) => JSON.stringify(k) + ':' + visit(v)).join(',') + '}';
    } finally {
      active.delete(x);
    }
  };
  return visit(value);
}
export function independentResealPaving(w) {
  if (!record(w) || !own(w, 'inputs') || !own(w, 'digest') || !own(w, 'inputsDigest')) die('incomplete paving witness');
  const { digest: discarded, ...body } = w;
  body.inputsDigest = 'sha256:' + sha256(Buffer.from(finiteCanonical(body.inputs), 'utf8'));
  const inputBytes = Buffer.from(finiteCanonical(body.inputs), 'utf8');
  const answerBytes = Buffer.from(finiteCanonical(body), 'utf8');
  const next = { ...body, digest: 'sha256:' + sha256(answerBytes) };
  return { witness: next, inputBytes, answerBytes };
}
