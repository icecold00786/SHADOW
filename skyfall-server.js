const WORLD_SIZE_METERS = 50000;
const WORLD_TILE_GAP = 1.08;
const WORLD_GRID_SIZE = Math.ceil(WORLD_SIZE_METERS / WORLD_TILE_GAP);
const WORLD_GRID_MAX = WORLD_GRID_SIZE - 1;
const WORLD_CENTER = WORLD_GRID_MAX * WORLD_TILE_GAP * 0.5;
const OLD_ARENA_CENTER = 399.6;
const WORLD_OFFSET_METERS = WORLD_CENTER - OLD_ARENA_CENTER;
const WORLD_OFFSET_GRID = WORLD_OFFSET_METERS / WORLD_TILE_GAP;

function outerTerrainHeightAt(wx, wz) {
  const edge = Math.max(Math.abs(wx), Math.abs(wz));

  if (edge <= 16000) return 0;

  const t = Math.max(0, Math.min(1, (edge - 16000) / 9000));
  const smooth = t * t * (3 - 2 * t);

  return -8 * smooth;
}

const rooms = new Map();
const queue = [];
let serial = 0;

const CANAL_PATH = [
 [-145,-125],[-112,-104],[-83,-77],[-54,-48],[-20,-29],
 [15,-16],[48,2],[72,29],[91,58],[111,83]
];

const CANAL_SAMPLES = [];
for(let i=0;i<=120;i++){
 const u=(i/120)*(CANAL_PATH.length-1);
 const seg=Math.min(CANAL_PATH.length-2,Math.floor(u));
 const t=u-seg,t2=t*t,t3=t2*t;
 const p1=CANAL_PATH[seg],p2=CANAL_PATH[seg+1];
 const p0=seg>0?CANAL_PATH[seg-1]:[2*p1[0]-p2[0],2*p1[1]-p2[1]];
 const p3=seg+2<CANAL_PATH.length?CANAL_PATH[seg+2]:[2*p2[0]-p1[0],2*p2[1]-p1[1]];
 const m1=[(p2[0]-p0[0])*0.35,(p2[1]-p0[1])*0.35];
 const m2=[(p3[0]-p1[0])*0.35,(p3[1]-p1[1])*0.35];
 CANAL_SAMPLES.push([
  (2*t3-3*t2+1)*p1[0]+(t3-2*t2+t)*m1[0]+(-2*t3+3*t2)*p2[0]+(t3-t2)*m2[0],
  (2*t3-3*t2+1)*p1[1]+(t3-2*t2+t)*m1[1]+(-2*t3+3*t2)*p2[1]+(t3-t2)*m2[1]
 ]);
}

function canalGroundY(x,z){
 const wx=x*WORLD_TILE_GAP-WORLD_CENTER;
 const wz=z*WORLD_TILE_GAP-WORLD_CENTER;
 let best=Infinity;

 for(let i=1;i<CANAL_SAMPLES.length;i++){
  const a=CANAL_SAMPLES[i-1],b=CANAL_SAMPLES[i];
  const vx=b[0]-a[0],vz=b[1]-a[1];
  const len2=vx*vx+vz*vz||1;
  const t=Math.max(0,Math.min(1,
   ((wx-a[0])*vx+(wz-a[1])*vz)/len2
  ));
  const dx=wx-a[0]-vx*t;
  const dz=wz-a[1]-vz*t;
  best=Math.min(best,Math.hypot(dx,dz));
 }

 const outerY=outerTerrainHeightAt(wx,wz);
 const depth=25-best;
 if(depth<=0)return outerY;
 return outerY-Math.min(15,Math.floor(depth/0.8))*0.36;
}

function canalCapsuleGroundY(x,z){
 const radius=0.23/1.08;
 const d=radius*0.70710678118;
 const offsets=[
  [0,0],[radius,0],[-radius,0],[0,radius],[0,-radius],
  [d,d],[d,-d],[-d,d],[-d,-d]
 ];
 let highest=-Infinity;
 let lowest=Infinity;

 for(const [ox,oz] of offsets){
  const y=canalGroundY(x+ox,z+oz);
  highest=Math.max(highest,y);
  lowest=Math.min(lowest,y);
 }

 if(highest-lowest>0.360001)return null;

 return highest;
}

