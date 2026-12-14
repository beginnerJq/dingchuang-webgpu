// Run with Node 22+ and a C++17 compiler: node scripts/bake.mjs
// This is a build-time tool only. No GPU, browser, or network is required.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import * as T from 'three/webgpu'
import { uniform,vec3 } from 'three/tsl'
import { buildTowers } from '../src/towers.js'
import { buildGarden } from '../src/garden.js'
import { buildCity } from '../src/context.js'
import { buildNorth } from '../src/north.js'
import { buildConference } from '../src/conference.js'
import { buildRoads } from '../src/roads.js'

const base=fileURLToPath(new URL('../',import.meta.url))
const geo=JSON.parse(readFileSync(join(base,'assets/site.json')))
const axes={halfX:24,halfZ:36,lastY:16,coreX:14,coreZ:26,coreY:4,inner:4.5,outerX:17,outerZ:24,innerY:3,outerY:9.2,baseY:1.05}
const nx=2*axes.halfX+1,ny=axes.lastY+1,nz=2*axes.halfZ+1,probes=nx*ny*nz
const samples=160
// The original scene builders paint detail atlases. Only their geometry,
// deterministic random stream and diffuse swatches matter to this bake.
const ctx={fillRect(){},fillText(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}}
globalThis.document={createElement:()=>({getContext:()=>ctx})}
const group=new T.Group(),trees=[],seed=1166
const ground=()=>0
buildNorth(group,geo,ground,trees,seed)
buildConference(group)
buildCity(group,geo,ground,seed)
buildRoads(group,geo,ground,seed,trees)
buildGarden(group,trees,seed)
buildTowers(group,trees,seed,()=>vec3(0),uniform(0))
group.updateMatrixWorld(true)

const tris=[],counts={},a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3()
const ab=new T.Vector3(),ac=new T.Vector3(),matrix=new T.Matrix4(),tint=new T.Color()
function emit(a,b,c,color,cut=0){
  if(ab.subVectors(b,a).cross(ac.subVectors(c,a)).lengthSq()<Math.max(.000001,cut*cut))return
  if(Math.max(Math.min(a.x,b.x,c.x),-Math.max(a.x,b.x,c.x),Math.min(a.z,b.z,c.z),-Math.max(a.z,b.z,c.z))>540)return
  for(const v of [a,b,c])tris.push(v.x,v.y,v.z)
  tris.push(...color)
}
function triangleLayer(points,y,rgb){
  const p=points.map(([x,z])=>new T.Vector2(x,z))
  for(const [i,j,k] of T.ShapeUtils.triangulateShape(p,[]))
    emit(a.set(p[i].x,y,p[i].y),b.set(p[j].x,y,p[j].y),c.set(p[k].x,y,p[k].y),rgb)
}
// The scene uses a level site inside the probe region. The pavement and
// footpaths retain the offsets in their source meshes.
const layerStart=tris.length
for(const ring of geo.parks)triangleLayer(ring,.025,[.19,.27,.087])
for(const ring of geo.water)triangleLayer(ring,.035,[.035,.10,.115])
triangleLayer([[-45,-332],[65,-332],[65,-156],[-45,-156]],.048,[.135,.14,.145])
counts.land=(tris.length-layerStart)/12
group.traverse(m=>{
  if(!m.isMesh||m.material.transparent||m.material.isMeshBasicMaterial||/Moving traffic|Crossing signals|inlays|Plants|Warm diffusers|lighting, medians|far-/.test(m.name))return
  const {position,color}=m.geometry.attributes,ix=m.geometry.index
  const name=m.name||'conference',count=ix?.count||position.count
  const mantle=/幕墙/.test(name),tower=/石材/.test(name),road=/Roads/.test(name),city=/Yuhang|北区/.test(name)
  const threshold=city?8:road?4:tower?1.12:name==='conference'?.12:.45
  const start=tris.length
  for(let instance=0;instance<(m.isInstancedMesh?m.count:1);instance++){
    if(m.isInstancedMesh){
      m.getMatrixAt(instance,matrix)
      matrix.premultiply(m.matrixWorld)
    }else matrix.copy(m.matrixWorld)
    const col=m.material.color.clone()
    if(m.instanceColor){m.getColorAt(instance,tint);col.multiply(tint)}
    if(/glass|fins|办公楼/.test(name))col.multiply(new T.Color(.17,.25,.31))
    if(/stone|homes|住宅/.test(name))col.multiply(new T.Color(.43,.42,.39))
    if(/granite|asphalt|pavement/.test(name))col.multiplyScalar(.7)
    for(let i=0;i<count;i+=3){
      const j=ix?ix.getX(i):i
      a.fromBufferAttribute(position,j).applyMatrix4(matrix)
      b.fromBufferAttribute(position,ix?ix.getX(i+1):i+1).applyMatrix4(matrix)
      c.fromBufferAttribute(position,ix?ix.getX(i+2):i+2).applyMatrix4(matrix)
      tint.copy(col)
      if(color)tint.multiply(new T.Color().fromBufferAttribute(color,j))
      if(mantle)tint.setRGB(.09,.195,.265)
      if(name==='Central reflection pool')tint.setRGB(.022,.081,.098)
      if(name.includes('lawn'))tint.setRGB(.18,.25,.086)
      emit(a,b,c,[tint.r,tint.g,tint.b],threshold)
    }
  }
  counts[name]=(counts[name]||0)+(tris.length-start)/12
})
const triangles=tris.length/12
console.log('Static triangles',triangles,counts)
if(!tris.every(Number.isFinite)||triangles<3000||!counts['蓝色幕墙 / 玻璃竖梃'])throw Error('Invalid bake geometry')
const binary=new Float32Array(tris)
const scratch=mkdtempSync(join(tmpdir(),'dingchuang-sh-'))
try{
  const src=join(base,'scripts/bake.cpp'),tool=join(scratch,'bake'),input=join(scratch,'scene'),output=join(scratch,'volume')
  writeFileSync(input,new Uint8Array(binary.buffer))
  const sdk=process.platform==='darwin'?execFileSync('xcrun',['--show-sdk-path'],{encoding:'utf8'}).trim():null
  const includes=sdk?['-isysroot',sdk,'-isystem',join(sdk,'usr/include/c++/v1')]:[]
  execFileSync(process.env.CXX||'c++',[...includes,'-O3','-std=c++17','-pthread',src,'-o',tool],{stdio:'inherit'})
  execFileSync(tool,[input,output,samples,...Object.values(axes)].map(String),{stdio:'inherit'})
  const bytes=readFileSync(output)
  if(bytes.length!==probes*36)throw Error('Incomplete SH field')
  const stats={probes,triangles,samples,rays:probes*samples,nx,ny,nz,states:3,bytes:bytes.length,order:1,seed,
    sceneHash:createHash('sha256').update(new Uint8Array(binary.buffer)).digest('hex').slice(0,12)}
  const out='// Generated by node scripts/bake.mjs. RGB first-order irradiance SH, three skies.\n'+
    'export const grid='+JSON.stringify(axes)+'\nexport const stats='+JSON.stringify(stats)+
    '\nexport const encoded="'+bytes.toString('base64')+'"\n'
  writeFileSync(join(base,'assets/volume.js'),out)
  console.log('Embedded irradiance field',stats)
}finally{rmSync(scratch,{recursive:true,force:true})}
