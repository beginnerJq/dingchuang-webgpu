// Reuse the bank mesh and its matching water grid. Depth follows the actual
// sculpted bed, including all bends and tributaries in the imported polygons.
import * as T from 'three/webgpu'
import {
  attribute, cameraPosition, cameraViewMatrix, clamp, dot,
  exp, float, length, max, min, mix, normalize, positionWorld, pow,
  reflect, sin, smoothstep, texture, uniform, vec2, vec3
} from 'three/tsl'

function measureBed(water) {
  const grid=water.parent?.children.find(m=>m.name==='Yuhang • ground')?.geometry?.attributes.position
  const {position,color}=water.geometry.attributes
  const depths=new Float32Array(position.count)
  // X and Z coordinates on these grids are integral metres and within ±1200.
  const key=(p,i)=>p.getX(i)*4096+p.getZ(i)
  const indices=new Map()
  for(let i=0;i<position.count;i++){
    indices.set(key(position,i),i)
    depths[i]=color?Math.max(.08,Math.min(2,(color.getY(i)-.1)*15)):1.2
  }
  if(grid)for(let j=0;j<grid.count;j++){
    const i=indices.get(key(grid,j))
    if(i!==undefined)depths[i]=position.getY(i)-grid.getY(j)
  }
  water.geometry.setAttribute('riverDepth',new T.BufferAttribute(depths,1))
}

// The river and screen-space pass share the same perturbed world normal.
export function enhanceRiver(water,sky,evening,sun,hi) {
  measureBed(water)
  const previous=water.material
  const waveMap=previous.normalMap
  const elapsed=uniform(0),sunward=uniform(new T.Vector3(0,1,0))
  const point=positionWorld
  const eye=cameraPosition.sub(point)
  const view=normalize(eye)
  const distance=length(eye)
  const depth=clamp(attribute('riverDepth','float'),0,2.1)
  const deep=smoothstep(.02,1.86,depth)
  const near=smoothstep(42,330,distance).oneMinus()
  const xz=point.xz
  const drift=vec2(.024,-.013).mul(elapsed)
  const slopeAt=uv=>texture(waveMap,uv).rg.sub(.5).mul(2)
  // Cross-wind bands drift at different rates. Hardware mip levels suppress
  // unresolved capillary ripples before the long swells vanish.
  const a=slopeAt(xz.mul(vec2(.066,.092)).add(drift))
  const b=slopeAt(xz.yx.mul(vec2(.126,.162)).sub(drift.mul(.87))).yx
  const c=hi?slopeAt(xz.mul(vec2(.352,.48)).add(drift.mul(1.8))):vec2(0)
  const swell=sin(dot(xz,vec2(.63,.34)).add(elapsed.mul(1.35)))
  const slopes=a.mul(.36).add(b.mul(.22)).add(c.mul(.13))
    .add(vec2(.012,.007).mul(swell)).mul(near.mul(.69).add(.31))
    .mul(deep.mul(.36).add(.64))
  const normal=normalize(vec3(slopes.x,1,slopes.y))
  const direction=reflect(view.negate(),normal)
  const cosine=clamp(dot(normal,view),0,1)
  const fresnel=pow(cosine.oneMinus(),4.65).mul(.95).add(.023)

  const skyDir=normalize(vec3(direction.x,max(.018,direction.y),direction.z))
  const mirror=sky(skyDir)
  // The refracted path through the green column lengthens at grazing angles.
  // This is bed attenuation only. No scene-colour or depth pass is sampled.
  const path=depth.div(max(.58,cosine.mul(.28).add(.72)))
  const transmission=exp(vec3(-1.49,-.77,-.69).mul(path))
  const brokenLight=pow(clamp(a.x.add(b.y).mul(1.8).add(.45),0,1),3)
  const sand=vec3(.25,.255,.143).mul(brokenLight.mul(.42).add(.83))
  const scatter=mix(vec3(.029,.155,.151),vec3(.018,.093,.115),evening)
  const body=mix(scatter,sand,transmission)
    .mul(smoothstep(.015,.44,depth).mul(.48).add(.52))
  const amount=min(.965,fresnel.mul(.79).add(mix(float(.12),float(.215),deep)))
  const highlight=clamp(dot(direction,sunward),0,1)
  const glint=pow(highlight,1450).mul(7.1).add(pow(highlight,110).mul(.49))
  const lightTint=mix(vec3(1,.92,.79),vec3(1,.56,.27),evening)
  // Lambert lighting retains the renderer's bridge and tree shadows. The
  // reflected sky and facades contribute radiance independently of them.
  const material=new T.MeshLambertNodeMaterial()
  material.normalNode=normal.transformDirection(cameraViewMatrix)
  material.colorNode=body.mul(amount.oneMinus()).add(lightTint.mul(glint))
  material.emissiveNode=mirror.mul(vec3(.88,.985,1)).mul(amount)
  material.name='闲林港 / 风纹与河岸倒影'
  water.material=material
  previous.dispose()

  function update(t=0) {
    elapsed.value=t
    sunward.value.copy(sun.position).sub(sun.target.position).normalize()
  }
  update()
  return {update}
}
