/**
 * Public, synthetic, deliberately unscored controls. This has no application
 * or Jest imports. Proposed use only inside a separately approved H0.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { compare, caseKey, PIN, witnessTapeSha256 } from './oracle.mjs';
import { captureWitness, decode, encode, finiteCanonical, fromBits, independentResealPaving, numberBits, rawStream, sha256 } from './wire.mjs';
const H = 'a'.repeat(64), T = 'b'.repeat(40), MB = 'c'.repeat(40);
const candidateArm='N', family='synthetic', id='hand-proof';
const modulePath='synthetic/qualification-reader.mjs';
const rawDomain={ range:[0,2], gapStartsAt:3 };
const native=[{lo:0,hi:1},{lo:1,hi:2}];
const good=independentResealPaving({inputs:rawDomain,digest:'placeholder',inputsDigest:'placeholder',cells:native,lower:1});

function toyReader(w) {
  // Separate formula, not a comparison of this result to itself.
  const {digest,...body}=w;
  if (digest !== 'sha256:' + sha256(Buffer.from(finiteCanonical(body))) ||
      w.inputsDigest !== 'sha256:' + sha256(Buffer.from(finiteCanonical(w.inputs)))) return { disposition:'reject', fault:'digest' };
  if (!Array.isArray(w.cells) || w.cells.length !== 2 || w.cells[0].lo !== w.inputs.range[0] ||
      w.cells[1].lo !== w.cells[0].hi || w.cells[1].hi !== w.inputs.range[1]) return { disposition:'reject', fault:'coverage' };
  if (w.lower !== w.inputs.gapStartsAt - w.inputs.range[1]) return { disposition:'reject', fault:'lower' };
  return {disposition:'accept',fault:null,verified:w.inputs.range};
}
function runChild() {
  const args=decode(JSON.parse(readFileSync(0,'utf8')));
  const hash=witnessTapeSha256({readerInput:encode(args)});
  const events=['process-start','module-load','reader-enter'];
  const result=toyReader(...args);
  events.push('reader-exit','process-end');
  process.stdout.write(JSON.stringify({events,result,inputTapeSha256:hash,pid:process.pid}));
}

const obs = value => ({applicability:'observed',value});
const bytes = (stage,raw) => ({applicability:'observed',stage,raw});
const tapeProbe = n => ({
  signedZero:n, none:undefined, missingFromArray:[,undefined,null],
  infinity:Infinity, minusInfinity:-Infinity, notANumber:NaN,
  typed:Float64Array.from([-0,fromBits('0000000000000001')]),
});
function trace(receipt,n=-0) {
  return captureWitness({
    id,family,rawValue:{witness:receipt.witness,...tapeProbe(n)},readerInput:[receipt.witness],
    dimensions:{
      cellsAndOrder:obs(receipt.witness.cells),coverage:obs([0,2]),uncertainty:obs(null),verdict:obs('clear'),
      reason:obs(undefined),requested:obs([0,2]),verified:obs([0,2]),endpoints:obs({lowerClosed:true,upperClosed:true}),
    },
    streams:{witness:bytes('native-serialization',finiteCanonical(receipt.witness)),
      inputDigest:bytes('native-input-hash',receipt.inputBytes),answerDigest:bytes('native-answer-hash',receipt.answerBytes)},
  });
}
const path='packages/bim-moves/__tests__/synthetic.test.ts';
const originalCase=(title,line)=>({path,ancestorTitles:['q control'],title,fullName:'q control '+title,occurrence:1,
  sourceLine:line,status:'passed',passingAsserts:2,attemptedAsserts:2,selection:'run',throws:[],snapshots:[],fault:null});
const cases=[originalCase('alpha',11),originalCase('beta',19)];
const tree={S:PIN.tree,N:T};
const build=(arm,b)=>({
  schema:'moves-q-run/1',synthetic:true,arm,stage:'H0',pin:PIN,host:'github-hosted-ubuntu-standard',
  runId:'q-synthetic-run',jobId:'q-synthetic-job',runnerInstance:'q-synthetic-host',attemptId:'q-'+arm,solverProcessToken:'solver-'+arm,
  harnessSha256:H,contractSha256:H,tree:tree[arm],lockBlob:PIN.lock,patchSha256:arm==='S'?null:H,sourceProvenanceMatched:true,armSentinelMatched:true,
  envSha256:H,environment:{node:'synthetic',jest:'synthetic',transform:'synthetic',image:'synthetic',cpu:1,memory:1,workerCount:1,
    threadEnv:{},budget:'relative',warmup:'synthetic',cacheProtocol:'synthetic',argv:['synthetic']},paths:[path],
  terminal:{status:'complete',wasInterrupted:false,canceled:false,timedOut:false,rawResultSeen:true,publishedAllArtifacts:true,exitCode:0},
  artifacts:Object.fromEntries(['jest','terminal','assertions','snapshots','coverage','witness','reader'].map(k=>[k,H])),
  cases:structuredClone(cases),snapshotSummary:{failed:0,added:0,updated:0,matched:0,unmatched:0,unchecked:0,total:0},coverage:{'synthetic-gap':1},witnesses:[b],
});
function controlReader(producerArm,readerArm,suffix='',mutation=null) {
  return {id:producerArm+'/'+readerArm+suffix,producerArm,readerArm,sourceModule:modulePath,family,witnessId:id,
    readerBlob:MB,readerTree:tree[readerArm],readerFileSha256:H,loadedModuleFingerprint:H,envSha256:H,
    expected:mutation?'reject':producerArm==='S'&&readerArm==='S'?'accept':'same-stock',faults:mutation?['lower']:[],
    basis:!mutation&&(producerArm!=='S'||readerArm!=='S')?'S/S':null,mutation,reseal:!!mutation,sameDeclaredInputs:!!mutation};
}
function recordInvocation(spec, byArm) {
  const bad = spec.mutation ? independentResealPaving({...good.witness,lower:2}) : good;
  const original = byArm[spec.producerArm];
  const used = trace(bad);
  const child = spawnSync(process.execPath,[fileURLToPath(import.meta.url),'--toy-reader'],{
    input:JSON.stringify(used.readerInput),encoding:'utf8',timeout:10000,
  });
  assert.equal(child.status,0,child.stderr||child.error?.message);
  const {events,result,pid,inputTapeSha256}=JSON.parse(child.stdout);
  assert.equal(inputTapeSha256,witnessTapeSha256(used),'observer must see the actual argument tuple');
  assert.equal(result.disposition,spec.mutation?'reject':'accept');
  if (spec.mutation) assert.equal(result.fault,'lower','re-sealed mutant must get past the digest check');
  return {
    id:spec.id,producerArm:spec.producerArm,readerArm:spec.readerArm,sourceModule:spec.sourceModule,family:spec.family,witnessId:spec.witnessId,
    readerBlob:spec.readerBlob,readerTree:spec.readerTree,resolvedReaderFileSha256:spec.readerFileSha256,loadedModuleFingerprint:spec.loadedModuleFingerprint,
    envSha256:spec.envSha256,sourceTreeMatched:true,freshProcessToken:'reader-'+spec.id+'-'+pid,events,
    observerLogSha256:sha256(Buffer.from(child.stdout)),exitCode:child.status,
    originalWitnessTapeSha256:witnessTapeSha256(original),inputTapeSha256,
    output:encode(result),disposition:result.disposition,fault:result.fault,
    mutation:spec.mutation?{kind:spec.mutation,mutatorSha256:H,digest:bad.witness.digest,inputsDigest:bad.witness.inputsDigest,
      inputDigest:rawStream('independent-input-reseal',bad.inputBytes),answerDigest:rawStream('independent-answer-reseal',bad.answerBytes)}:null,
  };
}

function main() {
  assert.equal(numberBits(-0),'8000000000000000');
  assert.equal(numberBits(+0),'0000000000000000');
  assert.equal(numberBits(fromBits('0000000000000001')),'0000000000000001');
  assert.equal(numberBits(fromBits('8000000000000001')),'8000000000000001');
  assert.equal(numberBits(Number.MAX_VALUE),'7fefffffffffffff');
  assert.equal(numberBits(Infinity),'7ff0000000000000');
  assert.equal(numberBits(-Infinity),'fff0000000000000');
  assert.equal(numberBits(fromBits('7ff800000000009c')),'NaN');
  assert.notDeepEqual(encode({}),encode({q:undefined}));
  assert.notDeepEqual(encode([,]),encode([undefined]));
  assert.notDeepEqual(encode(Float64Array.from([-0])),encode(Float64Array.from([+0])));
  const backed = new ArrayBuffer(32);
  const windowed = new Float64Array(backed,8,2);
  windowed.set([-0, Number.MIN_VALUE]);
  for (const view of [windowed, new DataView(backed,8,16), Buffer.from(backed,8,16)]) {
    const tape = encode(view);
    assert.equal(tape[1], Buffer.isBuffer(view) ? 'Buffer' : view.constructor.name);
    assert.equal(tape[2], 8);
    assert.deepEqual(encode(decode(tape)), tape);
  }
  const restored = decode(encode(windowed));
  assert.ok(Object.is(restored[0], -0));
  assert.equal(restored[1], Number.MIN_VALUE);
  assert.deepEqual(encode(decode(encode(tapeProbe(-0)))),encode(tapeProbe(-0)));
  const s=trace(good),n=trace(good);
  const readers=[controlReader('S','S'),controlReader('N','S'),controlReader('S','N'),controlReader('N','N'),
    controlReader('N','S','/forged-lower','forged-lower')];
  const spec={schema:'moves-q-plan/1',stage:'H0',pin:PIN,scope:'reduced-synthetic-qualified-implementation',
    challenger:candidateArm,harnessSha256:H,contractSha256:H,envSha256:H,readerObserverSha256:H,mutatorSha256:H,
    expectedCaseCount:2,expectedCaseKeys:cases.map(caseKey),paths:[path],targetPaths:[path],compareHistorical:false,
    trees:tree,patchSha256:{N:H},coverageObligations:[{id:'synthetic-gap',mode:'same-count'}],
    witnesses:[{id,family,requiredDimensions:['verdict','verified','endpoints'],requiredStreams:['witness','inputDigest','answerDigest']}],readers};
  const stock=build('S',s), candidate=build('N',n);
  const matrix={schema:'moves-q-readers/1',observerSha256:H,runId:stock.runId,jobId:stock.jobId,runnerInstance:stock.runnerInstance,
    invocations:readers.map(x=>recordInvocation(x,{S:s,N:n}))};
  const pair={spec,stock,candidate,matrix};
  const evaluate=x=>compare(x,{syntheticQualification:true});
  const clean=evaluate(pair);
  assert.equal(clean.parity,true,JSON.stringify(clean.issues));
  assert.equal(clean.clean,true);
  assert.equal(clean.eligibleForSpeedScoring,false);
  assert.equal(compare(pair).parity,false,'synthetic records must not enter the real gate');
  const examples=[];
  const expectRed=(name,fn,code)=>{
    const copy=structuredClone(pair);
    fn(copy);
    const result=evaluate(copy);
    assert.equal(result.parity,false,name+' was falsely green');
    assert.ok(result.issues.some(x=>x.code===code),name+' failed for the wrong reason: '+JSON.stringify(result.issues));
    examples.push({control:name,expectedFailure:code,observed:result.issues.filter(x=>x.code===code)[0]});
  };
  expectRed('drop alpha and duplicate beta while preserving total count',x=>{
    const b=x.candidate.cases[1];
    x.candidate.cases=[b,{...b,occurrence:2}];
  },'case-identity');
  expectRed('suppress an assertion',x=>{
    x.candidate.cases[0].passingAsserts=1;x.candidate.cases[0].attemptedAsserts=1;
  },'assertions');
  expectRed('flip a closed endpoint',x=>{
    x.candidate.witnesses[0].dimensions.endpoints.encoded=encode({lowerClosed:true,upperClosed:false});
  },'witness-dimension');
  expectRed('JSON-equivalent negative to positive zero',x=>{
    assert.equal(JSON.stringify(tapeProbe(-0)),JSON.stringify(tapeProbe(+0)));
    x.candidate.witnesses[0]=trace(good,+0);
  },'witness-raw-numeric');
  expectRed('bypass checker entry while reporting success',x=>{
    x.matrix.invocations[1].events=x.matrix.invocations[1].events.filter(e=>e!=='reader-enter');
  },'reader-invocation');
  expectRed('report interrupted Jest as complete',x=>{x.candidate.terminal.wasInterrupted=true;},'terminal');
  expectRed('changed canonical bytes without changed numerical tape',x=>{
    x.candidate.witnesses[0].streams.witness={applicability:'observed',...rawStream('native-serialization',finiteCanonical(good.witness)+' ')};
  },'witness-bytes');
  expectRed('counted check reuses an actual reader process',x=>{
    x.matrix.invocations[1].freshProcessToken=x.matrix.invocations[0].freshProcessToken;
  },'reader-invocation');
  expectRed('missing independent host/attempt witness',x=>{x.candidate.runnerInstance='other';},'pair');
  expectRed('target fails newly',x=>{
    x.candidate.cases[0].status='failed'; x.candidate.terminal.exitCode=1;
    x.candidate.cases[0].fault={kind:'assertion',matcher:'toBe',template:'value',messageSha256:H};
  },'target-failure');
  expectRed('changed declaration hides execution as a skip',x=>{
    Object.assign(x.candidate.cases[0],{status:'pending',selection:'declared-skip',passingAsserts:0,attemptedAsserts:0});
  },'case-status');
  expectRed('coverage fallthrough',x=>{x.candidate.coverage['synthetic-gap']=0;},'coverage');
  expectRed('forgery rejected by digest instead of mathematical checker',x=>{
    x.matrix.invocations[4].fault='digest';
  },'reader-mutation');
  const open=structuredClone(pair), fault={kind:'assertion',matcher:'toBe',template:'value',messageSha256:H};
  open.spec.targetPaths=[];
  for (const arm of ['stock','candidate']) {
    open[arm].cases[0].status='failed'; open[arm].cases[0].fault=fault; open[arm].terminal.exitCode=1;
  }
  const stillOpen=evaluate(open);
  assert.equal(stillOpen.parity,true);
  assert.equal(stillOpen.clean,false);
  assert.equal(stillOpen.openStockFailures.length,1);
  console.log(JSON.stringify({schema:'moves-q-trip-results/1',synthetic:true,goodParity:clean.parity,goodClean:clean.clean,
    heldBackInputsUsed:false,negativeControls:examples,matchedFailureRemainsOpen:true,eligibleForSpeedScoring:false},null,2));
}

if (process.argv[2]==='--toy-reader') runChild(); else main();
