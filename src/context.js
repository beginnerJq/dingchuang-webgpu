// Surroundings in site coordinates, +Z pointing down the long axis of the campus.
// OSM polygons take precedence. Only distant gaps receive speculative infill.
import * as THREE from 'three/webgpu';

const { abs, min, max, hypot, floor, round, sin, cos, PI } = Math;
const box = (x,z,w,d) => [[x-w/2,z-d/2],[x+w/2,z-d/2],[x+w/2,z+d/2],[x-w/2,z+d/2]];
const area = p => p.reduce((v,[a,b],i)=>{const [c,d]=p[(i+1)%p.length];return v+(a*d-b*c)/2},0);
function bounds(p, pad=0) {
  let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
  for(const [x,z] of p) {x0=min(x0,x);z0=min(z0,z);x1=max(x1,x);z1=max(z1,z)}
  return [x0-pad,z0-pad,x1+pad,z1+pad];
}
function inside(p,x,z) {
  let hit=false;
  for(let i=0,j=p.length-1;i<p.length;j=i++){
    const [a,b]=p[i],[c,d]=p[j];
    if ((b>z)!==(d>z) && x<(c-a)*(z-b)/(d-b)+a) hit=!hit;
  } return hit;
}
function randomStream(seed){
  let n=seed|0;
  return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
}
function contextPlans(geo,ground,rand) {
  const plans=[], reserved=[], land=geo.land||[];
  const zoning=land.map(l=>({...l,b:bounds(l.points)}));
  function plot(p,height,estimate,source='map',use='') {
    if(!p || p.length<3) return;
    const [x0,z0,x1,z1]=bounds(p),x=(x0+x1)/2,z=(z0+z1)/2;
    if(abs(x)<70 && abs(z)<125) return; // bespoke campus replaces the map outlines
    const signed=area(p),m2=abs(signed),dist=hypot(x,z);
    if(m2<18 || x1-x0<1 || z1-z0<1) return;
    if(signed<0)p=p.slice().reverse();
    if(!use)use=zoning.find(({b,points})=>b[0]<=x&&x<=b[2]&&b[1]<=z&&z<=b[3]&&inside(points,x,z))?.kind;
    const east=x>118 && x<317 && abs(z)<125;
    const hall=hypot(x-13,z+248)<10 && m2>4600;
    const efc=x< -160 && x> -570 && z> -364 && z<132 && height>90;
    let h=Number(height), style='stone';
    if(estimate){
      if(hall)h=22;
      else if(east) h=(m2>800?13:8)*3.15+(rand()>.7?3.15:0);
      else if(m2<90)h=4;
      else if(m2<265)h=6.6+3.2*floor(rand()*2);
      else if(use==='industrial'|| use==='university'|| use==='school'||use==='college')h=4.1*(3+floor(rand()*4));
      else if(m2>5800)h=16.4;
      else if(use==='commercial')h=4*(7+floor(rand()*9));
      else if(use==='residential')h=3.1*(8+floor(rand()*10));
      else h=3.5*(4+floor(rand()*6));
    }
    if(efc || hall || (!east && (h>75 || use==='commercial' && h>15))) style=rand()>.49?'fins':'glass';
    else if(east || use==='residential' || (h>25&&rand()>.5)) style='homes';
    if(hall)style='glass';
    const near=dist<535;
    let y=ground(x,z),base=y;
    if(source!=='horizon'){
      let lo=y,hi=y;
      for(const [a,b] of p){const k=ground(a,b);lo=min(lo,k);hi=max(hi,k)}
      base=lo-.45; y=(hi+lo)/2;
    } else base=y-4;
    plans.push({x,z,y,base,p,h,style,dist,near,efc,hall,m2,source,estimate,variant:rand(),size:[x1-x0,z1-z0]});
    reserved.push(bounds(p,5));
  }
  for(const b of geo.buildings || []) plot(b.points,b.h,b.estimated || !b.h);
  // A conservative footprint test. AABB overlap can remove an optional block,
  // but it never permits a synthetic building to straddle an imported channel.
  const protectedZones=[...(geo.water||[]),...(geo.parks||[])];
  for(const p of protectedZones) {
    // Segment bounds avoid rejecting an entire district inside the bend of a river.
    for(let j=0;j<p.length;j++)reserved.push(bounds([p[j],p[(j+1)%p.length]],6));
  }
  const clearance={trunk:32,primary:21,secondary:18,tertiary:14,minor:9,service:7,path:4};
  for(const r of geo.roads||[]){
    for(let i=1;i<r.points.length;i++)reserved.push(bounds([r.points[i-1],r.points[i]],clearance[r.kind]||10));
  }
  for(const l of zoning){
    if(l.kind!=='residential'&&l.kind!=='commercial')continue;
    const [x0,z0,x1,z1]=l.b;
    for(let x=x0+34;x<x1-24;x+=68)for(let z=z0+28;z<z1-20;z+=59){
      if(hypot(x,z)<525 || rand()<.34)continue;
      const p=box(x,z,32+rand()*12,17+rand()*9), [a,b,c,d]=bounds(p,4);
      if(!p.every(([u,v])=>inside(l.points,u,v))||reserved.some(([e,f,g,j])=>a<=g&&c>=e&&b<=j&&d>=f))continue;
      if(protectedZones.some(zone=>inside(zone,x,z)))continue;
      plot(p,0,true,'infill',l.kind);
    }
  }
  // Beyond the tile extent only. Group skyline silhouettes in neighborhoods.
  for(let i=0;i<72;i++){
    const a=i*PI/36,r=1360+rand()*520,x=cos(a)*r,z=sin(a)*r;
    if(max(abs(x),abs(z))<1300 || rand()<.22)continue;
    const ht=24+rand()*86;
    for(let j=-2;j<=2;j++)for(let k=0;k<=1;k++){
      const u=x+j*60,v=z+k*60;
      if(max(abs(u),abs(v))<1260||rand()<.18||v< -1100&&u> -430&&u<1220)continue;
      const p=box(u,v,27+rand()*19,21+rand()*11),[a,b,c,d]=bounds(p,1);
      if(reserved.some(([e,f,g,h])=>a<=g&&c>=e&&b<=h&&d>=f))continue;
      plot(p,ht*(.72+rand()*.6),false,'horizon',ht>78?'commercial':'residential');
    }
  }
  // Some OSM outlines are towers on a lower podium whose outer walls
  // share the same coordinates. Use the podium roof as the tower base.
  const bases=plans.filter(b=>b.source==='map'&&b.m2>900);
  for(const a of plans){
    if(a.source!=='map'||a.hall||a.h<18)continue;
    for(const b of bases){
      if(a===b||a.m2>=b.m2||a.y+a.h<=b.y+b.h+1.5)continue;
      if(abs(a.x-b.x)>(b.size[0]-a.size[0])/2+.4 ||
         abs(a.z-b.z)>(b.size[1]-a.size[1])/2+.4)continue;
      const supported=([x,z])=>{
        if(inside(b.p,x,z))return true;
        for(let i=0;i<b.p.length;i++){
          const [u,v]=b.p[i],[c,d]=b.p[(i+1)%b.p.length];
          const dx=c-u,dz=d-v;
          const q=max(0,min(1,((x-u)*dx+(z-v)*dz)/(dx*dx+dz*dz||1)));
          if(hypot(x-u-dx*q,z-v-dz*q)<.4)return true;
        }
        return false;
      };
      if(!a.p.every((p,i)=>{
        const next=a.p[(i+1)%a.p.length];
        return supported(p)&&supported([(p[0]+next[0])/2,(p[1]+next[1])/2]);
      }))continue;
      a.podiumTop=max(a.podiumTop??-Infinity,b.y+b.h);
    }
  }
  return plans;
}

