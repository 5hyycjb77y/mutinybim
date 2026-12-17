/** Q parity gate. Only consumes sealed diagnostic receipts. No app/Jest imports or timing eligibility inference. */
import { encode, own, record, verifyStream, base64Bytes, sha256 } from './wire.mjs';

export const PIN = Object.freeze({
  repository: '5hyycjb77y/mutinybim',
  commit: '14daf3c5d1379132c1ce0ade5710247b84f1003f',
  tree: '2f26095519d68f49f99fb5ded8878b2850e50769',
  lock: 'e9fb2b120c34561c2e76ec730a3b59b6ab9c1c93',
});
export const STOCK_READERS = Object.freeze({
  'packages/bim-moves/src/geometry/diaphragm-witness.ts': 'e7d31b7370918854f2d0e1361c086ee4bc6fe584',
  'packages/bim-moves/src/geometry/pave-chain-witness.ts': '6c58457e383524e417f860a4df7f85f4a3ced912',
  'packages/bim-moves/src/geometry/path-witness.ts': 'c73b1667d3b495696e85f8655d6525a4668b4087',
});
export const STOCK_READER_BYTES = Object.freeze({
  'packages/bim-moves/src/geometry/diaphragm-witness.ts': '34587c8f63da431908779e3a173f2637ae696a2dbb0a32894788b642af8e60dc',
  'packages/bim-moves/src/geometry/pave-chain-witness.ts': '933a339c2d4da9a234baec773108606d78e9103006e7c8741ec3685f211742e6',
  'packages/bim-moves/src/geometry/path-witness.ts': '4adab689c80031c189f8e0a084f1fd3ab6f918af8ef12000948930d35f9fe167',
});
const TARGETS = new Set(['diaphragm','pave-chain','move-vehicle-front-trailer','move-vehicle-dolly']
  .map(n=>'packages/bim-moves/__tests__/'+n+'.test.ts'));
const HH =  /^[a-f0-9]{64}$/, GIT = /^[a-f0-9]{40}$/;
const NUM = /^[a-f0-9]{16}$/, INT = /^-?(0|[1-9]\d*)$/;
const DW = ['cellsAndOrder', 'coverage', 'uncertainty', 'verdict', 'reason', 'requested', 'verified', 'endpoints'];
const STREAMS = ['witness', 'inputDigest', 'answerDigest'];
const ENV = ['node','jest','transform','image','cpu','memory','workerCount','threadEnv','budget','warmup','cacheProtocol','argv'];
const STATUS = new Set(['passed', 'failed', 'pending', 'skipped', 'todo', 'disabled']);
const CASE_MODES = new Set(['run', 'declared-skip', 'filtered-out', 'todo']);
const ARM = new Set(['S','N','F','NF']);
const HASH_STREAMS = ['jest','terminal','assertions','snapshots','coverage','witness','reader'];
const text = x => typeof x === 'string' && x.length > 0;
const like = (re, x) => typeof x === 'string' && re.test(x);
const uint = x => Number.isSafeInteger(x) && x >= 0;
const rel = x => text(x) && !x.startsWith('/') && !/[\\\u0000]/.test(x)
  && x.split('/').every(k => k !== '.' && k !== '..' && k !== '');
const stable = x => JSON.stringify(encode(x));
const eq = (a,b) => stable(a) === stable(b);
const saneList = (x,f) => Array.isArray(x) && x.every(f);
const unique = list => new Set(list).size === list.length;
const choice = (x, a) => a.includes(x);
export const caseKey = row => JSON.stringify([row.path,row.ancestorTitles,row.title,row.occurrence]);
const caseStem = row => JSON.stringify([row.path,row.ancestorTitles,row.title]);
const flatStem = row => JSON.stringify([row.path,row.fullName]);
const comparableFail = f => record(f) && text(f.kind) && text(f.matcher) && text(f.template) && like(HH,f.messageSha256);

