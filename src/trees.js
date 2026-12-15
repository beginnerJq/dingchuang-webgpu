import * as THREE from 'three/webgpu'
import {billboarding} from 'three/tsl'

const V = THREE.Vector3, TAU = Math.PI * 2
const up = new V(0, 1, 0)
const radial = a => new V(Math.cos(a), 0, Math.sin(a))
function generator(seed) {
  let n = seed >>> 0
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return n / 4294967296
  }
}

// All textures are local. Color under transparent texels is retained so
// trilinear filtering won't paint a black fringe around the tree at distance.
function paint(size, fill) {
  const data = new Uint8Array(size * size * 4)
  fill(data, size)
  const map = new THREE.DataTexture(data, size, size)
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

function leafSpray(distant) {
  const rng = generator(distant ? 419 : 725)
  return paint(256, (pixels, n) => {
    pixels.fill(165)
    for (let i = 3; i < pixels.length; i += 4) pixels[i] = 0
    // Thin tapered strokes with a central fold define twigs and sunlit leaves.
    function stroke(x, y, a, length, width, brightness, stem = false) {
      const c = Math.cos(a), s = Math.sin(a)
      const dx = Math.abs(c * length) + width
      const dy = Math.abs(s * length) + width
      const x0 = Math.max(1, Math.floor(x - dx)), y0 = Math.max(1, Math.floor(y - dy))
      for (let j = y0; j <= Math.min(n - 2, y + dy); j++) {
        for (let i = x0; i <= Math.min(n - 2, x + dx); i++) {
          const u = ((i - x) * c + (j - y) * s) / length
          const v = ((j - y) * c - (i - x) * s) / width
          if (Math.abs(u) > 1 || Math.abs(v) > (stem ? 1 : 1 - u * u)) continue
          const k = (j * n + i) * 4
          const rib = !distant && !stem && Math.abs(v) < .095
          const value = Math.min(255, brightness * (stem ? 1 : 1 + u * .08 + Math.sign(v) * .09) * (rib ? 1.14 : 1))
          pixels[k] = value * (distant || stem ? 1 : .96)
          pixels[k + 1] = Math.min(255,value * (stem ? .79 : distant ? .99 : 1.035))
          pixels[k + 2] = value * (stem ? .47 : .89)
          pixels[k + 3] = 255
        }
      }
    }
    const lobes = distant ? 42 : 17
    for (let i = 0; i < lobes; i++) {
      const a = TAU * i / lobes + rng() * .12, r = Math.sqrt(rng()) * 80
      const x = 128 + r * Math.cos(a), y = 125 + r * Math.sin(a)
      if (!distant) stroke((128 + x) / 2, y / 2, Math.atan2(y, x - 128), Math.hypot(y, x - 128) / 2, 1.35, 75, true)
      const light = 125 + rng() * 80 + y * .15
      for (let j = 0; j < (distant ? 120 : 29); j++) {
        const angle = rng() * TAU, radius = Math.sqrt(rng()) * (distant ? 33 : 40)
        const size = (distant ? 3 : 7) + rng() * (distant ? 4 : 9)
        stroke(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius,
          angle + rng() * .75, size, size * (.28 + .24 * rng()), light * (.65 + rng() * .58))
      }
    }
  })
}

function barkTexture() {
  const rng = generator(167)
  const map = paint(128, (pixels, n) => {
    const ridges = Array.from({length: n}, () => .65 + rng() * .35)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = 4 * (j * n + i)
      const x = Math.round(i + 1.6 * Math.sin(j / n * TAU + i * .1))
      const value = 255 * ridges[(x + n) % n] * (.78 + .22 * rng())
      pixels.set([value, value, value, 255], k)
    }
  })
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  return map
}

function groundTexture() {
  return paint(64, (pixels, n) => {
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const d = Math.hypot(i - 31.5, j - 31.5) / 31.5
      const ao = .4 * Math.exp(-3.9 * d * d) + .36 * Math.exp(-140 * d * d)
      pixels.set([255, 255, 255, d < 1 ? ao * 255 : 0], 4 * (j * n + i))
    }
  })
}

class Buffer {
  p = []
  n = []
  uv = []
  rgb = []
  idx = []
  vertex(p, n, u, v, light) {
    this.p.push(p.x, p.y, p.z)
    this.n.push(n.x, n.y, n.z)
    this.uv.push(u, v)
    this.rgb.push(light, light, light)
  }
  geometry() {
    const g = new THREE.BufferGeometry()
    for (const [name, data, size] of [
      ['position', this.p, 3], ['normal', this.n, 3], ['color', this.rgb, 3], ['uv', this.uv, 2]
    ]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size))
    g.setIndex(this.idx)
    g.computeBoundingBox()
    return g
  }
}

