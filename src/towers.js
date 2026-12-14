import * as T from 'three/webgpu'
import {attribute,cameraPosition,cameraViewMatrix,normalWorldGeometry,positionWorld,texture,uv,vec3,float,mix,reflect,smoothstep} from 'three/tsl'

// Site frame in metres. The small offsets between the two wings are intentional.
export const plan = [
  {id:'A', x:0,z:-87.5,w:86.2,d:22.2,roof:93.4,side:-1},
  {id:'B', x:0,z: 87.5,w:86.2,d:22.2,roof:93.4,side:1},
  {id:'C1',x:32.6,z:-39.2,w:21,d:58.4,roof:62.2},
  {id:'C2',x:32.6,z:37.8,w:21,d:58.4,roof:62.2},
  {id:'D1',x:-33.5,z:-32.3,w:19.4,d:41.8,roof:91.5},
  {id:'D2',x:-33.5,z:30.9,w:19.4,d:41.8,roof:91.5}
]
const V=T.Vector3
function paint(w,h,draw){
  const c=document.createElement('canvas'); c.width=w;c.height=h;draw(c.getContext('2d'),w,h)
  const map=new T.CanvasTexture(c);map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=8
  return map
}
function windows(rand){
  // Luminance, occupancy and pane slope share a mip-filtered texture.
  return paint(2048,2048,(g,W,H)=>{
    const rect=(x,y,w,h,style)=>{g.fillStyle=style;g.fillRect(x,y,w,h)}
    const rgb=(light,lit,slope)=>'rgb('+[light,lit,slope].map(Math.round).join(',')+')'
    for(let f=0;f<8;f++){
      const y=f*256
      let lit=0,base
      for(let i=0;i<32;i++){
        const x=i*64
        if(i%3===0){lit=rand()>.69?27+rand()*196:0;base=168+rand()*56}
        const v=base+rand()*28-14, slope=rand()*255
        rect(x,y,64,256,rgb(v,lit*(.6+.4*v/234),slope))
        rect(x,y+181,64,75,rgb(v*.74,0,slope))
        rect(x,y+2,64,13,rgb(v*.54,0,slope))
        if(rand()<.24){
          const roll=15+rand()*107
          rect(x,y+15,64,roll,rgb(v+25,lit*.42,slope))
          for(let k=17;k<roll+13;k+=4)rect(x,y+k,64,1,rgb(v-20,lit*.45,slope))
        }
        if(i%3===0){
          for(const h of [64,137])rect(x,y+h,64,2,'rgb(59,0,128)')
          if(rand()>.83){
            rect(x+2,y+65,59,74,rgb(110,1,12))
            rect(x+1,y+127,62,10,'rgb(23,0,128)')
            rect(x+1,y+128,62,2,'rgb(210,0,128)')
          }
        }
        rect(x,y+182,64,2,'rgb(45,0,128)')
        rect(x,y,2.2,256,'rgb(38,0,128)')
        rect(x+2.2,y,1,256,'rgb(231,0,128)')
        rect(x,y+249,64,7,'rgb(52,0,128)')
      }
    }
  })
}
function glazing(atlas,sky,evening){
  const glass=new T.MeshLambertNodeMaterial()
  const panes=texture(atlas,uv()), info=attribute('pane','vec3')
  const eye=positionWorld.sub(cameraPosition).normalize()
  const normal=normalWorldGeometry
  const offset=panes.b.sub(.5).mul(.005)
  const N=normal.add(vec3(normal.z.mul(offset),offset.mul(.68),normal.x.mul(offset))).normalize()
  const ray=reflect(eye,N)
  glass.normalNode=N.transformDirection(cameraViewMatrix)
  const F=float(1).sub(eye.dot(N).abs()).pow(4)
  const trans=panes.r.pow(1.26).mul(info.x)
  const upper=smoothstep(0,91,positionWorld.y)
  const tint=mix(vec3(.57,.85,.95),vec3(.4,.75,.94),upper)
  const skyLayer=sky(ray).mul(tint).mul(F.mul(.38).add(.34))
  // Directional glass substrate and interior emissive strips are independent
  // of the screen-space term, including when a foreground object leaves view.
  const coating=mix(vec3(.013,.045,.068),vec3(.026,.115,.201),upper)
  glass.colorNode=vec3(.038,.101,.152).mul(trans)
  glass.emissiveNode=skyLayer.add(coating.mul(evening.mul(-.68).add(1))).mul(trans)
    .add(vec3(1,.58,.245).mul(panes.g).mul(evening.mul(1.06).add(.014)).mul(info.y))
  return glass
}
export function buildTowers(parent,trees,seed,sky,evening){
  let state=seed>>>0
  const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)
  const boxes=[],pos=[],uvs=[],idx=[],params=[]
  function box(x,y,z,w,h,d,color,quat){
    if(Math.min(w,h,d)<=.001)return
    boxes.push({x,y,z,w,h,d,color,quat})
  }
  function brace(p,q,r,c){
    const a=new V(...p),v=new V(...q).sub(a),mid=a.addScaledVector(v,.5)
    box(mid.x,mid.y,mid.z,r,v.length(),r,c,new T.Quaternion().setFromUnitVectors(new V(0,1,0),v.normalize()))
  }
  const silver=0xd7dcdb, trim=0xaebcc2,dark=0x31414a,stone=0x918e85
  function plane(x,z,dx,dz,L,bot,top,tint=1,lit=1){
    const i=pos.length/3, a=x-dx*L/2,b=z-dz*L/2,c=x+dx*L/2,d=z+dz*L/2
    pos.push(a,bot,b,c,bot,d,c,top,d,a,top,b)
    const u=Math.floor(rand()*32)/32,u1=u+Math.max(1,Math.round(L/1.22))/32
    const v=Math.floor(rand()*8)/8,v1=v+1/8
    uvs.push(u,v,u1,v,u1,v1,u,v1)
    idx.push(i,i+1,i+2,i,i+2,i+3)
    for(let j=0;j<4;j++)params.push(tint,lit,1)
  }
  // Rectangles of one level -> subtract shared edges before framing and glazing.
  function level(rects,y,y2,kind,band=true){
    for(const r of rects){
      const [x,z,w,d]=r
      for(const [dx,dz] of [[1,0],[0,1],[-1,0],[0,-1]]){
        const nx=-dz,nz=dx, L=dx?w:d, dep=dx?d:w
        const ox=x+nx*dep/2,oz=z+nz*dep/2
        let visible=[[-L/2,L/2]]
        for(const s of rects)if(s!==r){
          const [a,b,c,e]=s
          if(Math.abs((a-ox)*nx+(b-oz)*nz-(dx?e:c)/2)>.001)continue
          const m=(a-ox)*dx+(b-oz)*dz, h=(dx?c:e)/2
          visible=visible.flatMap(([l,u])=>[[l,Math.min(u,m-h)],[Math.max(l,m+h),u]]).filter(([l,u])=>u-l>.01)
        }
        for(const [l,u] of visible){
          const span=u-l,ax=ox+dx*(u+l)/2,az=oz+dz*(u+l)/2
          const horizontal=(yy,ww,hh,dd,offset,col,along=0)=>box(ax+nx*offset+dx*along,yy,az+nz*offset+dz*along,dx?ww:dd,hh,dx?dd:ww,col)
          const base=kind==='base',recess=kind==='recess'
          plane(ax,az,dx,dz,span,y,y2,r[4]??(recess?.68:base?.59:1),kind==='cap'?0:1)
          if(band){
            horizontal(y+.025,span+.22,base?.55:.265,base?.66:.41,.04,base?stone:silver)
            horizontal(y-.167,span+.14,.092,.32,.02,dark)
          }
          const n=Math.max(1,Math.round(span/(base?6.6:8.2)))
          for(let k=0;k<=n;k++){
            const edge=k===0||k===n
            if(!edge&&!base&&recess)continue
            const width=base?.68:edge?.19:.095
            horizontal((y+y2)/2,width,y2-y,base?.62:.21,base?.18:.025,base?stone:edge?trim:dark,span*(k/n-.5))
          }
        }
      }
    }
  }
  function rooftop(b){
    const {x,z,w,d,roof}=b, y=roof-1.6
    box(x,y-.34,z,w-.25,.68,d-.25,0x879498)
    for(const s of [-1,1]){
      box(x,y+.79,z+s*(d/2-.18),w-.61,.01+1.6,.25,0x677982)
      box(x+s*(w/2-.18),y+.79,z,.25,.01+1.6,d-.12,0x677982)
      box(x,roof+.045,z+s*(d/2-.16),w+.18,.11,.52,silver)
      box(x+s*(w/2-.16),roof+.045,z,.52,.11,d-.84,silver)
    }
    const alongX=w>d,L=Math.max(w,d)
    function block(a,b,h,len,width,height,c){
      box(x+(alongX?a:b),y+h+height/2,z+(alongX?b:a),alongX?len:width,height,alongX?width:len,c)
    }
    for(const s of [-1,1]){
      block(0,s*6.6,0,L-3,.5,.37,0x536062)
      block(0,s*6.6,.37,L-3,.28,.075,0xbfc9c9)
      block(s*(L*.5-4),0,0,4.3,8,1.15,0x76868a)
    }
    block(0,.8,0,L*.39,9,2.35,0x536872)
    block(0,.8,2.35,L*.39+.32,9.32,.23,0xd1d6d4)
    for(let i=0;i<Math.floor(L*.37/2.1);i++){
      block(-L*.18+1+i*2.1,-1,2.59,1.9,3,.2,0x93a2a6)
    }
    for(let s of [-1,1])for(let i=0;i<Math.floor(L*.19/2.7);i++)for(let j=0;j<3;j++){
      const u=s*(L*.212+1.15+2.7*i),v=j*3.2-3.4
      block(u,v,0,2.2,2.65,1.22,0xc2cbcc)
      block(u,v,1.22,1.74,2,.12,0x4a5659)
      for(let k=-2;k<=2;k++)block(u+k*.32,v,1.345,.05,2.05,.04,trim)
    }
    for(const s of [-1,1])block(s*L*.445,-6,0,.094,.094,3.36,silver)
  }
  for(const b of plan){
    const {x,z,w,d,side:s,roof,id}=b, base=[x,z,w,d]
    
    const heights=[.36,5.37,9.72]
    while(heights.at(-1)+4.2<roof-2.1)heights.push(heights.at(-1)+4.2)
    heights.push(roof)
    for(let i=0;i<heights.length-1;i++){
      const y=heights[i],end=heights[i+1],lobby=i<2,cap=end===roof
      const recession=!!s&&(i===14||i===15)
      let rects=[base]
      if(s&&i>=2&&i<14){
        const front=z+s*(d-7.6)/2
        rects=[[x,z-s*3.8,w,d-7.6],[(-43.1-23.5)/2,front,19.6,7.6],[(-12+43.1)/2,front,55.1,7.6]]
        if(i%2===0){
          box(-17.75,y+.15,front,11.6,.43,7.88,stone)
          box(-17.75,y+.64,front+s*3.72,11.56,.94,.18,trim)
          box(-17.75,y+1.13,front+s*3.75,11.6,.075,.21,dark)
          for(let k=0;k<5;k++)trees.push({x:-22+k*2,z:front+s*2.65,y:y+.4,h:1.47+rand()*.73,type:'shrub'})
        }
      }
      if(recession)rects=[[x,z,w-1.55,d-1.55]]
      if(s&&(i===14||i===16))box(x,y,z,w+.3,.41,d+.3,trim)
      if(id[0]==='D'&&y>75){
        if(id==='D2')continue
        rects=[[-33.5,-.7,19.4,105]]
        // The continuous atrium slab below already spans this opening.
      }
      level(rects,y,end,lobby?'base':recession?'recess':cap?'cap':'shaft',!recession||i===14)
    }
    rooftop(b)
    if(s){
      for(let face of [-1,1]){
        const z0=z+face*(d/2+2.16)
        box(2,5.34,z0,20,.48,4.68,0x52636b)
        box(2,5.55,z0,20.2,.14,4.98,trim)
        for(let k=-1;k<=1;k+=2)box(2+k*8,2.82,z0+face*(s===face?.42:1.5),.38,4.94,.38,silver)
      }
    }else{
      for(let face of [-1,1]){
        const xx=x+face*(w/2+1.66)
        box(xx,5.2,z,4.1,.45,15.5,0x5c696f)
        box(xx,5.49,z,4.26,.14,15.7,trim)
        for(let k=-1;k<=1;k+=2)box(xx+face*1.42,2.8,z+k*6,.38,4.85,.38,silver)
      }
    }
  }
  // Upper western atrium, open truss links and the paired, shallow eastern bridges.
  box(-33.5,90.92,-.7,19.12,1.1,21.2,0x829198)
  box(-33.5,77.13,-.7,19.12,1.12,21.2,0x66757b)
  for(let k=0;k<5;k++){
    const y=13.2+k*12.6
    box(-33.5,y,-.7,17.85,1.08,21.24,0x607780)
    for(const s of [-1,1]){
      const x=-33.5+s*8.86
      box(x,y+.66,-.7,.22,1.28,21.25,0x8faeba)
      box(x,y+1.35,-.7,.25,.12,21.38,silver)
      for(const j of [-1,1])brace([x,y+.4,-.7],[x,y+12.2,-.7+j*10.5],.52,trim)
    }
  }
  for(const s of [-1,1])for(let i=0;i<7;i++){
    const y=9.4+8.4*i,z1=s>0?67:68.4,len=76.45-z1,z=s*(z1+len/2)
    box(32.9,y,z,16.65,.66,len,0x70828b)
    for(let j of [-1,1]){
      box(32.9+j*8.14,y+.8,z,.19,1.07,len-.14,0x8cabb7)
      box(32.9+j*8.14,y+1.34,z,.23,.09,len,silver)
      for(let k=0;k<3;k++)trees.push({x:32.9+j*6.7,z:z-2.2+k*2.2,y:y+.35,h:1.45+rand()*.58,type:'shrub'})
    }
  }
  const atlas=windows(rand)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2))
  g.setAttribute('pane',new T.Float32BufferAttribute(params,3))
  g.setIndex(idx); g.computeVertexNormals()
  const windowsMesh=new T.Mesh(g,glazing(atlas,sky,evening))
  const metal=new T.MeshLambertMaterial()
  const frames=new T.InstancedMesh(new T.BoxGeometry(),metal,boxes.length)
  const mat=new T.Matrix4(),q0=new T.Quaternion()
  boxes.forEach(({x,y,z,w,h,d,color,quat},i)=>{
    frames.setMatrixAt(i,mat.compose(new V(x,y,z),quat||q0,new V(w,h,d)))
    frames.setColorAt(i,new T.Color(color))
  })
  frames.name='石材 / 银色横梁 / 设备层'
  windowsMesh.name='蓝色幕墙 / 玻璃竖梃'
  for(const m of [windowsMesh,frames]){m.castShadow=m.receiveShadow=true;parent.add(m)}
  function sign(x,y,z,ry,text,w,h){
    const t=paint(1024,128,(g,W,H)=>{
      g.fillStyle='#35454a'; g.fillRect(0,0,W,H);g.fillStyle='#f4ece0'
      g.font='600 78px "PingFang SC", sans-serif';g.textAlign='center';g.textBaseline='middle'
      g.fillText(text,512,67,975)
    })
    t.colorSpace=T.SRGBColorSpace
    const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:t}))
    m.position.set(x,y,z);m.rotation.y=ry;parent.add(m)
  }
  for(let s of [-1,1]){
    sign(2,5.33,s*103.34,s>0?0:Math.PI,'鼎 创 财 富 中 心   /   '+(s>0?'1166':'B1'),11.8,1.44)
    sign(46.99,5.31,s*38.5,Math.PI/2,'鼎 创 财 富 中 心     1166',11.8,1.44)
  }
  return {members:boxes.length,panes:idx.length/6,triangles:boxes.length*12+idx.length/3}
}