function houseCapsuleGroundY(x,z,currentY=0){
 const base=canalCapsuleGroundY(x,z);
 if(!Number.isFinite(base))return null;

 const hx=(x-(580+WORLD_OFFSET_GRID))*WORLD_TILE_GAP;
 const hz=(z-(580+WORLD_OFFSET_GRID))*WORLD_TILE_GAP;

 if(Math.abs(hx)<=9.65&&Math.abs(hz)<=7.65&&base===0){

  // No upper floor between the slab edge and first stair.
  if(currentY>=1.7&&
     hx>=-8&&hx< -7.48&&
     hz>=-4.75&&hz<=-1.95){
   return null;
  }

  // Sixteen individual staircase steps.
  if(hx>=-7.48&&hx< -0.72&&
     hz>=-4.65&&hz<=-2.05){
   const step=Math.max(0,Math.min(15,
     Math.floor((hx+7.48)/0.42)));
   return 0.16+(step+1)*(3.26/16);
  }

  // Upper landing.
  if(hx>=-0.72&&hz>=-4.65&&hz<=-2.05){
   return 3.42;
  }

  // No floor beside the staircase inside the open stairwell.
  if(currentY>=1.7&&
     hx>=-7.48&&hx< -0.72&&
     ((hz>=-4.75&&hz< -4.475)||
      (hz> -2.225&&hz<=-1.95))){
   return null;
  }

  // Select the floor the player is already standing on.
  return currentY>=1.7?3.42:0.16;
 }
 return base;
}
function houseBlocksBullet(x,z,y){
 const hx=x-(626.4+WORLD_OFFSET_METERS);
 const hz=z-(626.4+WORLD_OFFSET_METERS);
 if(Math.abs(hx)>10.8||Math.abs(hz)>8.8)return false;

 function box(cx,cz,halfX,halfZ,yMin,yMax){
  return Math.abs(hx-cx)<halfX &&
         Math.abs(hz-cz)<halfZ &&
         y>=yMin&&y<=yMax;
 }

 // Front wall, with open central entrance.
 for(const level of [0,3.26]){
  const b=0.16+level;
  if(box(-5.625,8,4.375,0.20,b,b+3.05) ||
     box(5.625,8,4.375,0.20,b,b+3.05) ||
     box(0,8,1.25,0.20,b+2.31,b+3.05))return true;

  // Back wall: narrow peek opening, not a doorway.
  if(box(-6.8,-8,3.2,0.20,b,b+3.05) ||
     box(6.8,-8,3.2,0.20,b,b+3.05) ||
     box(0,-8,3.6,0.20,b,b+0.96) ||
     box(0,-8,3.6,0.20,b+2.11,b+3.05))return true;

  // Side walls: two open viewing gaps with concrete sills.
  for(const side of [-10,10]){
   // Solid side-wall sections between peek openings.
   if(box(side,-6.2,0.20,1.8,b,b+3.05) ||
      box(side,0,0.20,2.0,b,b+3.05) ||
      box(side,6.2,0.20,1.8,b,b+3.05))return true;

   // Concrete sill and upper lintel; middle stays open for aiming.
   for(const [a,c] of [[-4.4,-2],[2,4.4]]){
    if(box(side,(a+c)/2,0.20,(c-a)/2,b,b+0.96) ||
       box(side,(a+c)/2,0.20,(c-a)/2,b+2.09,b+3.05))return true;
   }
  }
 }


 // Concrete doorway and window frames on both storeys.
 for(const level of [0,3.26]){
  const b=0.16+level;

  // Front doorway: two vertical posts and one top frame.
  if(box(-1.25,8,0.08,0.26,b,b+3.05) ||
     box(1.25,8,0.08,0.26,b,b+3.05) ||
     box(0,8,1.33,0.26,b+2.89,b+3.05))return true;

  // Back peek-window: side posts and top/bottom frames.
  if(box(-3.6,-8,0.08,0.24,b+0.96,b+2.11) ||
     box(3.6,-8,0.08,0.24,b+0.96,b+2.11) ||
     box(0,-8,3.675,0.24,b+0.93,b+1.07) ||
     box(0,-8,3.675,0.24,b+2.00,b+2.14))return true;

  // Side peek-windows: vertical posts and horizontal frames.
  for(const side of [-10,10]){
   for(const [a,c] of [[-4.4,-2.0],[2.0,4.4]]){
    const mid=(a+c)/2;
    if(box(side, a,0.24,0.08,b+0.96,b+2.09) ||
       box(side, c,0.24,0.08,b+0.96,b+2.09) ||
       box(side,mid,0.24,(c-a)/2,b+0.93,b+1.07) ||
       box(side,mid,0.24,(c-a)/2,b+1.98,b+2.12))return true;
   }
  }
 }


 // Upper-floor concrete slab bullet collision.
 // The central staircase opening remains completely open.
 if(box(-9,0,1,8,3.14,3.42) ||
    box(5,0,5,8,3.14,3.42) ||
    box(-4,-6.375,4,1.625,3.14,3.42) ||
    box(-4,3.025,4,4.975,3.14,3.42) ||
    box(-0.36,-3.35,0.36,1.4,3.14,3.42))return true;


 // Roof slab bullet collision.
 if(box(0,0,10,8,6.46,6.78))return true;

 // Four concrete roof parapet walls.
 if(box(0,-8,10,0.17,6.77,7.67) ||
    box(0,8,10,0.17,6.77,7.67) ||
    box(-10,0,0.17,8,6.77,7.67) ||
    box(10,0,0.17,8,6.77,7.67))return true;

 // Ground-floor divider header.
 if(box(0,0,0.13,2.2,2.37,3.19))return true;

 // Upper-floor divider header.
 if(box(3.2,0,0.13,2.2,5.55,6.35))return true;

 // Interior ground-floor divider walls.
 if(box(0,-5.1,0.16,2.9,0.16,3.21) ||
    box(0,5.1,0.16,2.9,0.16,3.21))return true;

 // Upper-floor interior divider walls.
 if(box(3.2,-5,0.16,2.8,3.55,6.45) ||
    box(3.2,5,0.16,2.8,3.55,6.45))return true;

 return false;
}

