// Validate both the packed field and the shader's spatial / weather addressing.
import assert from 'node:assert/strict'
import { Scene, HemisphereLight } from 'three/webgpu'
import { uniform } from 'three/tsl'
import { installVolume } from '../src/volume.js'
import { encoded, grid, stats } from '../assets/volume.js'

const scene=new Scene(),hemi=new HemisphereLight(),original=hemi._lightNode
scene.add(hemi)
const dusk=uniform(0),cloud=uniform(0)
const volume=installVolume(scene,hemi,dusk,cloud)
const {nx,ny,nz,probes}=stats
const {data,width,height,depth}=volume.field.image
assert.deepEqual([width,height,depth],[nx*3,ny*3,nz])
assert.equal(probes,nx*ny*nz)
assert.equal(data.length,stats.bytes)
assert.equal(stats.rays,probes*stats.samples)
const raw=Buffer.from(encoded,'base64')
let maximum=0
for(let w=0;w<3;w++)for(let c=0;c<3;c++)for(let z=0;z<nz;z++)for(let y=0;y<ny;y++){
  const source=4*(probes*(w*3+c)+(y+z*ny)*nx)
  const dest=4*width*(y+w*ny+height*z)+4*c*nx
  for(let j=0;j<4*nx;j++){
    if(data[dest+j]!==raw[source+j])throw Error('3D slab mismatch')
    if(j%4===0)maximum=Math.max(maximum,data[dest+j])
  }
}
assert(maximum>100)
function irradiance(i,j,k,w,n=[0,1,0]){
  const row=4*(i+grid.halfX+width*(j+w*ny+height*(k+grid.halfZ)))
  return [0,1,2].map(c=>{
    const p=row+4*c*nx
    const e=3*data[p]/255+n.reduce((v,d,a)=>v+d*(4*data[p+a+1]/255-2),0)
    return Math.round(e*1000)/1000
  })
}
for(let w=0;w<3;w++){
  const courtyard=irradiance(0,0,0,w),above=irradiance(0,13,0,w),street=irradiance(0,0,30,w)
  for(let c=0;c<3;c++){
    assert(courtyard[c]>0 && above[c]>courtyard[c] && street[c]>courtyard[c])
  }
  assert.notDeepEqual(irradiance(4,0,0,w,[1,0,0]),irradiance(4,0,0,w,[-1,0,0]))
  console.log(['day','sunset','overcast'][w],{courtyard,above,street})
}
const lightNode=new hemi._lightNode(hemi)
let assembled=false
lightNode.setup({context:{irradiance:{addAssign(n){assert(n?.isNode);assembled=true}}}})
assert(assembled)
volume.dispose()
assert.equal(hemi._lightNode,original)
console.log('Verified',stats.bytes,'bytes, all weather slabs, directionality and TSL light graph.')

// Exercise r187's real shader generators without creating a GPU device.
// Shared bind groups are passed through because no driver resources exist.
import * as T from 'three/webgpu'
import { lights } from 'three/tsl'
for(const gl of [false,true]){
  const canvas={width:1,height:1,style:{},addEventListener(){},removeEventListener(){}}
  const renderer=new T.WebGPURenderer({canvas,forceWebGL:gl})
  renderer._bindings={getSharedBindGroup:g=>g}
  renderer.hasFeature=renderer.hasCompatibility=()=>false
  const light=new HemisphereLight(),scene=new Scene(),camera=new T.PerspectiveCamera()
  scene.add(light)
  const probe=installVolume(scene,light,dusk,cloud)
  for(const Material of [T.MeshStandardNodeMaterial,T.MeshLambertNodeMaterial]){
    const object=new T.Mesh(new T.BoxGeometry(),new Material())
    scene.add(object)
    const builder=new (gl?T.GLSLNodeBuilder:T.WGSLNodeBuilder)(object,renderer)
    builder.scene=scene
    builder.camera=camera
    builder.lightsNode=lights([light])
    builder.context.material=object.material
    builder.build()
    const shader=builder.fragmentShader
    assert.match(shader,gl?/uniform sampler3D/:/texture_3d<f32>/)
    assert.equal(shader.split(gl?'textureLod(':'textureSampleLevel(').length-1,3)
    assert(!shader.includes('NaN'))
    console.log(gl?'GLSL':'WGSL',Material.name,'generated with 3 texture reads')
  }
  probe.dispose()
}
