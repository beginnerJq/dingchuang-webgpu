// Quarter-resolution light integration inspired by tokyo-platform's optics
// (Copyright 2026 norio, MIT). One scene unit is one metre.
import * as T from 'three/webgpu'
import {
  Fn, If, Loop, abs, clamp, dot, exp, float, floor, fract, max, min, mix,
  perspectiveDepthToViewZ, rtt, screenUV, screenCoordinate, smoothstep,
  texture, uniform, vec2, vec3, vec4
} from 'three/tsl'

export function buildShafts(depth,camera,sun,evening,overcast,renderer){
  const fallback={color:vec3(0),update(){}}
  if(!renderer.backend.isWebGPUBackend || !renderer.reversedDepthBuffer ||
     !depth || !sun.shadow.map?.depthTexture?.compareFunction)return fallback

  // Both passes use the same near and far distances as the perspective prepass.
  // The fullscreen quad itself has an orthographic camera, so its built-in
  // projection and near/far uniforms would reconstruct the wrong distances.
  const near=uniform(camera.near),far=uniform(camera.far)
  const viewDepth=st=>perspectiveDepthToViewZ(depth.sample(st).r,near,far).negate()
  const lens=uniform(new T.Vector2())
  const worldRotation=uniform(new T.Matrix3()),eye=uniform(new T.Vector3())
  const sunDirection=uniform(new T.Vector3()),toLight=uniform(new T.Matrix3())
  const lightOrigin=uniform(new T.Vector3()),shadow=texture(sun.shadow.map.depthTexture)
  const resolution=uniform(new T.Vector2()),size=new T.Vector2()
  const taps=28,scale=.25

  const integrate=Fn(()=>{
    const st=screenUV
    const z=viewDepth(st).toVar(), light=vec3(0).toVar()
    If(overcast.lessThan(.99),()=>{
      const ray=vec3(st.mul(2).sub(1).mul(lens),-1)
      const distance=min(z.mul(ray.length()),385).toVar()
      const forward=worldRotation.mul(ray.normalize()).toVar()
      const ds=distance.div(taps).toVar()
      // A fixed interleaved pattern stratifies the samples without adding
      // time-dependent noise to a stationary view.
      const jitter=fract(fract(dot(screenCoordinate,vec2(.06711056,.00583715))).mul(52.9829189))
      const stepLight=toLight.mul(forward).mul(ds).toVar()
      const p=lightOrigin.add(stepLight.mul(jitter)).toVar()
      const dsY=forward.y.mul(ds).toVar()
      const height=eye.y.add(dsY.mul(jitter)).toVar()
      const sum=float(0).toVar()
      Loop(taps,()=>{
        // Three.js uses GreaterEqualCompare for the reversed-Z shadow map.
        // Apply the positive receiver bias in the shadow camera's depth space.
        const visibility=shadow.sample(p.xy).compare(p.z.add(.000055))
        const edge=abs(p.sub(.5)).max(0)
        const margin=max(max(edge.x,edge.y),edge.z)
        const valid=smoothstep(.428,.498,margin).oneMinus()
        const density=exp(max(height,0).mul(-.0095))
        sum.addAssign(visibility.mul(valid).mul(density))
        p.addAssign(stepLight)
        height.addAssign(dsY)
      })
      const mu=clamp(dot(forward,sunDirection),-1,1)
      const phase=float(1).div(float(1.094).sub(mu))
      const aerosol=mix(float(.000023),float(.000235),evening)
      const scatter=sum.mul(ds).mul(aerosol).mul(phase.mul(.78).add(.52))
      const attenuation=exp(distance.mul(-.00074))
      light.assign(mix(vec3(1,.91,.74),vec3(1,.48,.165),evening).mul(scatter).mul(attenuation))
    })
    return vec4(light,min(z,1500))
  })()

  const volume=rtt(integrate,null,null,{
    resolutionScale:scale,type:T.HalfFloatType,depthBuffer:false,
    minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false
  })
  volume.name='dcVolumetricRays'
  const color=Fn(()=>{
    const result=vec3(0).toVar()
    If(overcast.lessThan(.99),()=>{
      const z=min(viewDepth(screenUV),1500).toVar()
      const xy=screenUV.mul(resolution).sub(.5),base=floor(xy),f=fract(xy)
      const sum=vec3(0).toVar(),weight=float(0).toVar()
      for(let j=0;j<2;j++)for(let i=0;i<2;i++){
        const pos=base.add(vec2(i+.5,j+.5)).div(resolution)
        const sample=volume.sample(pos).toVar()
        const delta=sample.a.sub(z).div(max(z,2))
        const bilinear=(i?f.x:f.x.oneMinus()).mul(j?f.y:f.y.oneMinus())
        const w=bilinear.div(delta.mul(delta).mul(160).add(1))
        sum.addAssign(sample.rgb.mul(w))
        weight.addAssign(w)
      }
      // A subpixel railing can be absent from all four coarse samples.
      // Fade the light in this case instead of bleeding a bright sky onto it.
      result.assign(sum.div(max(weight,.075)).mul(overcast.oneMinus()))
    })
    return result
  })()

  function update(){
    const enabled=overcast.value<.99
    volume.autoUpdate=enabled
    if(!enabled)return
    renderer.getDrawingBufferSize(size)
    resolution.value.set(Math.max(1,Math.floor(size.x*scale)),Math.max(1,Math.floor(size.y*scale)))
    near.value=camera.near;far.value=camera.far
    camera.updateMatrixWorld()
    lens.value.set(camera.projectionMatrixInverse.elements[0],-camera.projectionMatrixInverse.elements[5])
    worldRotation.value.setFromMatrix4(camera.matrixWorld)
    eye.value.setFromMatrixPosition(camera.matrixWorld)
    sunDirection.value.subVectors(sun.position,sun.target.position).normalize()
    shadow.value=sun.shadow.map.depthTexture
    lightOrigin.value.copy(eye.value).applyMatrix4(sun.shadow.matrix)
    lightOrigin.value.y=1-lightOrigin.value.y
    toLight.value.setFromMatrix4(sun.shadow.matrix)
    const a=toLight.value.elements
    a[1]*=-1;a[4]*=-1;a[7]*=-1
  }
  update()
  return {color,update}
}
