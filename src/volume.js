// Linear diffuse irradiance only. The directional sun, the reflection captures,
// and the renderer's existing indirect AO pass remain independent.
import { Data3DTexture, HemisphereLightNode, LinearFilter } from 'three/webgpu'
import {
  abs, clamp, dot, float, max, min, mix, normalWorld, positionWorld, sign,
  smoothstep, texture3D, uniform, vec3, vec4
} from 'three/tsl'
import { grid, stats, encoded } from '../assets/volume.js'

function decodeField() {
  const {nx,ny,nz,probes}=stats
  const data=atob(encoded)
  if(data.length!==probes*36)throw Error('Incomplete irradiance volume')
  // Place RGB along X and the three skies along Y. Even the guaranteed
  // WebGL 2 minimum of 256 cells per axis covers this 147 x 51 x 73 texture.
  const texels=new Uint8Array(data.length)
  for(let state=0;state<3;state++)for(let rgb=0;rgb<3;rgb++)
    for(let z=0;z<nz;z++)for(let y=0;y<ny;y++){
      const source=4*((3*state+rgb)*probes+nx*(y+ny*z))
      const dest=4*nx*(rgb+3*(y+ny*(state+3*z)))
      for(let i=0;i<4*nx;i++)texels[dest+i]=data.charCodeAt(source+i)
    }
  const field=new Data3DTexture(texels,nx*3,ny*3,nz)
  field.name='Dingchuang / diffuse RGB L1'
  field.minFilter=field.magFilter=LinearFilter
  field.generateMipmaps=false
  field.needsUpdate=true
  return field
}

function sampleField(field,n,evening,overcast,ambient,strength) {
  const g=grid
  // Sample slightly in front of the receiver to avoid using an interior cell
  // at a facade. Increase the bias in the sparse outer zone.
  const fringe=max(smoothstep(58,94,abs(positionWorld.x)),smoothstep(112,164,abs(positionWorld.z)))
  const bias=vec3(fringe.mul(3.4).add(1.54),.92,fringe.mul(4.5).add(1.54))
  const p=positionWorld.add(n.mul(bias))
  function index(d,core,pitch,outer) {
    const threshold=core*pitch
    return min(d,threshold).div(pitch).add(max(d.sub(threshold),0).div(outer))
  }
  const x=index(abs(p.x),g.coreX,g.inner,g.outerX).mul(sign(p.x))
  const y=index(max(p.y.sub(g.baseY),0),g.coreY,g.innerY,g.outerY)
  const z=index(abs(p.z),g.coreZ,g.inner,g.outerZ).mul(sign(p.z))
  const edge=max(abs(x).div(g.halfX),max(abs(z).div(g.halfZ),y.div(g.lastY)))
  const weight=smoothstep(.79,1,edge).oneMinus().mul(strength)
  const state=mix(float(0),float(1),evening).add(overcast.mul(2))
  const coords=vec3(
    clamp(x.add(g.halfX),0,stats.nx-1).add(.5).div(stats.nx*3),
    clamp(y,0,stats.ny-1).add(.5).div(stats.ny*3).add(state.div(3)),
    clamp(z.add(g.halfZ),0,stats.nz-1).add(.5).div(stats.nz)
  )
  const basis=vec4(3,n.mul(4))
  const coefficient=channel=>{
    const uvw=coords.add(vec3(channel/3,0,0))
    return dot(texture3D(field,uvw,float(0)).sub(vec4(0,.5,.5,.5)),basis)
  }
  const sh=vec3(coefficient(0),coefficient(1),coefficient(2))
  // Retain a small amount of far-field illumination to bound L1 ringing at
  // the feet of buildings. The mix avoids double-counting indirect light.
  const irradiance=max(sh,ambient.mul(.14))
  return mix(ambient,irradiance,clamp(weight,0,1))
}

/** Call after creating the hemisphere and before first render / probe capture.
 * The reference light owns a local override only, never a global registration.
 * Set strength.value=0 at runtime for an identical-pose A/B comparison. */
export function installVolume(scene,hemi,evening,overcast,options={}) {
  if(!hemi?.isHemisphereLight||!scene.getObjectById(hemi.id))throw Error('Missing hemisphere in volume scene')
  const field=decodeField()
  const strength=uniform(options.strength??.71)
  const original=hemi._lightNode
  class VolumeHemisphere extends HemisphereLightNode {
    static get type(){return 'DingchuangVolumeHemisphere'}
    setup(builder) {
      const n=normalWorld
      const cosine=dot(n,this.lightDirectionNode).mul(.5).add(.5)
      const ambient=mix(this.groundColorNode,this.colorNode,cosine)
      const diffuse=sampleField(field,n,evening,overcast,ambient,strength)
      builder.context.irradiance.addAssign(diffuse)
    }
  }
  // r187 LightsNode reads _lightNode on each individual light instance.
  // A scene with the same materials but a different light is unaffected.
  hemi._lightNode=VolumeHemisphere
  return {stats,field,strength,dispose(){
    strength.value=0
    if(hemi._lightNode===VolumeHemisphere)hemi._lightNode=original
    field.dispose()
  }}
}
