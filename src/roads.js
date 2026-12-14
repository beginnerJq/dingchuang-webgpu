// Metres in the site's rotated frame, +Z running south on Liangmu Road.
// Outside the four central corridors, surfaces follow the supplied OSM ways.
// The detailed cross-sections interpolate their paired carriageways. Lane counts,
// trees, markings and traffic timing are illustrations based on the aerial view.
import * as THREE from 'three/webgpu'
import { weatheredSurface } from './garden.js'

const {sin, cos, floor, ceil, min, max, hypot, abs, PI} = Math
const clamp = (t, a, b) => min(b, max(a, t))
const white = 0xe9e7cf, amber = 0xe7b446, metal = 0x849092, curb = 0xbab7a8
const yRoad = .24, yPaint = .289
const cache = new Map()
function color(hex) {
  if (!cache.has(hex)) cache.set(hex, new THREE.Color(hex))
  return cache.get(hex)
}
function stream(seed) {
  let n = (seed + 5167) >>> 0
  return () => (n = (Math.imul(1664525, n) + 1013904223) >>> 0) / 4294967296
}

class Batch {
  positions = []
  colors = []
  uv = []
  indices = []
  face(vertices, tint, u0 = 0, u1 = 1, v0 = 0, v1 = 1) {
    const k = this.positions.length / 3
    const {r, g, b} = color(tint)
    for (const [x, y, z] of vertices) {
      this.positions.push(x, y, z)
      this.colors.push(r, g, b)
    }
    this.indices.push(k, k + 1, k + 2)
    this.uv.push(u0, v0, u0, v1, u1, v1)
    if (vertices.length === 4) {
      this.indices.push(k, k + 2, k + 3)
      this.uv.push(u1, v0)
    }
  }
  // Local box X is lateral, Z is longitudinal. dx/dz is the forward unit vector.
  box([x, y, z], width, height, depth, tint, dx = 0, dz = 1) {
    const p = (u, v, t) => [x + dz * u * width + dx * t * depth,
      y + v * height, z - dx * u * width + dz * t * depth]
    const a = p(-.5, -.5, -.5), b = p(-.5, -.5, .5)
    const c = p(.5, -.5, .5), d = p(.5, -.5, -.5)
    const e = p(-.5, .5, -.5), f = p(-.5, .5, .5)
    const g = p(.5, .5, .5), h = p(.5, .5, -.5)
    for (const points of [[e,f,g,h], [a,b,f,e], [b,c,g,f], [c,d,h,g], [d,a,e,h], [a,d,c,b]])
      this.face(points, tint)
  }
  append(batch) {
    const offset=this.positions.length/3
    for (const i of batch.indices)this.indices.push(i+offset)
    for (const attr of ['positions','colors','uv'])for(const x of batch[attr])this[attr].push(x)
  }
  geometry() {
    const g = new THREE.BufferGeometry()
    for (const [key, data, size] of [['position',this.positions,3],['color',this.colors,3],['uv',this.uv,2]])
      g.setAttribute(key, new THREE.Float32BufferAttribute(data, size))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    return g
  }
  addTo(parent, name, surface, cast = false) {
    if (!this.indices.length) return
    const material = new THREE.MeshStandardMaterial({...surface, vertexColors:true, side:THREE.DoubleSide})
    const mesh = new THREE.Mesh(this.geometry(), material)
    mesh.name = name
    mesh.castShadow = cast
    mesh.receiveShadow = true
    parent.add(mesh)
  }
}

