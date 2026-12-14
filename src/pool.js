import * as T from 'three/webgpu'
import {cameraPosition,positionWorld,vec2,vec3,vec4,uniform,float,texture,reflect,refract,
  normalize,abs,dot,mix,max,min,exp,smoothstep,sign,fwidth,cameraViewMatrix} from 'three/tsl'

// The 13.9 x 18.9 m basin is bounded. Its optical bed is evaluated below
// the paving by ray intersection, so no separate underwater camera is needed.
const depth=.56, ior=1.333
const spectrum=[
  // direction, wavelength (m), steepest slope, phase
  [.18,1.49,.010,0],[1.45,.83,.009,3.1],[-.79,.52,.011,1.5],
  [2.2,.34,.021,2.6],[.59,.232,.029,4.2],[-1.2,.162,.028,.5],
  [1.21,.114,.019,1.2],[2.58,.086,.017,3.4],[.07,.064,.012,5.0]
]
function tiles(){
  const n=1024, c=document.createElement('canvas');c.width=c.height=n
  const g=c.getContext('2d')
  let state=273
  const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)
  g.fillStyle='#24393b';g.fillRect(0,0,n,n)
  for(let j=0;j<16;j++)for(let i=0;i<16;i++){
    const v=rand()*32, x=i*64,z=j*64
    g.fillStyle='rgb('+[63+v,108+v,109+v]+')';g.fillRect(x+1,z+1,62,62)
    g.fillStyle='#bce2dc69';g.fillRect(x+1,z+1,62,1);g.fillRect(x+1,z+1,1,62)
    g.fillStyle='#0c343a55';g.fillRect(x+62,z+1,1,62);g.fillRect(x+1,z+62,62,1)
  }
  const im=g.getImageData(0,0,n,n)
  for(let i=0;i<im.data.length;i+=4){
    const v=(rand()+rand()+rand()-1.5)*17
    for(let j=0;j<3;j++)im.data[i+j]+=v
  }
  g.putImageData(im,0,0)
  const t=new T.CanvasTexture(c)
  t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;t.colorSpace=T.SRGBColorSpace
  return t
}

