// The DEM is in metres on a regular, site-aligned lattice. Banks within the
// city are sculpted separately so a bridge still uses the road datum.
import * as THREE from 'three/webgpu'

const {abs, min, max, floor, hypot, sin, cos, PI} = Math
const clamp = (v, a, b) => min(b, max(a, v))
const smooth = (a,b,x) => { const t = clamp((x-a)/(b-a),0,1); return t*t*(3-2*t) }
const extent=1200, span=extent*2
function elevation({n,step,values}) {
  const half=(n-1)*.5, datum=values[half*n+half]
  return (x,z) => {
    const r=hypot(x,z)
    if(r<=400)return 0
    const a=clamp(x/step+half,0,n-1.001),b=clamp(z/step+half,0,n-1.001)
    const i=floor(a),j=floor(b),u=a-i,v=b-j,k=j*n+i
    const h=(values[k]*(1-u)+values[k+1]*u)*(1-v)+(values[k+n]*(1-u)+values[k+n+1]*u)*v
    return (max(1,h)-datum)*smooth(400,1250,r)
  }
}

function polygon(points,closed=true) {
  const p=new Path2D()
  p.moveTo(...points[0])
  for(let i=1;i<points.length;i++)p.lineTo(...points[i])
  if(closed)p.closePath()
  return p
}

function surface(size,worldSpan=span) {
  const c=document.createElement('canvas')
  c.width=c.height=size
  const ctx=c.getContext('2d',{willReadFrequently:true})
  ctx.setTransform(size/worldSpan,0,0,size/worldSpan,size*.5,size*.5)
  ctx.lineJoin=ctx.lineCap='round'
  return ctx
}
function stroke(ctx,p,w,c) {ctx.lineWidth=w;ctx.strokeStyle=c;ctx.stroke(p)}
function fill(ctx,p,c) {ctx.fillStyle=c;ctx.fill(p)}