// First coordinate is longitudinal (either X or Z), second is transverse.
// In this map, right-hand traffic occupies positive offsets in both directions
// of the axis convention below: +X goes east, +Z goes south.
function corridor(name, northSouth, points, lanes, halfMedian, crossings, bridges, openings = []) {
  const start = points[0][0], end = points.at(-1)[0]
  const sign = northSouth ? -1 : 1
  const lane = lanes === 1 ? 3.35 : lanes === 2 ? 3.55 : 3.48
  const edge = lanes * lane + halfMedian + .48
  function sample(s, offset = 0) {
    let i = 1
    while (i < points.length - 1 && points[i][0] < s) i++
    const [s0, q0] = points[i - 1], [s1, q1] = points[i]
    const slope = (q1 - q0) / (s1 - s0)
    const q = q0 + slope * (s - s0) + sign * offset
    const l = hypot(1, slope)
    return northSouth ? [q, s, slope / l, 1 / l] : [s, q, 1 / l, slope / l]
  }
  return {name, points, start, end, sample, lanes, lane, halfMedian, edge, crossings, bridges, openings}
}
function coreRoads() {
  return [
    corridor('良睦路', true,
      [[-593,46.6],[-386,89.0],[-370,90.45],[-138,91.5],[140,91.55],[177,92.1],[235,92.4],[401,91.9],[596,87.7]],
      4, 1.7, [[-377,17],[-138.3,12],[140.3,11],[401,5],[596,17]], [[176,236]], [[0,1],[-180.5,1,67.98]]),
    corridor('向往街', false,
      [[-568,94.8],[-279,138.5],[-175,149.6],[-146,149.75],[-88,147.2],[-72,144],[90,140.35],[128,135.5],[181,131.5],[322,123.06],[655,105.0]],
      3, .66, [[-568,14],[-406,7],[-175,5],[-73,5],[91.55,17],[321,5]], [[-147,-87]]),
    corridor('联创街', false,
      [[-540,-161.5],[-177,-143],[-151,-142.65],[-101,-141.15],[-62,-140.2],[91.5,-137.5],[325,-132.1],[666,-128.4]],
      3, .84, [[-540,14],[-177,5],[-62,5],[91.5,17],[325,5]], [[-151,-100]]),
    corridor('云碧路', true,
      [[-370.24,-36.04],[-293.84,-39.98],[-220.81,-48.73],[-74.55,-71.79],[129.61,-74.05],[140.72,-73.66],[200.65,-64],[240.24,-59.07]],
      1, 0, [[-370,16],[-294,4],[-140.2,12],[144,12]], [[199,241]], [[-61,-1],[61,-1]])
  ]
}