// One seamless tile per façade family. The UV repeat counts below are in bays
// and storeys, so a 170 m tower and a 20 m school have similarly sized windows.
function curtain(type,rand) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const c=canvas.getContext('2d');
  const rect=(color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
  const glass=type==='glass'||type==='fins',homes=type==='homes';
  rect(glass?'#58717e':homes?'#dddad0':'#d4d2c8',0,0,512,512);
  for(let i=0;i<16;i++)for(let j=0;j<8;j++){
    const x=32*i,y=64*j;
    if(glass){
      const t=round(100+rand()*39+9*sin(i*PI/8));
      const s=rand()>.82?16:0;
      rect('rgb('+[t-19+s,t+11+s,t+25+s]+')',x,y,32,64);
      rect('rgba(26,47,62,.37)',x,y,32,7);
      rect('rgba(202,220,222,.37)',x,y+8,32,2);
      if(rand()<.43)rect('rgba(239,236,215,.23)',x+2,y+11,28,10+rand()*28);
      if(rand()<.3)rect('rgba(20,39,49,.26)',x+4,y+22,24,28);
      rect('#394e5b',x,y,2,64);
      rect('#c2ccd0',x+2,y,1,64);
      rect('#394c58',x,y+51,32,2);
      if(type==='fins'&&i%2===0){
        rect('#415c6c',x,y,8,64);
        rect('#ced6d7',x,y,5,64);
      } else if(type==='glass'){
        rect('#607580',x,y+53,32,8);
        rect('#afbcbf',x,y+60,32,4);
      }
    } else {
      const balcony=homes&&(i%4===1||i%4===2);
      rect('rgba(97,83,65,'+rand()*.09+')',x,y,32,64);
      const w=balcony?31:24,h=balcony?46:36,u=x+(32-w)/2;
      rect('#444d52',u,y+10,w,h);
      rect(['#65747a','#7f9199','#455965','#85949b','#627682'][floor(rand()*5)],u+1,y+14,w-2,h-5);
      if(rand()<.35)rect('#adaba3',u+2,y+14,w-4,8+rand()*15);
      rect('#50585e',x+15,y+11,2,h);
      rect('#edece4',u-1,y+10+h,w+2,2);
      rect('#acada8',u-1,y+12+h,w+2,2);
      if(balcony){
        rect('#576a72',x,y+42,32,14);
        rect('#e3dfd3',x,y+42,32,2);
        for(let k=1;k<32;k+=5)rect('#929ea2',x+k,y+43,1,14);
      }
      if(!homes){rect('#e6e7e4',x,y,32,4);rect('#8b9496',x,y+4,32,3)}
      else if(i%4===0)rect('#9d9b91',x+1,y,3,64);
    }
  }
  const tex=new THREE.CanvasTexture(canvas);
  tex.colorSpace=THREE.SRGBColorSpace; tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.anisotropy=4;
  return tex;
}