function validCase(row) {
  if (!record(row) || !rel(row.path) || !saneList(row.ancestorTitles, x => typeof x === 'string')
      || !text(row.title) || typeof row.fullName !== 'string' || !Number.isSafeInteger(row.occurrence) || row.occurrence < 1
      || !STATUS.has(row.status) || !uint(row.passingAsserts) || !uint(row.attemptedAsserts) || row.passingAsserts > row.attemptedAsserts
      || !CASE_MODES.has(row.selection) || !saneList(row.throws, x => record(x) && text(x.matcher) && text(x.outcome))
      || !saneList(row.snapshots, x => record(x) && text(x.key) && text(x.status) && (x.sha256 === null || like(HH,x.sha256)))
      || !(row.sourceLine === null || (uint(row.sourceLine) && row.sourceLine > 0))
      || (row.status === 'failed' ? !comparableFail(row.fault) : row.fault !== null)) return false;
  if (row.selection === 'run') return row.status === 'passed' || row.status === 'failed';
  if (row.attemptedAsserts !== 0 || row.passingAsserts !== 0 || row.throws.length !== 0 || row.snapshots.length !== 0) return false;
  return row.selection === 'todo' ? row.status === 'todo' : ['pending','skipped','disabled'].includes(row.status);
}

function blobTape(t, where = 'record') {
  if (!Array.isArray(t) || !text(t[0])) throw new TypeError(where + ': not a tagged tape');
  const exact = n => { if (t.length !== n) throw new TypeError(where + ': wrong tape shape'); };
  const failed = () => { throw new TypeError(where + ': malformed tape'); };
  const kids = (rows, holes = false) => {
    if (!Array.isArray(rows)) failed();
    for (const r of rows) {
      if (Array.isArray(r) && r[0] === 'hole') {
        if (!holes || r.length !== 1) failed();
      } else blobTape(r, where);
    }
  };
  switch (t[0]) {
    case 'null': case 'undefined': exact(1); break;
    case 'number':
      exact(2);
      if (t[1] !== 'NaN' && (!like(NUM,t[1]) || (/^[7f]ff/.test(t[1]) && /[1-9a-f]/.test(t[1].slice(3))))) failed();
      break;
    case 'bigint': exact(2); if (!like(INT,t[1]) || t[1] === '-0') failed(); break;
    case 'string': exact(2); if (typeof t[1] !== 'string') failed(); break;
    case 'boolean': exact(2); if (typeof t[1] !== 'boolean') failed(); break;
    case 'buffer': exact(2); base64Bytes(t[1]); break;
    case 'view': exact(4); if (t[1] !== 'DataView' || !uint(t[2])) failed(); base64Bytes(t[3]); break;
    case 'typed': {
      exact(5);
      const match = /^(?:Int|Uint|Float|BigInt|BigUint)(8|16|32|64)(?:Clamped)?Array$/.exec(t[1]);
      const unit = t[1] === 'Buffer' ? 1 : match ? Number(match[1]) / 8 : null;
      if (unit === null || !uint(t[2])) failed();
      kids(t[4]);
      if (base64Bytes(t[3]).length !== unit * t[4].length) failed();
      break;
    }
    case 'array': exact(2); kids(t[1], true); break;
    case 'object': case 'null-object': {
      exact(2);
      if (!Array.isArray(t[1])) failed();
      let prev; let first = true;
      for (const pair of t[1]) {
        if (!Array.isArray(pair) || pair.length !== 3 || typeof pair[0] !== 'string' || typeof pair[1] !== 'boolean'
            || (!first && !(prev < pair[0]))) failed();
        blobTape(pair[2], where); prev = pair[0]; first = false;
      }
      break;
    }
    default: failed();
  }
}
const valuesFor = (xs, key, label, issue) => {
  const map = new Map();
  if (!Array.isArray(xs)) { issue(label, 'missing list'); return map; }
  for (const x of xs) {
    let k;
    try { k = key(x); } catch { issue(label, 'invalid entry'); continue; }
    if (map.has(k)) issue(label, 'duplicate: ' + k);
    else map.set(k, x);
  }
  return map;
};
const keyDiff = (a,b,code,issue) => {
  for (const k of a.keys()) if (!b.has(k)) issue(code, 'missing: ' + k);
  for (const k of b.keys()) if (!a.has(k)) issue(code, 'extra: ' + k);
};
const notApp = x => record(x) && x.applicability === 'not-applicable' && text(x.reason);
const observed = x => record(x) && x.applicability === 'observed';
function witnessShape(w, want) {
  if (!record(w) || w.schema !== 'moves-q-witness/1' || w.id !== want.id || w.family !== want.family) throw new Error('witness identity');
  blobTape(w.rawNumeric, w.id);
  blobTape(w.readerInput, w.id+'/reader-input');
  if (w.readerInput[0]!=='array') throw new Error('reader input must be an argument tuple');
  for (const k of DW) {
    const v = w.dimensions?.[k];
    if (observed(v)) blobTape(v.encoded, w.id + '/' + k);
    else if (!notApp(v) || want.requiredDimensions.includes(k)) throw new Error('missing dimension ' + k);
  }
  for (const k of STREAMS) {
    const v = w.streams?.[k];
    if (observed(v)) verifyStream(v);
    else if (!notApp(v) || want.requiredStreams.includes(k)) throw new Error('missing stream ' + k);
  }
}
export const witnessTapeSha256 = w => sha256(Buffer.from(stable(w.readerInput)));

