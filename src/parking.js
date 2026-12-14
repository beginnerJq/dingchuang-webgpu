import * as T from 'three/webgpu';

// North-facing photograph, site-aligned coordinates in metres. The open
// apron separates the entrance stairs from three double-loaded aisles.
const grade=.17,white=0xece8d7,yellow=0xe2bd73;
const {sin,cos,PI,hypot,min,max}=Math;
const stream=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
function asphalt(){
  const n=1024, c=document.createElement('canvas'), rand=stream(80214);
  c.width=c.height=n;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='#525254';ctx.fillRect(0,0,n,n);
  ctx.setTransform(n/116,0,0,n/142,48*n/116,296*n/142);
  for(let i=0;i<680;i++){
    const z=-214+rand()*32, x=-38+rand()*96;
    ctx.fillStyle=rand()<.64?'rgba(179,174,166,.055)':'rgba(16,20,22,.071)';
    ctx.fillRect(x,z,1+rand()*24,.09+rand()**3*2);
  }
  for(const x of [-40,-21,-18,-14,-8,1,4,17,26,35,45,53]){
    for(let i=0;i<54;i++){
      const z=-210+rand()*49;
      ctx.fillStyle=rand()<.63?'rgba(12,15,17,.086)':'rgba(189,181,166,.055)';
      ctx.fillRect(x+(rand()-.5)*2,z,.06+rand()*.46,1+rand()*8);
    }
  }
  for(let i=0;i<48;i++){
    const a=PI*2*rand(),r=39+rand()*13;
    ctx.strokeStyle='rgba(13,17,20,.063)';ctx.lineWidth=.2+rand()*.74;
    ctx.beginPath();ctx.arc(13.64,-247.54,r,a,a+rand()*1.8);ctx.stroke();
  }
  for(let i=0;i<30;i++){
    let x=-37+rand()*90,z=-213+rand()*54,a=rand()*PI;
    ctx.strokeStyle='rgba(19,20,22,.39)';ctx.lineWidth=.12;ctx.beginPath();ctx.moveTo(x,z);
    for(let j=0;j<12;j++){a+=(rand()-.5)*1.1;x+=cos(a)*.82;z+=sin(a)*.78;ctx.lineTo(x,z)}
    ctx.stroke();
  }
  const img=ctx.getImageData(0,0,n,n),p=img.data,rv=new Uint8Array(p.length);
  const field=new Float32Array(n*n);
  for(let cells=8,amp=1;cells<512;cells*=2,amp*=.72){
    const lattice=Float32Array.from({length:(cells+1)**2},()=>rand()-.5);
    for(let y=0;y<n;y++){
      const u=y*cells/n,j=u|0,w=(u-j)**2*(3-2*(u-j));
      for(let x=0;x<n;x++){
        const v=x*cells/n,i=v|0,s=(v-i)**2*(3-2*(v-i));
        const a=j*(cells+1)+i,b=a+cells+1;
        field[y*n+x]+=amp*((1-w)*(lattice[a]*(1-s)+lattice[a+1]*s)+w*(lattice[b]*(1-s)+lattice[b+1]*s));
      }
    }
  }
  for(let i=0;i<field.length;i++){
    const k=i*4,d=field[i],wet=min(1,max(0,(d-.06)*2.8)),c=(rand()+rand()-1)*12;
    p[k]+=c+23-28*wet;p[k+1]+=c+21-28*wet;p[k+2]+=c+19-31*wet;
    rv[k]=rv[k+1]=rv[k+2]=roundByte(197-104*wet+c);rv[k+3]=255;
  }
  function roundByte(n){return max(0,min(255,Math.round(n)))}
  ctx.putImageData(img,0,0);
  const map=new T.CanvasTexture(c),roughnessMap=new T.DataTexture(rv,n,n);
  map.flipY=false;map.anisotropy=4;map.colorSpace=T.SRGBColorSpace;
  roughnessMap.magFilter=T.LinearFilter;roughnessMap.minFilter=T.LinearMipmapLinearFilter;
  roughnessMap.generateMipmaps=true;roughnessMap.needsUpdate=true;
  return {map,roughnessMap};
}

