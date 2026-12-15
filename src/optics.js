// Solar mapping and highlight roll-off adapted for this scene from tokyo-platform
// (Copyright 2026 norio, MIT). One output conversion, handled by RenderPipeline.
import * as T from 'three/webgpu'
import { isBackgroundDepth,rtt,vec2,vec3,vec4,float,mix,uniform,screenUV,screenCoordinate,texture,dot,exp,fract,sin,smoothstep,positionWorldDirection as dir } from 'three/tsl'
import {bloom} from 'three/addons/tsl/display/BloomNode.js'

export function atmosphere(scene,day,sunset,evening,overcast){
  const direction=uniform(new T.Vector3()),angle=uniform(new T.Vector2())
  const horizon=uniform(new T.Color())
  // Keep the panorama as a low-frequency environment detail, while the
  // visible sky is built from the same sun direction as the scene lighting.
  // This removes the fixed-skybox look without adding a full ray marcher.
  const skyFor=(ray,reflected=false)=>{
    const alt=ray.y.clamp(-1,1).asin()
    const relative=ray.z.atan(ray.x).sub(angle.x).mul(1/(2*Math.PI))
    const disc=ray.distance(direction)
    const warp=smoothstep(angle.y,1.55,alt).oneMinus()
    const pano=(tex,u,h)=>texture(tex,vec2(relative.add(u),alt.sub(angle.y.sub(h).mul(warp)).mul(1/Math.PI).add(.5))).rgb
    const panoDay=pano(day,.595,.838)
    const panoSunset=pano(sunset,.6003,.0399)
    const panoSky=mix(panoDay,panoSunset,evening)

    const sunHeight=direction.y.clamp(-1,1)
    const horizonColor=mix(vec3(.62,.75,.88),vec3(.78,.81,.82),overcast)
    const zenithColor=mix(vec3(.075,.24,.58),vec3(.45,.50,.54),overcast)
    const duskHorizon=vec3(.93,.37,.15)
    const duskZenith=vec3(.12,.20,.42)
    const dayGradient=mix(horizonColor,zenithColor,smoothstep(-.12,.78,alt))
    const duskGradient=mix(duskHorizon,duskZenith,smoothstep(-.08,.72,alt))
    const gradient=mix(dayGradient,duskGradient,evening)
    const horizonLift=exp(alt.mul(-8.2).max(-8)).mul(.12).mul(sunHeight.max(0))
    const solarGlow=exp(ray.distance(direction).mul(-19)).mul(.19).mul(sunHeight.max(.08))
    const base=gradient.add(vec3(.33,.40,.52).mul(horizonLift)).add(vec3(1,.43,.14).mul(solarGlow).mul(evening))

    // Two very cheap band-limited layers give clouds a coherent silhouette.
    // They are evaluated only for sky pixels and are reduced in dusk/overcast.
    const cloudBand=smoothstep(-.015,.11,alt).mul(smoothstep(.72,.32,alt))
    const drift=relative.mul(2.6).add(alt.mul(.14))
    const broad=sin(drift.mul(14.0).add(alt.mul(8.0))).mul(.5).add(.5)
    const detail=sin(drift.mul(39.0).sub(alt.mul(21.0))).mul(.5).add(.5)
    const cloudDensity=smoothstep(.53,.72,broad.mul(.72).add(detail.mul(.28))).mul(cloudBand)
    const cloudLight=mix(vec3(.66,.74,.82),vec3(1.08,1.03,.94),direction.y.max(0))
    const cloudAmount=cloudDensity.mul(evening.mul(-.32).add(.62)).mul(overcast.mul(.38).add(.62))
    const procedural=mix(base,base.mul(.92).add(cloudLight.mul(.24)),cloudAmount)
    const hdr=mix(procedural,panoSky,overcast.mul(.18).add(.24))

    // A small, direction-aware solar disc and halo. The post flare remains
    // depth-tested, while this disc is part of the physically coherent sky.
    const solarTint=mix(vec3(1,.94,.80),vec3(1,.48,.16),evening)
    const solarDisc=smoothstep(.0051,.0082,disc).oneMinus().mul(8.5).mul(solarTint)
    const halo=smoothstep(.008,.045,disc).oneMinus().mul(.24).mul(solarTint)
    const sky=hdr.add(solarDisc).add(halo)
    if(!reflected)return sky
    const ground=mix(vec3(.123,.157,.176),vec3(.045,.044,.053),evening)
    return mix(ground,sky.min(2.8),smoothstep(-.26,.14,ray.y))
  }
  scene.backgroundNode=skyFor(dir)
  const update=sun=>{
    direction.value.copy(sun.position).normalize()
    angle.value.set(Math.atan2(sun.position.z,sun.position.x),Math.asin(direction.value.y))
    horizon.value.copy(scene.fog.color)
  }
  return {update,sample:ray=>skyFor(ray,true)}
}