function compareReaders(matrix, spec, receipts, witnessByArm, issue) {
  if (!record(matrix) || matrix.schema !== 'moves-q-readers/1' || !like(HH,matrix.observerSha256)
      || matrix.observerSha256 !== spec.readerObserverSha256 || matrix.jobId !== receipts.S.jobId || matrix.runId !== receipts.S.runId
      || matrix.runnerInstance !== receipts.S.runnerInstance) {
    issue('reader-observer', 'missing independent same-job observer evidence');
    return;
  }
  const planned = valuesFor(spec.readers, r => r.id, 'reader-plan', issue);
  const actual = valuesFor(matrix.invocations, r => r.id, 'reader-invocation', issue);
  keyDiff(planned, actual, 'reader-invocation', issue);
  const processes = new Set(), outcomes = new Map();
  for (const [id,want] of planned) {
    const r = actual.get(id);
    if (!r) continue;
    if (r.family !== want.family || r.producerArm !== want.producerArm || r.readerArm !== want.readerArm || r.witnessId !== want.witnessId
        || r.readerBlob !== want.readerBlob || r.readerTree !== want.readerTree || r.sourceModule !== want.sourceModule
        || r.resolvedReaderFileSha256 !== want.readerFileSha256 || r.loadedModuleFingerprint !== want.loadedModuleFingerprint
        || r.envSha256 !== want.envSha256 || r.sourceTreeMatched !== true
        || r.readerTree !== receipts[r.readerArm]?.tree || !text(r.freshProcessToken) || processes.has(r.freshProcessToken)
        || Object.values(receipts).some(x => x.solverProcessToken === r.freshProcessToken)
        || !Array.isArray(r.events) || r.events.join('|') !== 'process-start|module-load|reader-enter|reader-exit|process-end'
        || !like(HH,r.observerLogSha256) || !uint(r.exitCode) || r.exitCode !== 0) {
      issue('reader-invocation', id + ': missing, reused, wrong blob or bypassed checker invocation');
      continue;
    }
    processes.add(r.freshProcessToken);
    const w = witnessByArm.get(r.producerArm)?.get(r.witnessId);
    if (!w || r.originalWitnessTapeSha256 !== witnessTapeSha256(w)) {
      issue('reader-input', id + ': producer trace not bound to checker input'); continue;
    }
    if (want.mutation === null) {
      if (r.inputTapeSha256 !== r.originalWitnessTapeSha256 || r.mutation !== null) {
        issue('reader-input', id + ': supposedly unmodified evidence changed'); continue;
      }
    } else {
      const m = r.mutation;
      if (!record(m) || m.kind !== want.mutation || !like(HH,r.inputTapeSha256) || r.inputTapeSha256 === r.originalWitnessTapeSha256
          || !like(HH,m.mutatorSha256) || m.mutatorSha256 !== spec.mutatorSha256) {
        issue('reader-mutation', id + ': mutated evidence unchanged or not independently derived'); continue;
      }
      if (want.reseal === true) {
        try {
          const beforeInput = verifyStream(w.streams.inputDigest), beforeAnswer = verifyStream(w.streams.answerDigest);
          const afterInput = verifyStream(m.inputDigest), afterAnswer = verifyStream(m.answerDigest);
          if (m.digest !== 'sha256:' + sha256(afterAnswer) || m.inputsDigest !== 'sha256:' + sha256(afterInput)
              || beforeAnswer.equals(afterAnswer) || (want.sameDeclaredInputs && !beforeInput.equals(afterInput))) throw new Error('reseal bytes/digests do not describe intended mutation');
          const body = JSON.parse(afterAnswer.toString('utf8'));
          if (body.inputsDigest !== m.inputsDigest || own(body,'digest')) throw new Error('bad witness digest body');
        } catch (e) { issue('reader-reseal', id + ': ' + e.message); continue; }
      }
    }
    try { blobTape(r.output, id); } catch (e) { issue('reader-output', e.message); continue; }
    if (!choice(r.disposition,['accept', 'stock-stop', 'reject']) || (r.disposition === 'reject' ? !text(r.fault) : r.fault !== null)) {
      issue('reader-output', id + ': unknown disposition/fault'); continue;
    }
    outcomes.set(id, r);
    if (want.expected === 'reject' && (r.disposition !== 'reject' || !want.faults.includes(r.fault)
        || (want.reseal && ['digest','inputs-digest','schema'].includes(r.fault)))) {
      issue('reader-mutation', id + ': wrong refusal / did not reach the mathematical check');
    } else if (want.expected === 'accept' && r.disposition !== 'accept') {
      issue('reader-output', id + ': expected a full acceptance');
    }
  }
  for (const [id,want] of planned) {
    if (want.basis === null) continue;
    const actual0 = outcomes.get(want.basis), r = outcomes.get(id);
    if (!r || !actual0 || !eq([r.disposition,r.fault,r.output],[actual0.disposition,actual0.fault,actual0.output])) {
      issue('reader-output', id + ': result differs from untouched reader/stock evidence ' + want.basis);
    }
  }
}

