import * as T from 'three/webgpu'

// Static scale references. The poses stay fixed for the cached daylight shadow map.
// All local foreground profiles are measured in metres with +Z facing forward.
export function buildLife(parent, seed = 1166) {
  let n = (seed ^ 0x5b19) >>> 0
  const rand = () => (n = (Math.imul(n,1664525) + 1013904223) >>> 0) / 4294967296
  const pick = values => values[Math.floor(rand()*values.length)]
  const v = [], rgb = [], idx = [], staticPeople = [], V = T.Vector3
  const TAU = Math.PI * 2, up = new V(0,1,0), across = new V(1,0,0)
  const world = new T.Matrix4(), tint = new T.Color()
  function place(x,y,z,a,h=1) {
    world.makeRotationY(a).scale(new V(h,h,h)).setPosition(x,y,z)
  }
  function vertex(p,c) {
    p.applyMatrix4(world)
    tint.setHex(c)
    v.push(p.x,p.y,p.z)
    rgb.push(tint.r,tint.g,tint.b)
  }
  function bridge(a,b,sides) {
    for (let i=0; i<sides; i++) {
      const j=(i+1)%sides
      idx.push(a+i,b+i,a+j,a+j,b+i,b+j)
    }
  }
  function loft(profile,c,sides=8) {
    const start=v.length/3
    for (const [x,y,z,rx,rz] of profile) {
      const k=v.length/3
      for(let i=0;i<sides;i++){
        const a=i/sides*TAU
        vertex(new V(x+Math.cos(a)*rx,y,z+Math.sin(a)*rz),c)
      }
      if (k>start) bridge(k-sides,k,sides)
    }
    const last=v.length/3-sides
    for(let i=1;i<sides-1;i++) idx.push(start,start+i,start+i+1,last,last+i+1,last+i)
  }
  function pipe(p,q,r,c,end=r,sides=6) {
    const a=new V(...p),b=new V(...q),axis=b.clone().sub(a).normalize()
    const u=axis.clone().cross(Math.abs(axis.y)>.95?across:up).normalize()
    const w=u.clone().cross(axis)
    const base=v.length/3
    for(const [point,radius] of [[a,r],[b,end]])for(let i=0;i<sides;i++){
      const angle=i*TAU/sides
      vertex(point.clone().addScaledVector(u,radius*Math.cos(angle)).addScaledVector(w,radius*Math.sin(angle)),c)
    }
    bridge(base,base+sides,sides)
  }
  function round(x,y,z,w,h,d,c,sides=7) {
    loft([[-1,.16],[-.65,.76],[0,1],[.65,.76],[1,.16]].map(([k,r])=>[x,y+h*k,z,w*r,d*r]),c,sides)
  }
  const ink=0x242629, cream=0xebeae4
  function person(x,z,angle,stride,y=.36) {
    const personStart=v.length/3
    const narrow=rand()<.49, s=(narrow?.91:.98)+rand()*.068
    place(x,y+.003,z,angle,s)
    const skin=pick([0xd49b74,0xe1ad8a,0xd69d76,0xbb805f,0xe6b490])
    const hair=pick([0x211d1d,0x332724,0x191b20,0x422f27])
    const shirt=pick([0x263548,0x394752,0xefebe2,0xd6e4e7,0x7a8d9e,0xe3d2b9,0x274651,0xa96d4e])
    const pants=pick([0x293441,0x303239,0x2b323c,0x4a4b4d,0x354b64,0x4b403d])
    const shoes=rand()<.27?cream:ink, width=narrow?.92:1
    const bag=rand()<.35, longHair=narrow&&rand()<.71
    const head=.029+.015*rand()
    // A tapered profile gives the jacket a shoulder seam, waist and hem.
    loft([[0,.863,0,.193*width,.129],[0,.978,0,.171*width,.119],
      [0,1.086,.002,.154*width,.109],[0,1.294,.015,.196*width,.122],
      [0,1.38,.009,.21*width,.104],[0,1.434,.008,.086,.077]],shirt,10)
    pipe([0,1.39,.012],[0,1.54,head],.059,skin,.056,8)
    loft([[0,1.412,.013,.087,.076],[0,1.462,.02,.077,.068]],cream)
    const strap=rand()<.37
    if(strap){
      for(const k of [-1,1])pipe([k*.08,1.424,.078],[0,1.171,.134],.008,ink)
      loft([[0,1.08,.129,.048,.009],[0,1.184,.138,.047,.009]],cream,6)
    }
    // Tapered jaw and hairline, kept deliberately simple at campus-view scale.
    loft([[0,1.494,head+.023,.046,.055],[0,1.533,head+.01,.075,.087],
      [0,1.604,head,.089,.099],[0,1.678,head,.078,.085],[0,1.704,head,.039,.054]],skin,10)
    round(0,1.573,head+.095,.012,.023,.015,skin,5)
    loft([[0,1.548,head-.059,.081,.055],[0,1.621,head-.025,.099,.09],
      [-.003,1.665,head,.091,.105],[-.01,1.712,head,.065,.078],[-.012,1.728,head,.027,.027]],hair,10)
    if(longHair) round(0,1.491,head-.104,.101,.166,.057,hair)
    for(const k of [-1,1]){
      const shift=k*stride
      const hip=.091*width*k, heel=.095*k
      const knee=.54*shift+.036
      loft([[heel,.088,shift,.053,.061],[heel,.29,shift*.71+knee*.29,.062,.073],
        [hip,.513,knee,.065,.077],[hip,.76,shift*.13,.087*width,.10],
        [hip,.87,0,.078*width,.089],[hip,.904,0,.059*width,.076]],pants)
      loft([[heel,.0,shift+.043,.058,.133],[heel,.048,shift+.043,.062,.134],
        [heel,.101,shift+.008,.051,.089]],shoes)
      const ax=k*(.192*width+.009), elbow=-shift*.52-.036, wrist=-shift*.81+.063
      round(ax,1.332,.009,.071,.08,.074,shirt)
      pipe([ax,1.348,.01],[k*.235,1.018,elbow],.069,shirt,.052)
      pipe([k*.235,1.047,elbow],[k*.247,.786,wrist],.053,shirt,.039)
      pipe([k*.247,.806,wrist],[k*.247,.776,wrist+.003],.04,cream)
      round(k*.247,.737,wrist+.009,.032,.07,.042,skin,6)
      if (bag && k===1) {
        for(const j of [-1,1])pipe([.256,.746,wrist],[.276,.648,wrist+j*.083],.013,ink)
        loft([[.276,.40,wrist,.064,.176],[.276,.647,wrist,.067,.179]],0x493931,8)
      }
    }
    staticPeople.push({start:personStart,end:v.length/3,x,y:y+.003,z,angle,scale:s,phase:rand()*TAU,rate:1.8+rand()*1.1,drift:.025+rand()*.025})
  }
  // Pairs near entrances and the reflecting pool, with clear strips between
  // the raised planters, tree pits, lamps and canopy supports.
  const plaza = [
    [12.35,2.36,-2.8,.21],[13.27,2.91,-2.97,.15],[11.61,-3.62,.57,.04],
    [12.61,-2.88,-2.33,-.04],[-11.24,2.53,1.44,.12],[-12.3,2.86,1.97,-.06],
    [-5.3,-11.88,2.18,-.24],[7.28,-13.71,.11,.23],[8.32,-14.17,.19,-.18],
    [-10.04,22.3,3.1,.21],[9.23,37.9,1.64,-.15],[18.49,37.97,-1.61,.06],
    [-11.83,-31.78,.33,.13],[-18.37,-35.2,1.57,.19],[8.34,56.42,-2.65,.23],
    [1.53,70.64,-.23,-.16],[-2.64,-71.24,2.85,.24],[2.79,-71.58,1.67,.06],
    [27.38,1.31,1.29,-.22],[28.04,.39,1.49,.21],[39.48,-2.68,-1.7,.18],
    [-29.7,1.82,-1.35,-.17],[-44.81,58.16,.1,.19],[44.75,-8.59,2.5,.2]
  ]
  for (const p of plaza) person(...p)
  const pavement = [
    [69.92,92,.19,.2],[69.62,90.72,-.1,-.21],[70.23,31.8,2.8,-.14],
    [69.81,-36.9,3.16,.15],[69.95,-78.1,.04,.24],
    [113.1,113.8,3.46,.03],[112.32,112.77,.87,.09],[112.82,61.5,.17,.23]
  ]
  for (const p of pavement) person(...p,.39)

  const steel=0x667378, tire=0x24292b
  function bike(paint) {
    // Standard 26-inch wheels. The crank sits ahead of the rear axle.
    for (const z of [-.531,.531]) {
      const wheel = t => [0,.337+.317*Math.cos(t),z+.317*Math.sin(t)]
      for (let i=0;i<24;i++) {
        const p=wheel(i*TAU/24),q=wheel((i+1)*TAU/24)
        pipe(p,q,.021,tire,.021,5)
        if (i%2===0) pipe([0,.337,z],p,.004,steel,.004,3)
      }
    }
    const crank=[0,.29,-.086], fork=[0,.741,.399], seat=[0,.804,-.25], rear=[0,.337,-.531]
    for(const [a,b] of [[crank,rear],[seat,rear],[crank,seat],[crank,fork],[[0,.684,-.21],fork],[fork,[0,.337,.531]]])
      pipe(a,b,.023,paint)
    pipe(seat,[0,.94,-.294],.019,steel)
    round(0,.936,-.28,.093,.034,.138,tire)
    pipe(fork,[0,1.06,.329],.022,steel)
    pipe([-.287,1.064,.326],[.287,1.064,.326],.021,tire)
    pipe([-.156,.29,-.086],[.156,.29,-.086],.024,steel)
  }
  let bikes=0
  for (const side of [-1,1]) for (let i=0;i<5;i++) {
    const x=-17.1-.95*i,z=side*8.2
    place(x,.36,z,0)
    for(const k of [-1,1]) {
      pipe([0,0,k*.36],[0,.705,k*.36],.028,steel)
      pipe([0,.705,k*.36],[0,.772,k*.29],.029,steel)
      pipe([0,0,k*.36],[0,.055,k*.36],.082,ink)
    }
    pipe([0,.772,-.29],[0,.772,.29],.029,steel)
    if ((side<0 ? [0,2,3] : [1,3]).includes(i)) {
      place(x-.187,.36,z,side>0 ? .02 : Math.PI-.03)
      bike(pick([0xe8b036,0x4a9cd7,0x30a997,0x465a67]))
      bikes++
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(v,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  geometry.setIndex(idx)
  geometry.computeVertexNormals()
  const mesh=new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
  mesh.castShadow=mesh.receiveShadow=true
  mesh.name='Commuters and cycle parking'
  parent.add(mesh)

  // Keep the original plaza crowd in motion too. Their authored positions are
  // preserved, with a small weight shift and step cycle around each anchor.
  // The static normals stay cached so this costs only one shared position upload.
  const staticBase=new Float32Array(v)
  const staticPosition=geometry.getAttribute('position')
  function updateStatic(seconds){
    for(const person of staticPeople){
      const phase=seconds*person.rate+person.phase
      const sway=Math.sin(phase)*.052
      const bob=Math.abs(Math.sin(phase*.5))*.012
      const drift=Math.sin(phase*.37)*person.drift
      const c0=Math.cos(person.angle),s0=Math.sin(person.angle)
      const a=person.angle+sway
      const c1=Math.cos(a),s1=Math.sin(a)
      const start=person.start*3,end=person.end*3
      for(let k=start;k<end;k+=3){
        const rx=staticBase[k]-person.x,rz=staticBase[k+2]-person.z
        const lx=(rx*c0-rz*s0)/person.scale,lz=(rx*s0+rz*c0)/person.scale
        const ly=(staticBase[k+1]-person.y)/person.scale
        staticPosition.array[k]=person.x+drift+person.scale*(lx*c1+lz*s1)
        staticPosition.array[k+1]=person.y+bob+person.scale*ly
        staticPosition.array[k+2]=person.z+person.scale*(-lx*s1+lz*c1)
      }
    }
    staticPosition.needsUpdate=true
  }

  // A small, deterministic crowd uses a shared low-poly buffer. Walkers follow
  // closed plaza paths, so animation updates one position attribute instead of
  // allocating Object3D hierarchies or issuing one draw call per person.
  const paths=[
    [[-34,-44],[34,-44],[34,72],[-34,72]],
    [[-27,-30],[27,-30],[27,54],[-27,54]],
    [[-39,8],[39,8]],
    [[-38,38],[38,38]],
  ].map(points=>{
    const lengths=[];let total=0
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length]
      const len=Math.hypot(b[0]-a[0],b[1]-a[1]); lengths.push(len); total+=len
    }
    return {points,lengths,total}
  })
  const walkers=[]
  const dynamicPositions=[],dynamicColors=[],dynamicIndices=[]
  const partSpecs=[
    [[0,1.02,0],.34,.70,.22,0x384b57], // torso
    [[0,1.58,0],.19,.21,.19,0xd59b76], // head
    [[-.245,1.02,0],.12,.55,.12,0x384b57],
    [[ .245,1.02,0],.12,.55,.12,0x384b57],
    [[-.105,.47,0],.14,.76,.14,0x293441],
    [[ .105,.47,0],.14,.76,.14,0x293441],
  ]
  const boxOffsets=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]
  const boxFaces=[[0,1,2,0,2,3],[4,6,5,4,7,6],[0,4,5,0,5,1],[3,2,6,3,6,7],[1,5,6,1,6,2],[0,3,7,0,7,4]]
  const addDynamicBox=(walker,part,center,sx,sy,sz,color,pitch=0,roll=0)=>{
    const base=dynamicPositions.length/3
    for(const [ox,oy,oz] of boxOffsets){
      dynamicPositions.push(0,0,0)
      const c=new T.Color(color)
      dynamicColors.push(c.r,c.g,c.b)
    }
    for(const f of boxFaces)for(const q of f)dynamicIndices.push(base+q)
    walker.parts.push({center,sx,sy,sz,color,pitch,roll,base})
  }
  for(let i=0;i<12;i++){
    const path=paths[i%paths.length], direction=i%3===0?-1:1
    const phase=(i*17.37+rand()*path.total)%path.total
    const stride=.78+rand()*.34
    const style=i%3
    const walker={path,direction,phase,speed:stride,step:5.4+rand()*1.2,parts:[],x:0,z:0,y:.36,heading:0,style}
    for(const [c,sx,sy,sz,col] of partSpecs){
      const tint=style===1&&col===0x384b57?0x5a4850:style===2&&col===0x293441?0x4a403d:col
      addDynamicBox(walker,0,c.slice(),sx,sy,sz,tint)
    }
    walkers.push(walker)
  }
  const dynamicGeometry=new T.BufferGeometry()
  dynamicGeometry.setAttribute('position',new T.Float32BufferAttribute(dynamicPositions,3))
  dynamicGeometry.setAttribute('color',new T.Float32BufferAttribute(dynamicColors,3))
  dynamicGeometry.setIndex(dynamicIndices)
  dynamicGeometry.computeVertexNormals()
  const dynamicMesh=new T.Mesh(dynamicGeometry,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}))
  dynamicMesh.castShadow=dynamicMesh.receiveShadow=true
  dynamicMesh.name='Walking pedestrians'
  parent.add(dynamicMesh)
  const positionAttribute=dynamicGeometry.getAttribute('position')
  function sample(path,distance){
    let d=((distance%path.total)+path.total)%path.total
    for(let i=0;i<path.points.length;i++){
      const a=path.points[i],b=path.points[(i+1)%path.points.length],len=path.lengths[i]
      if(d<=len){const f=len?d/len:0;return [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,Math.atan2(b[0]-a[0],b[1]-a[1])]}
      d-=len
    }
    return [path.points[0][0],path.points[0][1],0]
  }
  const setPoint=(walker,part,px,pz,heading,pitch,roll)=>{
    const [cx,cy,cz]=part.center, ch=Math.cos(heading),sh=Math.sin(heading)
    const cp=Math.cos(pitch),sp=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll)
    const base=part.base
    for(let i=0;i<8;i++){
      const [ox,oy,oz]=boxOffsets[i]
      let x=ox*part.sx*.5,y=oy*part.sy*.5,z=oz*part.sz*.5
      const xr=x*cr-y*sr, yr=x*sr+y*cr
      const yp=yr*cp-z*sp, zp=yr*sp+z*cp
      const lx=cx+xr, ly=cy+yp, lz=cz+zp
      const wx=lx*ch+lz*sh, wz=-lx*sh+lz*ch
      const k=(base+i)*3
      positionAttribute.array[k]=walker.x+wx
      positionAttribute.array[k+1]=walker.y+ly
      positionAttribute.array[k+2]=walker.z+wz
    }
  }
  const update=t=>{
    updateStatic(t)
    for(const walker of walkers){
      const [x,z,heading]=sample(walker.path,walker.phase+t*walker.speed*walker.direction)
      walker.x=x;walker.z=z;walker.heading=heading+(walker.direction<0?Math.PI:0)
      const gait=Math.sin(t*walker.step+walker.phase*.21), opposite=-gait
      setPoint(walker,walker.parts[0],x,z,walker.heading,0,0)
      setPoint(walker,walker.parts[1],x,z,walker.heading,0,0)
      setPoint(walker,walker.parts[2],x,z,walker.heading,gait*.38,0)
      setPoint(walker,walker.parts[3],x,z,walker.heading,opposite*.38,0)
      setPoint(walker,walker.parts[4],x,z,walker.heading,opposite*.45,0)
      setPoint(walker,walker.parts[5],x,z,walker.heading,gait*.45,0)
    }
    positionAttribute.needsUpdate=true
    dynamicGeometry.computeVertexNormals()
    dynamicGeometry.computeBoundingSphere()
  }
  update(0)
  return {people:plaza.length+pavement.length+walkers.length,staticPeople:staticPeople.length,bikes,walkers:walkers.length,triangles:idx.length/3+dynamicIndices.length/3,update}
}