export function createPool(renderer,scene,camera,pool,sky,sun,evening,overcast,hi,opt){
  const half=new T.Vector2(pool.geometry.parameters.width*.5,pool.geometry.parameters.height*.5)
  const center=pool.position.clone(),time=uniform(0),key=uniform(new T.Vector3()),planar=uniform(0)
  const projection=uniform(new T.Matrix4())
  const rt=new T.RenderTarget(4,4,{type:T.HalfFloatType,samples:0,depthBuffer:true,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  rt.texture.name='Courtyard planar reflection'
  const eye=positionWorld.sub(cameraPosition).normalize(),p=positionWorld.xz.sub(vec2(center.x,center.z))
  const dx=fwidth(p).length()
  const bands=spectrum.slice(0,hi?9:6).map(([angle,period,slope,phase])=>{
    const k=2*Math.PI/period,d=vec2(Math.cos(angle),Math.sin(angle))
    const filter=smoothstep(.4,2.2,dx.mul(k)).oneMinus()
    const origin=time.mul(-Math.sqrt(9.81*k)*.245).add(phase)
    return {d,k,origin,amplitude:filter.mul(slope)}
  })
  function derivatives(at,curvature=false){
    let grad=vec2(0),hess=vec3(0)
    for(const {d,k,origin,amplitude} of bands){
      const a=dot(d,at).mul(k).add(origin)
      grad=grad.add(d.mul(a.cos().mul(amplitude)))
      if(curvature)hess=hess.add(vec3(d.x.mul(d.x),d.y.mul(d.y),d.x.mul(d.y)).mul(a.sin().mul(-k).mul(amplitude)))
    }
    return {grad,hess}
  }
  const {grad}=derivatives(p)
  const N=normalize(vec3(grad.x.negate(),1,grad.y.negate()))
  // Filter the apparent normal with the reflection footprint. The shorter
  // bands remain in the transmitted rays and on the illuminated pool floor.
  const bounceN=normalize(mix(vec3(0,1,0),N,smoothstep(.002,.095,dx).oneMinus().mul(.22).add(.17)))
  const r=reflect(eye,bounceN),t=refract(eye,N,1/ior)
  const cosI=dot(eye.negate(),N).clamp(0,1),cosT=dot(t.negate(),N).clamp(0,1)
  const rs=cosI.sub(cosT.mul(ior)).div(cosI.add(cosT.mul(ior)).max(.0001))
  const rp=cosT.sub(cosI.mul(ior)).div(cosT.add(cosI.mul(ior)).max(.0001))
  const F=rs.mul(rs).add(rp.mul(rp)).mul(.5)
  const floorDist=float(depth).div(t.y.negate().max(.02))
  const side=vec2(half).sub(p.mul(sign(t.xz))).div(abs(t.xz).max(.0001))
  const dist=min(floorDist,min(side.x,side.y)).max(0)
  const hit=p.add(t.xz.mul(dist))
  const sideHit=smoothstep(0,.022,floorDist.sub(dist))
  const uvWall=vec2(side.x.lessThan(side.y).select(hit.y,hit.x),dist.mul(t.y))
  const tileColor=texture(tiles(),mix(hit,uvWall,sideHit).div(5.12)).rgb
  const border=min(float(half.x).sub(abs(hit.x)),float(half.y).sub(abs(hit.y)))
  const bed=tileColor.mul(smoothstep(0,.33,border).mul(.5).add(.48))
  const eta=1/ior
  // Inverse trace from a receiver to the moving surface. The Jacobian of
  // the refracted sun footprint gives focusing in the two principal axes.
  const down=refract(key.negate(),vec3(0,1,0),eta)
  const waterHeight=t.y.negate().mul(dist)
  const sunPath=waterHeight.div(down.y.negate().max(.05))
  const origin=hit.sub(down.xz.mul(sunPath))
  const shift=sunPath.mul(down.y.negate().sub(key.y.mul(eta)))
  const init=derivatives(origin).grad
  const source=origin.sub(init.mul(shift))
  const H=derivatives(source,true).hess.mul(shift)
  const det=H.x.add(1).mul(H.y.add(1)).sub(H.z.mul(H.z))
  const gain=float(.99).div(det.mul(det).add(.073).sqrt()).clamp(.23,3.55)
  const wet=min(float(half.x).sub(abs(source.x)),float(half.y).sub(abs(source.y)))
  const caustic=mix(float(1),gain,smoothstep(0,.04,wet).mul(overcast.oneMinus()).mul(.89))
  const extinction=vec3(1.02,.39,.27)
  const transmission=exp(extinction.mul(dist.negate()))
  const lightIn=exp(extinction.mul(sunPath.negate()))
  const scatter=mix(vec3(.022,.159,.171),vec3(.012,.06,.108),evening)
    .mul(transmission.oneMinus()).mul(dot(key,eye).max(0).pow(4).mul(.5).add(.75))
  // Project a perturbed world-space ray into the actual reflected frustum.
  const q=projection.mul(vec4(positionWorld.add(r.mul(20)),1))
  const st=q.xy.div(q.w.max(.001)).mul(vec2(.5,-.5)).add(.5)
  const edge=min(st,st.oneMinus())
  const trust=smoothstep(0,.037,min(edge.x,edge.y)).mul(planar)
  const fallback=sky(r)
  const spread=fwidth(st).length().mul(620).max(1).log2().mul(.8).clamp(.08,2.55)
  const mirrorSample=texture(rt.texture,st.clamp(.001,.999),spread).rgb
  const reflection=mix(fallback,mirrorSample,trust)
  const spec=reflection.mul(F)
  const transmitted=bed.mul(transmission).mul(F.oneMinus())
  const glint=dot(key,r).clamp(0,1).pow(1700).mul(3.5)
  const water=new T.MeshLambertNodeMaterial()
  class WaterLight extends T.PhongLightingModel {
    constructor(){super(false)}
    direct({lightColor,lightDirection,reflectedLight}){
      const nl=dot(N,key).max(0)
      const irradiance=nl.mul(lightColor).mul(1/Math.PI)
      reflectedLight.directDiffuse.addAssign(irradiance.mul(transmitted).mul(lightIn).mul(caustic))
      reflectedLight.directSpecular.addAssign(lightColor.mul(glint))
    }
  }
  water.setupLightingModel=()=>new WaterLight()
  water.normalNode=bounceN.transformDirection(cameraViewMatrix)
  water.colorNode=transmitted.mul(1.12)
  water.emissiveNode=spec.add(scatter.mul(F.oneMinus()))
  if(opt.has('poolDebug')){
    water.setupLightingModel=()=>new T.PhongLightingModel(false)
    water.colorNode=vec3(0)
    water.emissiveNode=opt.get('poolDebug')==='focus'?vec3(caustic.mul(.31)):opt.get('poolDebug')==='bed'?transmitted.mul(2.6):reflection
  }
  pool.material.dispose();pool.material=water
  const mirror=new T.PerspectiveCamera(),size=new T.Vector2(),dir=new T.Vector3(),aim=new T.Vector3()
  const plane=new T.Plane(),clip=new T.Vector4(),corner=new T.Vector4(),up=new T.Vector3(0,1,0)
  const frustum=new T.Frustum(),vp=new T.Matrix4(),box=new T.Box3().setFromObject(pool)
  const last=new T.Matrix4(),lastProj=new T.Matrix4()
  let previous=-1,passes=0,dirty=true
  function update(t){
    time.value=t;key.value.copy(sun.position).sub(sun.target.position).normalize()
    camera.updateMatrixWorld()
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(vp,camera.coordinateSystem,camera.reversedDepth)
    const distance=camera.position.distanceTo(center)
    if(distance>120||opt.has('ssronly')||camera.position.y<=center.y||!frustum.intersectsBox(box)||opt.has('noplanar')){
      planar.value=0;dirty=true;return
    }
    planar.value=1-T.MathUtils.smoothstep(distance,75,120)
    renderer.getDrawingBufferSize(size)
    const scale=Math.min(hi?1:.65,(hi?1880:1040)/Math.max(size.x,size.y))
    const w=Math.round(size.x*scale),h=Math.round(size.y*scale)
    const moved=!last.equals(camera.matrixWorld)||!lastProj.equals(camera.projectionMatrix)
    if(!moved&&!dirty&&w===rt.width&&h===rt.height&&Math.abs(t-previous)<(hi?.09:.16))return
    rt.setSize(w,h)
    last.copy(camera.matrixWorld);lastProj.copy(camera.projectionMatrix)
    mirror.coordinateSystem=renderer.coordinateSystem
    mirror._reversedDepth=renderer.reversedDepthBuffer
    mirror.position.copy(camera.position);mirror.position.y=2*center.y-camera.position.y
    camera.getWorldDirection(dir);dir.y*=-1
    mirror.up.set(0,1,0).applyQuaternion(camera.quaternion);mirror.up.y*=-1
    mirror.lookAt(aim.copy(mirror.position).add(dir))
    mirror.fov=camera.fov;mirror.aspect=camera.aspect;mirror.near=.18;mirror.far=1200
    mirror.updateProjectionMatrix();mirror.updateMatrixWorld()
    // Transform the pool plane into an oblique near plane. Reverse-Z has
    // its far corner at zero and clips on row W minus row Z.
    plane.setFromNormalAndCoplanarPoint(up,center).applyMatrix4(mirror.matrixWorldInverse)
    clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant)
    const rev=mirror.reversedDepth,gl=!rev&&mirror.coordinateSystem===T.WebGLCoordinateSystem
    corner.set(Math.sign(clip.x),Math.sign(clip.y),rev?0:1,1).applyMatrix4(mirror.projectionMatrixInverse)
    clip.multiplyScalar((gl?2:1)/clip.dot(corner))
    const e=mirror.projectionMatrix.elements
    for(let i=0;i<4;i++)e[4*i+2]=rev?e[4*i+3]-clip.getComponent(i):clip.getComponent(i)-(gl?e[4*i+3]:0)
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert()
    projection.value.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse)
    const target=renderer.getRenderTarget(),hidden=[]
    // The courtyard blocks the distant ground. Keep nearby trees,
    // actual facades, benches and pedestrians. Never sample our own target.
    scene.traverse(o=>{
      if(o.visible&&(o===pool||o.name==='地形'||o.name==='路网'||o.name==='街区'||o.name.startsWith('far ·')||o.name==='Root occlusion')){
        hidden.push(o);o.visible=false
      }
    })
    try{renderer.setRenderTarget(rt);renderer.render(scene,mirror);passes++;dirty=false;previous=t}
    finally{renderer.setRenderTarget(target);for(const o of hidden)o.visible=true}
  }
  return {update,invalidate(){dirty=true},stats:()=>({mirror:[rt.width,rt.height],weight:planar.value,captures:passes,depth})}
}
