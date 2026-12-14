import * as THREE from 'three/webgpu';

const randomSequence = seed => () => ((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
const {cos,sin,PI,max,min,round}=Math;
const Y=.36,ROAD=.24,LAWN=.405;
// Seeded, tileable surface fields. Stains and recesses contribute to light
// response and colour together. Metric variations stay fixed as the camera moves.
function tile(data,n,sRGB=false) {
  const map=new THREE.DataTexture(data,n,n);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  if(sRGB)map.colorSpace=THREE.SRGBColorSpace;
  map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;
  map.anisotropy=4;map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}
function weatherField(n,rand){
  const f=new Float32Array(n*n);
  for(let cells=4,gain=.92; cells<=n/2;cells*=2,gain*=.69){
    const grid=Float32Array.from({length:cells*cells},()=>rand()-.5);
    const wrap=cells-1;
    for(let j=0;j<n;j++){
      const y=j*cells/n,y0=y|0,lo=y0*cells,hi=((y0+1)&wrap)*cells;
      const t=y-y0,v=t*t*(3-2*t);
      for(let i=0;i<n;i++){
        const x=i*cells/n,a=x|0,b=(a+1)&wrap,s=x-a,u=s*s*(3-2*s);
        const q=(1-u)*grid[lo+a]+u*grid[lo+b],r=(1-u)*grid[hi+a]+u*grid[hi+b];
        f[j*n+i]+=(q+v*(r-q))*gain;
      }
    }
  }
  return f;
}
// Pavement aggregate, fine concrete and worn bollard paint share a common
// roughness layout but each has its own coverage, normal strength and scale.
export function weatheredSurface(kind) {
  const stone=kind==='granite',street=kind==='road',blacktop=street||kind==='asphalt';
  const enamel=kind==='enamel',paint=kind==='paint';
  const rand=randomSequence(stone?58497:blacktop?712:1031);
  const n=stone?1024:blacktop?512:256,m=n-1;
  const pixels=new Uint8ClampedArray(n*n*4),normal=new Uint8ClampedArray(n*n*4);
  const rough=new Uint8ClampedArray(n*n*4),relief=new Float32Array(n*n);
  const tint=Array.from({length:128},()=>rand()*21-10.5);
  const field=weatherField(min(n,512),rand),size=min(n,512),s=size-1;
  const mask=new Float32Array(n*n);
  // Sparse edge chips and short branching fractures. Coordinates wrap on
  // both axes, so a repair can continue across the boundary without a seam.
  function seam(x,y,dir,steps,amount,branch){
    for(let h=0;h<steps;h++){
      const a=x|0,b=y|0,dx=x-a,dy=y-b,v=amount*(1-h/steps);
      for(let j=0;j<2;j++)for(let i=0;i<2;i++){
        const k=((b+j)&m)*n+((a+i)&m);
        mask[k]=max(mask[k],v*(i?dx:1-dx)*(j?dy:1-dy));
      }
      if(branch&&h>10&&rand()<.028)seam(x,y,dir+1.2,17+rand()*28,v*.76,false);
      dir+=(rand()-.5)*.71;
      x=(x+cos(dir)+n)%n;y=(y+sin(dir)+n)%n;
    }
  }
  if(blacktop||stone)for(let k=0;k<(stone?16:8);k++)seam(rand()*n,rand()*n,rand()*2*PI,18+rand()*84,1,true);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const index=j*n+i,p=index*4,fine=rand()+rand()+rand()-1.5;
    const w=field[((j*size/n)|0)*size+((i*size/n)|0)];
    const detail=field[((j*3)&s)*size+((i*3)&s)],fracture=mask[index];
    const wear=min(1,max(0,(w+detail*.52-.12)*1.7));
    const pit=rand()<.018?rand():0;
    let r,g,b,level,gloss;
    if(stone){
      const row=j>>6,u=(i+64*(row&1))%n,dx=u%128,dy=j%64;
      const edge=min(dx,dy,128-dx,64-dy);
      const joint=edge===0?1:edge===1 ? .16 : 0;
      const wet=max(0,1-edge/5)*(.16+wear*.82);
      const base=184+tint[(u>>7)+8*row]+fine*14+w*19+detail*5;
      const tone=base-joint*60-wet*26-pit*51-fracture*76+(dx===1||dy===1?16:0);
      r=tone+5;g=tone+3;b=tone-5*wear;
      level=.075*fine+.06*detail-joint*.86-pit*.33-fracture*.5;
      gloss=200+fine*13+joint*43-30*wet-wear*27;
    }else if(blacktop){
      const tire=street?cos(i/n*4*PI+.11*sin(j/n*2*PI)):0;
      const grain=fine*26+w*22+detail*9-pit*32-fracture*83;
      const c=street?207+grain*2.3+tire*18:85+grain;
      r=c+1;g=c+1;b=c-(street?6:2);
      level=fine*.19+detail*.079-pit*.44-fracture*.82;
      gloss=204+fine*20-wear*15-tire*9;
    }else{
      const run=field[((j>>2)&s)*size+((i*3)&s)]*(.5-.5*cos(2*PI*j/n));
      const oxidation=enamel?min(1,max(0,(wear+run*.55+fine*.3-.93)*3.1)):0;
      const loss=paint?min(1,max(0,(wear+fine*.44-.92)*2.2)):0;
      const c=246+fine*11-21*wear-pit*43+run*8-loss*112;
      r=c-oxidation*36;g=c-oxidation*103;b=c-oxidation*135;
      level=fine*.053+run*.044-pit*.25-oxidation*.18;
      gloss=225+fine*12+oxidation*25-wear*11;
    }
    pixels[p]=r;pixels[p+1]=g;pixels[p+2]=b;pixels[p+3]=255;
    rough[p]=rough[p+1]=rough[p+2]=gloss;rough[p+3]=255;
    relief[index]=level;
  }
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const p=(j*n+i)*4;
    const dx=relief[j*n+((i-1)&m)]-relief[j*n+((i+1)&m)];
    const dy=relief[((j-1)&m)*n+i]-relief[((j+1)&m)*n+i];
    const d=127/Math.sqrt(1+dx*dx+dy*dy);
    normal[p]=128+dx*d;normal[p+1]=128+dy*d;normal[p+2]=128+d;normal[p+3]=255;
  }
  const strength=blacktop ? .71 : stone ? .62 : .31;
  return {
    map:tile(new Uint8Array(pixels.buffer),n,stone||kind==='asphalt'),
    normalMap:tile(new Uint8Array(normal.buffer),n),
    normalScale:new THREE.Vector2(strength,strength),
    roughnessMap:tile(new Uint8Array(rough.buffer),n)
  };
}
function turfMap() {
  const n=512,data=new Uint8ClampedArray(n*n*4);
  const rand=randomSequence(307),f=weatherField(n,rand);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const p=(j*n+i)*4,grain=rand()+rand()+rand()-1.5;
    const c=grain*51+8*sin(i*.7)*cos(j*.87)+f[j*n+i]*42;
    data[p]=111+c;data[p+1]=138+c;data[p+2]=63+c*.7;data[p+3]=255;
  }
  return tile(new Uint8Array(data.buffer),n,true);
}
function rounded(w,d,r){
  const p=[];
  for(let j=0;j<4;j++)for(let i=0;i<=12;i++){
    const a=PI/2*(j+i/12);
    p.push([Math.sign(cos((j+.5)*PI/2))*(w-r)+r*cos(a),Math.sign(sin((j+.5)*PI/2))*(d-r)+r*sin(a)]);
  }
  return p;
}
const plain=new THREE.Color(0xffffff);
class Surfaces {
  pos=[];uv=[];idx=[];col=[];
  constructor(tile=1){this.tile=tile}
  vertex([x,z],y,tint=plain){this.pos.push(x,y,z);this.uv.push(x/this.tile,z/this.tile);this.col.push(tint.r,tint.g,tint.b)}
  cover(points,y,color=0xffffff){
    const k=this.pos.length/3,c=new THREE.Color(color);
    const faces=THREE.ShapeUtils.triangulateShape(points.map(([x,z])=>new THREE.Vector2(x,z)),[]);
    for(const p of points)this.vertex(p,y,c);
    for(const [a,b,d] of faces)this.idx.push(k+a,k+d,k+b);
  }
  strip(a,b,y0,y1,color){
    const c=new THREE.Color(color);
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length,k=this.pos.length/3;
      this.vertex(a[i],y0,c);this.vertex(a[j],y0,c);this.vertex(b[j],y1,c);this.vertex(b[i],y1,c);
      if(y0!==y1){ // non-degenerate UVs on vertical kerb faces
        const w=Math.hypot(a[j][0]-a[i][0],a[j][1]-a[i][1])/this.tile;
        this.uv.length-=8;
        this.uv.push(0,0,w,0,w,(y1-y0)/this.tile,0,(y1-y0)/this.tile);
      }
      this.idx.push(k,k+1,k+2,k,k+2,k+3);
    }
  }
  finish(parent,name,surface,roughness=.85){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.col,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2));
    g.setIndex(this.idx);g.computeVertexNormals();
    const mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({...surface,vertexColors:true,roughness}));
    mesh.receiveShadow=true;mesh.name=name;
    parent.add(mesh);
  }
}
const rect=(x,z,w,d)=>[[x-w/2,z-d/2],[x+w/2,z-d/2],[x+w/2,z+d/2],[x-w/2,z+d/2]];