class Batch {
  positions=[]; colors=[]; uv=[]; indices=[];
  point(p,c,u=0,v=0,lum=1){
    this.positions.push(...p);
    this.colors.push(c.r*lum,c.g*lum,c.b*lum);
    this.uv.push(u,v);
  }
  quad(a,b,c,d,tint,nu=1,nv=1,low=1,high=1) {
    const k=this.positions.length/3;
    this.point(a,tint,0,0,low); this.point(b,tint,0,nv,high);
    this.point(c,tint,nu,nv,high); this.point(d,tint,nu,0,low);
    this.indices.push(k,k+1,k+2,k,k+2,k+3);
  }
  cap(p,y,tint){
    const triangles=THREE.ShapeUtils.triangulateShape(p.map(([a,b])=>new THREE.Vector2(a,b)),[]);
    const k=this.positions.length/3;
    for(const [a,b] of p)this.point([a,y,b],tint);
    for(const [a,b,c] of triangles)this.indices.push(k+a,k+c,k+b);
  }
  wall(p,y,t,tint,style,shade=1){
    const floors=max(1,round((t-y)/(style==='homes'?3.12:style==='stone'?3.72:3.98)));
    for(let i=0;i<p.length;i++){
      const [a,b]=p[i],[c,d]=p[(i+1)%p.length],len=hypot(c-a,d-b);
      const bays=max(1,round(len/(style==='homes'?2.42:style==='stone'?2.05:1.6)));
      const top=style?.length?1.07:1;
      if(len>.005)this.quad([a,y,b],[a,t,b],[c,t,d],[c,y,d],tint,bays/16,floors/8,shade,top);
    }
  }
  solid(p,y,t,tint,top=tint){
    this.wall(p,y,t,tint,null,.75);
    this.cap(p,t,top);
  }
  finish(){
    const g=new THREE.BufferGeometry();
    for(const [key,v,size] of [['position',this.positions,3],['color',this.colors,3],['uv',this.uv,2]])g.setAttribute(key,new THREE.Float32BufferAttribute(v,size));
    g.setIndex(this.indices);g.computeVertexNormals();g.computeBoundingSphere();return g;
  }
}