// The stem follows a bent growth axis. Each ring shares the preceding frame's
// roll, with a duplicated seam and bark coordinates along the length.
function branch(buf, rng, {p, dir, length, base, taper, segments, sides, bend, twist, rise}) {
  const knots = []
  let orientation = new THREE.Quaternion().setFromUnitVectors(up, dir)
  const start = buf.p.length / 3
  for (let j = 0; j <= segments; j++) {
    const t = j / segments, radius = base * (1 - t * taper)
    knots.push({p, radius, dir})
    for (let i = 0; i <= sides; i++) {
      const normal = radial(TAU * i / sides).applyQuaternion(orientation)
      const light = (.7 + .28 * Math.min(1, p.y * 4)) * (.84 + .16 * rng())
      buf.vertex(p.clone().addScaledVector(normal, radius), normal,
        i / sides * Math.max(1, Math.round(base * 80)), length * t * 8, light)
      if (j === segments || i === sides) continue
      const a = start + j * (sides + 1) + i, b = a + sides + 1
      buf.idx.push(a, b, a + 1, a + 1, b, b + 1)
    }
    p = p.clone().addScaledVector(dir, length / segments)
    const next = dir.clone().addScaledVector(radial(rng() * TAU), bend).addScaledVector(up, rise).normalize()
    orientation.premultiply(new THREE.Quaternion().setFromUnitVectors(dir, next))
    orientation.multiply(new THREE.Quaternion().setFromAxisAngle(up, twist))
    dir = next
  }
  return t => {
    const i = Math.min(segments - 1, Math.floor(t * segments)), k = t * segments - i
    const a = knots[i], b = knots[i + 1]
    return {p: a.p.clone().lerp(b.p, k), radius: a.radius + (b.radius - a.radius) * k,
      dir: a.dir.clone().lerp(b.dir, k).normalize()}
  }
}

function slots(count, rng) {
  const phases = Array.from({length: count}, (_, i) => TAU * (i + .45 * rng()) / count)
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[phases[i], phases[j]] = [phases[j], phases[i]]
  }
  return phases
}

// The per-vertex normal is shared across front and back sides. Most of the
// gradient follows the parent crown, with local relief inside each spray.
function spray(buf, origin, direction, roll, w, h, center, shade, vertical = 1) {
  const q = new THREE.Quaternion().setFromUnitVectors(up, direction)
  const side = radial(roll).applyQuaternion(q)
  const face = side.clone().cross(direction)
  const base = buf.p.length / 3
  for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const p = origin.clone().addScaledVector(direction, h * v).addScaledVector(side, w * (u - .5))
    const normal = p.clone().sub(center)
    normal.y *= vertical
    normal.normalize().addScaledVector(face, .15).addScaledVector(up, .41)
    normal.addScaledVector(side, (u - .5) * .6).addScaledVector(direction, (v - .5) * .45).normalize()
    const light = shade * (.74 + v * .33) * (1 + Math.min(.25, normal.y * .27))
    buf.vertex(p, normal, u, v, light)
  }
  buf.idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
}

