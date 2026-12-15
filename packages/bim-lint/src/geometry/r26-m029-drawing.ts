// SPDX-License-Identifier: Apache-2.0
/**
 * №174 / transfer rack. Synthetic teaching fixture, NOT the nominal R25
 * cutaway. All coordinates are mm. This is a layered Cartesian redesign:
 * the two crossbars and stop shuttle run *through* the rotor stack. A
 * rigid U finger wraps round its pin on the low-Y side and pushes the bar
 * from behind. Opposite senses live on opposite slices of the same pin.
 * A second radius is on the other face of the same disk, not a second DOF.
 * The indicator is a stripe. Linear bearings, springs and pads are declared
 * boundary laws (no spring wire / bearing internals / panel or strike solids).
 */
import type { GraphRequest, Triple } from "./joint-graph-witness";
import type { LockKit } from "./r25-m029-case";

type XYZ = [number, number, number];
export type RackHull = { id:string; joint:string; part:string; lo:XYZ; hi:XYZ };
export type Finger = { id:string; rotor:string; bar:"yoke"|"plate"|"dog"; sign:number; radius:number; gap:number };
export type Rack = ReturnType<typeof drawRack>;

/** The key* control means an authorized prescribed stroke. No key model. */
export function drawRack(k:LockKit) {
  const hulls:RackHull[]=[], fingers:Finger[]=[], contact:[string,string][]=[];
  function box(id:string,joint:string,part:string,lo:XYZ,hi:XYZ) {
    hulls.push({id,joint,part,lo,hi});
  }
  function mate(a:string,b:string) { contact.push([a,b]); }
  const wall=(id:string,lo:XYZ,hi:XYZ)=>box(id,"ground","shell",lo,hi);
  wall("left",[-35,-28,-10],[-34,114,110]); wall("right",[34,-28,-10],[35,114,110]);
  wall("bottom",[-34,-29,-10],[34,-28,110]); wall("top",[-34,114,-10],[34,115,110]);
  wall("rear",[-34,-28,-11],[34,114,-10]); wall("front",[-34,-28,110],[34,114,111]);
  box("yoke","yoke","latch.tail",[-7,35,-8],[7,37,90]);
  if (k.deadbolt) box("plate","plate","plate",[-7,63,-8],[7,65,80]);
  if (k.dog!=="none") box("dog","dog","dog",[-3,95,-8],[k.dog==="fixed"?-1:3,97,83]);

  // Face coverage e is independent for each end, 0 <= e <= playUm.
  // All terminal faces are cut back (not whole-rod translations). The
  // envelope uses zero cutback; even at e=.8 the web remains continuous.
  function arm(id:string,rotor:string,z:number,bar:Finger["bar"],sign:number,radius:number,gap=0) {
    fingers.push({id,rotor,bar,sign,radius,gap});
    const dog=bar==="dog", s=dog?4:12, y=dog?96:bar==="plate"?64:36;
    const rect=(name:string,x0:number,x1:number,y0:number,y1:number)=>{
      const x=sign===1?x0:-x1;
      box(id+name,id,id,[x-(sign===1?0:s),y0,z],[x+x1-x0+(sign===1?s:0),y1,z+2]);
    };
    if (radius) {
      rect(".pad",1,3,-22,2);
      rect(".foot",-30,3,-22,-20);
      rect(".web",-30,-28,-22,y-2);
      mate(id+".pad",rotor+":"+radius);
    }
    // The pair of manual stop buttons is pressed directly at the outer end.
    rect(".tip",-30,-1-s/2-gap,y-3,dog?y-.5:y+.5);
    if (gap===0) mate(id+".tip",bar);
  }
  function rotor(name:string,z:number,r:number,part:string,secondary=false) {
    const m=r===15?17:r+2;
    box(name,name,part,[-m,-m,z-1],[m,m,z+1]);
    box(name+":"+r,name,part,[-13,-r-1,z+1],[13,1,z+7]);
    if (secondary) box(name+":4",name,part,[-5,-5,z-5],[5,1,z-1]);
  }
  rotor("outer",0,15,"outside");
  arm("outside","outer",2,"yoke",1,15);
  rotor("innerHub",16,15,"inside");
  arm("inside","innerHub",18,"yoke",1,15);
  if (k.link && k.deadbolt) arm("inside.link","innerHub",21,"plate",1,15);
  function command(name:string,z:number,kind:string) {
    if (kind==="none") return;
    const bolt=kind==="combined" || kind==="bolt", latch=kind==="combined" || kind==="latch";
    const second=bolt && k.dog==="switch";
    rotor(name,z,bolt || latch ? 12:4,name+(bolt?".pull":latch?".latch":".release"),second);
    if (bolt) {
      arm(name+".throw",name,z+5,"plate",-1,12);
      arm(name+".pull",name,z+2,"plate",1,12);
      if (second) arm(name+".dog",name,z-5,"dog",1,4);
    }
    if (latch) {
      if (bolt) {
        // A branch of the same positive yoke finger in the same layer.
        // Two teeth rigidly joined on one web, not two coincident solids.
        const id=name+".latch";
        fingers.push({id,rotor:name,bar:"yoke",sign:1,radius:12,gap:0});
        box(id+".tip",name+".pull",id,[-30,33,z+2],[5,36.5,z+4]);
        mate(id+".tip","yoke");
      } else arm(name+".latch",name,z+2,"yoke",1,12);
    }
    if (!bolt && !latch) {
      arm(name+".release",name,z+2,"dog",1,4,kind==="lockOnly"?5:0);
      if (kind!=="release") arm(name+".lock",name,z+5,"dog",-1,4);
    }
  }
  command("key",32,k.outsideCam); command("turn",48,k.thumbturn); command("inner",60,k.insideCam);
  if (k.stops) {
    arm("stops.lock","button",68,"dog",-1,0);
    arm("stops.release","button",71,"dog",1,0);
  }
  if (k.dog!=="none") {
    // A second rotor projection, centre (8cos,8sin), radius 1. Positive
    // rotation at rest runs into the flat at y=1; free x starts at 11.
    box("lug","outer","dog",[-1,-1,-6],[9,9,-1]);
    const w=k.dog==="fixed"?0:4;
    box("dog.crown","dog","dog",[-3,95,-6],[22+w,97,-4]);
    box("dog.stem","dog","dog",[20,1,-6],[22+w,97,-4]);
    box("dog.tooth","dog","dog",[7,1,-6],[22+w,3,-4]);
    mate("lug","dog.tooth");
  }
  // Yoke travel s. Latch b=max(0,s-2); at b>0 the blade is already
  // clear. On strike the blade is held high and the tail leaves the yoke.
  box("tail","tail","latch.tail",[-3,35,84],[9,37,86]); mate("tail","yoke");
  if (k.guard) {
    box("blade","blade","guard",[-1,36,84],[0,44,86]);
    box("bridge","blade","guard",[-1,39,84],[0,44,96]);
    mate("blade","tail"); mate("blade","yoke");
    // At x=-1 the two ramp heights above 39 are clamp(s,0,2)
    // and 2-p/2. Both decrease towards +X; bridge base bears at left.
    box("ramp","yoke","guard",[-16,36,88],[14,41,90]); mate("ramp","bridge");
    box("plunger","plunger","guard",[-16,36,94],[2,41,96]); mate("plunger","bridge");
  }
  if (k.deadbolt) {
    // q is +X input. Opposed faces y=69+f(q-x) and 71+f(q+2-x);
    // f(t)=clamp(1.5(t-2),0,12). Respectively left/right bearing
    // corners of a finite 2x2 slider are captive; end dwells are stops.
    box("jaw.lower","plate","plate",[-16,64,78],[18,81,80]);
    box("jaw.upper","plate","plate",[-16,71,78],[18,86,80]);
    box("jaw.back","plate","plate",[-17,64,78],[-3,86,80]);
    box("bolt","bolt","bolt",[0,69,78],[2,83,83]);
    mate("jaw.lower","bolt"); mate("jaw.upper","bolt");
    if (k.dog==="switch") {
      // d is dog translation. A plate lip above the bolt plane requires
      // d <= q. A ridge on the bolt below that plane lifts the dog on
      // either traversal; at both dwells it falls completely away.
      box("keeper.foot","plate","selector",[-7,63,74],[29,65,76]);
      box("keeper.stem","plate","selector",[15,63,74],[29,97,76]);
      box("keeper.lip","plate","selector",[-1,95,74],[29,97,76]); mate("keeper.lip","dog");
      box("reset.foot","bolt","selector",[-8,69,81],[2,83,83]);
      box("reset.stem","bolt","selector",[-8,69,81],[-6,112,83]);
      // Right edge x=-3+max(0,4-|Ylocal-90|), Ylocal=Y-f(q).
      box("reset.ridge","bolt","selector",[-8,76,81],[1,112,83]); mate("reset.ridge","dog");
    }
  }
  return {hulls,contact,fingers};
}