const rgb=c=>new THREE.Color(c);
const snow=rgb(0xebeeed),silver=rgb(0xb1babd),slate=rgb(0x526269),shell=rgb(0xc9c7c0);
function contact(plan,batch,ground) {
  const {p,h}=plan, ao=batch('contact'),dark=rgb(0x363835),light=rgb(0xffffff);
  for(let i=0;i<p.length;i++){
    const [a,b]=p[i],[c,d]=p[(i+1)%p.length],len=hypot(c-a,d-b);
    if(len<.1)continue;
    const w=min(4,.95+h*.05),u=(d-b)*w/len,v=(a-c)*w/len;
    const at=(x,z)=>[x,ground(x,z)+.073,z];
    const k=ao.positions.length/3;
    ao.point(at(a,b),dark);ao.point(at(a+u,b+v),light);ao.point(at(c+u,d+v),light);ao.point(at(c,d),dark);
    ao.indices.push(k,k+2,k+1,k,k+3,k+2);
  }
}
function buildBlock(plan,batch) {
  const {p,x,z,dist,y,base,h,style,variant:v,near,efc,m2,source,size}=plan;
  const wall=batch(style),trim=batch('structure');
  const tower=efc||h>=94;
  const detailed=near&&h>=9&&m2>150;
  const color=style==='homes'||style==='stone'
    ? rgb([0xf4eeeb,0xe7e6e2,0xc4bab0,0xe1d5c7,0xcfd3d4][floor(v*5)])
    : rgb([0xd7e3e7,0xe8f2f5,0xe4dfd7,0xc6d5d5][floor(v*4)]);
  const roofColor=rgb([0xa4a39e,0x999d9d,0xa3a9aa,0xb5b4ae][floor(v*4)]);
  const t=y+h, lobby=detailed && h>16 && plan.podiumTop===undefined;
  const podium=lobby?min(8.3,h*.20):0;
  const crown=detailed?(tower?4.2:.7):0;
  if(lobby) {
    batch('glass').wall(p,base,y+podium-.48,silver,'glass',.53);
    trim.wall(p,y+podium-.48,y+podium,snow);
  }
  wall.wall(p,plan.podiumTop??(lobby?y+podium:base),t-crown,color,style,tower ? .63 : .73);
  if(crown) {
    trim.wall(p,t-crown,t-crown+.42,snow);
    trim.wall(p,t-crown+.42,t,tower?silver:shell);
  }
  trim.cap(p,t,roofColor);
  if(source==='horizon'||dist>1050||h<8)return;
  if(detailed&&p.length<36){
    for(let i=0;i<p.length;i++){
      const [a,b]=p[i],[c,d]=p[(i+1)%p.length],len=hypot(c-a,d-b);
      if(len<1)continue;
      const nx=(d-b)/len,nz=(a-c)/len;
      const panel=(s,e,w=.16)=>[[a+nx*s,b+nz*s],[a+nx*e,b+nz*e],[a+nx*e+(c-a)*w/len,b+nz*e+(d-b)*w/len],[a+nx*s+(c-a)*w/len,b+nz*s+(d-b)*w/len]];
      if(lobby&&len>4) {
        const n=max(1,round(len/6));
        for(let j=0;j<n;j++){
          const post=panel(-.14,.28,.43).map(([u,v])=>[u+(c-a)*(j+.5)/n,v+(d-b)*(j+.5)/n]);
          trim.solid(post,y-.32,y+podium-.4,shell);
        }
      }
      const strip=(lo,hi,extrude,mat)=>{
        if(plan.podiumTop!==undefined && lo<plan.podiumTop)return;
        // Emit only the three free faces and the top. The fourth face
        // would sit on the building wall or on the adjoining block.
        const u=a+nx*extrude,v=b+nz*extrude,r=c+nx*extrude,s=d+nz*extrude;
        const beam=[[a,b],[u,v],[r,s],[c,d]];
        for(let k=0;k<3;k++){
          const [x,z]=beam[k],[X,Z]=beam[k+1];
          trim.quad([x,lo,z],[x,hi,z],[X,hi,Z],[X,lo,Z],mat,1,1,.75);
        }
        trim.cap(beam,hi,mat);
      };
      strip(t-.24,t+.24,.25,snow);
      if(lobby)strip(y+podium-.38,y+podium,.43,silver);
      if(efc || tower){
        for(let dy=28;dy<h-12;dy+=28)strip(y+dy,y+dy+.49,.22,slate);
        const n=max(1,round(len/5.2));
        for(let j=0;j<n;j++){
          const post=panel(-.07,.33,.34).map(([u,v])=>[u+(c-a)*(j/n+.21/len),v+(d-b)*(j/n+.21/len)]);
          trim.solid(post,plan.podiumTop??(y+podium),t,silver);
        }
      } else if(style==='homes'&&len>10 && len<60 && dist<355){
        for(let dy=podium+3.15;dy<h-1;dy+=3.15)strip(y+dy,y+dy+.25,.38,shell);
      }
    }
  }
  // A rooftop plant needs a rectangular support patch, even for concave plans.
  const [sx,sz]=size;
  const dw=min(sx*.37,14),dd=min(sz*.38,10);
  const offsets=[[0,0],[-.22,0],[.22,0],[0,.22],[0,-.22],[-.2,-.2],[.2,.2]];
  if(dw<3.3||dd<2.7)return;
  for(const [dx,dz] of offsets){
    const a=x+sx*dx,b=z+sz*dz;
    const p0=box(a,b,dw,dd);
    if(![...p0,[a,b]].every(([u,v])=>inside(p,u,v)))continue;
    const ht=t+(tower?4:h>18?2.7:1.65);
    trim.solid(p0,t,ht,slate,silver);
    if(detailed){
      trim.solid(box(a,b,dw+.23,dd+.23),ht,ht+.18,shell);
      for(let i=-1;i<=1;i+=2)trim.solid(box(a+dw*.22*i,b,dw*.32,dd*.56),ht+.18,ht+.65,silver,slate);
    }
    break;
  }
}