function drawCore(route, asphalt, trim, furniture, ground, trees, rng, signals, walks) {
  const {sample, lanes, lane, edge, halfMedian: m, start, end, openings, crossings, bridges} = route
  const minor = lanes === 1
  const grass = minor ? 1.28 : 2.65
  const walk = minor ? 1.68 : 3.45
  const sidewalk = edge + grass + walk
  const deck = s => bridges.some(([a,b]) => s >= a && s <= b)
  const cut = (s, side, pad = 0) => openings.some(([a,k]) => k === side && abs(s - a) < 5 + pad)
  const point = (s, offset, lift) => {
    const [x, z] = sample(s, offset)
    return [x, ground(x, z) + lift, z]
  }
  const strip = (a,b,u,v,y,tint,batch = trim) => {
    if (b - a < .002) return
    batch.face([point(a,u,y), point(b,u,y), point(b,v,y), point(a,v,y)], tint, u / lane, v / lane, a / 9, b / 9)
  }
  const wall = (a,b,u,y0,y1,tint) => trim.face([point(a,u,y0),point(b,u,y0),point(b,u,y1),point(a,u,y1)],tint)
  const mark = (a,b,u,w,tint = white) => strip(a,b,u-w/2,u+w/2,yPaint,tint)
  const orientBox = (s, u, y, w,h,d,tint) => {
    const [x,z,dx,dz] = sample(s,u)
    furniture.box([x,ground(x,z)+y,z],w,h,d,tint,dx,dz)
  }
  const paintArrow = (s, u, k) => {
    mark(s + (k<0 ? -.8 : -1.6), s + (k>0 ? .8 : 1.6), u, .24)
    trim.face([point(s + .8*k, u-.66, yPaint), point(s + 2.9*k, u, yPaint), point(s + .8*k, u+.66, yPaint)], white)
  }
  // A short inset apron hides triangular gaps between skewed road axes.
  // It sits below both approaches and the two separate sidewalk surfaces.
  if (!minor) for (const [s,radius] of crossings) {
    if (abs(s) > 415) continue
    strip(s-radius-4.2,s+radius+4.2,-edge-3.2,edge+3.2,lanes===4?.22:.212,0x575a5d,asphalt)
  }
  // Split at every curb break, bridge abutment, zebra crossing and bend.
  const breaks = [start, end, ...route.points.map(p => p[0]), ...bridges.flat()]
  for (const [s, radius] of crossings) for (const k of [-1,1]) {
    breaks.push(s + k * (radius + 1), s + k * (radius + 7))
    const a = s + k * (radius + 3.55)
    if (a < start + 4 || a > end - 4 || abs(a) > 430) continue
    for (let u = -edge + .52; u < edge - .3; u += .92) mark(a - 1.87, a + 1.87, u, .48)
    const stop = a + k * 3.1
    strip(stop-.22,stop+.22,-k*.12,-k*(edge-.27),yPaint,white)
    if (abs(a) < 345 && lanes > 1) {
      for (let i = 0; i < lanes; i++) paintArrow(a + 12.5*k, -k*(m + .17 + lane*(i+.5)), -k)
    }
    // Mast arms on the far side of the two main intersections. Their lamp
    // faces point back toward the incoming lanes, leaving crossing markings clear.
    if (radius >= 11 && abs(s) < 170 && !minor) {
      const u = k * (edge + .42), p = a + 1.2 * k
      const length = edge * .75
      orientBox(p,u,3.61,.21,6.57,.21,0x556164)
      orientBox(p,u-k*length*.5,6.69,length,.19,.19,0x556164)
      for (const w of [.35,.89]) {
        const v = u - k * length * w
        orientBox(p,v,6.19,1.48,.58,.36,0x172328)
        orientBox(p,v,6.53,1.51,.08,.56,0x263235)
        orientBox(p,v,6.62,.095,.28,.095,0x465255)
        const [x,y,z] = point(p,v,6.18)
        const [,,dx,dz] = sample(p)
        signals.push({x,y,z,dx:-k*dx,dz:-k*dz,vertical:lanes===4})
      }
    }
  }
  for (const [s] of openings) breaks.push(s - 5, s + 5)
  for (let s = start + 15; s < end; s += 15) breaks.push(s)
  const cuts = [...new Set(breaks.filter(s => s >= start && s <= end))].sort((a,b) => a-b)
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i-1], b = cuts[i], s = (a + b) / 2
    const overWater = deck(s)
    const junction = pad => crossings.some(([c,r]) => abs(c - s) < r + pad)
    const offset = route.name === '良睦路' ? .011 : minor ? -.011 : 0
    strip(a,b,-edge,edge,yRoad+offset,minor?0x646769:0x585c60,asphalt)
    if (overWater) {
      for (const k of [-1,1]) {
        wall(a,b,k * sidewalk,-1.1,.39,0xb3ae9f)
        wall(a,b,k * (sidewalk+.015),-.74,-.60,0x807b73)
        if (b-a>.06) {
          orientBox(s,k*(sidewalk-.24),.72,.34,.78,b-a+.06,curb)
          orientBox(s,k*(sidewalk-.24),1.132,.38,.16,b-a+.06,0x707c80)
          orientBox(s,k*(sidewalk-.24),1.34,.095,.095,b-a+.06,0x546465)
        }
      }
      strip(a,b,-sidewalk,sidewalk,-1.1,0x7e8382)
    }
    if (junction(1)) continue
    for (const k of [-1,1]) {
      const insideGate = cut(s,k)
      if (!insideGate) {
        const curbY = .39
        const bed=!overWater&&!junction(6), paintBand=!minor&&!overWater
        // Reserve one owner for each pavement interval. Do not cover the
        // entire walkway twice below the lawn or coloured cycle strip.
        const curbStrip=(left,right)=>strip(a,b,k*left,k*right,curbY,0xbcb6a7,walks)
        if(bed)curbStrip(edge,edge+.14)
        const next=bed?edge+grass-.09:edge
        if(paintBand){
          curbStrip(next,edge+grass+.06)
          curbStrip(edge+grass+1.7,edge+grass+1.72)
          curbStrip(edge+grass+1.83,sidewalk)
        }else curbStrip(next,sidewalk)
        wall(a,b,k*edge,.20,curbY,0x8a867c)
        if(!overWater)wall(a,b,k*sidewalk,-.04,curbY,0x999588)
        if (!overWater && !junction(6)) {
          strip(a,b,k*(edge+.14),k*(edge+.25),curbY,minor?0x688043:0x596f36,walks)
          strip(a,b,k*(edge+grass-.18),k*(edge+grass-.09),curbY,minor?0x688043:0x596f36,walks)
          strip(a,b,k*(edge+.25),k*(edge+grass-.18),curbY,0x597035,walks)
        }
        if (!minor && !overWater) {
          strip(a,b,k*(edge+grass+.06),k*(edge+grass+1.7),curbY,0x927d71,walks)
          strip(a,b,k*(edge+grass+1.72),k*(edge+grass+1.83),curbY,white,walks)
        }
      }
      if (junction(7)) continue
      if (!insideGate) mark(a,b,k*(edge-.28),.16)
      if (!minor) {
        mark(a,b,k*(m+.18),.14,amber)
        for (let j = 1; j < lanes; j++) {
          const u = k*(m+.13+lane*j)
          if (crossings.some(([c,r]) => abs(s-c) < r+24)) mark(a,b,u,.16)
          else for (let p = floor(a/9)*9; p < b; p += 9) mark(max(a,p),min(b,p+3.8),u,.16)
        }
      } else mark(a,b,k*.13,.12,amber)
    }
    if (m && !junction(7)) {
      strip(a,b,-m,-m+.16,.417,curb)
      strip(a,b,m-.16,m,.417,curb)
      for (const k of [-1,1]) wall(a,b,k*m,.21,.417,0x8f8b7d)
      strip(a,b,.16-m,m-.16,.417,overWater ? 0x7e8478 : 0x62793c)
      if (!overWater && b - a > .2) {
        orientBox(s,0,.615,2*m-.42,.52,b-a-.034,rng()<.5 ? 0x506a33 : 0x587638)
      }
    }
  }
  for (const [a,b] of bridges) {
    for (let s=a+.9; s<b; s+=3.4) for (const k of [-1,1]) {
      orientBox(s,k*(sidewalk-.24),1.23,.105,.31,.105,0x546465)
    }
    // Two intermediate supports at the long spans, with their bases submerged.
    for (const fraction of (minor ? [.5] : [.33,.67])) {
      const s=a+(b-a)*fraction
      orientBox(s,0,-1.26,sidewalk*1.91,.48,2.0,0x98958b)
      for (const k of [-1,1]) orientBox(s,k*sidewalk*.66,-2.51,2.4,2.55,1.63,0xaaa89c)
    }
  }

  // The three campus connections terminate exactly on the plot boundary.
  for (const [s,k,join] of openings) {
    const x = join ?? k * 59, targetOffset = (sample(s)[0] - x)
    const a = s-4.5, b = s+4.5, u = k*(edge-.07)
    asphalt.face([point(a,u,.246),point(b,u,.246),[x,.246,b],[x,.246,a]],0x696867,0,3,0,2)
    strip(s-.09,s+.09,u,targetOffset,.271,amber)
    for (const z of [a,b]) trim.face([point(z,u,.272),point(z+.14,u,.272),[x,.272,z+.14],[x,.272,z]],white)
  }

  const blocked = (s,k,r) => deck(s) || cut(s,k,r) || crossings.some(([c,w]) => abs(s-c)<w+r+5.9)
  for (const k of [-1,1]) {
    const spacing = minor ? 11 : 9.3
    for (let s = start + rng()*spacing; s < end; s += spacing) {
      if (blocked(s,k,3.5)) continue
      const [x,y,z] = point(s,k*(edge+grass*.52),.425)
      if (abs(x)<59 && abs(z)<115) continue
      trees.push({x,y,z,h:(minor?5.4:6.6)+rng()*1.9,type:hypot(x,z)>330?'far':'street'})
    }
    for (let s = start + 11; s < end; s += minor ? 35 : 31) {
      const [x,z] = sample(s)
      if (blocked(s,k,.9) || hypot(x,z)>456 || minor && k < 0) continue
      const u = k*(edge+.27), h = minor ? 6.6 : 9.7
      orientBox(s,u,.87,.30,.99,.30,0x5e676a)
      orientBox(s,u,h/2+.33,.144,h,.144,metal)
      orientBox(s,u-k*.88,h+.34,1.85,.14,.14,metal)
      orientBox(s,u-k*1.99,h+.33,.89,.18,.37,0x485457)
      orientBox(s,u-k*1.99,h+.205,.81,.075,.32,0xe5e5d4)
    }
  }
  if (lanes >= 3) {
    for (let s = start + 4; s < end; s += 2.2) {
      if (deck(s) || crossings.some(([c,w]) => abs(s-c)<w+8) || abs(s)>287) continue
      const [x,y,z] = point(s,0,.70)
      trees.push({x,y,z,h:(lanes===4 ? 1.08 : .62)+rng()*.26,type:'shrub'})
    }
  }
}

