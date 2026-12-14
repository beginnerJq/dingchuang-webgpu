import {Lighting, NearestFilter, RedFormat, UnsignedByteType} from 'three/webgpu'
import {Fn, If, builtinAOContext, context, dot, float, isBackgroundDepth, mix, mrt,
  normalView, pass, positionView, rtt, screenUV, smoothstep, textureSize, uniform, uv, vec2, vec4} from 'three/tsl'
import {ao} from 'three/addons/tsl/display/GTAONode.js'

// The unmultisampled guide retains signed view normals and metric eye distance
// together in RGBA16F. This keeps depth precision independent of the Z convention.
export function buildAmbient(scene, camera, color) {
  const pre = pass(scene,camera,{samples:0,minFilter:NearestFilter,magFilter:NearestFilter})
  pre.name = 'Ambient visibility · surface guide'
  pre.transparent = false
  pre.lighting = new Lighting()
  pre.lighting.enabled = false
  pre.contextNode = context({getAO:null})
  pre.setMRT(mrt({output:vec4(normalView,positionView.z.negate())}))
  const depth = pre.getTextureNode('depth'), guide = pre.getTextureNode()
  const occ = ao(depth,guide,camera)
  occ.resolutionScale = .5
  occ.radius.value = 2.45
  occ.thickness.value = 1.85
  occ.samples.value = 20
  const raw = occ.getTextureNode()
  const projection = uniform(camera.projectionMatrix)

  // The filter runs once per full-resolution pixel. Reconstruct signed distances
  // to the central tangent plane so a receding road stays smooth even at grazing
  // angles. Absolute depth and normal agreement reject silhouettes and corners.
  const reconstruct = Fn(() => {
    const p = uv().toConst()
    const center = guide.sample(p).toConst()
    const visibility = float(1).toVar()
    const z = center.w
    const fullSize = vec2(textureSize(guide,0)).toConst()
    const halfSize = vec2(textureSize(raw,0)).toConst()
    const invFocal = vec2(projection[0][0],projection[1][1]).reciprocal().toConst()
    const pixelsPerMetre = fullSize.y.mul(.5).div(invFocal.y.mul(z.max(.02))).toConst()
    const radiusPx = pixelsPerMetre.mul(occ.radius).toConst()
    If(isBackgroundDepth(depth.sample(p).r).not().and(radiusPx.greaterThan(.9)), () => {
      const n = center.xyz
      const pixel = p.mul(halfSize).toConst()
      const base = pixel.floor().add(.5).toConst()
      const at = (q,d) => q.sub(.5).mul(vec2(2,-2)).mul(invFocal).mul(d)
      const centerXY = at(p,z).toConst()
      const sigma = pixelsPerMetre.reciprocal().mul(1.65).add(.028).min(.41).toConst()
      const total = float(0).toVar(), sum = float(0).toVar()
      for(let j=-1;j<=1;j++) for(let i=-1;i<=1;i++){
        const tap = base.add(vec2(i,j)).toConst()
        const q = tap.div(halfSize).toConst()
        const sample = guide.load(q.mul(fullSize).clamp(0,fullSize.sub(1))).toConst()
        const dz = sample.w.sub(z).toConst()
        const plane = dot(at(q,sample.w).sub(centerXY),n.xy).sub(dz.mul(n.z)).abs()
        const planeWeight = smoothstep(sigma.mul(.18),sigma.mul(2.2),plane).oneMinus()
        const depthWeight = smoothstep(sigma.mul(2.8),sigma.mul(9),dz.abs()).oneMinus()
        const cosine = dot(n,sample.xyz).clamp(0,1)
        const normalWeight = smoothstep(.58,.985,cosine)
        const delta = tap.sub(pixel)
        const spatial = dot(delta,delta).mul(-.69).exp2()
        const weight = spatial.mul(planeWeight).mul(depthWeight).mul(normalWeight).toConst()
        total.addAssign(weight)
        // Explicit texel loads avoid implicit LOD derivatives in this branch.
        // Chaining .level() after .sample() loses the pass texture UV in r187.
        sum.addAssign(raw.load(tap.clamp(0,halfSize.sub(1))).r.mul(weight))
      }
      // Confidence fades out isolated, unmatched half-res samples on thin leaves.
      const confidence = smoothstep(.025,.64,total).mul(smoothstep(.9,4.5,radiusPx))
      const filtered = sum.div(total.max(.0001)).clamp(.09,1).pow(1.12)
      visibility.assign(mix(float(1),filtered,confidence))
    })
    return visibility
  })
  const target = rtt(reconstruct(),null,null,{format:RedFormat,type:UnsignedByteType,depthBuffer:false})
  target.name = 'dcFilteredAO'
  const ambient = target.sample(screenUV).r
  color.contextNode = builtinAOContext(ambient)
  return {ambient, guide, depth, update(){}}
}