export function buildCity(parent,geo,ground,seed=132) {
  const rand=randomStream(seed);
  const plans=contextPlans(geo,ground,rand), slots=new Map(), textures={};
  const report={count:plans.length,mapped:0,estimatedHeight:0,infill:0,horizon:0,triangles:0,batches:0};
  for(const p of plans){
    if(p.source==='map'){
      report.mapped++;
      if(p.estimate)report.estimatedHeight++;
    }else report[p.source]++;
    const batch=kind=>{
      const key=(p.near?'near':'far')+'-'+kind;
      if(!slots.has(key))slots.set(key,new Batch());
      return slots.get(key);
    };
    if(p.hall)continue;
    buildBlock(p,batch);
    if(p.near&&p.podiumTop===undefined)contact(p,batch,ground);
  }
  for(const [name,b] of slots) {
    if(!b.indices.length)continue;
    const [distance,kind]=name.split('-');
    const near=distance==='near', glazed=kind==='glass'||kind==='fins';
    const material=kind==='contact'
      ? new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.48,premultipliedAlpha:true,blending:THREE.MultiplyBlending,depthWrite:false,fog:false,toneMapped:false})
      : new THREE.MeshStandardMaterial({vertexColors:true,roughness:glazed ? .44 : .84,metalness:glazed ? .22 : .02,map:kind==='structure'?null:(textures[kind]??=curtain(kind,rand))});
    const mesh=new THREE.Mesh(b.finish(),material);
    mesh.castShadow=mesh.receiveShadow=near && kind!=='contact';
    mesh.name='Yuhang / '+name;
    parent.add(mesh);
    report.batches++;report.triangles+=b.indices.length/3;
  }
  return report;
}