// Map ways can be present in two neighbouring tiles, or share part of a bend.
// Clip the lower-priority strip against earlier strips in site space. Retain
// all interpolated UVs and elevations, including at the sloped tile boundary.
function distinctPavement(batch,mask) {
  const cells=new Map(), points=batch.positions, tex=batch.uv, colors=batch.colors;
  const visible=points.length/12
  if(mask)batch.append(mask)
  const count=points.length/12;
  if(!Number.isInteger(count))throw new Error('Road surface requires four-corner strips');
  const out=new Batch(), cross=(A,B,P)=>(B[0]-A[0])*(P[2]-A[2])-(B[2]-A[2])*(P[0]-A[0]);
  function subtract(subject,clip) {
    const outside=[];
    let p=subject;
    for(let i=0;i<4;i++){
      const A=clip[i], B=clip[(i+1)%4];
      const a=[],b=[];
      let P=p.at(-1),last=cross(A,B,P);
      for(const Q of p){
        const d=cross(A,B,Q);
        if((d>0&&last<0)||(d<0&&last>0)){
          const t=last/(last-d),pt=P.map((f,k)=>f+(Q[k]-f)*t);
          a.push(pt);b.push(pt);
        }
        if(d>=0)a.push(Q);
        if(d<=0)b.push(Q);
        P=Q;last=d;
      }
      if(a.length<3)return [subject];
      if(b.length>2)outside.push(b);
      p=a;
    }
    return outside;
  }
  // Detailed streets are emitted last. Give those intersections priority.
  for(let k=count-1;k>=0;k--){
    const face=[];
    for(let j=4*k;j<4*k+4;j++)face.push([points[3*j],points[3*j+1],points[3*j+2],tex[2*j],tex[2*j+1]]);
    if(cross(...face)<0)face.reverse();
    const xs=face.map(q=>q[0]),zs=face.map(q=>q[2]);
    const x0=min(...xs),x1=max(...xs),z0=min(...zs),z1=max(...zs);
    const zone={x0,x1,z0,z1,face};
    const nearby=new Set();
    for(let i=floor(x0/32);i<=floor(x1/32);i++)for(let j=floor(z0/32);j<=floor(z1/32);j++){
      const key=i*1024+j;
      if(!cells.has(key))cells.set(key,[]);
      const cell=cells.get(key);
      for(const q of cell)if(x0<q.x1&&x1>q.x0&&z0<q.z1&&z1>q.z0)nearby.add(q);
      cell.push(zone);
    }
    if(k>=visible)continue;
    let pieces=[face];
    for(const q of nearby){
      if(q.face.some((u,i)=>face.every(v=>cross(u,q.face[(i+1)%4],v)<.00001)))continue;
      pieces=pieces.flatMap(p=>subtract(p,q.face));
      if(!pieces.length)break;
    }
    for(const piece of pieces){
      const first=out.positions.length/3;
      for(const [x,y,z,u,v] of piece){
        out.positions.push(x,y,z);out.uv.push(u,v);
        out.colors.push(colors[12*k],colors[12*k+1],colors[12*k+2]);
      }
      for(let i=1;i<piece.length-1;i++)if(abs(cross(piece[0],piece[i],piece[i+1]))>.00001)
        out.indices.push(first,first+i+1,first+i);
    }
  }
  return out;
}

