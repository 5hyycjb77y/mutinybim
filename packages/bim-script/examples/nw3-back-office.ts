import { building, checks, defineScript, parts, units } from "@permitzip/bim-script";

export default defineScript({
  kind:"layout", reads:{all:true}, parameters:{},
  notes:{publicNote:"Check a flip-top table throughout its hinge travel against a fixed shelf."},
  run(ctx) {
    const mm=units.mm, l=building.level(ctx,{name:"NW3 Back Office datum",elevation:mm(0)});
    const origin={x:-32000,y:-24000};
    const top={length:1600,width:800,height:25,position:{x:origin.x,y:origin.y+500},offsetMm:725,rotationDeg:0};
    const shelf={length:2200,width:250,height:30,position:{x:origin.x,y:origin.y+125},offsetMm:970,rotationDeg:0};
    ctx.edit({type:"place_part",partId:"nw3-top",typeId:"nw3-top-type",levelId:l,partType:parts.part("NW3 Back Office",{type:"Flip-top board",category:"generic"}).box({length:mm(1600),width:mm(800),height:mm(25)}).build(),position:top.position,offsetMm:top.offsetMm,mark:"NW3-191-TOP"});
    ctx.edit({type:"place_part",partId:"nw3-shelf",typeId:"nw3-shelf-type",levelId:l,partType:{
      familyName:"NW3 cross-check",typeName:"Fixed shelf",category:"generic",typeParams:[],typeValues:{},instanceParams:[],connectors:[],
      geometry:[{kind:"box",center:[0,0,15],size:[2200,250,30]}],
      symbol:[{kind:"rect",center:[0,0],size:[2200,250]}],tagFields:["mark"],source:{kind:"builtin",libraryVersion:"nw3"},
    },position:shelf.position,offsetMm:shelf.offsetMm,mark:"NW3-191-SHELF"});
    const check=(from:number,to:number)=>{
      const a=checks.move(ctx,{partId:"nw3-top",kind:"turn",localAxis:[-1,0,0],localPivot:[mm(0),mm(0),mm(-5)],from:units.deg(from),to:units.deg(to)});
      return {state:a.state,firstContactDeg:a.firstContactDeg,witness:a.contacts[0]??null,minimumClearance:a.minimumClearance,unresolved:a.unresolved};
    };
    ctx.label("Back Office: flip-top board against fixed shelf");
    ctx.report("Back Office full rotation",check(0,90));
    ctx.report("Back Office flat",check(0,0));
    ctx.report("Back Office vertical",check(90,90));
    ctx.report("xcheck",{units:{length:"mm",angle:"deg"},moving:top,motion:{kind:"turn",localAxis:[-1,0,0],localPivot:[0,0,-5],from:0,to:90},obstacles:[shelf]});
  }
});