function bodyShape(suv){
  // Cross-sections along the car's +X direction. Smaller windows and a more
  // upright tail distinguish the taller body style from the sedan.
  const v=[],c=[],idx=[];
  function panel(a,b,d,e,tint=0xffffff){
    const k=v.length/3,t=new T.Color(tint);
    for(const point of [a,b,d,e]){v.push(...point);c.push(t.r,t.g,t.b)}
    idx.push(k,k+1,k+2,k,k+2,k+3);
  }
  function join(a,b,tint=0xffffff){
    for(let i=0;i<a.length;i++){const j=(i+1)%a.length;panel(a[i],b[i],b[j],a[j],tint)}
  }
  const sections=[[-2.29,.78,.89],[-2.07,.92,1.01],[-1.13,.948,1.03],[.86,.95,.99],[1.97,.91,.81],[2.28,.77,.72]];
  const loops=sections.map(([x,w,h])=>[[x,.21,-w+.1],[x,.34,-w],[x,h-.12,-w],[x,h,-w+.105],[x,h,w-.105],[x,h-.12,w],[x,.34,w],[x,.21,w-.1]]);
  for(let i=1;i<loops.length;i++)join(loops[i-1],loops[i]);
  for(const end of [loops[0],loops.at(-1)])for(let j=0;j<3;j++)panel(end[j],end[j+1],end[6-j],end[7-j]);
  const top=suv?1.68:1.49,tail=suv?-1.66:-.98;
  const rear=suv?-2.04:-1.7;
  const roof=[[tail,top,-.695],[.44,top,-.68],[.44,top,.68],[tail,top,.695]];
  if(suv)panel(...roof);
  else {
    // Leave an opening for the sunroof instead of layering glass over paint.
    const opening=[[tail+.24,top,-.54],[.17,top,-.54],[.17,top,.54],[tail+.24,top,.54]];
    join(roof,opening);panel(...opening,0x273642);
  }
  for(const sign of [-1,1]){
    panel([rear,1,sign*.82],[tail,top,.695*sign],[.44,top,.68*sign],[1.39,.905,.826*sign],0x1d2d36);
    panel([rear,1.01,sign*.827],[tail,top,.704*sign],[tail+.13,top,.704*sign],[rear+.21,1.01,.827*sign]);
    panel([-.33,1.01,.84*sign],[-.33,top,.70*sign],[-.23,top,.70*sign],[-.23,1.01,.84*sign],0x121c21);
    panel([.385,top,.688*sign],[.45,top,.688*sign],[1.46,.90,.833*sign],[1.34,.91,.833*sign]);
    panel([-.32,top+.018,sign*.688],[.43,top+.018,sign*.673],[.43,top-.05,sign*.708],[tail,top-.05,sign*.725]);
  }
  panel([rear,1,-.82],[rear,1,.82],roof[3],roof[0],0x314651);
  panel(roof[1],roof[2],[1.4,.907,.826],[1.4,.907,-.826],0x465964);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(v,3));g.setAttribute('color',new T.Float32BufferAttribute(c,3));
  g.setIndex(idx);g.computeVertexNormals();return g;
}