function compareHistory(fresh, past, wantedPaths, match, issue, notes) {
  const current = [...fresh.values()].filter(r=>match!=='selected' || r.selection==='run');
  const actualKeys = new Set(current.map(flatStem));
  const source = past.filter(r=>wantedPaths.includes(r.path) && (match!=='selected' || actualKeys.has(flatStem(r))));
  const by = new Map();
  // The old CSV lacked ancestorTitles, title and stack. This is a separate projection only.
  for (const item of source) by.set(flatStem(item), item);
  const now = valuesFor(current, flatStem, 'historical-collision', issue);
  keyDiff(by, now, 'historical-selection', issue);
  for (const [key,old] of by) {
    const item = now.get(key);
    if (!item) continue;
    if (item.sourceLine !== old.sourceLine) notes.push({ code:'historical-line-move', key, from:old.sourceLine, to:item.sourceLine });
    if (item.selection !== 'run' || item.status !== old.status || item.passingAsserts !== old.passingAsserts)
      issue('historical-drift', key + ': fresh stock differs from historical count/status; investigate, never waive silently');
  }
}

/**
 * Authoritative equality on already captured receipts, not an authenticator.
 * The hosted runner owner checks artifact bytes and matches the evidence to
 * GitHub job completion; the metadata below is insufficient without that.
 */