const forms = {
  street: {trunk: .64, fork: .43, reach: .29, length: .14, spread: .85, crown: .69, size: .18},
  park:   {trunk: .60, fork: .30, reach: .32, length: .16, spread: .91, crown: .61, size: .20}
}
function broadleaf(wood, leaves, rng, type, low) {
  const s = forms[type]
  const trunk = branch(wood, rng, {
    p: new V(0, -.009, 0), dir: up, length: s.trunk, base: .0215, taper: .7,
    segments: low ? 4 : 6, sides: low ? 5 : 7, bend: .038, twist: .02, rise: .05
  })
  const center = new V(0, s.crown, 0), tips = []
  const count = low ? 6 : 7, angles = slots(count, rng)
  for (let i = 0; i <= count; i++) {
    const top = i === count
    const t = top ? 1 : (i + rng()) / count
    const root = trunk(s.fork + (1 - s.fork) * t)
    const angle = (1.18 - .53 * t) * s.spread
    const dir = top ? root.dir : radial(angles[i]).multiplyScalar(Math.sin(angle))
      .addScaledVector(root.dir, Math.cos(angle)).normalize()
    const limb = branch(wood, rng, {
      p: root.p, dir, length: top ? .205 : s.reach * (1.12 - t * .27 + rng() * .13),
      base: root.radius * (top ? 1 : .65), taper: .77, segments: low ? 2 : 3, sides: low ? 3 : 4,
      bend: .18, twist: -.09, rise: .084
    })
    const bias = rng() * TAU
    const branches = low ? 2 : 3
    for (let j = 0; j < branches; j++) {
      const tip = j === branches - 1
      const knot = limb(tip ? 1 : .31 + .56 * (j + rng()) / (branches - 1))
      const out = tip ? knot.dir : radial(bias + j * Math.PI).addScaledVector(knot.dir, .64).addScaledVector(up, .25).normalize()
      const length = s.length * (.77 + .38 * rng())
      const twig = branch(wood, rng, {
        p: knot.p, dir: out, base: knot.radius * (tip ? 1 : .64), length, taper: .92,
        segments: 1, sides: 3, bend: .09, twist: .1, rise: .15
      })
      tips.push({twig, out})
    }
  }
  const sprays = low ? 5 : 8
  for (const {twig, out} of tips) {
    const angle = rng() * TAU
    for (let j = 0; j < sprays; j++) {
      const t = (j + rng()) / sprays
      const {p} = twig(t)
      const dir = radial(angle + 2.4 * j).addScaledVector(out, .44).addScaledVector(up, rng() * 1.75 - .75).normalize()
      const size = s.size * (.74 + rng() * .54) * (low ? 1.34 : 1)
      const shade = (.88 + .34 * rng()) * THREE.MathUtils.clamp(.78 + p.y - s.crown + .22 * t, .55, 1.2)
      spray(leaves, p, dir, rng() * TAU, size * 1.11, size, center, shade)
    }
  }
}

function pine(wood, leaves, rng, low) {
  const stem = branch(wood, rng, {
    p: new V(0, -.009, 0), dir: up, length: .95, base: .018, taper: .95,
    segments: 6, sides: 6, bend: .014, twist: .021, rise: .10
  })
  const center = new V(0, .52, 0), count = low ? 26 : 39
  const angles = []
  while (angles.length < count) {
    const offset = rng() * TAU
    angles.push(...slots(5, rng).map(a => a + offset))
  }
  for (let i = 0; i < count; i++) {
    const t = (i + rng()) / count, a = angles[i]
    const k = stem(.20 + .78 * t), dir = radial(a).addScaledVector(up, -.19 + .45 * t).normalize()
    const length = .22 * (.92 + rng() * .21) * (1 - .79 * t)
    const bough = branch(wood, rng, {
      p: k.p, dir, length, base: k.radius * .33, taper: .9,
      segments: 1, sides: 3, bend: .05, twist: .02, rise: .12
    })
    const sprays = low ? 4 : 7
    for (let j = 0; j < sprays; j++) {
      const p = bough((j + rng()) / sprays).p
      const d = radial(a + (rng() - .5) * 2.3).addScaledVector(up, .2 + rng() * 1.3).normalize()
      const size = (.162 - .082 * t) * (low ? 1.45 : 1)
      spray(leaves, p, d, rng() * TAU, size * 1.25, size, center, .74 + .34 * t + rng() * .12, .24)
    }
  }
}

function shrub(leaves, rng, low) {
  const center = new V(0, .29, 0)
  const count = low ? 28 : 52
  for (let i = 0; i < count; i++) {
    const a = TAU * rng(), y = (i + rng()) / count
    const dir = radial(a).multiplyScalar(Math.sqrt(1 - y * y)).addScaledVector(up, y)
    const origin = center.clone().addScaledVector(dir, .30 * rng())
    const size = (.56 + rng() * .18) * (low ? 1.22 : 1)
    spray(leaves, origin, dir, TAU * rng(), size * 1.2, size, center, .70 + y * .30)
  }
}

function background(wood, leaves, rng, low) {
  branch(wood, rng, {
    p: new V(0, -.01, 0), dir: up, length: .60, base: .022, taper: .48,
    segments: 1, sides: 3, bend: 0, twist: 0, rise: 0
  })
  const center = new V(0, .61, 0)
  // Inclined radial sprays retain their silhouette under a bird's-eye camera.
  const count = low ? 4 : 7
  for (let i = 0; i < count; i++) {
    const a = i * TAU / count
    const dir = radial(a).multiplyScalar(.43).addScaledVector(up, .40 + .78 * rng()).normalize()
    const origin = new V(0, .20 + .13 * rng(), 0)
    spray(leaves, origin, dir, a + Math.PI / 2 + .65 * (rng() - .5),
      .74, .73 + .14 * rng(), center, .75 + rng() * .39)
  }
  spray(leaves, new V(0, .29, 0), up, .6, .62, .76, center, .91)
  spray(leaves, new V(-.30, .84, 0), new V(1, .09, 0).normalize(), 1.67, .61, .59, center, 1.04)
}

