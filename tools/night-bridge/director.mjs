// SPDX-License-Identifier: Apache-2.0
import * as T from 'three';
import {V,foundry,atmosphere,PI} from './foundry.mjs';
import {machines} from './machines.mjs';
import {harbour} from './harbour.mjs';
import {sites,progress,mastY,ship,eventTime} from './yard.mjs';

const mix=(a,b,t)=>a+(b-a)*t;
const clamp=x=>Math.min(1,Math.max(0,x));

const rad=PI/180;

// Deterministic, three-cut reel: working rim, rolling leaf, mast crossing.
// No independent clocks. The same time drives the boat, the five mechanisms,
// the camera and shader uniforms. Stops on the witnessed pin in the failure cut.
export function reel(f,seconds){
  const catchRun=f.depart===0&&f.speed===1500;
  const p=clamp(seconds/13);
  if(catchRun){
    if(p<.32) return {t:mix(45,51,p/.32),shot:'rack',k:p/.32};
    if(p<.73) return {t:mix(51,58,(p-.32)/.41),shot:'wide',k:(p-.32)/.41};
    return {t:mix(58,60,clamp((p-.73)/.18)),shot:'hit',k:(p-.73)/.27};
  }
  if(p<.24) return {t:mix(45,61,p/.24),shot:'rack',k:p/.24};
  if(p<.63) return {t:mix(61,83,(p-.24)/.39),shot:'wide',k:(p-.24)/.39};
  return {t:mix(83,eventTime(sites[0],f)+12,(p-.63)/.37),shot:'mast',k:(p-.63)/.37};
}

export function viewport(canvas){
  const gl=canvas.getContext('webgl2',{antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
  if(!gl)return fallback(canvas);
  const renderer=new T.WebGLRenderer({canvas,context:gl,antialias:true,preserveDrawingBuffer:true});
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.75));
  const camera=new T.PerspectiveCamera(44,1,.15,2450);
  const scene=new T.Scene(),shop=foundry(scene), light=atmosphere(scene);
  const setPose=machines(scene,shop);harbour(scene,shop);shop.bake();
  let lastSize='';
  return {kind:'WebGL 2',draw(f,t,i,{shot='watch',k=0,yaw=0,zoom=1,witness=false}={}){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(w<1||h<1)return;
    const size=w+'x'+h;
    if(lastSize!==size){renderer.setSize(w,h,false);camera.aspect=w/h;lastSize=size}
    const s=sites[i],p=progress(s,t), y=mastY(f,t);
    setPose(f,t,witness,shot==='hit'?k:0);light(t,ship.x,y,s);
    let pos,aim,fov;
    if(shot==='rack'){
      pos=[-11-k*11,-16+k*2,6.8+k*1.5]; aim=[-20-p*8,-2,8.3];fov=44;
    }else if(shot==='hit'){
      pos=[10.8-4*k,-16.4+k*2.5,20.2+k*3];aim=[1.5,0,24.7];fov=40;
    }else if(shot==='wide'){
      pos=[22-k*10,-64+k*12,7.4-k*3];aim=[-8,-4,14.5+k*2];fov=48;
    }else if(shot==='mast'){
      pos=[18-9*k,-46+11*k,5.4+3*k];aim=[-8+1.5*k,-2,16];fov=52;
    }else if(shot==='survey'){
      pos=[-1,-31,95];aim=[0,0,0];fov=48;
    }else if(shot==='deck'){
      pos=[1.2,-24,4.8];aim=[-2,0,13];fov=68;
    }else if(i===0){
      pos=[15,-56,8.3]; aim=[-8,-3,16.4];fov=47.7;
    }else if(i===1){
      pos=[19,-79,18];aim=[0,0,25];fov=51;
    }else if(i===4){
      pos=[18,-59,30];aim=[-8,0,12.4];fov=45;
    }else{
      pos=[s.cx>0?-31:31,-56,39];aim=[s.cx*.42,0,9];fov=51;
    }
    if(shot==='deck') {
      const track=Math.max(-42,Math.min(16,y-s.y));pos[1]=track-21;aim[1]=track+9;
    }
    const fl=shot==='hit'||shot==='rack';
    const start=V(pos[0],s.y+pos[1],pos[2]), target=V(aim[0],s.y+aim[1],aim[2]);
    const narrow=Math.max(1,Math.min(fl?1.29:1.6,1.41/camera.aspect));
    const offset=start.sub(target).multiplyScalar(narrow*zoom);
    offset.applyAxisAngle(new T.Vector3(0,1,0),yaw);
    camera.position.copy(target).add(offset);camera.position.y=Math.max(camera.position.y,1.9);
    camera.fov=fov;camera.lookAt(target);camera.updateProjectionMatrix();
    renderer.render(scene,camera);
  }};
}

// Exact plan/elevation guide for machines without WebGL. It deliberately
// does not masquerade as the 3D film; the same proof desk stays usable.
function fallback(canvas){
  const c=canvas.getContext('2d');
  return {kind:'2D fallback',draw(f,t,i){
    const w=canvas.width=canvas.clientWidth*1.5,h=canvas.height=canvas.clientHeight*1.5;
    const s=sites[i], p=progress(s,t), g=c.createLinearGradient(0,0,0,h);
    g.addColorStop(0,'#061421');g.addColorStop(.8,'#365069');g.addColorStop(1,'#0c263a');
    c.fillStyle=g;c.fillRect(0,0,w,h);
    c.fillStyle='#ffcf7e';c.font='bold 18px monospace';c.fillText('2D BACKUP • WEBGL 2 UNAVAILABLE',24,h-24);
    const scale=Math.min(w/85,h/70);c.save();c.translate(w*.5,h*.76);c.scale(scale,-scale);
    const x=ship.x,y=mastY(f,t)-s.y;
    c.fillStyle='#0a2734';c.fillRect(-240,-80,480,80);
    if(i===0||i===1){
      if(Math.abs(y)<=38){
        c.fillStyle=Math.abs(y)<=s.gate?'#fff0cf':'#94b0ba';c.fillRect(x-.36,3,.72,29);c.fillRect(x-4,0,8,3);
      }
      c.translate(i===0?-20-6*p*80*rad:0,10+(i===1?35*p:0));if(i===0)c.rotate(80*p*rad);
      c.fillStyle='#f59849';c.fillRect(i===0?0:-25,-1,i===0?30:50,3);
    }else{
      c.translate(0,17);c.fillStyle='#0a2734';c.fillRect(-20,-200,40,400);
      c.fillStyle='#e7e8d9';c.fillRect(x-4,y-18,8,32);
      c.translate(i===4?-2.5-30*p:s.cx,0);if(i!==4)c.rotate(p*PI/2*s.sense);
      c.fillStyle='#f9af56';c.fillRect(-(i===4?12.5:22.5),-2,i===4?25:45,4);
    }
    c.restore();
  }};
}