// One packed, metre-resolution map for water distance, planting zones and
// dry exclusions. The road and building clearances stay off the GPU.
function raster(geo,rand) {
  const mask=surface(span), base=surface(3072)
  const hydro=new Path2D()
  for(const p of geo.water)hydro.addPath(polygon(p))
  const green=new Path2D()
  for(const p of geo.parks)green.addPath(polygon(p))
  const blocks=new Path2D()
  for(const {points} of geo.buildings)blocks.addPath(polygon(points))
  const routes=geo.roads.filter(r=>r.layer>=0 || r.kind==='path').map(r=>({...r,line:polygon(r.points,false)}))

  mask.fillStyle='#000';mask.fillRect(-extent,-extent,span,span)
  fill(mask,green,'#00ff00')
  // Red is a monotone bank proximity field. Full intensity denotes channel.
  for(const [w,i] of [[60,10],[40,30],[26,53],[18,78],[13,100],[9,125],[6,157],[4,188],[2,218]]){
    stroke(mask,hydro,w,'rgb('+i+',255,0)')
  }
  fill(mask,hydro,'#ff0000')
  const packed=mask.getImageData(0,0,span,span).data
  const index=(x,z)=>(clamp(floor(z+extent),0,span-1)*span+clamp(floor(x+extent),0,span-1))*4
  const bank=(x,z)=>packed[index(x,z)]
  mask.fillStyle='#000';mask.fillRect(-extent,-extent,span,span)
  const clearance={primary:14,trunk:17,secondary:12,tertiary:10,minor:8,service:5,path:2.4}
  for(const r of routes)stroke(mask,r.line,(clearance[r.kind]||8)*2,'#fff')
  stroke(mask,blocks,7,'#fff');fill(mask,blocks,'#fff')
  mask.fillStyle='#fff';mask.fillRect(-61,-117,122,234)
  const forbidden=mask.getImageData(0,0,span,span).data
  const zone=(x,z)=>{
    const i=index(x,z)
    if(forbidden[i]>30 || packed[i]>158)return -1
    return packed[i]>5?2:packed[i+1]>100?1:0
  }

  base.fillStyle='#9ba471';base.fillRect(-extent,-extent,span,span)
  const landTint={commercial:'#b3afa2',residential:'#a3aa81',school:'#a6ad78',college:'#a0aa74',university:'#99a478',industrial:'#afa999'}
  for(const {kind,points} of geo.land||[]){
    const p=polygon(points)
    fill(base,p,landTint[kind]||'#a2a678');stroke(base,p,3,'#bcb6a3')
  }
  for(const {points} of geo.buildings){
    const p=polygon(points)
    stroke(base,p,16,rand()<.5?'#bab7ab':'#c0bcaf')
  }
  fill(base,green,'#809c53')
  stroke(base,hydro,26,'#839a55');stroke(base,hydro,12,'#76924c')
  stroke(base,hydro,7,'#6b8047');stroke(base,hydro,3,'#736947')
  fill(base,hydro,'#384d42')
  for(const {kind,line} of routes){
    if(kind==='path')continue
    const width={primary:15,trunk:22,secondary:13,tertiary:11,minor:9,service:5}[kind]||8
    stroke(base,line,width+3,'#b7b4a6')
    stroke(base,line,width,'#939589')
  }
  // Soft, baked contact falloff for buildings beyond the shadow map.
  for(const [w,c] of [[16,.07],[9,.11],[4,.19],[1.8,.28]])stroke(base,blocks,w,'rgba(41,38,29,'+c+')')
  for(const {kind,line,bridge} of routes){
    if(kind!=='path'||bridge)continue
    stroke(base,line,3.7,'#82805f')
    stroke(base,line,2.9,'#c5b593')
  }
  // Fine grain and correlated colour variation across the whole district.
  const size=base.canvas.width, image=base.getImageData(0,0,size,size), pixels=image.data
  const noise=surface(192),n=noise.createImageData(192,192)
  for(let i=0;i<n.data.length;i+=4){n.data[i]=rand()*255;n.data[i+3]=255}
  noise.putImageData(n,0,0)
  mask.setTransform(1,0,0,1,0,0)
  mask.drawImage(noise.canvas,0,0,span,span)
  const grain=mask.getImageData(0,0,span,span).data
  for(let y=0,k=0;y<size;y++){
    const row=floor(y*span/size)*span
    for(let x=0;x<size;x++,k+=4){
      const g=(grain[4*(row+floor(x*span/size))]-127)*.098+(rand()-.5)*25
      pixels[k]+=g;pixels[k+1]+=g;pixels[k+2]+=g*.8
    }
  }
  base.putImageData(image,0,0)
  const map=new THREE.CanvasTexture(base.canvas)
  map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4
  return {map,bank,zone,routes}
}

// A normal-only wind field. Each directional component has an integer number
// of periods in the tile, so the animated texture is seamless at every mip.
function ripples(rand) {
  const n=256,pixels=new Uint8Array(n*n*4),waves=[]
  for(let i=0;i<13;i++){
    const a=(rand()-.5)*1.5+.46,k=3+i*2
    waves.push([Math.round(k*cos(a)),Math.round(k*sin(a)),rand()*PI*2,.073/(1+i*.19)])
  }
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=(j*n+i)*4
    let u=0,v=0
    for(const [x,y,phase,amp] of waves){
      const d=cos((x*i+y*j)*2*PI/n+phase)*amp/hypot(x,y)
      u+=x*d;v+=y*d
    }
    const s=127/hypot(1,u,v)
    pixels[k]=128+u*s;pixels[k+1]=128+v*s;pixels[k+2]=128+s;pixels[k+3]=255
  }
  const map=new THREE.DataTexture(pixels,n,n)
  map.wrapS=map.wrapT=THREE.RepeatWrapping
  map.generateMipmaps=true;map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter
  map.needsUpdate=true
  return map
}