function houseBlocksPlayer(x,z,groundY=0){
 const hx=(x-(580+WORLD_OFFSET_GRID))*WORLD_TILE_GAP;
 const hz=(z-(580+WORLD_OFFSET_GRID))*WORLD_TILE_GAP;

 if(Math.abs(hx)>10.8||Math.abs(hz)>8.8)return false;

 const radius=0.36;
 const upper=groundY>=3.0;
 const wallBottom=upper?3.42:0.16;
 const wallTop=wallBottom+3.05;

 // Ignore walls belonging to the other storey.
 const overlapsFloor = groundY+1.75>wallBottom &&
                       groundY<wallTop;

 if(!overlapsFloor)return false;

 function inside(cx,cz,halfX,halfZ){
  return Math.abs(hx-cx)<halfX+radius &&
         Math.abs(hz-cz)<halfZ+radius;
 }

 // Front wall: central opening is the entrance.
 if(inside(-5.625,8,4.375,0.17) ||
    inside(5.625,8,4.375,0.17))return true;

 // Back wall: central peek opening has a low sill.
 if(inside(-6.8,-8,3.2,0.17) ||
    inside(6.8,-8,3.2,0.17) ||
    inside(0,-8,3.6,0.17))return true;

 // Side walls: window-like peek gaps are not entrances.
 if(inside(-10,0,0.17,8) ||
    inside(10,0,0.17,8))return true;

 // Ground floor is an open hall: no divider collision.

 // Upper-floor divider walls; central passage remains open.
 if(upper && (
    inside(3.2,-5,0.13,2.8) ||
    inside(3.2,5,0.13,2.8)
 ))return true;

 // Staircase is fully open: no invisible guard collision.

 return false;
}

function key(f,x,z){return `${f}:${x}:${z}`;}
function state(r){
 return {
  phase:r.phase,round:r.round,score:[...r.score],tiles:r.tiles,
  players:r.players.map(p=>({
   id:p.id,username:p.username,x:p.x,z:p.z,
   floor:p.floor,groundY:Number(p.groundY)||0,yaw:Number(p.yaw)||0,falling:p.falling,hp:p.hp,maxHp:200,
   ammo:p.ammo??12,maxAmmo:p.maxAmmo??12,
   reloading:(p.reloadingUntil||0)>Date.now(),
   jumping:!!p.jumping,crouching:!!p.crouching,running:!!p.running,movePower:Number(p.movePower)||0,moveRun:!!p.moveRun
  }))
 };
}
function broadcast(io,r){
 io.to(r.id).emit("skyfall:state",state(r));
}
function resetRound(io,r){
 r.phase="active";r.tiles={};
 r.players.forEach((p,i)=>{
  Object.assign(p,{x:WORLD_OFFSET_GRID+(i?375:365),z:WORLD_OFFSET_GRID+370,floor:0,groundY:canalGroundY(WORLD_OFFSET_GRID+(i?375:365),WORLD_OFFSET_GRID+370),falling:false,hp:200,ammo:12,maxAmmo:12,reloadingUntil:0,lastMove:0,lastFire:0,lastDodge:0,lastJump:0,jumping:false,crouching:false,running:false});
 });
 broadcast(io,r);
 io.to(r.id).emit("skyfall:round",{round:r.round,score:[...r.score]});
}
function finishRound(io,r,loser){
 if(r.phase!=="active")return;
 r.phase="roundEnd";
 const winner=loser===0?1:0;
 r.score[winner]++;
 io.to(r.id).emit("skyfall:roundEnd",{
  winner:r.players[winner].username,score:[...r.score],round:r.round
 });
 if(r.score[winner]>=3){
  r.phase="matchEnd";
  if(r.aiTimer)clearInterval(r.aiTimer);
  io.to(r.id).emit("skyfall:matchEnd",{
   winner:r.players[winner].username,score:[...r.score]
  });
  return;
 }
 setTimeout(()=>{
  if(!rooms.has(r.id)||r.phase!=="roundEnd")return;
  r.round++;resetRound(io,r);
 },2200);
}
function detach(s,io){
 if(s.data.skyfallQueue){
  const i=queue.findIndex(p=>p.id===s.id);
  if(i>=0)queue.splice(i,1);
  s.data.skyfallQueue=false;
 }
 const id=s.data.skyfallRoom;
 if(!id)return;
 s.data.skyfallRoom=null;
 const r=rooms.get(id);
 if(!r)return;
 if(r.aiTimer)clearInterval(r.aiTimer);
 r.phase="matchEnd";
 const i=r.players.findIndex(p=>p.id===s.id);
 const winner=r.players[i===0?1:0];
 if(winner)io.to(id).emit("skyfall:matchEnd",{
  winner:winner.username,score:[...r.score],reason:"opponent_left"
 });
 rooms.delete(id);
}

