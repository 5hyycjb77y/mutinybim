// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {makeReceipt,verify,presets} from '../model.mjs';
export function state({f,receipt,locks,cage,maintenance,loadOk,governorOk,top,final,bottom,up,down}){
 const geometry=verify(receipt,f)&&JSON.parse(receipt).checks[0].witness.summary.verdict==='clear';
 const enabled=geometry&&Array.isArray(locks)&&locks.length===8&&locks.every(x=>x===true)&&cage===true&&maintenance===false&&loadOk===true&&governorOk===true&&[top,final,bottom,up,down].every(x=>typeof x==='boolean')&&final===false;
 const animateUp=!!(enabled&&up&&!down&&top===false);
 const animateDown=!!(enabled&&down&&!up&&bottom===false);
 return {animateUp,animateDown,virtualBrakeHeld:!animateUp&&!animateDown};
}
const f=presets.clear, receipt=makeReceipt(f).raw;
const input={f,receipt,locks:Array(8).fill(true),cage:true,maintenance:false,loadOk:true,governorOk:true,top:false,final:false,bottom:false,up:true,down:false};
const controls=[
 ['one upward command',{},true,false],['one downward command',{up:false,down:true},false,true],
 ['top contact',{top:true}],['top still permits down illustration',{up:false,down:true,top:true},false,true],
 ['bottom contact',{up:false,down:true,bottom:true}],['final even on down',{up:false,down:true,final:true}],
 ['opposed demands',{down:true}],['no demand',{up:false}],['unverified bottom',{bottom:null}],['missing top',{top:undefined}],
 ['cage gate',{cage:false}],['missing cage gate',{cage:null}],['maintenance',{maintenance:true}],
 ['load state',{loadOk:false}],['governor state',{governorOk:false}],['stale receipt',{f:presets.unknown}],
 ['blocked geometry',{f:presets.catch,receipt:makeReceipt(presets.catch).raw}],['bogus receipt',{receipt:'{}'}],
 ['partial lock inventory',{locks:Array(7).fill(true)}],
 ...input.locks.map((_,i)=>['landing '+(i+1),{locks:input.locks.map((_,j)=>i!==j)}])
];
for(const [name,override,u=false,d=false] of controls){
 assert.deepEqual(state({...input,...override}),{animateUp:u,animateDown:d,virtualBrakeHeld:!u&&!d},name);
}
console.log(JSON.stringify({scope:'software-only, no physical controls validation',passing:controls.map(x=>x[0])},null,2));
