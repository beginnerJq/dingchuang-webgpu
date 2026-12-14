// Screen-space specular correction for the glazing, paving, cars and water.
// Front-to-back bracketing adapted from tokyo-platform/src/water.ts (MIT,
// Copyright 2026 norio). The linear-depth convention follows its optics.ts.
import {RedFormat,UnsignedByteType,NearestFilter,HalfFloatType} from 'three/webgpu'
import {Fn,If,Loop,Break,bool,dot,float,isBackgroundDepth,getViewPosition,cross,min,mix,mrt,
  normalize,reflect,rtt,screenUV,smoothstep,textureSize,uniform,uv,vec2,vec3,vec4} from 'three/tsl'

// The existing normal prepass writes one extra R8 attachment. Use material
// families instead of classifying by brightness, which changes with the sky.
function materialMask(guide) {
  const pre=guide.passNode
  const tag=uniform(0).onObjectUpdate(({object})=>{
    switch(object.name){
      case 'Roads · pavement':
      case 'Garden / asphalt':return .18
      case '会议中心 · 雨后广场':
      case 'Garden / granite':return .34
      case '北区 · 办公楼':
      case 'Yuhang / far-glass':
      case 'Yuhang / far-fins':
      case 'Yuhang / near-fins':
      case 'Yuhang / near-glass':return .49
      case '蓝色幕墙 / 玻璃竖梃':return .65
      case 'Moving traffic · paint':
      case 'Moving traffic · details':
      case '停车场 · 轿车':
      case '停车场 · SUV':return .45
      case 'Central reflection pool':return .82
      case 'Xianlingang • ripples':return 1
      default:return 0
    }
  })
  const mask=pre.getTexture('reflector')
  mask.type=UnsignedByteType
  mask.format=RedFormat
  mask.minFilter=mask.magFilter=NearestFilter
  pre.setMRT(pre.getMRT().merge(mrt({reflector:tag})))
  return pre.getTextureNode('reflector')
}

