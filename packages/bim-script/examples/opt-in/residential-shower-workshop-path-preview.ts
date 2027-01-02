// SPDX-License-Identifier: Apache-2.0
/** An opt-in synthetic model creates native rigid bodies and named sample connectors,
 * then changes one actual door pose. The native read owns all geometry and coverage. */
import { building, defineScript, equipment, parts, units } from "@permitzip/bim-script";
const {mm}=units;
const at=(x:number,y:number)=>({x:mm(x),y:mm(y)});
const doc={kind:"manufacturer_document",reference:"Invented sample cut; declared only"};
const product=(id:string,kind:string)=>({id,kind,label:"Synthetic "+id,source:doc});
const READ="residential.shower_workshop_path_preview";
type Result={
  status:string; reason:string|null; geometryComplete:boolean;
  preview:{revisionId:string;configurationId:string;revisionBasis:string;savedRevisionEvidence:boolean;effective:{mode:{id:string;outletIds:readonly string[]}}}|null;
  nativeBlockers:readonly {nativeId:string;blockerIds:readonly string[]}[];
  nativeOutlets:readonly {outletId:string;nativeId:string}[];
  trace:{status:string;counts?:{samples:number;hits:number;noHit:number;exteriorBeforeHit:number;exteriorUnresolved:number}}|null;
};
export default defineScript({
  kind:"layout",reads:{all:true},parameters:{},
  run(ctx){
    ctx.note({publicNote:"Synthetic shower path specimen: compare two actual parked door poses, no liquid or waterproofing claim."});
    const level=building.level(ctx,{name:"Workshop specimen",elevation:mm(0)});
    const floor=building.floor(ctx,{id:"workshop-floor",level,points:[at(0,-2000),at(1500,-2000),at(1500,900),at(0,900)],thickness:mm(100)});
    const door=parts.part("Rigid screen leaf",{type:"Synthetic",category:"generic"});
    door.box({length:mm(1500),width:mm(10),height:mm(2000)},{x:mm(750)});
    const curb=parts.part("Threshold",{type:"Synthetic",category:"generic"});
    curb.box({length:mm(1500),width:mm(20),height:mm(50)},{x:mm(750)});
    curb.connectorAt({id:"shower-boundary",label:"Declared sample boundary",domain:"pipe",systemKind:"other",shape:"round",diameter:mm(1),at:[mm(750),mm(-10),mm(25)],facing:[0,-1,0]});
    const nozzle=parts.part("Outlet housing",{type:"Synthetic",category:"generic"});
    nozzle.box({length:mm(20),width:mm(20),height:mm(20)});
    nozzle.connectorAt({id:"shower-sample-origin",label:"Declared sample origin",domain:"pipe",systemKind:"other",shape:"round",diameter:mm(1),at:[mm(0),mm(-15),mm(10)],facing:[0,-1,-0.8]});
    ctx.edit({type:"save_part_types",types:[{typeId:"example.workshop-door",definition:door.build()},{typeId:"example.workshop-curb",definition:curb.build()},{typeId:"example.workshop-nozzle",definition:nozzle.build()}]});
    const leaf=equipment.place(ctx,{id:"workshop-door",level,type:"example.workshop-door",at:at(0,0),mark:"DOOR"}).id;
    const threshold=equipment.place(ctx,{id:"workshop-curb",level,type:"example.workshop-curb",at:at(0,0),mark:"THRESHOLD"}).id;
    const rain=equipment.place(ctx,{id:"workshop-rain",level,type:"example.workshop-nozzle",at:at(750,600),height:mm(1500),mark:"OUTLET"}).id;
    const other=equipment.place(ctx,{id:"workshop-other",level,type:"example.workshop-nozzle",at:at(1100,600),height:mm(1300),mark:"OUTLET"}).id;
    const config={
      requestedModeId:"rain-only",sourceCoverage:"complete",
      base:{kind:"tiled",lengthMm:1500,widthMm:900,wetAssembly:true,productId:"base",nativePartId:floor},
      drain:{id:"drain",kind:"point",point:{xMm:750,yMm:450},productId:"drain"},
      valve:{id:"selector",productId:"valve",routing:{source:doc,allowedGroupSets:[["rain"],["rain","other"]]}},
      groups:[{id:"rain",outletIds:["rain"]},{id:"other",outletIds:["other"]}],
      outlets:[{id:"rain",groupId:"rain",productId:"outlet",nativePartId:rain},{id:"other",groupId:"other",productId:"outlet",nativePartId:other}],
      modes:[{id:"rain-only",groupIds:["rain"]},{id:"combined",groupIds:["rain","other"]}],finishes:[],
      products:[
        {...product("base","base"),dimensionsMm:{length:1500,width:900},compatibility:{baseKinds:["tiled"],drainKinds:["point"],wetArea:true}},
        {...product("drain","drain"),dimensionsMm:{diameter:50},compatibility:{drainKinds:["point"],wetArea:true}},
        {...product("valve","valve"),dimensionsMm:{width:100,height:100},compatibility:{valvePorts:2,simultaneousGroups:2}},
        {...product("outlet","outlet"),dimensionsMm:{width:20,height:20}},
      ],
    };
    const read=(c:unknown)=>ctx.read<Result>(READ,{configuration:c,boundaryPartId:threshold});
    const summary=(r:Result)=>({status:r.status,reason:r.reason,geometryComplete:r.geometryComplete,revisionBasis:r.preview?.revisionBasis??null,savedRevisionEvidence:r.preview?.savedRevisionEvidence??false,mode:r.preview?.effective?.mode??null,counts:r.trace?.counts??null,nativeBlockers:r.nativeBlockers,nativeOutlets:r.nativeOutlets});
    const closed=read(config);
    if(!closed.geometryComplete||!closed.trace?.counts||closed.trace.counts.exteriorBeforeHit!==0) throw Error("Closed fixture did not produce exact scoped first-hit: "+JSON.stringify(summary(closed)));
    ctx.report("Closed authored pose",summary(closed));
    const firstPin=closed.preview;
    if(!firstPin) throw Error("Missing preview");
    ctx.edit({type:"rotate_elements",ids:[leaf],angleDeg:-90});
    const stale=read({...config,expectedRevisionId:firstPin.revisionId});
    if(stale.status!=="refused") throw Error("Stale pose accepted");
    ctx.report("Stale pose rejected",summary(stale));
    const open=read(config);
    if(!open.geometryComplete||!open.trace?.counts||open.trace.counts.exteriorBeforeHit<=0) throw Error("Open fixture did not cross: "+JSON.stringify(summary(open)));
    ctx.report("Open authored pose",summary(open));
    const combined=read({...config,requestedModeId:"combined"});
    if(!combined.geometryComplete||combined.trace?.counts?.samples!==98) throw Error("Wrong combined mode");
    ctx.report("Combined authored mode",summary(combined));
    const swapped=read({...config,expectedConfigurationId:open.preview?.configurationId,outlets:[{...config.outlets[0],nativePartId:other},{...config.outlets[1],nativePartId:rain}]});
    if(swapped.status!=="refused") throw Error("Stale same-label native selection accepted");
    ctx.report("Same-label stale source rejected",summary(swapped));
    const missing=read({...config,outlets:[{...config.outlets[0],nativePartId:undefined},config.outlets[1]]});
    if(missing.status!=="incomplete"||missing.geometryComplete||missing.trace!==null) throw Error("Missing outlet became a path");
    ctx.report("Missing authored source",summary(missing));
    const obstruction=building.column(ctx,{level,at:at(500,500),width:mm(100),depth:mm(100),height:mm(1900)});
    const unread=read(config);
    if(unread.geometryComplete||unread.status!=="incomplete") throw Error("Unsupported native body became complete");
    ctx.report("Unsupported body withheld",summary(unread));
    ctx.edit({type:"delete_elements",ids:[obstruction],policy:"cascade"});
    ctx.report("Synthetic replay inputs",{configuration:config,boundaryPartId:threshold});
  }
});