export function compare({ spec, stock, candidate, matrix, historical = [] }, { syntheticQualification = false } = {}) {
  const issues = [], notes = [], holds = [];
  const issue = (code, detail) => issues.push({ code, detail });
  try {
    const scope = spec?.scope, challenger = spec?.challenger;
    if (!record(spec) || spec.schema !== 'moves-q-plan/1' || !ARM.has(challenger) || challenger === 'S'
        || !text(scope) || !like(HH,spec.harnessSha256) || !like(HH,spec.contractSha256) || !like(HH,spec.envSha256)
        || !like(HH,spec.readerObserverSha256) || !like(HH,spec.mutatorSha256) || !eq(spec.pin,PIN)
        || !choice(spec.stage,['H0','H1','H2','H3','H4']) || !uint(spec.expectedCaseCount) || spec.expectedCaseCount === 0
        || !saneList(spec.paths,rel) || spec.paths.length === 0 || !unique(spec.paths)
        || !Array.isArray(spec.coverageObligations) || spec.coverageObligations.length === 0
        || !Array.isArray(spec.witnesses) || spec.witnesses.length === 0
        || !Array.isArray(spec.readers) || spec.readers.length === 0
        || (scope === 'full-file' && spec.expectedCaseCount < spec.paths.length)
        || (spec.compareHistorical === true && !choice(spec.historicalMatch,['full-files','selected']))
        || (spec.historicalMatch === 'selected' && !Array.isArray(spec.expectedCaseKeys))) throw new Error('invalid parity plan');
    for (const [arm, run] of [['S',stock],[challenger,candidate]]) {
      if (!record(run) || run.schema !== 'moves-q-run/1' || run.arm !== arm || run.synthetic !== syntheticQualification
          || !eq(run.pin,PIN) || run.stage !== spec.stage || run.host !== 'github-hosted-ubuntu-standard'
          || typeof run.runId !== 'string' || !run.runId || typeof run.jobId !== 'string' || !run.jobId
          || !text(run.runnerInstance) || !text(run.attemptId) || run.harnessSha256 !== spec.harnessSha256
          || run.contractSha256 !== spec.contractSha256 || run.tree !== spec.trees?.[arm] || !like(GIT,run.tree)
          || (arm === 'S' && run.tree !== PIN.tree) || (arm !== 'S' && run.patchSha256 !== spec.patchSha256?.[arm])
          || (arm === 'S' ? run.patchSha256 !== null : !like(HH,run.patchSha256))
          || run.lockBlob !== PIN.lock || run.sourceProvenanceMatched !== true || run.armSentinelMatched !== true
          || run.envSha256 !== spec.envSha256 || !record(run.environment) || ENV.some(k => !own(run.environment,k) || run.environment[k] === null || run.environment[k] === undefined)
          || !saneList(run.paths,rel) || !unique(run.paths) || !eq([...run.paths].sort(), [...spec.paths].sort())) issue('provenance', arm + ': source, arm, environment, paths or capture missing or wrong');
      if (!record(run?.terminal) || run.terminal.status !== 'complete' || run.terminal.wasInterrupted !== false
          || run.terminal.canceled !== false || run.terminal.timedOut !== false || run.terminal.rawResultSeen !== true
          || run.terminal.publishedAllArtifacts !== true || !choice(run.terminal.exitCode,[0,1])) issue('terminal', arm + ': incomplete, censored, timeout or missing authoritative output');
      if (!record(run?.artifacts) || HASH_STREAMS.some(k => !like(HH,run.artifacts[k]))) issue('artifacts', arm + ': missing artifact commitment');
    }
    if (stock.runId !== candidate.runId || stock.jobId !== candidate.jobId || stock.runnerInstance !== candidate.runnerInstance
        || stock.attemptId === candidate.attemptId || !eq(stock.environment,candidate.environment)
        || stock.solverProcessToken === candidate.solverProcessToken || !text(stock.solverProcessToken) || !text(candidate.solverProcessToken))
      issue('pair', 'fresh complete jobs must be distinct attempts and processes in the same hosted run, job and runner with matching protocol');
    const maps = [];
    for (const run of [stock,candidate]) {
      const map = valuesFor(run.cases, r => {
        if (!validCase(r) || !spec.paths.includes(r.path)) throw new Error('invalid case');
        return caseKey(r);
      }, 'case-shape', issue);
      maps.push(map);
      if (map.size !== spec.expectedCaseCount) issue('case-count', run.arm + ': case count differs from frozen selection');
      const rawOrder = new Map();
      for (const r of map.values()) {
        const k = caseStem(r), n = (rawOrder.get(k) ?? 0) + 1; rawOrder.set(k,n);
        if (r.occurrence !== n) issue('case-occurrence', run.arm + ': occurrence disagrees with discovery order: ' + k);
      }
      if (Array.isArray(spec.expectedCaseKeys) && !eq([...map.keys()].sort(), [...spec.expectedCaseKeys].sort()))
        issue('case-identity', run.arm + ': raw discovery differs from frozen identities');
      if ([...map.values()].some(r=>r.status==='failed') !== (run.terminal?.exitCode === 1)) issue('terminal', run.arm + ': process exit disagrees with assertion result');
      if (!record(run.snapshotSummary) || ['failed','added','updated','matched','unmatched','unchecked','total'].some(k => !uint(run.snapshotSummary[k])))
        issue('snapshot', run.arm + ': snapshot summary not observed');
      if (!record(run.coverage)) issue('coverage', run.arm + ': missing independently collected source coverage');
      for (const obligation of spec.coverageObligations) {
        if (!record(obligation) || !text(obligation.id) || !choice(obligation.mode,['same-count','both-hit'])
            || !uint(run.coverage?.[obligation.id])) issue('coverage', run.arm + ': missing obligation ' + obligation?.id);
      }
    }
    keyDiff(maps[0],maps[1],'case-identity',issue);
    if (spec.compareHistorical === true) compareHistory(maps[0],historical,spec.paths,spec.historicalMatch,issue,notes);
    for (const [k,s] of maps[0]) {
      const c = maps[1].get(k);
      if (!c) continue;
      if (s.sourceLine !== c.sourceLine) notes.push({ code:'case-line-move', key:k, stock:s.sourceLine, candidate:c.sourceLine });
      if (s.passingAsserts !== c.passingAsserts || s.attemptedAsserts !== c.attemptedAsserts) issue('assertions', k + ': attempted/passing counts changed');
      if (s.selection !== c.selection || s.status !== c.status) issue('case-status', k + ': outcome or selection changed');
      if (!eq(s.throws,c.throws)) issue('throws', k + ': throw traces changed');
      if (!eq(s.snapshots,c.snapshots)) issue('snapshot', k + ': case snapshot traces changed');
      if (c.status === 'failed' && s.status !== 'failed') issue('candidate-failure', k);
      if (s.status === 'failed' && c.status === 'failed') {
        if (!eq(s.fault,c.fault)) issue('failure-class', k + ': failure matcher, normalized message or class changed');
        else holds.push({ code:'open-stock-failure', case:k, fault:s.fault.kind });
      } else if (s.status === 'failed') issue('disappearing-stock-failure', k + ': hold for attribution');
      if (s.status === 'failed' || c.status === 'failed') {
        if (spec.targetPaths?.includes(s.path) || (!syntheticQualification && TARGETS.has(s.path))) issue('target-failure', k);
      }
    }
    if (!eq(stock.snapshotSummary,candidate.snapshotSummary)) issue('snapshot', 'snapshot summary changed');
    for (const {id,mode} of spec.coverageObligations) {
      const s = stock.coverage?.[id], c = candidate.coverage?.[id];
      if (!uint(s) || !uint(c) || s < 1 || c < 1 || (mode === 'same-count' && s !== c)) issue('coverage', id + ': missing hit or count mismatch');
    }
    const bios = valuesFor(spec.witnesses, r=>r.id, 'witness-plan', issue);
    const byArm = new Map();
    for (const run of [stock,candidate]) {
      const v = valuesFor(run.witnesses, r => {
        if (!record(r) || !bios.has(r.id)) throw new Error('unexpected witness');
        return r.id;
      }, 'witness-multiset', issue);
      keyDiff(bios,v,'witness-multiset',issue);
      byArm.set(run.arm,v);
      for (const [id,w] of v) {
        try { witnessShape(w,bios.get(id)); }
        catch (e) { issue('witness-shape', run.arm + '/' + id + ': ' + e.message); }
      }
    }
    for (const id of bios.keys()) {
      const a = byArm.get('S').get(id), b = byArm.get(challenger).get(id);
      if (!a || !b) continue;
      if (!eq(a.rawNumeric,b.rawNumeric) || !eq(a.readerInput,b.readerInput)) issue('witness-raw-numeric', id + ': raw value tape differs');
      for (const k of DW) if (!eq(a.dimensions?.[k],b.dimensions?.[k])) issue('witness-dimension', id + '/' + k);
      for (const k of STREAMS) {
        try {
          const s=a.streams?.[k], c=b.streams?.[k];
          if (!eq(s,c) || (observed(s) && !verifyStream(s).equals(verifyStream(c)))) issue('witness-bytes', id + '/' + k);
        } catch { issue('witness-bytes', id + '/' + k + ': invalid bytes'); }
      }
    }
    const readers = spec.readers;
    if (!readers.every(x => record(x) && text(x.id) && bios.has(x.witnessId) && x.family === bios.get(x.witnessId).family
          && [x.producerArm,x.readerArm].every(a=>choice(a,['S',challenger]))
          && like(GIT,x.readerBlob) && like(GIT,x.readerTree) && rel(x.sourceModule) && like(HH,x.readerFileSha256)
          && (syntheticQualification || own(STOCK_READERS,x.sourceModule))
          && (syntheticQualification || x.readerArm !== 'S' || (x.readerBlob === STOCK_READERS[x.sourceModule] && x.readerFileSha256 === STOCK_READER_BYTES[x.sourceModule]))
          && like(HH,x.loadedModuleFingerprint) && like(HH,x.envSha256)
          && choice(x.expected,['accept','same-stock','reject']) && (x.mutation === null || text(x.mutation))
          && (x.basis === null || (x.basis !== x.id && readers.some(y=>y.id===x.basis && y.readerArm==='S' && y.producerArm==='S')))
          && (x.expected !== 'same-stock' || x.basis !== null)
          && Array.isArray(x.faults) && (x.expected !== 'reject' || x.faults.length>0)))
      issue('reader-plan', 'malformed frozen reader plan');
    for (const id of bios.keys()) {
      const pairs = new Set(readers.filter(x=>x.witnessId===id && x.mutation===null).map(x=>x.producerArm+'>'+x.readerArm));
      for (const pairing of ['S>S',challenger+'>S','S>'+challenger,challenger+'>'+challenger]) {
        if (!pairs.has(pairing)) issue('reader-plan', id + ': missing matrix cell ' + pairing);
      }
      if (!readers.some(x=>x.witnessId===id && x.mutation!==null && x.expected==='reject' && x.readerArm==='S'))
        issue('reader-plan', id + ': missing independent stock-reader negative');
    }
    compareReaders(matrix,spec,{ S:stock, [challenger]:candidate },byArm,issue);
  } catch (e) {
    issue('receipt-shape', String(e?.message ?? e));
  }
  return { schema:'moves-q-result/1', parity:issues.length===0, clean:issues.length===0&&holds.length===0,
    issues, openStockFailures:holds, diagnostics:notes, scope:spec?.scope ?? null,
    eligibleForSpeedScoring:false,
    scoringNote:'Never score from Q parity alone. Requires covered qualification, independently verified job/artifacts, fresh matched stocks for the exact scope, all Q/T/H evidence, and separately approved timing.' };
}