function mesh(parent,name,positions,idx,uv,material,colors=null) {
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  if(uv)g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  if(colors)g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  g.setIndex(idx);g.computeVertexNormals()
  const m=new THREE.Mesh(g,material)
  m.name=name;m.receiveShadow=true;parent.add(m)
  return m
}
function cityMesh(parent,ground,{bank,map},rand){
  const half=[]
  for(let a=0;a<=extent;a+=a<240?3:a<480?8:15)half.push(a)
  const coords=half.slice(1).reverse().map(v=>-v).concat(half)
  const n=coords.length,p=[],uv=[],idx=[],w=[],wu=[],wi=[],wc=[]
  const wet=new Uint8Array(n*n),ids=new Int32Array(n*n).fill(-1)
  const low=new THREE.Color('#275450'),high=new THREE.Color('#4a8480')
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=coords[i],z=coords[j],k=j*n+i,d=bank(x,z),y=ground(x,z)
    const fall=smooth(70,244,d)
    wet[k]=d
    p.push(x,y-3.5*fall,z);uv.push(.5+x/span,.5-z/span)
  }
  function waterID(k){
    if(ids[k]>=0)return ids[k]
    const x=p[k*3],z=p[k*3+2],c=low.clone().lerp(high,smooth(125,255,wet[k]))
    c.multiplyScalar(.9+.07*sin(x*.48+z*.15)+.11*rand())
    ids[k]=w.length/3;w.push(x,ground(x,z)-1.48,z);wu.push(x/12,-z/12);wc.push(c.r,c.g,c.b)
    return ids[k]
  }
  for(let j=0;j<n-1;j++)for(let i=0;i<n-1;i++){
    const a=j*n+i,b=a+1,c=a+n,d=c+1
    idx.push(a,c,b,b,c,d)
    if(max(wet[a],wet[b],wet[c],wet[d])>136)
      wi.push(waterID(a),waterID(c),waterID(b),waterID(b),waterID(c),waterID(d))
  }
  mesh(parent,'Yuhang • ground',p,idx,uv,new THREE.MeshStandardMaterial({map,roughness:.94}))
  const normalMap=ripples(rand)
  const water=mesh(parent,'Xianlingang • ripples',w,wi,wu,new THREE.MeshStandardMaterial({
    roughness:.20,metalness:.16,vertexColors:true,normalMap,normalScale:new THREE.Vector2(.81,.81),envMapIntensity:1.25
  }),wc)
  // Match the exact diagonal and non-uniform spacing of the rendered grid.
  // Sampling the DEM alone leaves roots hovering above the sloped banks.
  const cellIndex=x=>{
    let a=0,b=n-1
    while(b-a>1){
      const m=(a+b)>>1
      if(x<coords[m])b=m
      else a=m
    }
    return a
  }
  function surfaceHeight(x,z){
    if(max(abs(x),abs(z))>extent)return ground(x,z)
    const i=cellIndex(x),j=cellIndex(z),k=(i+j*n)*3+1
    const u=(x-coords[i])/(coords[i+1]-coords[i])
    const v=(z-coords[j])/(coords[j+1]-coords[j])
    if(u+v<=1)return (1-u-v)*p[k]+u*p[k+3]+v*p[k+3*n]
    return (u+v-1)*p[k+3*n+3]+(1-v)*p[k+3]+(1-u)*p[k+3*n]
  }
  return {water,surfaceHeight,update:t=>normalMap.offset.set(-.018*t,.006*t)}
}

function hinterland(parent,ground,rand) {
  const p=[],idx=[],colors=[],n=161
  const plain=new THREE.Color('#899763'),forest=new THREE.Color('#446949')
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=(i-80)*100,z=(j-80)*100,k=j*n+i
    const y=ground(x,z),h=max(abs(x),abs(z))
    p.push(x,y-(h<1200?10:0),z)
    const c=plain.clone().lerp(forest,smooth(4,55,y)).multiplyScalar(.8+.36*rand())
    colors.push(c.r,c.g,c.b)
    if(!i||!j||max(abs(x-50),abs(z-50))<1099)continue
    idx.push(k-n-1,k-1,k-n,k-n,k-1,k)
  }
  const m=mesh(parent,'Yuhang • DEM',p,idx,null,new THREE.MeshLambertMaterial({vertexColors:true}),colors)
  m.receiveShadow=false
}