export function buildGarden(parent,trees,seed=2134) {
  const rand=randomSequence(seed ^ 4761);
  const asphalt=new Surfaces(6),paving=new Surfaces(9.6),turf=new Surfaces(5),paint=new Surfaces();
  const instances=new Map();
  const stone=0xd0cec4,charcoal=0x55585a,steel=0x3d474b;
  const trunk=(x,z,h,type='park',y=LAWN)=>trees.push({x,z,y,h,type});
  function put(group,x,y,z,w,h,d,color,yaw=0) {
    if(!instances.has(group))instances.set(group,[]);
    const mat=new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(w,h,d)).setPosition(x,y+h/2,z);
    instances.get(group).push([mat,new THREE.Color(color)]);
  }
  const block=(...args)=>put('Fittings',...args);
  const ink=(x,z,w,d,color,y=Y+.009)=>paint.cover(rect(x,z,w,d),y,color);
  const brass=(x,z,w,d)=>ink(x,z,w,d,0xb39a6d,Y+.016);
  // Continuous 7.5 m loop with a raised pedestrian island. The three apron
  // endpoints touch the surrounding network at x=+/-59 m, with a 9 m opening.
  asphalt.cover(rect(0,0,118,230),ROAD);
  const island=rounded(47,101.5,7.5);
  paving.cover(island,Y);
  // Put the high edge first so the curb's front faces point outwards.
  paint.strip(island,island,Y,ROAD,0x898981);
  const ring=(pad)=>rounded(47+pad,101.5+pad,7.5+pad);
  paint.strip(ring(.23),ring(.37),ROAD+.012,ROAD+.012,0xdab55e);
  paint.strip(ring(-.18),island,Y+.008,Y+.008,stone);
  const yellow=0xe0b858,white=0xf2eee1;
  for(const s of [-1,1]){
    const zs=s===1?[[-94,-6.5],[6.5,94]]:[[-94,-67],[-55,55],[67,94]];
    for(const [a,b] of zs){
      const n=Math.max(1,round((b-a)/6));
      for(let i=0;i<n;i++)ink(s*50.75,a+(i+.5)*(b-a)/n,.12,2.55,yellow,ROAD+.017);
      ink(s*54.08,(a+b)/2,.12,b-a,white,ROAD+.017);
    }
    for(let j=-6;j<=6;j++)ink(6*j,s*105.25,2.55,.12,yellow,ROAD+.017);
    ink(0,s*108.55,79,.12,white,ROAD+.017);
    for(const z of s===1?[-8.3,8.3]:[-69.3,-52.7,52.7,69.3]){
      for(let i=0;i<8;i++)ink(s*(47.88+i*.83),z,.42,2.6,white,ROAD+.031);
    }
    for(const z of s===1?[0]:[-61,61]){
      for(const side of [-1,1])ink(s*56.48,z+side*4.5+.07,5,.14,white,ROAD+.032);
      ink(s*57,z,4,.18,yellow,ROAD+.031);
    }
  }
  // A separate slot for painted markings keeps flush granite courses shadow-free.
  for(const s of [-1,1]){
    for(const z of [-94,94]) {
      const pts=[];
      for(const r of [11.18,11.32]){
        const row=[];
        for(let i=0;i<17;i++){
          const a=PI*i/32;
          row.push([s*(39.5+r*cos(a)),z+Math.sign(z)*r*sin(a)]);
        }
        pts.push(...(r>11.2?row.reverse():row));
      }
      paint.cover(pts,ROAD+.017,yellow);
    }
  }
  // Crosswalk tactile pads and steel drainage slots, with space for a hand cart
  // between bollards at every crossing.
  for(const side of [-1,1]){
    for(const z of side===1?[-8.3,8.3]:[-69.3,-52.7,52.7,69.3]) {
      for(const x of [46.48,55.15])for(let i=-3;i<=3;i++)ink(side*x,z+i*.31,.58,.27,0xc9ad6f);
      for(let i=-4;i<=4;i++)ink(side*47.58,z+i*.15,.17,.08,0x393f41,ROAD+.045);
    }
  }
  const fixture=(x,z,h=3.2)=>{
    block(x,Y,z,.21,.24,.21,steel);
    block(x,Y+.24,z,.104,h-.24,.104,steel);
    block(x,Y+h,z,.26,.095,.26,steel);
    put('Warm diffusers',x,Y+h+.095,z,.172,.38,.172,0xffe9be);
    block(x,Y+h+.475,z,.25,.065,.25,steel);
  };
  const bollard=(x,z)=>{
    put('Posts',x,Y,z,.145,.68,.145,steel);
    put('Warm diffusers',x,Y+.68,z,.124,.07,.124,0xffedc9);
    put('Posts',x,Y+.75,z,.15,.055,.15,steel);
  };
  function greenery(x,z,w,d,h=.09){
    const base=Y+h;
    block(x,Y-.01,z,w,h,d,0xa4a398);
    turf.cover(rect(x,z,w-.22,d-.22),base);
    return base;
  }
  function bench(x,z,side){
    for(const u of [-.91,.91]){
      block(x,Y,z+u,.49,.31,.10,steel);
      block(x,Y+.31,z+u,.55,.062,.095,steel);
      block(x-side*.23,Y+.32,z+u,.05,.5,.062,steel);
    }
    for(let i=0;i<5;i++)block(x+(i-2)*.112,Y+.37,z,.104,.058,2.44,i%2?0x995737:0xa9623d);
    for(let i=0;i<3;i++)block(x-side*.255,Y+.51+.111*i,z,.062,.097,2.44,i%2?0xb77b4e:0xa56641);
  }
  // Outside the loop, leave each driveway clear of tree pits and canopy trunks.
  for(const s of [-1,1]){
    const segments=s>0?[[-109,-4.5],[4.5,109]]:[[-109,-65.5],[-56.5,56.5],[65.5,109]];
    for(const [a,b] of segments) {
      const z=(a+b)/2;
      paving.cover(rect(s*56.79,z,4.42,b-a),Y);
      const kerb=rect(s*56.79,z,4.42,b-a);
      paint.strip(kerb,kerb,Y,ROAD,0x89887d);
      // Keep both ends of the pedestrian crossings free of planted beds.
      const start=a===-109?a:a+5.45, end=b===109?b:b-5.45;
      const n=round((end-start)/9);
      for(let i=0;i<n;i++){
        const pos=start+(i+.5)*(end-start)/n;
        const h=greenery(s*56.95,pos,2.62,(end-start)/n-.76,.115);
        trunk(s*56.95,pos,6.6+rand()*2.5,'street',h);
        for(const u of [-2.3,2.35])trunk(s*56.65,pos+u,.68+rand()*.42,'shrub',h);
      }
    }
    const end=rect(0,s*112,118,6);
    paving.cover(end,Y);
    paint.strip(end,end,Y,ROAD,charcoal);
    for(let j=-6;j<=6;j++){
      const x=j*8.8;
      const h=greenery(x,s*112,7.4,3.8,.11);
      trunk(x,s*112.15,6.7+rand()*2.4,'street',h);
      for(const u of [-2.14,2.05])trunk(x+u,s*112,.7+rand()*.32,'shrub',h);
    }
    for(const z of [-76,-42,-19,19,42,76])fixture(s*46.4,z,3.8);
    for(const x of [-37,-22,22,37])fixture(x,s*100.27,3.8);
    for(const z of [-72,-67,-11,-5,5,11,67,72])bollard(s*45.7,z);
    for(const x of [-15,-9,-3,3,9,15])bollard(x,s*100.92);
  }
  // Broad stone walkways run around a raised, two-sided avenue of trees.
  for(const s of [-1,1]){
    for(const x of [-16.5,-8.4,8.4,16.5]){
      ink(x,s*40.4,.26,52,0x80837f);
      brass(x+.20,s*40.4,.035,52);
    }
    for(const z of [15.1,31.4,46.2,61.6,68.4,72.6]){
      ink(-.65,s*z,39,.19,0x828680,Y+.021);
      ink(-.65,s*(z+.36),39,.07,0x9a978d,Y+.022);
    }
    for(const x of [-15.1,15.1]){
      for(const z of [20.3,40.1,59.7])fixture(x,s*z,3.28);
      for(const z of [25,35.5,50.3]){
        const rz=s*z;
        const high=greenery(x,rz,2.2,5.9,.23);
        trunk(x,rz,4.6+rand()*1.45,'park',high);
        for(const side of [-1,1])trunk(x+rand()*.25,rz+side*1.62,.78+rand()*.28,'shrub',high);
      }
    }
    for(const [j,zMid] of [23.6,38.7,53.6].entries()){
      const z=s*zMid, x=(j===1?-.46:.28);
      const low=greenery(x,z,10.3,12.35,.235);
      const rim=(u,v,w,d)=>block(u,low-.026,v,w,.12,d,stone);
      rim(x-5.04,z,.30,12.38);rim(x+5.04,z,.30,12.38);
      rim(x,z-6.06,9.78,.26);rim(x,z+6.06,9.78,.26);
      for(const side of [-1,1]){
        const cx=x+side*(2.2+rand()*.55),cz=z+side*(2+rand()*.74);
        trunk(cx,cz,6.3+rand()*2.5,j===1&&side<0?'pine':'park',low);
        bench(x+side*5.62,z-2.9*side,side);
        bollard(x+side*5.82,z+side*4.86);
        for(let k=0;k<7;k++) {
          const stemZ=z+side*(-4.63+k*1.48);
          trunk(x+side*(3.94+rand()*.24),stemZ,.64+rand()*.44,'shrub',low);
        }
        for(let k=0;k<4;k++)trunk(x-2.23+k*1.4,z+side*4.89,.54+rand()*.43,'shrub',low);
      }
      // Short rows of perennial colour and upright ornamental grasses.
      for(let k=0;k<56;k++){
        const side=k%2?1:-1;
        const a=x+side*(2.6+rand()*.8),b=z+(rand()-.5)*8.7;
        const h=.13+rand()*.19;
        put('Plants',a,low,b,.22,h,.22,rand()<.53?0x819344:0x97a453);
        if(rand()<.58)put('Plants',a,low+h*.67,b,.17,.13,.18,j===1?0xe3a18a:0xe7d9aa);
      }
    }
    for(const x of [-14,14]){
      const h=greenery(x,s*65.4,4.22,6.1,.15);
      trunk(x,s*65.4,6.4+rand(),'park',h);
      for(const u of [-1,1])trunk(x-.3,s*65.4+u*1.74,.9,'shrub',h);
    }
    for(const x of [-31,-39]){
      const z=s*72.2;
      const h=greenery(x,z,5.34,3.62,.14);
      trunk(x,z,5.7+rand()*1.25,'park',h);
      for(const u of [-1,1])trunk(x+1.57*u,z,.83,'shrub',h);
    }
    for(const x of [-17.35,17.3]){
      const z=s*11.63,high=greenery(x,z,4.18,3.58,.13);
      trunk(x,z,4.1+rand()*1.67,'park',high);
      for(const u of [-1,1])trunk(x+u*1.18,z+.8,.77,'shrub',high);
    }
    fixture(-11.45,s*11.25,2.6);
    fixture(13.66,s*11.25,2.6);
  }
  // The reflecting pool has its own horizontal mesh for a live environment map.
  const px=3.1,pz=-.55,w=13.9,d=18.9;
  block(px,Y,pz,w+.86,.139,d+.88,0x435355);
  block(px,Y+.139,pz,w+.61,.061,d+.64,0x344445);
  for(const s of [-1,1]){
    block(px+s*(w/2+.16),Y+.142,pz,.32,.113,d+.64,0x667173);
    block(px,Y+.142,pz+s*(d/2+.16),w,.113,.32,0x667173);
    ink(px+s*(w/2+.67),pz,.24,d+1.58,charcoal);
    ink(px,pz+s*(d/2+.67),w+1,.24,charcoal);
    ink(px+s*(w/2+1.12),pz,.11,d+2.4,0x858479);
    ink(px,pz+s*(d/2+1.12),w+2.11,.11,0x858479);
    for(const side of [-1,1]){
      const x=px+s*(w/2+1.98),z=pz+side*6.6;
      bollard(x,z);
    }
  }
  const pool=new THREE.Mesh(new THREE.PlaneGeometry(w,d).rotateX(-PI/2),new THREE.MeshStandardMaterial({
    color:0x5a8e92,roughness:.095,metalness:.69
  }));
  pool.position.set(px,.575,pz);
  pool.receiveShadow=true;
  pool.name='Central reflection pool';
  parent.add(pool);
  // A low timber seating deck at the western edge, set back from the paths.
  for(let i=0;i<20;i++)block(-9.12+i*.159,Y,0,.153,.094,12.6,i%3===0?0x916449:0x966c4d);
  for(const z of [-4,0,4]){
    for(const k of [-1,1])block(-8.22,Y+.094,z+k*.86,.62,.32,.135,steel);
    for(let k=0;k<6;k++)block(-8.55+k*.133,Y+.414,z,.123,.07,2.4,k%2?0xa56942:0xba8154);
  }
  // Raised granite planters and restrained flowering clusters beside the entrances.
  for(const s of [-1,1]){
    for(const x of [-25,-35,27,37]){
      const z=s*6.4;
      const h=greenery(x,z,6.2,1.72,.26);
      for(let j=-2;j<=2;j++)trunk(x+j*1.12,z,.61+rand()*.22,'shrub',h);
    }
  }
  asphalt.finish(parent,'Garden / asphalt',weatheredSurface('asphalt'),1);
  paving.finish(parent,'Garden / granite',weatheredSurface('granite'),.89);
  turf.finish(parent,'Garden / lawn',{map:turfMap()});
  paint.finish(parent,'Garden / inlays',weatheredSurface('paint'),.86);
  const finish=weatheredSurface('enamel');
  for(const [name,rows] of instances){
    const material=name==='Warm diffusers'
      ? new THREE.MeshStandardMaterial({emissive:0xffcf8b,emissiveIntensity:.94,roughness:.31})
      : new THREE.MeshStandardMaterial(name==='Plants'?{roughness:.87}:{...finish,metalness:name==='Posts' ? .57 : .045,roughness:name==='Posts' ? .52 : .82});
    const shape=name==='Posts'?new THREE.CylinderGeometry(.5,.55,1,8):
      name==='Plants'?new THREE.IcosahedronGeometry(.56,0):new THREE.BoxGeometry();
    const mesh=new THREE.InstancedMesh(shape,material,rows.length);
    for(let i=0;i<rows.length;i++){
      const [matrix,tint]=rows[i];
      mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,tint);
    }
    mesh.castShadow=name!=='Warm diffusers'&&name!=='Plants';
    mesh.receiveShadow=true;mesh.name='Garden / '+name;parent.add(mesh);
  }
  return {pool};
}