function drawNetwork(geo, asphalt, trim, verges, paint, ground, trees, rng) {
  const halfWidths = {trunk:8.5,primary:7.6,secondary:6.4,tertiary:5.25,minor:3.5,service:2.45}
  for (const road of geo.roads) {
    const {points, kind, name, oneway, bridge} = road
    if (!(kind in halfWidths) || road.layer < 0 || name.includes('地下')) continue
    const major = !['service','minor'].includes(kind)
    const half = halfWidths[kind] * (major && !oneway ? 1.46 : 1)
    const tint = major ? 0x63676a : kind === 'minor' ? 0x717373 : 0x878783
    const h = major ? .192 : kind === 'minor' ? .174 : .15
    for (let j = 1; j < points.length; j++) {
      const [x,z] = points[j-1], [x1,z1] = points[j], len = hypot(x1-x,z1-z)
      if (len < .05) continue
      const dx = (x1-x)/len, dz = (z1-z)/len
      const at = (s,u,y) => {
        const X=x+dx*s-dz*u, Z=z+dz*s+dx*u
        return [X,ground(X,Z)+y,Z]
      }
      const count = ceil(len/(major?15:18))
      for (let i = 0; i < count; i++) {
        const a = len*i/count, b = len*(i+1)/count
        const [X,,Z] = at((a+b)/2,0,0)
        if ((name==='良睦路' && Z>-593 && Z<596)
            || (name==='向往街' && X>-568 && X<655)
            || (name==='联创街' && X>-540 && X<666)
            || name==='云碧路' || (bridge && !name && X>-150 && X<-85 && Z>130 && Z<160)
            || (bridge && !name && X>-69 && X<-54 && Z>196 && Z<241)
            || (abs(X)<59 && abs(Z)<115)) continue
        const slab = (batch, u,v,y,tone,overlap=0) => {
          batch.face([at(a-overlap,u,y),at(b+overlap,u,y),at(b+overlap,v,y),at(a-overlap,v,y)],
            tone,u/3.5,v/3.5,a/9,b/9)
        }
        slab(asphalt,-half,half,h,tint,.52)
        if (bridge || major) {
          const inset = oneway ? .42 : 1.7
          slab(verges,-half-inset,-half,h+.064,curb)
          slab(verges,half,half+1.7,h+.064,curb)
          if (bridge) for (const u of [-half-inset,half+1.7]) {
            trim.face([at(a,u,-1.06),at(b,u,-1.06),at(b,u,h+.42),at(a,u,h+.42)],0x9c9b8e)
          }
        }
        if (major && hypot(X,Z) < 1010) {
          if (!oneway) slab(paint,-.14,.14,h+.057,amber)
          for (const k of [-1,1]) slab(paint,k*(half-.38),k*(half-.21),h+.057,white)
          if (!bridge && b-a>8 && (i>0 || len>20) && rng()<.86) {
            const [x,y,z] = at((a+b)/2,half+.93,h+.042)
            if (hypot(x,z)>335) trees.push({x,y,z,h:6+rng()*3.5,type:'far'})
          }
        }
      }
    }
  }
}