// Walkways are drawn into the ground map and receive separate edging and
// bridge decks in the foreground where the embankments descend to the water.
function paths(parent,routes,ground,surfaceHeight) {
  const pos=[],idx=[],colors=[]
  const sandstone=new THREE.Color('#c4b28e'),trim=new THREE.Color('#d8cba9'),deck=new THREE.Color('#9b7752')
  for(const {kind,points,bridge,layer} of routes){
    if(kind!=='path'||layer<0)continue
    for(let i=1;i<points.length;i++){
      const [x,z]=points[i-1],[u,v]=points[i],len=hypot(u-x,v-z)
      if(!bridge && min(hypot(x,z),hypot(u,v))>500 || len<.18)continue
      const dx=(u-x)/len,dz=(v-z)/len,n=Math.ceil(len/4),hw=bridge?1.7:1.34
      function strip(a,b,tint,lift=0) {
        const start=pos.length/3
        for(let j=0;j<=n;j++){
          const x0=x+(u-x)*j/n,z0=z+(v-z)*j/n
          const y=ground(x0,z0)
          for(const off of [a,b]){
            const px=x0-dz*off,pz=z0+dx*off
            const elevation=bridge?y+.138:max(y-.46,surfaceHeight(px,pz))+.075
            pos.push(px,elevation+lift,pz)
            colors.push(tint.r,tint.g,tint.b)
          }
          const k=start+j*2
          if(j)idx.push(k-2,k-1,k,k,k-1,k+1)
        }
      }
      strip(-hw,hw,bridge?deck:sandstone)
      strip(-hw-.13,-hw,trim,.028);strip(hw,hw+.13,trim,.028)
    }
  }
  if(idx.length)mesh(parent,'Riverside paths',pos,idx,null,new THREE.MeshLambertMaterial({vertexColors:true}),colors)
}

function plant(trees,ground,{zone,bank},rand,surfaceHeight) {
  const cells=new Map()
  let canopy=0,shrubs=0,far=0
  const occupied=(x,z,d)=>{
    const i=floor(x/6),j=floor(z/6)
    for(let v=j-1;v<=j+1;v++)for(let u=i-1;u<=i+1;u++){
      const entries=cells.get(u+v*1024)
      if(entries?.some(([a,b])=>(a-x)**2+(b-z)**2<d*d))return true
    }
    const key=i+j*1024
    if(!cells.has(key))cells.set(key,[])
    cells.get(key).push([x,z])
    return false
  }
  function place(x,z,near,priority) {
    const area=zone(x,z)
    if(area<priority||area<0||bank(x,z)>104)return
    const y=surfaceHeight(x,z)
    if(y<ground(x,z)-.75||occupied(x,z,near?4.1:5.8))return
    const conifer=rand()<(area===2?.22:.13)
    const h=(conifer?8.4:5.6)+rand()*(near?4.6:7.8)
    trees.push({x,z,y:y-.07,h,type:near?(conifer?'pine':'park'):'far'})
    if(!near){far++;return}
    canopy++
    if(rand()<.56){
      const count=2+floor(rand()*5),angle=rand()*PI*2
      for(let i=0;i<count&&shrubs<400;i++){
        const a=angle+i*.68,r=1.8+rand()
        const u=x+cos(a)*r,v=z+sin(a)*r
        if(zone(u,v)<0||bank(u,v)>115||surfaceHeight(u,v)<ground(u,v)-.85)continue
        trees.push({x:u,z:v,y:surfaceHeight(u,v)-.08,h:.65+rand()*1.12,type:'shrub'})
        shrubs++
      }
    }
  }
  // Allocate the first stands to the two banks and the south park. Then
  // concentrate distant trees in mapped green spaces before filling gaps.
  for(let i=0;i<4000&&canopy<270;i++)place(-166+rand()*85,-290+rand()*429,true,2)
  for(let i=0;i<6000&&canopy<402;i++)place(-284+rand()*560,158+rand()*108,true,1)
  for(let i=0;i<5000&&canopy<500;i++)place(rand()*670-335,rand()*670-335,true,i<2400?1:0)
  for(let i=0;i<60000&&far<4500;i++){
    const x=(rand()*2-1)*1180,z=(rand()*2-1)*1180
    if(hypot(x,z)<285)continue
    place(x,z,false,i<32000?1:0)
  }
  return {canopy,shrubs,far}
}

export function buildTerrain(parent,geo,dem,seed=1359,trees=[]) {
  let state=seed>>>0
  const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)
  const ground=elevation(dem),layers=raster(geo,rand)
  const {water,update,surfaceHeight}=cityMesh(parent,ground,layers,rand)
  hinterland(parent,ground,rand)
  paths(parent,layers.routes,ground,surfaceHeight)
  const vegetation=plant(trees,ground,layers,rand,surfaceHeight)
  return {ground,water,update,vegetation}
}