/** Every unordered pair except rigid unions and the named contact
 * inequalities (which have zero permissible clearance). Pad the exact
 * half-mm hull outward by 1 μm on each side for metres conversion.
 * Page the same assembly, not its geometry, at the native pair budget. */
export function rackQuestions(rack:Rack):GraphRequest[] {
  const {hulls,contact}=rack;
  const bodies=hulls.map(({id,lo,hi})=>({
    id,frame:-1,envelopeOnly:true,shape:{kind:"box" as const,
      center:lo.map((a,i)=>(a+hi[i]!)/2000) as unknown as Triple,
      half:lo.map((a,i)=>(hi[i]!-a+.002)/2000) as unknown as Triple}
  }));
  const pairs:[number,number][]=[];
  for(const [i,a] of hulls.entries()) for(let j=0;j<i;j++){
    const b=hulls[j]!;
    if (a.joint===b.joint || contact.some(([x,y])=>(x===a.id&&y===b.id)||(x===b.id&&y===a.id))) continue;
    pairs.push([j,i]);
  }
  const pages:GraphRequest[]=[];
  for(let i=0;i<pairs.length;i+=2048) pages.push({motion:{kind:"box"},graph:{
    drivers:[{id:"sweptFraction",range:[0,1]}],joints:[],seed:[],rows:[],constraints:[],
    bodies,pairs:pairs.slice(i,i+2048),excludeAdjacent:false,maxDepth:0,maxLeaves:1,
  }});
  return pages;
}