function startPracticeAI(io,r){
 if(r.aiTimer)clearInterval(r.aiTimer);
 r.aiTimer=setInterval(()=>{
  if(!rooms.has(r.id)||r.phase!=="active")return;
  const ai=r.players[1],human=r.players[0],now=Date.now();
  if(!ai||!human||ai.falling||human.falling)return;
  if((ai.reloadingUntil||0)>now)return;
  if((ai.ammo??12)<=0){
   ai.reloadingUntil=now+2400;
   io.to(r.id).emit("skyfall:reload",{playerId:ai.id,duration:2400,complete:false});
   broadcast(io,r);
   setTimeout(()=>{
    if(rooms.get(r.id)!==r||r.phase!=="active")return;
    ai.ammo=ai.maxAmmo??12;ai.reloadingUntil=0;
    io.to(r.id).emit("skyfall:reload",{playerId:ai.id,complete:true,ammo:ai.ammo});
    broadcast(io,r);
   },2400);
   return;
  }
  const ax=Math.round(ai.x),az=Math.round(ai.z);
  const hx=Math.round(human.x),hz=Math.round(human.z);
  if(ai.floor===human.floor){
   const dx=hx-ax,dz=hz-az;
   if(Math.abs(dx)+Math.abs(dz)<=6&&(dx===0||dz===0)){
    const sx=Math.sign(dx),sz=Math.sign(dz),distance=Math.abs(dx)+Math.abs(dz);
    const clear=true;
    if(r.aiFireEnabled&&clear&&now-ai.lastFire>950){
     ai.lastFire=now;ai.ammo=Math.max(0,ai.ammo-1);
     const impact={x:human.x,z:human.z,floor:human.floor};
     const TILE=1.08,FLOOR=3.1;
     const fromWorld={x:ai.x*TILE,y:-ai.floor*FLOOR+0.92,z:ai.z*TILE};
     const toWorld={x:human.x*TILE,y:-human.floor*FLOOR+0.92,z:human.z*TILE};
     io.to(r.id).emit("skyfall:shot",{
      shooterId:ai.id,
      from:{x:ai.x,z:ai.z,floor:ai.floor},
      to:impact,fromWorld,toWorld,hit:true,mode:"rapid",power:0.25
     });
     broadcast(io,r);
     setTimeout(()=>{
      if(rooms.get(r.id)!==r||r.phase!=="active")return;
      if(human.falling||Math.round(human.x)!==hx||Math.round(human.z)!==hz||human.floor!==impact.floor){
       io.to(r.id).emit("skyfall:miss",{playerId:human.id,shooterId:ai.id});
       return;
      }
      human.hp=Math.max(0,(human.hp??200)-10);
      io.to(r.id).emit("skyfall:hit",{playerId:human.id,shooterId:ai.id,hitDx:Math.sign(ax-hx),hitDz:Math.sign(az-hz),damage:10,hp:human.hp,maxHp:200,mode:"rapid"});
      broadcast(io,r);
      if(human.hp<=0)finishRound(io,r,0);
     },320);
     return;
    }
   }
  }
  const previousAt=Number(ai.lastMoveAt)||0;
  const elapsed=previousAt?Math.min(100,now-previousAt):50;
  ai.lastMoveAt=now;
  const dx=human.x-ai.x,dz=human.z-ai.z;
  if(Math.abs(dx)+Math.abs(dz)<0.08)return;
  const moveX=Math.abs(dx)>=Math.abs(dz)?Math.sign(dx):0;
  const moveZ=moveX===0?Math.sign(dz):0;
  const step=Math.min(1.8*elapsed/1000,Math.abs(moveX?dx:dz));
  if(step<=0.0001)return;
  const nx=ai.x+moveX*step,nz=ai.z+moveZ*step;
  const samples=Math.max(1,Math.ceil(step/0.05));
  for(let i=1;i<=samples;i++){
   const testX=ai.x+(nx-ai.x)*i/samples;
   const testZ=ai.z+(nz-ai.z)*i/samples;
   const cx=Math.round(testX),cz=Math.round(testZ);
   if(cx<0||cx>=WORLD_GRID_SIZE||cz<0||cz>=WORLD_GRID_SIZE)return;

  }
  ai.x=nx;ai.z=nz;
  ai.groundY=canalGroundY(nx,nz);
  ai.yaw=Math.atan2(moveX,moveZ);
  broadcast(io,r);
 },50);
}
function attachSkyfall(socket,io){

 socket.on("skyfall:practice",data=>{
  if(socket.data.skyfallRoom||socket.data.skyfallQueue)return;
  const username=String(data?.username||"PLAYER")
   .replace(/[^a-zA-Z0-9_!@#$%^&*.-]/g,"").slice(0,12)||"PLAYER";
  const id="SFP"+Date.now().toString(36).toUpperCase()+(++serial).toString(36).toUpperCase();
  const r={practice:true,aiFireEnabled:true,
   id,phase:"active",round:1,score:[0,0],tiles:{},
   players:[
    {id:socket.id,username,x:WORLD_OFFSET_GRID+365,z:WORLD_OFFSET_GRID+370,floor:0,groundY:canalGroundY(WORLD_OFFSET_GRID+365,WORLD_OFFSET_GRID+370),falling:false,hp:200,ammo:12,maxAmmo:12,reloadingUntil:0,lastMove:0,lastFire:0,lastDodge:0,lastJump:0,jumping:false,crouching:false,running:false},
    {id:"AI_"+id,username:"RAVEN",x:WORLD_OFFSET_GRID+375,z:WORLD_OFFSET_GRID+370,floor:0,groundY:canalGroundY(WORLD_OFFSET_GRID+375,WORLD_OFFSET_GRID+370),falling:false,hp:200,ammo:12,maxAmmo:12,reloadingUntil:0,lastMove:0,lastFire:0,lastDodge:0,lastJump:0,jumping:false,crouching:false,running:false}
   ]
  };
  rooms.set(id,r);
  socket.data.skyfallRoom=id;
  socket.join(id);
  socket.emit("skyfall:matched",{
   roomId:id,playerIndex:0,opponent:"RAVEN",practice:true,state:state(r)
  });
  startPracticeAI(io,r);
 });

 socket.on("skyfall:practice-ai-fire",data=>{
  const r=rooms.get(socket.data.skyfallRoom);
  if(!r||!r.practice||r.players[0]?.id!==socket.id)return;
  r.aiFireEnabled=data?.enabled===true;
  socket.emit("skyfall:practice-ai-fire-state",{enabled:r.aiFireEnabled});
 });

 socket.on("skyfall:restart",()=>{
  const r=rooms.get(socket.data.skyfallRoom);
  if(!r||!r.practice||r.players[0]?.id!==socket.id||!["active","roundEnd","matchEnd"].includes(r.phase))return;
  if(r.aiTimer)clearInterval(r.aiTimer);
  r.score=[0,0];
  r.round=1;
  r.aiFireEnabled=true;
  resetRound(io,r);
  socket.emit("skyfall:matched",{
   roomId:r.id,playerIndex:0,opponent:"RAVEN",practice:true,state:state(r)
  });
  startPracticeAI(io,r);
 });

 socket.on("skyfall:queue",data=>{
  if(socket.data.skyfallRoom||socket.data.skyfallQueue)return;
  const username=String(data?.username||"PLAYER")
   .replace(/[^a-zA-Z0-9_!@#$%^&*.-]/g,"").slice(0,12)||"PLAYER";
  const i=queue.findIndex(p=>p.id!==socket.id&&io.sockets.sockets.has(p.id));
  if(i<0){
   queue.push({id:socket.id,username});
   socket.data.skyfallQueue=true;
   socket.emit("skyfall:queued");
   return;
  }
  const other=queue.splice(i,1)[0];
  const opponent=io.sockets.sockets.get(other.id);
  if(!opponent){
   queue.push({id:socket.id,username});
   socket.data.skyfallQueue=true;
   socket.emit("skyfall:queued");
   return;
  }
  opponent.data.skyfallQueue=false;
  const id="SF"+Date.now().toString(36).toUpperCase()+(++serial).toString(36).toUpperCase();
  const r={
   id,phase:"active",round:1,score:[0,0],tiles:{},
   players:[
    {id:other.id,username:other.username,x:WORLD_OFFSET_GRID+365,z:WORLD_OFFSET_GRID+370,floor:0,falling:false,hp:200,ammo:12,maxAmmo:12,reloadingUntil:0,lastMove:0,lastFire:0,lastDodge:0,lastJump:0,jumping:false,crouching:false,running:false},
    {id:socket.id,username,x:WORLD_OFFSET_GRID+375,z:WORLD_OFFSET_GRID+370,floor:0,falling:false,hp:200,ammo:12,maxAmmo:12,reloadingUntil:0,lastMove:0,lastFire:0,lastDodge:0,lastJump:0,jumping:false,crouching:false,running:false}
   ]
  };
  rooms.set(id,r);
  r.players.forEach((p,index)=>{
   const client=io.sockets.sockets.get(p.id);
   client.data.skyfallRoom=id;
   client.join(id);
   client.emit("skyfall:matched",{
    roomId:id,playerIndex:index,
    opponent:r.players[1-index].username,state:state(r)
   });
  });
 });

 socket.on("skyfall:look",data=>{
  const r=rooms.get(socket.data.skyfallRoom);
  if(!r||r.phase!=="active"||!data||!Number.isFinite(Number(data.yaw)))return;
  const p=r.players.find(v=>v.id===socket.id);
  if(!p||p.falling)return;
  p.yaw=Math.atan2(Math.sin(Number(data.yaw)),Math.cos(Number(data.yaw)));
  broadcast(io,r);
 });
 socket.on("skyfall:action",data=>{
  const r=rooms.get(socket.data.skyfallRoom);
  if(!r||r.phase!=="active"||!data)return;
  const p=r.players.find(v=>v.id===socket.id);
  if(!p||p.falling)return;
  const action=String(data.action||"");
  if(action==="run")p.running=data.enabled===true;
  else if(action==="crouch")p.crouching=data.enabled===true;
  else if(action==="jump"){
   const now=Date.now();
   if(p.jumping||now-(p.lastJump||0)<850)return;
   p.lastJump=now;p.jumping=true;
   const jumpAt=now;
   setTimeout(()=>{
    if(rooms.get(r.id)!==r||r.phase!=="active")return;
    const live=r.players.find(v=>v.id===p.id);
    if(!live||live.lastJump!==jumpAt)return;
    live.jumping=false;broadcast(io,r);
   },620);
  }else return;
  broadcast(io,r);
 });

 socket.on("skyfall:move",data=>{
  const r=rooms.get(socket.data.skyfallRoom);
  if(!r||r.phase!=="active"||!data)return;
  const p=r.players.find(v=>v.id===socket.id);
  if(!p||p.falling||p.jumping||(p.reloadingUntil||0)>Date.now())return;

  let dx=Number(data.dx);
  let dz=Number(data.dz);
  const power=Math.max(0,Math.min(1,Number(data.power)||0));
  if(!Number.isFinite(dx)||!Number.isFinite(dz)||power<0.08)return;

  const directionLength=Math.hypot(dx,dz);
  if(directionLength<0.001)return;
  dx/=directionLength;
  dz/=directionLength;

  const now=Date.now();
  const previousAt=Number(p.lastAnalogMoveAt)||0;
  const elapsedMs=previousAt?now-previousAt:50;
  if(elapsedMs<35)return;
  p.lastAnalogMoveAt=now;

  const dt=Math.min(elapsedMs,100)/1000;
  const isRunning=!!(p.running||data.run);
  p.moveRun=isRunning;
  const speed=isRunning?(1000/85):(1000/155);
  const distance=speed*dt*power;
  if(distance<0.001)return;

  const startX=p.x,startZ=p.z;
  const nx=startX+dx*distance;
  const nz=startZ+dz*distance;
  const samples=Math.max(1,Math.ceil(distance/0.08));

  let acceptedGroundY=houseCapsuleGroundY(startX,startZ,p.groundY||0);
  if(!Number.isFinite(acceptedGroundY))return;

  let acceptedX=startX;
  let acceptedZ=startZ;

  for(let i=1;i<=samples;i++){
   const t=i/samples;
   const testX=startX+(nx-startX)*t;
   const testZ=startZ+(nz-startZ)*t;

   if(testX<0||testX>=WORLD_GRID_SIZE||testZ<0||testZ>=WORLD_GRID_SIZE)break;

   const testGroundY=houseCapsuleGroundY(testX,testZ,acceptedGroundY);
   if(houseBlocksPlayer(testX,testZ,testGroundY))break;
   if(!Number.isFinite(testGroundY))break;
   if(Math.abs(testGroundY-acceptedGroundY)>0.360001)break;

   acceptedX=testX;
   acceptedZ=testZ;
   acceptedGroundY=testGroundY;
  }

  if(Math.hypot(acceptedX-startX,acceptedZ-startZ)<0.001)return;

  p.lastMove=now;
  p.movePower=power;
  p.moveRun=isRunning;
  p.x=acceptedX;
  p.z=acceptedZ;
  p.groundY=acceptedGroundY;
  p.yaw=Math.atan2(dx,dz);
  broadcast(io,r);
 });

 socket.on("skyfall:dodge",data=>{
  const r=rooms.get(socket.data.skyfallRoom);
  if(!r||r.phase!=="active"||!data){
   socket.emit("skyfall:dodgeRejected");
   return;
  }
  const p=r.players.find(v=>v.id===socket.id);
  const now=Date.now();
  if(!p||p.falling||now-p.lastDodge<1400||now-p.lastMove<115){
   socket.emit("skyfall:dodgeRejected");
   return;
  }
  const dx=Math.trunc(Number(data.dx)||0);
  const dz=Math.trunc(Number(data.dz)||0);
  if(Math.abs(dx)+Math.abs(dz)!==1){
   socket.emit("skyfall:dodgeRejected");
   return;
  }
  const nx=p.x+dx,nz=p.z+dz;
  if(nx<0||nx>=WORLD_GRID_SIZE||nz<0||nz>=WORLD_GRID_SIZE){
   socket.emit("skyfall:dodgeRejected");
   return;
  }
  const dodgeDistance=Math.hypot(nx-p.x,nz-p.z);
  const dodgeSamples=Math.max(1,Math.ceil(dodgeDistance/0.08));
  let dodgeGroundY=houseCapsuleGroundY(p.x,p.z,p.groundY||0);
  let dodgeBlocked=!Number.isFinite(dodgeGroundY);

  if(!dodgeBlocked&&houseBlocksPlayer(p.x,p.z,dodgeGroundY)){
   dodgeBlocked=true;
  }

  for(let i=1;i<=dodgeSamples&&!dodgeBlocked;i++){
   const t=i/dodgeSamples;
   const testX=p.x+(nx-p.x)*t;
   const testZ=p.z+(nz-p.z)*t;
   const testY=houseCapsuleGroundY(testX,testZ,dodgeGroundY);

   if(!Number.isFinite(testY)||
      Math.abs(testY-dodgeGroundY)>0.360001){
    dodgeBlocked=true;
    break;
   }

   if(houseBlocksPlayer(testX,testZ,testY)){
    dodgeBlocked=true;
    break;
   }

   dodgeGroundY=testY;
  }

  if(dodgeBlocked){
   socket.emit("skyfall:dodgeRejected");
   return;
  }
  p.lastDodge=now;p.lastMove=now;
  p.x=nx;p.z=nz;p.floor=0;p.falling=false;p.groundY=dodgeGroundY;
  p.yaw=Math.atan2(dx,dz);
  io.to(r.id).emit("skyfall:dodged",{playerId:p.id,dx,dz});
  broadcast(io,r);
 });

 socket.on("skyfall:fire",(data)=>{
  const r=rooms.get(socket.data.skyfallRoom);
  if(!r||r.phase!=="active")return;
  const shooter=r.players.find(p=>p.id===socket.id);
  const target=r.players.find(p=>p.id!==socket.id);
  const mode=data?.mode==="charge"?"charge":"rapid";
  const chargeMs=Math.max(0,Math.min(1600,Number(data?.chargeMs)||0));
  if(mode==="charge"&&chargeMs<400)return;
  const cooldown=mode==="charge"?900:280;
  const damage=mode==="charge"?Math.round(22+chargeMs/1600*18):10;
  const ammoCost=mode==="charge"?2:1;
  if(!shooter||!target||shooter.falling||Date.now()-shooter.lastFire<cooldown)return;
  if(Date.now()<(shooter.reloadingUntil||0)||(shooter.ammo??12)<ammoCost)return;

  const TILE=1.08;
  const FLOOR=3.1;
  const raw=data?.aim;
  let dirX=Number(raw?.x);
  let dirY=Number(raw?.y);
  let dirZ=Number(raw?.z);

  if(!Number.isFinite(dirX)||!Number.isFinite(dirY)||!Number.isFinite(dirZ)){
   const oldDx=Math.trunc(Number(data?.dx)||0);
   const oldDz=Math.trunc(Number(data?.dz)||0);
   if(Math.abs(oldDx)+Math.abs(oldDz)!==1)return;
   dirX=oldDx;dirY=0;dirZ=oldDz;
  }

  const dirLength=Math.hypot(dirX,dirY,dirZ);
  if(dirLength<0.9||dirLength>1.1)return;
  dirX/=dirLength;dirY/=dirLength;dirZ/=dirLength;

  const origin={
   x:shooter.x*TILE,
   y:(Number(shooter.groundY)||0)-shooter.floor*FLOOR+0.92,
   z:shooter.z*TILE
  };
  const targetSnapshot={
   x:target.x,
   z:target.z,
   floor:target.floor,
   groundY:Number(target.groundY)||0
  };
  const targetPoint={
   x:targetSnapshot.x*TILE,
   y:targetSnapshot.groundY-targetSnapshot.floor*FLOOR+0.92,
   z:targetSnapshot.z*TILE
  };

  const vx=targetPoint.x-origin.x;
  const vy=targetPoint.y-origin.y;
  const vz=targetPoint.z-origin.z;
  const along=vx*dirX+vy*dirY+vz*dirZ;
  const range=6*TILE;

  let hitCandidate=false;
  if(along>0&&along<=range){
   const closestX=origin.x+dirX*along;
   const closestY=origin.y+dirY*along;
   const closestZ=origin.z+dirZ*along;
   const missDistance=Math.hypot(
    targetPoint.x-closestX,
    targetPoint.y-closestY,
    targetPoint.z-closestZ
   );
   hitCandidate=missDistance<=0.72;
  }

  let travelDistance=range;
  if(hitCandidate)travelDistance=along;
  let blocked=false;
  let endpoint=origin;
  for(let step=0.5;step<=travelDistance;step+=0.25){
   const point={
    x:origin.x+dirX*step,
    y:origin.y+dirY*step,
    z:origin.z+dirZ*step
   };
   const gx=Math.round(point.x/TILE);
   const gz=Math.round(point.z/TILE);
   if(gx===Math.round(shooter.x)&&
      gz===Math.round(shooter.z)&&
      Math.abs(point.y-origin.y)<0.8)continue;

   if(houseBlocksBullet(point.x,point.z,point.y)){
    blocked=true;
    endpoint=point;
    break;
   }
   endpoint=point;
  }

  if(blocked)hitCandidate=false;
  if(hitCandidate)endpoint=targetPoint;

  const impact={
   x:Math.round(endpoint.x/TILE),
   z:Math.round(endpoint.z/TILE),
   floor:Math.max(0,Math.min(3,Math.round(-endpoint.y/FLOOR)))
  };

  shooter.lastFire=Date.now();
  shooter.ammo-=ammoCost;
  broadcast(io,r);

  io.to(r.id).emit("skyfall:shot",{
   shooterId:shooter.id,
   from:{x:shooter.x,z:shooter.z,floor:shooter.floor},
   to:impact,
   fromWorld:origin,
   toWorld:endpoint,
   hit:hitCandidate,
   mode,
   power:mode==="charge"?chargeMs/1600:0.25
  });

  setTimeout(()=>{
   if(rooms.get(r.id)!==r||r.phase!=="active")return;
   const liveTarget=r.players.find(p=>p.id===target.id);

   if(!hitCandidate||!liveTarget||liveTarget.falling||
      liveTarget.x!==targetSnapshot.x||
      liveTarget.z!==targetSnapshot.z||
      liveTarget.floor!==targetSnapshot.floor||
      (Number(liveTarget.groundY)||0)!==targetSnapshot.groundY){
    io.to(r.id).emit("skyfall:miss",{
     playerId:target.id,shooterId:shooter.id
    });
    return;
   }

   liveTarget.hp=Math.max(0,(liveTarget.hp??200)-damage);
   io.to(r.id).emit("skyfall:hit",{
    playerId:liveTarget.id,shooterId:shooter.id,
    hitDx:Math.sign(shooter.x-liveTarget.x),
    hitDz:Math.sign(shooter.z-liveTarget.z),
    damage,hp:liveTarget.hp,maxHp:200,mode
   });
   broadcast(io,r);
   if(liveTarget.hp<=0){
    finishRound(io,r,r.players.indexOf(liveTarget));
   }
  },320);
 });
 socket.on("skyfall:reload",()=>{
  const r=rooms.get(socket.data.skyfallRoom);
  if(!r||r.phase!=="active")return;
  const p=r.players.find(v=>v.id===socket.id);
  if(!p||p.falling||(p.reloadingUntil||0)>Date.now())return;
  if((p.ammo??12)>=(p.maxAmmo??12))return;
  const duration=2400;
  const deadline=Date.now()+duration;
  p.reloadingUntil=deadline;
  io.to(r.id).emit("skyfall:reload",{
   playerId:p.id,duration,complete:false
  });
  broadcast(io,r);
  setTimeout(()=>{
   if(rooms.get(r.id)!==r||r.phase!=="active")return;
   const live=r.players.find(v=>v.id===p.id);
   if(!live||live.reloadingUntil!==deadline)return;
   live.ammo=live.maxAmmo??12;
   live.reloadingUntil=0;
   io.to(r.id).emit("skyfall:reload",{
    playerId:live.id,complete:true,ammo:live.ammo
   });
   broadcast(io,r);
  },duration);
 });
 socket.on("skyfall:leave",()=>detach(socket,io));
 socket.on("disconnect",()=>detach(socket,io));
}
module.exports={attachSkyfall};