// Sedan shell, glass/rubber, and exterior trim share the same instance matrices.
// The local +Z end is the nose. All dimensions below are in metres.
function carGeometry() {
  const body = new Batch(), fittings = new Batch()
  const shell = 0xfefefe, glass = 0x2a414d, tires = 0x16191d
  const profiles = [
    [-2.31,.78,.34,.78],[-2.15,.895,.23,.90],[-1.63,.92,.22,.96],
    [-.77,.925,.21,.96],[.85,.925,.21,.90],[1.92,.90,.24,.81],[2.31,.78,.33,.68]
  ]
  const rings = profiles.map(([z,w,b,t])=>[
    [-w+.10,b,z],[-w,b+.13,z],[-w,t-.13,z],[-w+.085,t,z],
    [w-.085,t,z],[w,t-.13,z],[w,b+.13,z],[w-.10,b,z]
  ])
  for (let i=1;i<rings.length;i++) {
    const a = rings[i-1], b = rings[i]
    for (let j = 0; j<7; j++) body.face([a[j],b[j],b[j+1],a[j+1]],shell)
  }
  for (const ring of [rings[0],rings.at(-1)]) {
    for (let i=0;i<3;i++) body.face([ring[i],ring[7-i],ring[6-i],ring[i+1]],shell)
  }
  const section = (z,w,h) => [[-w,h,z],[w,h,z]]
  const back = section(-1.68,.819,.94), rear = section(-.87,.683,1.44)
  const front = section(.45,.675,1.458), windshield = section(1.43,.801,.845)
  fittings.face([back[0],rear[0],rear[1],back[1]],glass)
  body.face([rear[0],front[0],front[1],rear[1]],shell)
  fittings.face([front[0],windshield[0],windshield[1],front[1]],0x44606b)
  for (const [i,k] of [[0,-1],[1,1]]) {
    fittings.face([back[i],rear[i],front[i],windshield[i]],glass)
    body.face([rear[i],front[i],[k*.704,1.39,.49],[k*.709,1.39,-.94]],shell)
    body.face([back[i],rear[i],[k*.699,1.42,-.72],[k*.823,.947,-1.43]],shell)
    body.face([front[i],windshield[i],[k*.82,.855,1.32],[k*.69,1.43,.39]],shell)
    fittings.face([[k*.815,.93,-.19],[k*.69,1.448,-.19],[k*.69,1.45,-.085],[k*.815,.93,-.085]],tires)
    body.box([k*.95,.925,.845],.22,.125,.24,shell)
    for (const axle of [-1.47,1.47]) {
      const wheel = (j,r,x) => [k*x,.33+r*cos(j*PI/5),axle+r*sin(j*PI/5)]
      for (let j=0;j<10;j++) {
        fittings.face([wheel(j,.327,.974),wheel(j+1,.327,.974),wheel(j+1,.327,.746),wheel(j,.327,.746)],tires)
        fittings.face([wheel(j,.327,.974),wheel(j+1,.327,.974),wheel(j+1,.19,.974),wheel(j,.19,.974)],tires)
        fittings.face([wheel(j,.19,.974),wheel(j+1,.19,.974),wheel(j,0,.974)],0x9aa2a4)
      }
    }
    fittings.box([k*.563,.64,2.303],.415,.113,.06,0xedf5e9)
    fittings.box([k*.554,.688,-2.306],.426,.137,.061,0xc63527)
  }
  fittings.box([0,.485,2.318],.77,.188,.027,tires)
  fittings.box([0,.47,-2.325],.45,.147,.018,0x326788)
  fittings.box([0,.197,0],1.59,.12,3.91,tires)
  return [body.geometry(),fittings.geometry()]
}