// A distant tree uses three crossed cards. The card geometry keeps the
// background cheap while the material rotates the whole crown toward the
// camera, avoiding the fixed-angle billboard look during orbiting views.
function impostorGeometry() {
  const g = new THREE.BufferGeometry()
  const positions=[],normals=[],uvs=[],indices=[]
  for(let i=0;i<3;i++){
    const a=i*Math.PI/3,tangent=new V(Math.cos(a),0,Math.sin(a)),normal=new V(-Math.sin(a),0,Math.cos(a)),base=positions.length/3
    for(const [side,y,u,v] of [[-.5,0,0,0],[.5,0,1,0],[.5,1,1,1],[-.5,1,0,1]]){
      const p=tangent.clone().multiplyScalar(side);positions.push(p.x,y,p.z);normals.push(normal.x,normal.y,normal.z);uvs.push(u,v)
    }
    indices.push(base,base+1,base+2,base,base+2,base+3)
  }
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));g.setIndex(indices);g.computeBoundingBox();return g
}

const palettes = {
  street: [0x75974c, 0x86a14c, 0x6d9146, 0x91a653, 0x769248, 0x709450],
  park: [0x658549, 0x95a74b, 0x7b9942, 0x6d9556, 0xadac4a, 0x567a42, 0x788e3f, 0xc79943],
  shrub: [0x71983d, 0x719441, 0x8eab46, 0x537c3f, 0x6a8a39, 0x85994b],
  pine: [0x4d7555, 0x53774c, 0x527954, 0x5c814d],
  far: [0x608245, 0x6f9153, 0x547940, 0x82984a, 0x718c48, 0x587749]
}

function compile(type, variant, low) {
  const rng = generator(37129 + variant * 32801 + type.charCodeAt(0))
  const wood = new Buffer(), leaves = new Buffer()
  if(type==='far')return {crown:impostorGeometry(),stem:null,impostor:true}
  if (forms[type]) broadleaf(wood, leaves, rng, type, low)
  else if (type === 'shrub') shrub(leaves, rng, low)
  else if (type === 'pine') pine(wood, leaves, rng, low)
  else background(wood, leaves, rng, low)
  const crown = leaves.geometry(), stem = wood.idx.length ? wood.geometry() : null
  const scale = 1 / crown.boundingBox.max.y
  crown.scale(scale, scale, scale)
  stem?.scale(scale, scale, scale)
  return {crown, stem}
}

// Adapted from the supplied tokyo-platform foliage model. Scattering is
// accumulated per directional light after shadow attenuation. The atlas keeps
// stems darker and redder, so they attenuate light more strongly than laminae.
class CrownLighting extends THREE.PhongLightingModel {
  constructor() { super(false) }
  direct(data, builder) {
    super.direct(data, builder)
    const {dot,float,vec3,mix,smoothstep,diffuseColor,normalViewGeometry,
      materialColor,positionViewDirection} = THREE.TSL
    const {lightDirection,lightColor,reflectedLight} = data
    const stem = smoothstep(-.052,.013,materialColor.g.sub(materialColor.r)).oneMinus()
    const thickness = float(1.08).sub(materialColor.g.mul(.52)).add(stem.mul(3.4))
    const pigment = diffuseColor.rgb.clamp(0,1)
    const scatter = mix(pigment,pigment.sqrt(),.49)
    const back = dot(normalViewGeometry,lightDirection).negate()
    const wrap = back.add(.2).max(0).mul(.83)
    const alignment = dot(positionViewDirection,lightDirection).negate()
    const g = .54
    const phase = float(1+g*g).sub(alignment.mul(2*g)).max(.01).pow(-1.5).mul(1-g*g)
    const path = float(1.42).sub(back.abs().mul(.42))
    const filtered = scatter.mul(vec3(-.82,-.73,-1.95).mul(thickness.mul(path)).exp())
    const amount = wrap.mul(phase.mul(.29).add(.55)).mul(1/Math.PI)
    reflectedLight.directDiffuse.addAssign(lightColor.mul(filtered).mul(amount))
  }
}

