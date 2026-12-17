// SPDX-License-Identifier: Apache-2.0
// An illustrative simulator state machine, not a controller or guard design.
export const eligibility=(kind,mock)=>{
 if(kind==='C'&&(!mock.clamp||!mock.pressure))return {allowed:false,reason:'Clamp and pressure die must both be closed in the simulation'};
 if(kind==='B'&&!mock.returned)return {allowed:false,reason:'The simulated bend arm has not returned'};
 if(!['Y','B','C'].includes(kind))return {allowed:false,reason:'Unknown simulated axis'};
 return {allowed:true,reason:'Simulated preconditions met; not a machine permit'};
};