export function buildSSR(raw,depth,guide,camera,options={}) {
  const mask=materialMask(guide)
  const projection=uniform(camera.projectionMatrix)
  const inverse=uniform(camera.projectionMatrixInverse)
  const strength=uniform(options.strength??1)
  const steps=24
  const trace=Fn(()=>{
    const guideSize=vec2(textureSize(guide,0)).toConst()
    const p=uv().mul(guideSize).floor().add(.5).div(guideSize).toConst()
    const surface=mask.sample(p).r.toConst()
    const mainGlass=surface.greaterThan(.58).and(surface.lessThan(.73))
    const limit=mainGlass.select(float(840),float(430))
    const center=guide.sample(p).toConst(), z=center.w
    const hit=vec4(0).toVar()
    const valid=surface.greaterThan(.07).and(strength.greaterThan(0)).and(z.lessThan(limit))
      .and(isBackgroundDepth(depth.sample(p).r).not())
    If(valid,()=>{
      const focal=vec2(projection[0][0],projection[1][1]).mul(vec2(.5,-.5)).toConst()
      const origin=getViewPosition(p,depth.sample(p).r,inverse).toConst()
      const view=normalize(origin).toConst()
      const water=surface.greaterThan(.74), glass=surface.greaterThan(.42).and(water.not())
      const normal=normalize(center.xyz).toConst()
      const pool=water.and(surface.lessThan(.9))
      const facing=dot(view,normal).abs().clamp(0,1).toConst()
      const grazing=facing.oneMinus()
      const fresnel=grazing.mul(grazing).toConst()
      const asphalt=mix(float(.106),float(.217),smoothstep(.21,.31,surface))
      const facade=mainGlass.select(float(.45),float(.24))
      const spec=water.select(pool.select(fresnel.mul(.25).add(.034),fresnel.mul(.47).add(.19)),
        glass.select(fresnel.mul(.36).add(facade),
          fresnel.mul(asphalt).mul(smoothstep(.22,.66,grazing))))
      const response=spec.mul(smoothstep(limit.mul(.56),limit,z).oneMinus()).toConst()
      If(response.greaterThan(.011),()=>{
        const dir=reflect(view,normal).toConst()
        const ray=origin.add(normal.mul(z.mul(.00064).add(.016))).toConst()
        const maxDist=water.select(float(83),glass.select(float(186),float(43))).toConst()
        const at=t=>ray.add(dir.mul(t))
        const project=q=>q.xy.mul(focal).div(q.z.negate()).add(.5)
        const surfaceAt=st=>{
          const tex=st.mul(guideSize).floor().clamp(0,guideSize.sub(1)).toConst()
          const tc=tex.add(.5).div(guideSize)
          const sample=guide.load(tex).toConst()
          const P=vec3(tc.sub(.5).div(focal).mul(sample.w),sample.w.negate()).toConst()
          return {P,N:sample.xyz,Z:sample.w}
        }
        // Signed distance to the receiver's tangent plane is stable along a
        // foreshortened wall. Also require world-space ray and depth proximity.
        const lo=float(0).toVar(),inFront=bool(true).toVar()
        const candidates=float(0).toVar()
        Loop(steps,({i})=>{
          const s=float(i).add(1).div(steps).toConst()
          const t=s.mul(s).mul(s.mul(.66).add(.34)).mul(maxDist).add(.03).toConst()
          const q=at(t).toConst()
          If(q.z.greaterThanEqual(-.36),()=>{Break()})
          const st=project(q).toConst()
          If(st.x.lessThan(0).or(st.x.greaterThan(1)).or(st.y.lessThan(0)).or(st.y.greaterThan(1)),()=>{Break()})
          const {P,N,Z}=surfaceAt(st)
          const gap=dot(P.sub(q),N).toConst()
          const ok=dot(N,dir).lessThan(-.018).and(Z.greaterThan(.25))
          const behind=ok.and(gap.greaterThanEqual(0))
          const test=inFront.and(behind).and(dot(normal,N).lessThan(.99))
            .and(gap.lessThan(t.sub(lo).mul(1.7).add(Z.mul(.016)).add(.24)))
          If(test,()=>{
            candidates.addAssign(1)
            const a=lo.toVar(),b=t.toVar()
            Loop(5,()=>{
              const m=a.add(b).mul(.5).toConst(),q=at(m).toConst()
              const {P,N,Z}=surfaceAt(project(q))
              If(Z.greaterThan(.25).and(dot(P.sub(q),N).greaterThanEqual(0)),()=>{b.assign(m)}).Else(()=>{a.assign(m)})
            })
            const hitPos=at(b).toConst(),hitUV=project(hitPos).toConst()
            const recv=surfaceAt(hitUV)
            const edge=min(hitUV,hitUV.oneMinus())
            const pixel=recv.Z.div(guideSize.y.mul(focal.y.abs()))
            const diff=recv.P.sub(hitPos)
            const confidence=smoothstep(.002,.058,min(edge.x,edge.y))
              .mul(smoothstep(.06,pixel.mul(2.7).add(.11),cross(diff,dir).length()).oneMinus())
              .mul(smoothstep(.05,pixel.mul(6).add(.09),diff.z.abs()).oneMinus())
              .mul(smoothstep(.015,.19,dot(dir,recv.N).negate()))
              .mul(smoothstep(.74,1,b.div(maxDist)).oneMinus())
              .mul(smoothstep(1.35,4.25,hitUV.sub(p).mul(guideSize).length()))
            const value=response.mul(confidence).toConst()
            If(value.greaterThan(.002).and(isBackgroundDepth(depth.sample(hitUV).r).not()),()=>{
              const reflection=raw.level(0).sample(hitUV).rgb.min(3)
              const tint=glass.select(vec3(.54,.78,.95),water.select(vec3(.82,.96,1),vec3(.83,.87,.9)))
              hit.assign(vec4(reflection.mul(tint).mul(value),value))
              Break()
            })
            If(candidates.greaterThanEqual(2),()=>{Break()})
          })
          inFront.assign(behind.not())
          lo.assign(t)
        })
      })
    })
    return hit
  })
  const radiance=rtt(trace(),null,null,{resolutionScale:.5,type:HalfFloatType,depthBuffer:false,
    minFilter:NearestFilter,magFilter:NearestFilter})
  radiance.name='dingchuangSSR'

  // Joint bilateral upsample. Keep zero-valued misses in the denominator so
  // they blend back to the non-SSR material response rather than stretching a hit.
  const reconstruct=Fn(()=>{
    const p=screenUV.toConst()
    const tag=mask.sample(p).r.toConst()
    const result=vec4(0).toVar()
    If(tag.greaterThan(.07).and(strength.greaterThan(0)),()=>{
      const size=vec2(textureSize(radiance,0)).toConst()
      const pixel=p.mul(size).sub(.5).toConst()
      const first=pixel.add(.5).floor().toConst()
      const center=guide.sample(p).toConst()
      const distance=center.w.mul(.013).add(.073)
      const weight=float(0).toVar()
      for(let y=-1;y<=1;y++) for(let x=-1;x<=1;x++){
        const k=first.add(vec2(x,y)).clamp(0,size.sub(1)).toConst()
        const q=k.add(.5).div(size).toConst()
        const s=guide.sample(q).toConst()
        const ds=k.sub(pixel)
        const b=dot(ds,ds).mul(-1.41).exp2()
        const matched=smoothstep(.78,.99,dot(s.xyz,center.xyz))
          .mul(smoothstep(distance,distance.mul(2.5),s.w.sub(center.w).abs()).oneMinus())
        const w=b.mul(matched).mul(mask.sample(q).r.sub(tag).abs().lessThan(.045).select(1,0)).toConst()
        result.addAssign(radiance.load(k).mul(w))
        weight.addAssign(w)
      }
      result.divAssign(weight.max(.87))
    })
    return result
  })()
  const base=raw.sample(screenUV).rgb
  const influence=strength.clamp(0,1.4)
  const amount=reconstruct.a.mul(influence).min(.94)
  const debug=reconstruct.rgb.mul(influence)
  // Retain pane emission on lit windows. Preserve the refracted component
  // of the pool, where a planar ray already covers off-screen geometry.
  const coat=mask.sample(screenUV).r
  const windowLit=coat.greaterThan(.58).and(coat.lessThan(.73)).select(smoothstep(.37,.95,base.r),float(0))
  const weight=windowLit.mul(.78).oneMinus()
  return {color:base.add(debug.sub(base.mul(amount)).mul(weight)),debug,confidence:amount,strength,update(){}}
}