export function buildParking(parent,trees,seed=1166){
  const rand=stream(seed+433),start=trees.length;
  const props=[],paint=[],tires=[],hubcaps=[],cars=[[],[]],shadows=[];
  const mat=(x,y,z,w,h,d,a=0)=>new T.Matrix4().makeRotationY(a).scale(new T.Vector3(w,h,d)).setPosition(x,y,z);
  function box(x,y,z,w,h,d,tint,a=0,group=props){group.push([mat(x,y+h/2,z,w,h,d,a),tint])}
  function line(x,z,X,Z,w=.113,tint=white,h=.192){
    box((x+X)/2,h,(z+Z)/2,hypot(X-x,Z-z),.007,w,tint,Math.atan2(z-Z,X-x),paint);
  }
  function tree(x,z,h,type='park'){trees.push({x,z,h,y:.245,type})}
  for(let i=0;i<13;i++)line(65.1,-185.1+i*.73,67.7,-185.1+i*.73,.32,0xf4f1df,.209)
  const ground=[],faces=[],colors=[],uv=[];
  function patch(p,y,tint){
    const k=ground.length/3,c=new T.Color(tint);
    for(const [x,z] of p){ground.push(x,y,z);colors.push(c.r,c.g,c.b);uv.push((x+48)/116,(z+296)/142)}
    const triangles=T.ShapeUtils.triangulateShape(p.map(([x,z])=>new T.Vector2(x,z)),[]);
    for(const [a,b,d] of triangles)faces.push(k+a,k+d,k+b);
  }
  patch([[-33.7,-294],[64,-294],[64,-186],[68,-185],[68,-176],[64,-175],[64,-156],[-48,-156],[-42,-220]],grade,0xffffff);
  const turf=[ [30,-183.1],[34.3,-182.6],[41,-181.1],[47,-178.9],[60,-174.8],[64,-174.8],[64,-161],[62,-158.6],[58,-156.5],[30,-156.5] ];
  function grass(p,color=0x797941){
    patch(p,.247,color);
    for(let i=0;i<p.length;i++){
      const [x,z]=p[i],[X,Z]=p[(i+1)%p.length];line(x,z,X,Z,.18,0xb0ab98,.293);
    }
  }
  const surface=new T.BufferGeometry();
  surface.setAttribute('position',new T.Float32BufferAttribute(ground,3));surface.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  surface.setIndex(faces);surface.computeVertexNormals();
  const base=new T.Mesh(surface,new T.MeshStandardMaterial({...asphalt(),roughness:1}));
  base.receiveShadow=true;base.name='会议中心 · 雨后广场';parent.add(base);
  ground.length=faces.length=colors.length=uv.length=0;
  grass(turf,0x84824d);
  grass([[-33.65,-294],[-31.6,-294],[-38.2,-220],[-43.5,-156.5],[-48,-156.5],[-42,-220]],0x9f9056);
  grass([[62.1,-293.6],[64,-293.6],[64,-186],[62.8,-187.3],[61.7,-191.5]],0x657243);
  for(let i=0;i<11;i++){
    const z=-281+i*11.9;
    tree(-34-(z+281)*.086,z,5.4+rand()*2.1,'street');
    if(i<8)tree(62.94,z,6.2+rand()*2.5,'street');
  }
  for(const [x,z,h] of [[54,-171,7.6],[57.2,-162.6,4.9],[45,-163.4,4.2],[33.4,-180.8,3.15]])tree(x,z,h);
  for(let i=0;i<78;i++){
    const a=i*2*PI/78;
    tree(49.7+(8.7+rand()*2.4)*cos(a),-164.7+(4.3+rand()*.97)*sin(a),.86+rand()*.93,'shrub');
  }
  for(let i=0;i<28;i++)tree(41.7+rand()*15.7,-168+rand()*6.6,1.2+rand()*1.5,'shrub');
  const palette=[0xf2f1ea,0xf6f8f7,0xe4e8ea,0xdddcd9,0xf9f9f5,0xc2c9cc,0xb3bdc6,0x535962,0x30373f,0x232829,0x212428,0x14191d,0x111d24,0x5c6368,0x94999c];
  function vehicle(x,z,sign,tint){
    const suv=rand()<.34, a=(sign<0?PI:0)+(rand()-.5)*.044;
    const w=.939+rand()*.086,d=.91+rand()*.126;
    const basis=mat(x,grade+.005,z,d,1,w,a);
    const local=(u,h,v,sx,sy,sz)=>basis.clone().multiply(mat(u,h,v,sx,sy,sz));
    cars[+suv].push([basis,tint]);
    shadows.push([local(0,.022,0,5.75,1,2.98),0x151a1a]);
    for(const s of [-1,1]){
      for(const u of [-1.42,1.46]){
        const wheel=local(u,.332,.86*s,.66,.66,.235);tires.push([wheel,0x1c2021]);
        hubcaps.push([local(u,.332,.984*s,.407,.407,.026),0xb5b8ba]);
      }
      props.push([local(2.24,.64,.57*s,.12,.123,.38),0xe5ece7]);
      props.push([local(-2.27,.74,.55*s,.081,.121,.434),0xa71e22]);
      props.push([local(.73,1,.948*s,.19,.1,.21),tint]);
    }
    props.push([local(0,.23,0,3.96,.17,1.73),0x1a2025]);
    props.push([local(2.293,.49,0,.04,.137,.7),0x222a2e]);
    props.push([local(-2.30,.53,0,.034,.145,.42),0x4c7584]);
  }
  const pitch=2.62, north=-182, south=north+pitch*10;
  for(let j=0;j<3;j++){
    const middle=-20.4+20.9*j;
    for(const side of [-1,1]){
      const x=middle+side*5.98;
      for(const k of [-1,1])line(x+k*2.68,north,x+k*2.68,south);
      for(let i=0;i<=10;i++)line(x-2.68,north+i*pitch,x+2.68,north+i*pitch);
      for(let i=0;i<10;i++){
        if(rand()<.057)continue;
        const special=j===1&&side<0&&i===4?0xb13828:j===2&&side<0&&i===8?0xc17730:j===2&&side>0&&i===8?0x972939:j===2&&side<0&&i===0?0x3192b3:0;
        vehicle(x+rand()*.24-.12,north+pitch*(i+.5)+rand()*.18-.09,rand()>.18?-side:side,special||palette[Math.floor(rand()*palette.length)]);
      }
    }
    for(let i=0;i<4;i++)line(middle,-181.7+i*6.6,middle,-178.1+i*6.6,.128,yellow);
    for(const dir of [-1,1]){
      const x=middle+dir*1.49,z=-181;
      line(x,z-dir*1.24,x,z+dir*1.24,.151);
      line(x-.34,z+dir*.39,x,z+dir*1.24,.18);
      line(x+.34,z+dir*.39,x,z+dir*1.24,.18);
    }
    if(j<2){
      const x=middle+10.35;
      grass([[x-1.46,north],[x+1.46,north],[x+1.46,south],[x-1.46,south]],0x727347);
      for(let l=0;l<4;l++)tree(x+(rand()-.5)*.6,north+3+l*6.4,5.3+rand()*2.12,'street');
      for(let l=0;l<14;l++)tree(x+(rand()-.5)*1.6,north+1+l*1.73,.64+rand()*.3,'shrub');
    }
  }
  // Long empty bays on the western edge are visible in the photograph.
  for(let i=0;i<8;i++){
    const z=-209+3.16*i;
    line(-37.8-(z+209)*.087,z,-25.6,z,.145);
  }
  line(-25.6,-209,-25.6,-186.88,.145);
  for(let j=0;j<17;j++)line(58.1,-286+j*5.3,58.1,-284+j*5.3,.15,yellow);
  for(let j=0;j<15;j++){
    const a=-1.26+j*.114;
    line(13.64-46.3*cos(a),-247.54+46.3*sin(a),13.64-46.3*cos(a+.045),-247.54+46.3*sin(a+.045),.14,yellow);
  }
  line(-41.2,-183.4,30,-183.4,.17,0xa7a596);
  line(61.6,-287,61.6,-192,.18);
  line(61.6,-192,62.7,-188,.18);line(62.7,-188,67.8,-185,.18);
  // Slim fence, guard kiosk and a raised entry arm.
  function fence(x0,x1){
    for(let x=x0;x<x1;x+=.83)box(x,grade,-156.42,.051,1.11,.052,0x3f463b);
    for(const y of [.42,1.17])box((x0+x1)/2,y,-156.42,x1-x0,.049,.061,0x44483d);
  }
  fence(-44,-4.3);fence(4.4,59.5);
  box(62.2,grade,-182.57,2.34,.19,2.49,0xaba79a);
  box(62.2,.36,-182.57,1.84,1.03,2.17,0x606566);
  box(62.2,1.39,-182.57,1.79,1.36,2.09,0x344348);
  for(const s of [-1,1])for(const j of [-1,1])box(62.2+s*.86,1.38,-182.57+j*1.03,.061,1.43,.061,0x85868a);
  box(62.2,2.75,-182.57,2.17,.23,2.57,0x6c7372);
  box(60.45,grade,-181.08,.38,1,.36,0xdec262);
  box(60.45,1.01,-178.48,.088,.135,5.04,white);
  for(let j=0;j<6;j++)box(60.45,1.04,-180.6+j*.81,.1,.135,.37,0xaa4539);
  for(const x of [-32,30.87,60.8])for(const z of [-184,-159]){
    box(x,.17,z,.117,4.85,.117,0xbabeba);
    box(x,4.96,z,.69,.173,.266,white);
  }
  const lawn=new T.BufferGeometry();
  lawn.setAttribute('position',new T.Float32BufferAttribute(ground,3));lawn.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  lawn.setIndex(faces);lawn.computeVertexNormals();
  const green=new T.Mesh(lawn,new T.MeshLambertMaterial({vertexColors:true}));
  green.name='停车场 · 绿岛';green.receiveShadow=true;parent.add(green);
  function draw(name,geo,rows,material,cast=true){
    if(!rows.length)return;
    const mesh=new T.InstancedMesh(geo,material,rows.length);
    for(let i=0;i<rows.length;i++){
      const [matrix,color]=rows[i];mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,new T.Color(color));
    }
    mesh.name='停车场 · '+name;mesh.castShadow=cast;mesh.receiveShadow=true;parent.add(mesh);
  }
  const trim=new T.MeshLambertMaterial();
  draw('护栏与细部',new T.BoxGeometry(),props,trim);
  draw('标线',new T.BoxGeometry(),paint,trim,false);
  const steel=new T.MeshLambertMaterial({side:T.DoubleSide,vertexColors:true});
  draw('轿车',bodyShape(false),cars[0],steel);draw('SUV',bodyShape(true),cars[1],steel);
  const wheel=new T.CylinderGeometry(.5,.5,1,10).rotateX(PI/2);
  draw('轮胎',wheel,tires,trim);draw('轮毂',wheel,hubcaps,new T.MeshStandardMaterial({roughness:.41,metalness:.45}));
  const ao=new Uint8Array(64*64*4);
  for(let y=0;y<64;y++)for(let x=0;x<64;x++){
    const i=4*(x+y*64);ao[i]=ao[i+1]=ao[i+2]=255;
    ao[i+3]=min(1,max(0,(1.09-Math.hypot((x-32)/32,(y-32)/32)) *2.7))*180;
  }
  const map=new T.DataTexture(ao,64,64);map.magFilter=T.LinearFilter;map.needsUpdate=true;
  draw('接触阴影',new T.PlaneGeometry().rotateX(-PI/2),shadows,new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}),false);
  return {cars:shadows.length,plants:trees.length-start};
}