function traffic(parent, routes, ground, rng, signals) {
  const cars = []
  const palette = [0xecece7,0x233043,0x393e48,0x728493,0xd3d8da,0xf3efe9,0x34373a,0x6a7373,
    0x344858,0x912f30,0xf6f4e9,0x273334,0x265274,0xebede4,0xa8aea8]
  // Stagger the two axes. A group of vehicles traverses a block per cycle.
  // Animation is periodic for consistent positions across camera changes.
  const cycle = 29
  for (const route of routes) {
    const vertical = route.name==='良睦路'||route.name==='云碧路'
    const spacing = vertical ? (route.lanes===1 ? 284 : 278) : (route.name==='联创街'?154:165)
    const n = floor((route.end-route.start)/spacing), speed = spacing/cycle
    const anchor = vertical ? -138 : 91.5
    for (const k of [-1,1]) for (let i=0; i<route.lanes; i++) {
      const offset = k*(route.halfMedian+(i+.5)*route.lane+.15)
      for (let j=0;j<n;j++) {
        if (rng() < .16) continue
        const phase = (vertical ? 2 : 16) + rng()*5.75
        const car = () => ({
          route, offset, k, speed, phase, origin:anchor + j*spacing, loop:n*spacing,
          tint:palette[floor(rng()*palette.length)], length:.90+rng()*.16, height:.94+rng()*.16
        })
        cars.push(car())
        if (rng()<.38) cars.push({...car(),phase:phase+1.82})
      }
    }
  }
  const [body,fittings] = carGeometry()
  const paint = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.34,metalness:.24,side:THREE.DoubleSide})
  const windows = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.32,metalness:.17,side:THREE.DoubleSide})
  const bodyMesh = new THREE.InstancedMesh(body,paint,cars.length)
  const parts = new THREE.InstancedMesh(fittings,windows,cars.length)
  bodyMesh.name = 'Moving traffic · paint'
  parts.name = 'Moving traffic · details'
  for (const mesh of [bodyMesh,parts]) {
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    parent.add(mesh)
  }
  for (let i=0; i<cars.length; i++) bodyMesh.setColorAt(i,color(cars[i].tint))
  const map = new THREE.DataTexture(new Uint8Array(32*32*4),32,32)
  for (let j=0;j<32;j++) for (let i=0;i<32;i++) {
    const d = ((i-15.5)/15.5)**4 + ((j-15.5)/15.5)**4
    map.image.data.set([255,255,255,182*max(0,1-d*1.7)],4*(32*j+i))
  }
  map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  const shadow = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(3.27,6.42).rotateX(-PI/2),
    new THREE.MeshBasicMaterial({map,color:0x10161b,transparent:true,depthWrite:false}),cars.length)
  shadow.name='Moving traffic · contact'
  shadow.frustumCulled=false
  shadow.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  parent.add(shadow)
  const matrix = new THREE.Matrix4(), scale = new THREE.Vector3()
  const lenses = new THREE.InstancedMesh(
    new THREE.CircleGeometry(.166,12),new THREE.MeshBasicMaterial({toneMapped:false}),signals.length*3)
  lenses.name = 'Crossing signals'
  for (const [j,{x,y,z,dx,dz}] of signals.entries()) for (let i=0;i<3;i++) {
    const u = (i-1)*.45
    matrix.makeRotationY(Math.atan2(dx,dz)).setPosition(x+.191*dx+u*dz,y,z+.191*dz-u*dx)
    lenses.setMatrixAt(3*j+i,matrix)
  }
  parent.add(lenses)
  let lastStage = -1
  function update(t) {
    const time = ((t%cycle)+cycle)%cycle
    const stage = time<10 || time>=28 ? 0 : time<12 ? 1 : time<24 ? 2 : time<26 ? 3 : 4
    if (stage!==lastStage) {
      for (const [j,{vertical}] of signals.entries()) {
        const active = (vertical ? [2,1,0,0,0] : [0,0,2,1,0])[stage]
        for (let i=0;i<3;i++)
          lenses.setColorAt(3*j+i,color(i===active?[0xff422d,0xffc230,0x3af495][i]:0x293032))
      }
      lenses.instanceColor.needsUpdate=true
      lastStage=stage
    }
    for (let i=0;i<cars.length;i++) {
      const {route,offset,k,speed,phase,origin,loop,length,height} = cars[i]
      const distance = origin - route.start + (t-phase)*speed*k
      const s = route.start + ((distance%loop)+loop)%loop
      const [x,z,dx,dz] = route.sample(s,offset)
      matrix.makeRotationY(Math.atan2(dx*k,dz*k)).scale(scale.set(1,height,length))
        .setPosition(x,ground(x,z)+.279,z)
      bodyMesh.setMatrixAt(i,matrix)
      parts.setMatrixAt(i,matrix)
      shadow.setMatrixAt(i,matrix)
    }
    bodyMesh.instanceMatrix.needsUpdate=true
    parts.instanceMatrix.needsUpdate=true
    shadow.instanceMatrix.needsUpdate=true
  }
  update(0)
  return {update, vehicles:cars.length}
}

