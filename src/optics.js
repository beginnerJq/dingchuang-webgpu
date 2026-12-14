// Solar mapping and highlight roll-off adapted for this scene from tokyo-platform
// (Copyright 2026 norio, MIT). One output conversion, handled by RenderPipeline.
import * as T from 'three/webgpu'
import { isBackgroundDepth,rtt,vec2,vec3,vec4,float,mix,uniform,screenUV,screenCoordinate,texture,dot,exp,fract,smoothstep,positionWorldDirection as dir } from 'three/tsl'
import {bloom} from 'three/addons/tsl/display/BloomNode.js'

export function atmosphere(scene,day,sunset,evening,overcast){
  const direction=uniform(new T.Vector3()),angle=uniform(new T.Vector2())
  const horizon=uniform(new T.Color())
  const skyFor=(dir,reflected=false)=>{
    const alt=dir.y.clamp(-1,1).asin()
    const relative=dir.z.atan(dir.x).sub(angle.x).mul(1/(2*Math.PI))
    const disc=dir.distance(direction)
    const warp=smoothstep(angle.y,1.55,alt).oneMinus()
    const sky=(tex,u,h)=>texture(tex,vec2(relative.add(u),alt.sub(angle.y.sub(h).mul(warp)).mul(1/Math.PI).add(.5))).rgb
    const sunSky=sky(day,.595,.838)
    const lowSky=sky(sunset,.6003,.0399)
    const twilight=lowSky.div(lowSky.oneMinus().max(.11)).mul(vec3(.42,.45,.54))
    const zenith=sunSky.pow(1.28).mul(vec3(1.05,1.28,1.48))
    const tint=mix(vec3(1,.91,.72),vec3(1,.48,.135),evening)
    const halo=evening.mul(.025).add(.004).div(disc.pow(2).add(.011))
    const corona=halo.add(smoothstep(.006,.009,disc).oneMinus().mul(24))
    const atmosphere=mix(horizon,mix(zenith,twilight,evening),smoothstep(-.045,.29,alt))
    const hdr=mix(atmosphere.add(tint.mul(corona)),mix(horizon,vec3(1.4,1.43,1.45),smoothstep(-.07,.25,alt)),overcast)
    if(!reflected)return hdr
    // Only environment radiance outside the screen. Never sample a panorama
    // of buildings from an unrelated point in the block.
    const ground=mix(vec3(.123,.157,.176),vec3(.045,.044,.053),evening)
    return mix(ground,hdr.min(2.6),smoothstep(-.26,.14,dir.y))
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