function leafMaterial(distant, clock) {
  const mat = new THREE.MeshLambertNodeMaterial({
    map: leafSpray(distant), vertexColors: true, side: THREE.DoubleSide, alphaTest: .33
  })
  mat.normalNode = THREE.TSL.normalViewGeometry
  if(distant)mat.vertexNode=billboarding({horizontal:true,vertical:false,horizontalRotation:true})
  if (!distant) {
    mat.setupLightingModel = () => new CrownLighting()
    // positionLocal already includes instance rotation, scale and translation.
    // The upright, normalised tree and card UV provide the two attachment masks.
    const {positionLocal:p,positionGeometry,uv,vec3,dot,smoothstep} = THREE.TSL
    const gust = dot(p,vec3(.147,.109,.212)).sub(clock.mul(1.48)).sin()
    const wake = dot(p,vec3(.335,.29,-.194)).sub(clock.mul(2.31)).sin()
    const flutter = dot(p,vec3(1.41,2.55,1.09)).sub(clock.mul(5.13)).sin()
    const weight = smoothstep(.09,.97,positionGeometry.y).mul(.84).add(.16).mul(uv().y)
    const wave = gust.mul(.105).add(wake.mul(.041)).add(flutter.mul(.022))
    mat.positionNode = p.add(vec3(wave,flutter.mul(.019),wave.mul(.46).add(wake.mul(.027))).mul(weight))
  }
  return mat
}

/** Point coordinates use the parent group's local Y-up, metre-based frame. */
export function buildTrees(parent, points, {seed = 5409, quality = 'high'} = {}) {
  if (!points.length) return {count: 0, triangles: 0, update(){}}
  const rng = generator(seed)
  const low = quality === 'low'
  const batches = new Map(), footprints = []
  const bark = new THREE.MeshLambertMaterial({map: barkTexture(), color: 0x796047, vertexColors: true})
  const clock = THREE.TSL.uniform(0)
  const foliage = leafMaterial(false,clock), backgroundLeaves = leafMaterial(true)
  const contact = new THREE.MeshBasicMaterial({
    map: groundTexture(), color: 0x12190c, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
  })
  let count = 0, triangles = 0
  for (const {x, y = 0, z, h, type = 'street'} of points) {
    if (!(h > 0) || !Number.isFinite(x + y + z + h)) continue
    const palette = palettes[type] || palettes.street
    const variant = forms[type] ? Math.floor(rng() * 2) : 0
    const key = type + variant
    if (!batches.has(key)) batches.set(key, {type, variant, items: []})
    const tint = new THREE.Color(palette[Math.floor(rng() * palette.length)])
    tint.multiplyScalar(1.18 + .43 * rng())
    const width = h * (.91 + .22 * rng()) * (type === 'shrub' ? 1.16 : 1)
    const matrix = new THREE.Matrix4().makeRotationY(TAU * rng())
      .scale(new V(width, h, width * (.89 + .22 * rng()))).setPosition(x, y, z)
    batches.get(key).items.push({matrix, tint})
    const diameter = width * (type === 'shrub' ? 2 : type === 'pine' ? .66 : .90)
    if (!low || type !== 'far') footprints.push(new THREE.Matrix4()
      .makeScale(diameter, 1, diameter).setPosition(x, y + .022, z))
    count++
  }

  function add(name, geo, mat, items, cast, receive, colored = false) {
    const mesh = new THREE.InstancedMesh(geo, mat, items.length)
    mesh.name = name
    mesh.castShadow = cast
    mesh.receiveShadow = receive
    for (let i = 0; i < items.length; i++) {
      mesh.setMatrixAt(i, items[i].matrix || items[i])
      if (colored) mesh.setColorAt(i, items[i].tint)
    }
    parent.add(mesh)
    triangles += items.length * geo.index.count / 3
  }
  for (const {type, variant, items} of batches.values()) {
    const {stem, crown} = compile(type, variant, low)
    const far = type === 'far'
    const cast = !far && !(low && type === 'shrub')
    if (stem) add(type + ' · bark', stem, bark, items, cast, !far)
    add(type + ' · foliage', crown, far ? backgroundLeaves : foliage, items, cast, !far, true)
  }
  if (footprints.length) add('Root occlusion', new THREE.PlaneGeometry().rotateX(-Math.PI / 2), contact, footprints, false, false)
  return {count, triangles, update(seconds) { clock.value = seconds }}
}