export function buildRoads(parent, geo, ground, seed = 103, trees = []) {
  const asphalt = new Batch(), trim = new Batch(), furniture = new Batch()
  const routes = coreRoads(), rng = stream(seed), signals = []
  const verges=new Batch(),paint=new Batch(),walks=new Batch()
  drawNetwork(geo,asphalt,trim,verges,paint,ground,trees,rng)
  for (const road of routes) drawCore(road,asphalt,trim,furniture,ground,trees,rng,signals,walks)
  trim.append(distinctPavement(walks))
  // Curbs stop where another road crosses them. Paint is a separate
  // physical layer, and repeated traces on it share the same clipping pass.
  trim.append(distinctPavement(verges,asphalt))
  trim.append(distinctPavement(paint))
  // The conference court already owns the stretch of service lane within
  // these bounds. Clip exactly at the boundary, retaining the northern access.
  const court=new Batch()
  court.face([[-33.7,.17,-294],[64,.17,-294],[64,.17,-220],[-42,.17,-220]],0xffffff)
  court.face([[-42,.17,-220],[64,.17,-220],[64,.17,-156],[-48,.17,-156]],0xffffff)
  court.face([[64,.17,-186],[68,.17,-185],[68,.17,-176],[64,.17,-175]],0xffffff)
  distinctPavement(asphalt,court).addTo(parent,'Roads · pavement',{...weatheredSurface('road'),roughness:1})
  trim.addTo(parent,'Roads · crossings, curbs and markings',{...weatheredSurface('paint'),roughness:.93})
  furniture.addTo(parent,'Roads · lighting, medians and parapets',{...weatheredSurface('enamel'),roughness:.76,metalness:.11},true)
  return traffic(parent,routes,ground,rng,signals)
}
