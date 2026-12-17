// SPDX-License-Identifier: Apache-2.0
/** Three.js shop drafting helpers. Z up. Batches are local to each moving
 * assembly. All light textures, stencils and steelwork are generated offline. */
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export type Point=readonly [number,number,number];
export const rad=Math.PI/180;
export const v=(p:Point)=>new T.Vector3(...p);
export const steel=0x596d78, seam=0x263742, black=0x101a20, chrome=0xb4ced2, ochre=0xcd6522, yellow=0xf8ac34, paint=0x377b80, enamel=0x1e4952, brass=0xc68039;
export function assembly(parent:T.Object3D,p:Point=[0,0,0]){
  const group=new T.Group();group.position.set(...p);parent.add(group);return group;
}
export function drawing(){
  const pending=new Map<T.Object3D,[T.BufferGeometry[],T.BufferGeometry[]]>();
  const surface=new T.MeshPhongMaterial({vertexColors:true,shininess:28,specular:0x526271});
  const hot=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
  const up=new T.Vector3(0,1,0);
  function emit(target:T.Object3D,source:T.BufferGeometry,p:Point,col:number,r:T.Quaternion|null=null,lit=false){
    if(!pending.has(target))pending.set(target,[[],[]]);
    const g=source.index?source.toNonIndexed():source;
    if(r)g.applyQuaternion(r);
    g.translate(...p);
    const color=new T.Color(col),count=g.attributes.position!.count,colors=new Float32Array(count*3);
    for(let i=0;i<count;i++)color.toArray(colors,i*3);
    g.setAttribute("color",new T.BufferAttribute(colors,3));
    g.deleteAttribute("uv");
    pending.get(target)![lit?1:0].push(g);
  }
  function flush(){
    for(const [target,sets] of pending)for(const [i,geos] of sets.entries()){
      if(!geos.length)continue;
      const geometry=mergeGeometries(geos,false);
      const mesh=new T.Mesh(geometry,i?hot:surface);
      target.add(mesh);
      for(const g of geos)g.dispose();
    }
    pending.clear();
  }
  function box(to:T.Object3D,p:Point,size:Point,col:number,bevel=0,yaw=0,lit=false){
    const solid=bevel?new RoundedBoxGeometry(...size,1,bevel):new T.BoxGeometry(...size);
    emit(to,solid,p,col,yaw?new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),yaw):null,lit);
  }
  function rod(to:T.Object3D,a:Point,b:Point,radius:number,col:number,n=16,lit=false,finish=radius){
    const d=v(b).sub(v(a));
    emit(to,new T.CylinderGeometry(finish,radius,d.length(),n),[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2],col,
      new T.Quaternion().setFromUnitVectors(up,d.normalize()),lit);
  }
  function drum(to:T.Object3D,p:Point,r:number,h:number,col:number,segments=32,lit=false,r2=r){
    rod(to,[p[0],p[1],p[2]-h/2],[p[0],p[1],p[2]+h/2],r,col,segments,lit,r2);
  }
  function ring(to:T.Object3D,p:Point,r:number,t:number,col:number,lit=false,start=0,arc=2*Math.PI){
    emit(to,new T.TorusGeometry(r,t,8,Math.max(12,Math.ceil(10*arc)),arc),p,col,
      new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),start),lit);
  }
  function stripe(to:T.Object3D,p:Point,size:Point,c:number,yaw=0){box(to,p,size,c,0,yaw,true);}
  function pinCircle(to:T.Object3D,p:Point,r:number,n:number,t:number,c:number){
    for(let j=0;j<n;j++){
      const a=2*Math.PI*j/n;
      drum(to,[p[0]+r*Math.cos(a),p[1]+r*Math.sin(a),p[2]],t,.04,c,6);
    }
  }
  function canvasTexture(w:number,h:number,paint:(ctx:CanvasRenderingContext2D)=>void){
    const c=document.createElement("canvas");c.width=w;c.height=h;paint(c.getContext("2d")!);
    const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;return texture;
  }
  function stencil(to:T.Object3D,p:Point,width:number,height:number,text:string,color="#f5ce8b",rot=0){
    const tex=canvasTexture(512,112,c=>{
      c.fillStyle=color;c.textAlign="center";c.textBaseline="middle";
      c.font="900 88px Arial, sans-serif";c.fillText(text,256,59,495);
    });
    const plane=new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,toneMapped:false}));
    plane.position.set(...p);plane.rotation.set(Math.PI/2,0,rot,"ZXY");to.add(plane);return plane;
  }
  const glowMap=canvasTexture(128,128,ctx=>{
    const g=ctx.createRadialGradient(64,64,0,64,64,64);
    for(const [r,a] of [[0,1],[.06,.79],[.18,.47],[.38,.2],[.58,.075],[.82,.018],[1,0]] as const)g.addColorStop(r,"rgba(255,255,255,"+a+")");
    ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  });
  function glow(to:T.Object3D,p:Point,w:number,h:number,col:number,alpha:number){
    const sprite=new T.Sprite(new T.SpriteMaterial({map:glowMap,color:col,blending:T.AdditiveBlending,transparent:true,depthWrite:false,toneMapped:false,opacity:alpha}));
    sprite.position.set(...p);sprite.scale.set(w,h,1);to.add(sprite);return sprite;
  }
  function pool(to:T.Object3D,p:Point,w:number,h:number,col:number,alpha:number){
    const plane=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:glowMap,color:col,transparent:true,opacity:alpha,depthWrite:false,blending:col===0?T.NormalBlending:T.AdditiveBlending}));
    plane.position.set(...p);to.add(plane);return plane;
  }
  function light(to:T.Object3D,p:Point,col:number=0xffad43){
    drum(to,p,.23,.18,seam,12,false,.12);
    drum(to,[p[0],p[1],p[2]-.11],.21,.055,0xffdf95,12,true);
    glow(to,[p[0],p[1]-.18,p[2]-.12],3.15,2.05,col,.62);
    glow(to,[p[0],p[1]-.18,p[2]-.1],4,.13,0xffda7e,.8);
  }
  return {flush,emit,box,rod,drum,ring,stripe,pinCircle,canvasTexture,stencil,glow,pool,light};
}
export type Shop=ReturnType<typeof drawing>;
