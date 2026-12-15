import * as THREE from 'three/webgpu'

const {PI, sin, cos, hypot} = Math
const TAU = PI * 2

function random(seed) {
  let n = seed >>> 0
  return () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296)
}

// A tiny procedural alpha atlas keeps the blades cheap while avoiding the
// rectangular-card look at the near and middle tiers.
function grassAtlas() {
  const n = 64, data = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x + .5) / n, v = (y + .5) / n
    const stem = .5 + .16 * sin(v * PI * 1.1)
    const blade = Math.abs(u - stem) < (.22 * (1 - v) + .014)
    const side = Math.abs(u - (.25 + .13 * sin(v * 8))) < (.15 * (1 - v) + .01)
    const side2 = Math.abs(u - (.75 + .11 * sin(v * 9 + 1.4))) < (.14 * (1 - v) + .01)
    const a = v < .05 ? 0 : blade || side || side2 ? Math.round(255 * (1 - .54 * v)) : 0
    const k = 4 * (y * n + x)
    data[k] = 112 + Math.round(34 * (1 - v))
    data[k + 1] = 146 + Math.round(43 * (1 - v))
    data[k + 2] = 48 + Math.round(19 * (1 - v))
    data[k + 3] = a
  }
  const map = new THREE.DataTexture(data, n, n)
  map.colorSpace = THREE.SRGBColorSpace
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

function cardGeometry(cards) {
  const p = [], uv = [], idx = []
  for (let i = 0; i < cards; i++) {
    const a = i * PI / cards
    const tangent = [cos(a), sin(a)]
    const base = p.length / 3
    for (const [side, y, u, v] of [[-.5, 0, 0, 0], [.5, 0, 1, 0], [.5, 1, 1, 1], [-.5, 1, 0, 1]]) {
      p.push(tangent[0] * side, y, tangent[1] * side)
      uv.push(u, v)
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function material(map, clock, strength) {
  const mat = new THREE.MeshLambertNodeMaterial({
    map, color: 0x7f9d45, alphaTest: .36, side: THREE.DoubleSide,
    transparent: true, depthWrite: true
  })
  const {positionLocal:p, positionGeometry, uv, vec3, dot, smoothstep} = THREE.TSL
  const gust = dot(p, vec3(.19, .0, .23)).sub(clock.mul(1.24)).sin()
  const flutter = dot(p, vec3(1.1, .0, .73)).sub(clock.mul(3.8)).sin()
  const weight = smoothstep(.08, .96, positionGeometry.y).mul(uv().y)
  mat.positionNode = p.add(vec3(gust.mul(strength).add(flutter.mul(strength * .35)), 0, flutter.mul(strength * .55)).mul(weight))
  return mat
}

// Three tiers mirror the SmartImposter idea in a raster-friendly way. Near
// patches use crossed cards, middle patches use a single card, and the lawn
// texture remains the far-field representation. No external atlas is needed.
export function buildGrass(parent, camera, {quality = 'high', seed = 1166} = {}) {
  const rng = random(seed ^ 0x4f3a11)
  const clock = THREE.TSL.uniform(0)
  const map = grassAtlas()
  const near = new THREE.Group(), middle = new THREE.Group()
  near.name = 'Grass · near cards'; middle.name = 'Grass · middle impostors'
  parent.add(near, middle)

  // These strips correspond to the planted beds around the loop and courtyard.
  const beds = [
    [-15, 25, 2.3, 5.1], [15, 25, 2.3, 5.1], [-15, 40, 2.3, 5.1],
    [15, 40, 2.3, 5.1], [-15, 54, 2.3, 5.1], [15, 54, 2.3, 5.1],
    [-27, 6.4, 5.7, 1.4], [-35, 6.4, 5.7, 1.4], [27, 6.4, 5.7, 1.4],
    [37, 6.4, 5.7, 1.4], [-57, 42, 2.1, 36], [57, 42, 2.1, 36],
    [-44, 112, 6.0, 2.2], [0, 112, 6.0, 2.2], [44, 112, 6.0, 2.2]
  ]
  const nearItems = [], middleItems = []
  for (const [cx, cz, w, d] of beds) {
    const count = Math.max(5, Math.round(w * d * (quality === 'low' ? .20 : .34)))
    for (let i = 0; i < count; i++) {
      const x = cx + (rng() - .5) * w, z = cz + (rng() - .5) * d
      const h = .35 + rng() * (quality === 'low' ? .34 : .52)
      const sx = .20 + rng() * .24
      const item = {x, z, h, sx, yaw: rng() * TAU}
      if (hypot(x, z) < 83) nearItems.push(item)
      else middleItems.push(item)
    }
  }
  // Add sparse middle-distance clumps to the lawns without filling the whole
  // city with geometry. The lawn raster remains the background tier.
  for (let i = 0; i < (quality === 'low' ? 130 : 260); i++) {
    const a = rng() * TAU, r = 82 + rng() * 76
    middleItems.push({x: cos(a) * r, z: sin(a) * r, h: .34 + rng() * .32, sx: .19 + rng() * .18, yaw: rng() * TAU})
  }
  const add = (group, items, geometry, strength, name) => {
    if (!items.length) return null
    const mesh = new THREE.InstancedMesh(geometry, material(map, clock, strength), items.length)
    mesh.name = name; mesh.castShadow = false; mesh.receiveShadow = false
    const matrix = new THREE.Matrix4()
    for (let i = 0; i < items.length; i++) {
      const it = items[i]
      matrix.makeRotationY(it.yaw).scale(new THREE.Vector3(it.sx, it.h, it.sx)).setPosition(it.x, .414, it.z)
      mesh.setMatrixAt(i, matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
    group.add(mesh)
    return mesh
  }
  const nearMesh = add(near, nearItems, cardGeometry(3), .045, 'Near grass clumps')
  const middleMesh = add(middle, middleItems, cardGeometry(1), .026, 'Middle grass impostors')
  let nearVisible = true, middleVisible = true, last = -1
  const update = seconds => {
    clock.value = seconds
    // Visibility changes are quantized to avoid per-frame group churn.
    const d = camera.position.length()
    const tick = Math.floor(d / 18)
    if (tick === last) return
    last = tick
    nearVisible = d < 145
    middleVisible = d < 520
    near.visible = nearVisible
    middle.visible = middleVisible
  }
  update(0)
  return {
    count: nearItems.length + middleItems.length,
    triangles: nearItems.length * 18 + middleItems.length * 6,
    near: nearItems.length,
    middle: middleItems.length,
    update
  }
}
