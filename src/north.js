// North-facing context, matched to the supplied conference-centre photo.
// Coordinates are in the same rotated metre frame as the OpenStreetMap shapes.
// Roof profiles, facade patterns and unrecorded heights are visual estimates.
import * as T from 'three/webgpu'

const {sin,cos,PI,min,max,round,hypot,abs}=Math
const stone=0xddd9cc, ivory=0xeceade, ash=0xb9b6ab, dark=0x354149
const pane=0x526573, edging=0xc5c7c5, slate=0x767875

class Batch {
  p=[];idx=[];c=[];uv=[]
  face(points,hex,u=1,v=1){
    const col=new T.Color(hex),k=this.p.length/3
    this.p.push(...points.flat())
    for(let i=0;i<points.length;i++)this.c.push(col.r,col.g,col.b)
    this.idx.push(k,k+1,k+2);this.uv.push(0,0,u,0,u,v)
    if(points.length===4){this.idx.push(k,k+2,k+3);this.uv.push(0,v)}
  }
  box(x,y,z,w,h,d,col){
    const a=x-w*.5,b=x+w*.5,l=z-d*.5,r=z+d*.5,t=y+h
    const p=[[a,y,r],[b,y,r],[b,y,l],[a,y,l]]
    for(let i=0;i<4;i++){
      const u=p[i],v=p[(i+1)%4]
      this.face([u,v,[v[0],t,v[2]],[u[0],t,u[2]]],col)
    }
    this.face([[a,t,r],[b,t,r],[b,t,l],[a,t,l]],col)
  }
  beam(a,b,r,col){
    const p=new T.Vector3(...a),q=new T.Vector3(...b),axis=q.clone().sub(p).normalize()
    const u=axis.clone().cross(abs(axis.y)>.99?new T.Vector3(1,0,0):new T.Vector3(0,1,0)).normalize().multiplyScalar(r)
    const v=axis.clone().cross(u)
    const pt=(base,i)=>base.clone().addScaledVector(u,cos(i*PI/2)).addScaledVector(v,sin(i*PI/2)).toArray()
    for(let i=0;i<4;i++)this.face([pt(p,i),pt(p,i+1),pt(q,i+1),pt(q,i)],col)
  }
  add(parent,name,map=null){
    const g=new T.BufferGeometry()
    for(const [name,arr,n] of [['position',this.p,3],['color',this.c,3],['uv',this.uv,2]])
      g.setAttribute(name,new T.Float32BufferAttribute(arr,n))
    g.setIndex(this.idx);g.computeVertexNormals()
    const m=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,map,side:T.DoubleSide}))
    m.name=name;m.castShadow=m.receiveShadow=true;parent.add(m)
    return this.idx.length/3
  }
}

function windows(rand,office) {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=512
  const c=canvas.getContext('2d')
  function paint(x,y,w,h,col){c.fillStyle=col;c.fillRect(x,y,w,h)}
  paint(0,0,512,512,office?'#a8b6b9':'#e3ddce')
  for(let y=0;y<512;y+=64)for(let x=0;x<512;x+=64){
    const a=office?2:9,b=office?3:12,d=64-2*a
    paint(x+a-2,y+b-2,d+4,50-b+4,office?'#23313a':'#bfb7a8')
    paint(x+a,y+b,d,50-b,['#384750','#364049','#49555c','#526170','#63727c'][Math.floor(rand()*5)])
    if(rand()>.57)paint(x+a,y+b,d*.37,50-b,rand()>.5?'#909792':'#767974')
    for(let i=1;i<4;i++)paint(x+a+d*i/4,y+b,1.5,50-b,office?'#7b838a':'#a4a29a')
    paint(x+a,y+b+9,d,1.5,'#879297')
    paint(x+1,y+50,62,4,office?'#45525d':'#c6c3b9')
    paint(x,y+60,64,2,office?'#2c3a43':'#b3aa9c')
  }
  const t=new T.CanvasTexture(canvas)
  t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4
  return t
}