// Keep straight lines straight at the centre, with a weak optical falloff at the edge.
export function film(raw,depth,camera,sun,evening,hi,opt,overcast,ssr,shafts){
  const time=uniform(0),screenSun=uniform(new T.Vector3()),aspect=uniform(1)
  const st=screenUV, lens=st.mul(2).sub(1), r2=dot(lens,lens)
  const ca=lens.mul(r2).mul(.000105)
  const sceneColor=hi?vec3(raw.sample(st.add(ca)).r,raw.g,raw.sample(st.sub(ca)).b):raw.rgb
  const reflected=ssr?sceneColor.add(ssr.color.sub(raw.rgb)):sceneColor
  const lit=shafts?reflected.add(shafts.color):reflected
  const hdr=hi?rtt(vec4(lit,1),null,null,{depthBuffer:false,type:T.HalfFloatType}):raw
  let glow=vec3(0),flare=vec3(0)
  if(hi&&!opt.has('noglow')){
    const pass=bloom(hdr,.125,.36,.93)
    pass.setResolutionScale(.37)
    glow=pass.rgb
  }
  if(hi&&!opt.has('noflare')){
    // Visibility of the solar disc, sampled from the actual depth buffer.
    // A blocked or offscreen sun produces neither star nor secondary ghost.
    let vis=float(0)
    for(let k=0;k<9;k++){
      const a=k*Math.PI*.25, r=k===8?0:.0047
      const coord=screenSun.xy.add(vec2(float(r*Math.cos(a)).div(aspect),r*Math.sin(a)))
      vis=vis.add(isBackgroundDepth(depth.sample(coord.clamp(.001,.999)).r).select(float(1/9),float(0)))
    }
    const aperture=vis.mul(screenSun.z).mul(overcast.oneMinus())
    const delta=st.sub(screenSun.xy).mul(vec2(aspect,1))
    const d=delta.length()
    const star=delta.y.atan(delta.x.add(.000001)).mul(5).add(.32).cos().abs().pow(95).mul(exp(d.mul(-24)))
    const glowCore=exp(d.mul(-7)).mul(.15).add(exp(d.mul(-43)).mul(.66))
    const ghost=st.sub(.5).add(screenSun.xy.sub(.5).mul(.56)).mul(vec2(aspect,1)).length()
    const ring=smoothstep(.047,.065,ghost).mul(smoothstep(.065,.073,ghost).oneMinus())
    const tint=mix(vec3(1,.875,.71),vec3(1,.49,.16),evening)
    flare=tint.mul(glowCore.add(star.mul(3.1))).add(vec3(.014,.027,.037).mul(ring)).mul(aperture)
  }
  const color=hdr.rgb.add(glow).add(flare)
  const x0=color.mul(float(1).sub(r2.mul(.105))).mul(evening.mul(.17).add(.83)).sub(.003).max(0)
  const luma=dot(x0,vec3(.24,.68,.08))
  const x=mix(x0,vec3(luma),smoothstep(.78,3.8,luma).mul(.12))
  const roll=x.mul(x.mul(2.46).add(.065)).div(x.mul(x.mul(2.43).add(.87)).add(.128)).clamp()
  const y=dot(roll,vec3(.23,.69,.08))
  const graded=mix(vec3(y),roll,evening.mul(-.055).add(.93).sub(overcast.mul(.31)))
    .mul(mix(vec3(.90,.994,1.08),vec3(1.024,1.009,.983),smoothstep(.03,.69,y)))
    .add(vec3(.0015,.004,.008).mul(smoothstep(0,.3,y).oneMinus()))
  const noise=fract(fract(dot(screenCoordinate.add(fract(time.mul(11)).mul(263)),vec2(.06711056,.00583715))).mul(52.9829189)).sub(.5)
  const final=opt.has('grain')?graded.add(noise.mul(.006).mul(y.clamp(.025,.65).sqrt())):graded
  const projected=new T.Vector3(),forward=new T.Vector3()
  return {output:vec4(final.max(0),1),flare,glow,update(t){
    time.value=t;aspect.value=camera.aspect
    camera.updateMatrixWorld()
    camera.getWorldDirection(forward)
    projected.copy(sun.position).normalize()
    const dot=forward.dot(projected)
    projected.multiplyScalar(800).add(camera.position).project(camera)
    const fade=1-T.MathUtils.smoothstep(Math.max(Math.abs(projected.x),Math.abs(projected.y)),.96,1)
    screenSun.value.set(.5+.5*projected.x,.5-.5*projected.y,dot>0?fade:0)
  }}
}