export function buildNorth(parent,geo,ground,trees,seed=1166){
  let state=(seed+2197)>>>0
  const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)
  const solids=new Batch(),homes=new Batch(),glass=new Batch()
  const box=(...args)=>solids.box(...args),beam=(...args)=>solids.beam(...args)
  const excluded=[]
  function clear(x,z,w,d){excluded.push([x,z,w*.5+1,d*.5+1])}
  function facade(batch,x,y,z,w,h,d,col,bay=4,floor=3.2) {
    const p=[[x-w/2,z+d/2],[x+w/2,z+d/2],[x+w/2,z-d/2],[x-w/2,z-d/2]]
    for(let i=0;i<4;i++){
      const [a,b]=p[i],[c,e]=p[(i+1)%4]
      batch.face([[a,y,b],[c,y,e],[c,y+h,e],[a,y+h,b]],col,
        max(1,round(hypot(a-c,b-e)/bay))/8,max(1,round(h/floor))/8)
    }
    box(x,y+h,z,w+.28,.36,d+.28,ash);clear(x,z,w,d)
  }
  function roof(x,y,z,w,d,h,col,hip=0) {
    const a=x-w/2,b=x+w/2,l=z-d/2,r=z+d/2,t=y+h
    const p=[a,y,r],q=[b,y,r],s=[b,y,l],v=[a,y,l],m=[a+hip,t,z],n=[b-hip,t,z]
    solids.face([p,q,n,m],col);solids.face([v,m,n,s],col)
    solids.face([p,m,v],hip?slate:ash);solids.face([s,n,q],hip?slate:ash)
    box(x,t-.08,z,w-hip*2,.19,.31,edging)
  }
  function residence(x,z,w,d,h){
    const y=ground(x,z),t=y+h
    facade(homes,x,y-.8,z,w,h+.8,d,rand()>.5?0xf4e7d8:0xf7f4ed)
    for(let i=0;i<=round(w/11);i++){
      const a=x-w/2+w*i/round(w/11)
      box(a,y-.4,z+d/2,.83,h+.65,1.35,stone)
    }
    for(let i=6;i<h-2;i+=10)box(x,y+i,z,w+.65,.33,d+.95,ivory)
    box(x,t-.44,z,w+.85,.51,d+1.17,ivory)
    roof(x,t+.36,z,w+1.4,d+1.6,2.55,0x727471,min(w*.22,6))
    for(let i=-1;i<=1;i+=2){
      box(x+w*i*.25,t,z-1,4.5,3.45,4.25,stone)
      box(x+w*i*.25,t+3.45,z-1,4.8,.32,4.6,slate)
    }
  }
  let removed=0
  geo.buildings=geo.buildings.filter(({points,h})=>{
    const xs=points.map(p=>p[0]),zs=points.map(p=>p[1])
    const w=max(...xs)-min(...xs),d=max(...zs)-min(...zs)
    const x=(max(...xs)+min(...xs))*.5,z=(max(...zs)+min(...zs))*.5
    if(x< -155&&x> -362&&z< -398&&z> -790&&h===66){
      residence(x,z,w-1,min(16,d),z> -535?32+rand()*3:48+rand()*10)
    }else if(x> -100&&x<20&&z< -422&&z> -743){
      // Low, staggered rows just beyond Yuhangtang Road.
      const y=ground(x,z),n=max(1,round(d/15)),depth=d/n
      for(let j=0;j<n;j++){
        const b=z-d*.5+depth*(j+.5),height=9+rand()*4
        const width=min(w-1,28),a=x+rand()*1.8-.9
        facade(homes,a,y-.8,b,width,height+.8,depth-.85,0xf4f6f0,3.6,3.5)
        box(a,y+height,b,width+.66,.3,depth-.35,slate)
        roof(a,y+height+.42,b,width+.72,depth-.25,1.6+rand()*.95,
          [0xa4a39c,0x999b99,0x858888][Math.floor(rand()*3)])
        box(a-width*.25,y+height+.8,b,2.4,2.2,2.3,ash)
        box(a,y+3.7,b+depth*.5,width+.25,.28,1.2,dark)
      }
    }else if((x>90&&x<156&&z< -599&&z> -825)||
             (x>124&&x<233&&z> -528&&z< -419)||
             (x>80&&x<140&&z< -345&&z> -395&&w>150)||
             (x> -235&&x< -50&&z< -970&&z> -1070)){
      // The photo shows an open intersection within the cross-shaped outline.
    }else return true
    removed++
    return false
  })
  for(let i=0;i<4;i++)residence(-209+i*46,-1015,43,15,60+rand()*7)

  // The pale athletic hall has a single transverse ridge, a recessed dark
  // gable window and seam caps wrapping over the folded zinc roof.
  {
    const x=199,z=-473,y=ground(x,z),h=y+24.5
    clear(x,z,88,80)
    box(x,y-.85,z,84,25.35,75,ivory)
    box(x,y+5.25,z+37.62,76,4.3,1.1,dark)
    box(x,y+11.8,z+37.62,77,5.3,1.1,pane)
    box(x,y+15.8,z+38,86,7.9,2.6,stone)
    for(let i=-2;i<=2;i++)box(x+i*19.5,y,z+38,2.7,19,3.4,ivory)
    for(const s of [-1,1]){
      const a=x+s*42.1
      box(a,y+3.4,z,.64,20.65,72.5,dark)
      solids.face([[a+s*.35,h,z-36.24],[a+s*.35,h,z+36.24],[a+s*.35,h+8.6,z]],dark)
      for(let i=-11;i<=11;i++){
        const cap=8.2*(1-abs(i/12))
        box(a+s*.7,y+3,z+i*3,.82,21+cap,.48,0x78828a)
      }
    }
    roof(x,h,z,88,80,9,0xd6d2c8)
    for(let i=-4;i<=4;i++){
      const a=x+11*i
      for(const s of [-1,1]){
        beam([a,h+.15,z+s*40],[a,h+9.15,z],.49,dark)
        beam([a+.48,h+.24,z+s*40],[a+.48,h+9.24,z],.36,edging)
      }
    }
    box(x,h-.25,z+40,88,.88,.91,dark)
    facade(homes,131,y-.7,-536,40,12,14,0xf3f4f4)
  }
  // West grandstand, terraced seating, capped cantilever canopy and lattice
  // floodlight arrays. The mapped grass pitch occupies the centre of the loop.
  {
    const x=194,z=-698,y=ground(x,z)
    clear(x,z,151,192)
    const oval=(rx,rz,dy,col)=>{
      for(let i=0;i<64;i++){
        const end=j=>{const a=2*PI*j/64;return [x+rx*cos(a),y+dy,z+rz*sin(a)]}
        solids.face([[x,y+dy,z],end(i),end(i+1)],col)
      }
    }
    oval(70,94,.27,0xb2654d);oval(62,86,.35,0x77965b)
    for(let i=0;i<14;i++){
      const q=z+(i-7)*8,t=y+.61
      solids.face([[x-36,t,q+8],[x+36,t,q+8],[x+36,t,q],[x-36,t,q]],i%2?0x719553:0x65894d)
    }
    for(const s of [-1,1]){
      box(x+36*s,y+.63,z,.22,.04,112,ivory);box(x,y+.63,z+56*s,72,.04,.22,ivory)
    }
    box(x,y+.63,z,72,.04,.22,ivory)
    box(106,y-1,z,18,18,126,stone)
    box(96.14,y+12,z,2,4.4,119,pane)
    for(let k=0;k<15;k++){
      // Each tread and riser has a single outer face. Adjacent solid boxes
      // otherwise duplicate a 120 m long wall through nearly every step.
      const a=115+k*1.28-.64,b=a+1.28,t=y+16-k*.86,r=z+60,l=z-60
      const col=k%3?0x668471:0xb3b8a0
      solids.face([[a,t,r],[b,t,r],[b,t,l],[a,t,l]],col)
      const bottom=k===14?y:t-.86
      solids.face([[b,bottom,r],[b,bottom,l],[b,t,l],[b,t,r]],col)
      for(const side of [l,r])solids.face([[a,y,side],[b,y,side],[b,t,side],[a,t,side]],col)
    }
    for(let i=-6;i<=6;i++){
      const a=z+i*10
      beam([99,y+16,a],[98,y+33,a],.49,ivory)
      beam([98,y+33,a],[135,y+29,a],.35,edging)
      beam([98,y+25,a],[135,y+29,a],.39,ivory)
      beam([98,y+25,a],[116,y+30,a],.22,ivory)
      if(i<6)solids.face([[96,y+25,a],[136,y+29,a],[136,y+29,a+10],[96,y+25,a+10]],0xfaf7ee)
    }
    for(const a of [135,254])for(const b of [-764,-629]){
      beam([a,y,b],[a,y+46,b],.6,0x9fa6a5)
      box(a,y+42,b,10,.24,.64,slate)
      for(let j=0;j<3;j++)for(let i=-4;i<=4;i++){
        box(a+i*1.18,y+42+j*1.36,b,1.05,1.15,.75,dark)
        box(a+i*1.18,y+42.16+j*1.36,b+.45,.8,.78,.23,ivory)
      }
    }
  }
  // Recessed office tower east of Liangmu Road. Curved aluminium returns
  // connect the podium's horizontal courses to the tall vertical fins.
  {
    const x=185,z=-276,w=43,d=47,y=ground(x,z)
    facade(glass,x,y,z,w,89,d,0xb3bdc1,2.5,4.2)
    box(x,y+89,z,18,3.9,25,slate)
    facade(glass,x-4,y-.55,z,w+20,11,d+29,0xa2aaaf,3,3.75)
    for(let j=0;j<7;j++)box(x-4,y+2+j*1.4,z,w+21,.24,d+30,edging)
    for(let i=0;i<=21;i++){
      const v=z-d/2+i*d/21
      box(x-w/2-.3,y+15,v,.83,74.6,.24,edging)
      const curve=a=>[x-w/2-5.25+4.95*cos(a),y+15-4.95*sin(a),v]
      for(let j=0;j<6;j++)beam(curve(j*PI/12),curve((j+1)*PI/12),.22,edging)
      beam(curve(PI/2),[x-w/2-14,y+10.05,v],.21,edging)
    }
    for(let i=0;i<=18;i++)box(x-w/2+i*w/18,y+10.5,z+d/2+.23,.24,79.2,.61,edging)
    box(x,y+89.1,z,w+.74,.85,d+.83,edging)
  }
  // Replant the public frontage and the riverside strip in the photograph.
  for(let i=trees.length-1;i>=0;i--){
    const {x,z}=trees[i]
    if(z< -240&&excluded.some(([a,b,w,d])=>abs(x-a)<w&&abs(z-b)<d))trees.splice(i,1)
  }
  for(let k=0;k<2;k++)for(let i=0;i<46;i++){
    const x=-255+6.4*i+rand()*2,z=-404-k*7+rand()*2
    trees.push({x,z,y:ground(x,z)-.06,h:7+rand()*4,type:'far'})
  }
  for(let i=0;i<39;i++){
    const z=-397-i*8.2
    for(const s of [-1,1]){
      const x=87+(z+397)*.185+24*s
      if(excluded.some(([a,b,w,d])=>abs(x-a)<w&&abs(z-b)<d))continue
      trees.push({x,z,y:ground(x,z)-.06,h:7+rand()*4,type:'far'})
    }
  }
  const triangles=solids.add(parent,'北区 · 屋顶与体育场')+
    homes.add(parent,'北区 · 住宅与街巷',windows(rand,false))+
    glass.add(parent,'北区 · 办公楼',windows(rand,true))
  return {removed,triangles,batches:3}
}
