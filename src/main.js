import * as T from 'three/webgpu'
import {buildAmbient} from './ambient.js'
import {buildShafts} from './shafts.js'
import {buildSSR} from './ssr.js'
import {createPool} from './pool.js'
import {installVolume} from './volume.js'
import {pass,vec4,uniform,vec3} from 'three/tsl'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import geo from '../assets/site.json'
import dem from '../assets/dem.json'
import {buildTerrain} from './terrain.js'
import {atmosphere,film} from './optics.js'
import {buildLife} from './life.js'
import {enhanceRiver} from './river.js'
import {buildGarden} from './garden.js'
import {buildNorth} from './north.js'
import {buildConference} from './conference.js'
import {buildParking} from './parking.js'
import {buildCity} from './context.js'
import {buildRoads} from './roads.js'
import {buildTrees} from './trees.js'
import {buildGrass} from './grass.js'
import {buildTowers} from './towers.js'

const $=s=>document.querySelector(s),canvas=$('#view'),opt=new URLSearchParams(location.search)
const seed=Number(opt.get('seed')||1166), quality=opt.get('q')||(innerWidth<700?'low':'high'), hi=quality==='high'
const V=T.Vector3, rad=Math.PI/180, views=[
  [[226,154,198],[0,26,0],40],
  [[111,2.16,154],[2,38,44],59],
  [[11.2,4.3,14.6],[-3,6.2,-13.2],62],
  [[-152,69,224],[-41,32,4],48],
  [[287,484,351],[0,0,0],48],
  [[15.64,52.2,-99.7],[23.1,.15,-239.5],57.2]
]
const controlsUI=[...document.querySelectorAll('nav button')]
const selected=(el,b)=>el.setAttribute('aria-pressed',String(b))
const progress=async text=>{$('#progress').textContent=text;await new Promise(r=>requestAnimationFrame(r))}
async function main(){
 const start=performance.now()
 const renderer=new T.WebGPURenderer({canvas,reversedDepthBuffer:!opt.has('forward'),antialias:hi,alpha:false,forceWebGL:opt.has('webgl'),powerPreference:'high-performance'})
 await renderer.init()
 const backend=renderer.backend.isWebGPUBackend?'WebGPU':'WebGL 2'
 $('#backend').textContent=backend
 const scene=new T.Scene(), camera=new T.PerspectiveCamera(43,innerWidth/innerHeight,.35,11200)
 camera.coordinateSystem=renderer.coordinateSystem
 camera._reversedDepth=renderer.reversedDepthBuffer
 camera.updateProjectionMatrix()
 const controls=new OrbitControls(camera,canvas)
 controls.enableDamping=true; controls.dampingFactor=.106; controls.minDistance=3;controls.maxDistance=1280
 controls.maxPolarAngle=2.65; controls.minPolarAngle=.035;controls.screenSpacePanning=false
 controls.panSpeed=.62;controls.rotateSpeed=.45
 renderer.shadowMap.enabled=!opt.has('flat')
 renderer.shadowMap.type=hi?T.PCFShadowMap:T.BasicShadowMap
 const env=await new T.TextureLoader().loadAsync(window.SKY||'./assets/sky.jpg')
 env.colorSpace=T.SRGBColorSpace;env.wrapS=T.RepeatWrapping
 const evening=uniform(0),overcast=uniform(0)
 const sunset=await new T.TextureLoader().loadAsync(window.SUNSET||'./assets/sunset.jpg')
 sunset.colorSpace=T.SRGBColorSpace; sunset.wrapS=T.RepeatWrapping
 scene.fog=new T.FogExp2(0xd1e0e6,.00085)
 const sky=atmosphere(scene,env,sunset,evening,overcast)
 const hemi=new T.HemisphereLight(0xd1e6ff,0xf0ddc7,1.65), sun=new T.DirectionalLight(0xffefd1,2.35)
 scene.add(hemi,sun,sun.target)
 sun.castShadow=true
 const sh=sun.shadow
 sh.mapSize.setScalar(hi?4096:2048);sh.normalBias=.13;sh.bias=-.00018;sh.radius=1.6
 Object.assign(sh.camera,{left:-275,right:275,bottom:-256,top:256,near:15,far:1110})
 sh.camera.updateProjectionMatrix();sh.autoUpdate=false
 const root=name=>{const g=new T.Group();g.name=name;scene.add(g);return g}
 const landscape=root('地形'),city=root('街区'),roads=root('路网'),garden=root('庭院'),buildings=root('园区'),forest=root('植被')
 await progress('正在铺设水系、地形和城市街区…')
 const trees=[],terrain=buildTerrain(landscape,geo,dem,seed,trees)
 for(let i=trees.length-1;i>=0;i--){
    const {x,z}=trees[i]
    if(z< -154&&z> -298&&x> -51&&x<66)trees.splice(i,1)
 }
 const north=buildNorth(city,geo,terrain.ground,trees,seed)
 const centre=buildConference(city),parking=buildParking(city,trees,seed)
 for(let i=0;i<65;i++){
   const x=-51-(i%5)*4.7+Math.sin(i*3)*1.6,z=-297-Math.floor(i/5)*5
   trees.push({x,y:.03,z,h:8+Math.sin(i*4)*2,type:'park'})
 }
 for(let i=0;i<104;i++){
   const x=-79-(i%6)*5.5+Math.sin(1.38*i)*2,z=-163-Math.floor(i/6)*7.6
   if(x> -90&&z< -218)continue
   trees.push({x,z,y:0,h:8.9+Math.sin(i*5.7)*3,type:'park'})
 }
 const stats=buildCity(city,geo,terrain.ground,seed), traffic=buildRoads(roads,geo,terrain.ground,seed,trees)
 for(let i=trees.length-1;i>=0;i--){
   const {x,z}=trees[i]
   if(x> -44&&x<63&&z< -150&&z> -156)trees.splice(i,1)
 }
 const {pool}=buildGarden(garden,trees,seed)
 const grass=buildGrass(garden,camera,{quality,seed:seed+707})
 const life=buildLife(garden,seed)
 const river=enhanceRiver(terrain.water,sky.sample,evening,sun,hi)
 const animate=t=>{traffic.update(t);river.update(t);grass.update(t);vegetation.update(t);gardens.update(t);life.update(t)}
 const terraces=[]
 const kit=buildTowers(buildings,terraces,seed,sky.sample,evening)
 const gardens=buildTrees(buildings,terraces,{quality,seed:seed+202})
 // Wider shaded verges beside the two main streets.
 let n=seed
 const rand=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296)
 for(const side of [-1,1]){
   for(let z=10;z<111;z+=6.9+rand()*2.5){
     trees.push({x:62+rand()*2,y:.03,z:side*z,h:7.3+rand()*3.6,type:'park'})
     for(let i=0;i<4;i++)trees.push({x:60.7+rand()*4,y:.03,z:side*(z+rand()*5-2.5),h:.6+rand()*1.38,type:'shrub'})
   }
   for(let x=-55;x<56;x+=8.5+rand()*2){
     trees.push({x,z:side*(118.2+rand()*1.7),y:.03,h:7+rand()*4,type:'park'})
     for(let i=0;i<5;i++)trees.push({x:x+i*1.3-3,z:side*(116.5+rand()*2.7),y:.04,h:.79+rand()*.95,type:'shrub'})
   }
 }
 await progress('正在生成园区绿化和幕墙…')
 const vegetation=buildTrees(forest,trees,{quality,seed})
 const volume=installVolume(scene,hemi,evening,overcast,{hi,strength:opt.has('nogi')?0:.72})
 const basin=createPool(renderer,scene,camera,pool,sky.sample,sun,evening,overcast,hi,opt)
 let pixelBudget=hi?2800000:1270000
 const setSize=()=>{
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio,hi?1.55:1,Math.sqrt(pixelBudget/(innerWidth*innerHeight))))
    renderer.setSize(innerWidth,innerHeight)
 }
 setSize()
 function light(dusk,cloud=false){
   overcast.value=cloud?1:0
   selected($('#cloud'),cloud)
   selected($('#day'),!dusk&&!cloud);selected($('#dusk'),dusk)
   evening.value=dusk?1:0
   hemi.color.setHex(dusk?0xc0cdff:0xc9e3ff);hemi.groundColor.setHex(dusk?0xffbd9d:0xe9dbd0);hemi.intensity=dusk?.78:1.19
   sun.position.set(...(dusk?[-418,119,-154]:[122,374,315]))
   sun.color.setHex(dusk?0xffad68:0xffebca);sun.intensity=dusk?4.2:3.38
   river.update(0)
   scene.fog.color.setHex(dusk?0xe59662:0xb8cdda)
   if(cloud){
     hemi.color.setHex(0xfffefd);hemi.groundColor.setHex(0xc0bdb3);hemi.intensity=2.57
     sun.intensity=.68;sun.color.setHex(0xfff9ed);scene.fog.color.setHex(0xd1d6d9)
   }
   sky.update(sun)
   scene.fog.density=dusk?.00107:.00085
   basin.invalidate()
   sh.needsUpdate=true
 }
 let shot=-1,tween=null,spin=false
 const mark=i=>{shot=i;
   $('#caption').textContent=i===5?'B1 幢 12 楼 · 北望国际会议中心':'仓前街道 · 良睦路 1166 号'
   controlsUI.forEach((el,j)=>selected(el,j===i))}
 function orbit(on){
   spin=on;selected($('#play'),spin)
   $('#play span').textContent=spin?'停止环绕':'环绕飞行'
 }
 const preset=(i,instant=false,keep=false)=>{
   if(!views[i])return
   if(!keep)orbit(false)
   mark(i)
   const [p,t,angle]=views[i],pos=new V(...p),target=new V(...t)
   const narrow=camera.aspect<1
   const fov=i===5?Math.max(42,Math.min(93,2*Math.atan(.723/camera.aspect)/rad)):angle+(narrow?(i===2?10:14):0)
   if(narrow&&i!==2&&i!==1&&i!==5)pos.sub(target).multiplyScalar(Math.min(1.82,1+.55*(1/camera.aspect-1))).add(target)
   if(narrow&&i===1)target.set(16,38,73)
   if(narrow&&i===5)target.set(14,5,-242)
   const end=()=>{camera.fov=fov;camera.updateProjectionMatrix();camera.position.copy(pos);controls.target.copy(target);controls.update();tween=null}
   const saved=controls.enableDamping
   controls.enableDamping=false;controls.update();controls.enableDamping=saved
   if(instant){end();return}
   const a=camera.position.clone(),b=controls.target.clone(),f=camera.fov
   const lift=a.distanceTo(pos)<2?0:Math.min(203,Math.max(137,(a.distanceTo(pos)-1)*.84)),at=performance.now()
   const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:1650
   tween=now=>{
      const x=Math.min(1,Math.max(0,(now-at)/Math.max(1,duration))),s=x*x*(3-2*x)
      if(x===1){end();return}
      const t0=T.MathUtils.smoothstep(s,.22,.78), planar=t0*t0*(3-2*t0)
      camera.position.lerpVectors(a,pos,planar)
      camera.position.y=a.y+(pos.y-a.y)*s+lift*Math.sin(Math.PI*s)**.84
      controls.target.lerpVectors(b,target,s)
      camera.fov=f+(fov-f)*s;camera.updateProjectionMatrix()
   }
 }
 await progress('正在计算日照、体积光与反射…')
 light(opt.get('light')==='dusk'||opt.get('focus')==='sunset',opt.get('light')==='cloud'&&!opt.has('focus'))
 // Create the cached directional shadow map once before wiring volume rays.
 // Subsequent lighting changes invalidate only shadows and the pool mirror.
 if(hi&&renderer.backend.isWebGPUBackend&&renderer.shadowMap.enabled&&!opt.has('norays')){
   const warmup=new T.RenderTarget(8,8,{type:T.HalfFloatType})
   camera.position.set(12,14,26);camera.lookAt(0,8,0)
   renderer.setRenderTarget(warmup)
   renderer.render(scene,camera)
   renderer.setRenderTarget(null);warmup.dispose()
 }
 let pipeline,optics,visibility,ssr,shafts
 const full=hi&&renderer.backend.isWebGPUBackend&&!opt.has('flat')
 const useAO=full&&!opt.has('noao')
 if(!opt.has('flat')){
   const color=pass(scene,camera,{samples:hi?4:0})
   const raw=color.getTextureNode()
   if(full){
     visibility=buildAmbient(scene,camera,color)
     if(!useAO)color.contextNode=null
     if(!opt.has('nossr'))ssr=buildSSR(raw,visibility.depth,visibility.guide,camera,{strength:1})
     if(!opt.has('norays'))shafts=buildShafts(visibility.depth,camera,sun,evening,overcast,renderer)
   }
   pipeline=new T.RenderPipeline(renderer)
   optics=film(raw,visibility?.depth??color.getTextureNode('depth'),camera,sun,evening,full,opt,overcast,ssr,shafts)
   const debug=opt.get('debug')
   let signal
   if(opt.has('ao')||debug==='ao')signal=visibility?.ambient
   else if(debug==='ssr')signal=ssr?.debug.mul(2)
   else if(debug==='confidence')signal=ssr?.confidence
   else if(debug==='rays')signal=shafts?.color.mul(6)
   else if(debug==='flare')signal=optics.flare
   else if(debug==='glow')signal=optics.glow
   pipeline.outputNode=signal?vec4(vec3(signal),1):opt.has('natural')?raw:optics.output
 }
 const draw=(t=0)=>{
   if(!renderer.reversedDepthBuffer){
     const near=T.MathUtils.clamp((camera.position.y-115)*.13,.35,58)
     if(camera.near!==near){camera.near=near;camera.updateProjectionMatrix()}
   }
   camera.updateMatrixWorld()
   basin.update(t);ssr?.update(t);shafts?.update(t);optics?.update(t)
   if(pipeline)pipeline.render();else renderer.render(scene,camera)
 }
 const shotIndex=Math.max(0,Math.min(5,Number(opt.get('view'))||0))
 preset(shotIndex,true)
 window.addEventListener('resize',()=>{setSize();if(shot>=0&&!spin)preset(shot,true)})
 controls.addEventListener('start',()=>{mark(-1);tween=null;orbit(false)})
 controlsUI.forEach((el,i)=>el.onclick=()=>preset(i))
 $('#play').onclick=()=>{if(spin)orbit(false);else{orbit(true);preset(0,false,true)}}
 $('#day').onclick=()=>{if(evening.value||overcast.value)light(false)}
 $('#cloud').onclick=()=>{if(!overcast.value)light(false,true)}
 $('#dusk').onclick=()=>{if(!evening.value)light(true)}
 $('#info').onclick=()=>{const panel=$('#details');panel.hidden=!panel.hidden;selected($('#info'),!panel.hidden)}
 $('#screen').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
 document.addEventListener('fullscreenchange',()=>$('#screen').textContent=document.fullscreenElement?'退出全屏':'全屏')
 $('#quality').textContent=hi?'切换流畅':'切换高清'
 $('#quality').onclick=()=>{if(shot>=0)opt.delete('focus');opt.set('q',hi?'low':'high');opt.set('view',Math.max(0,shot));opt.set('light',overcast.value?'cloud':evening.value?'dusk':'day');location.search=opt.toString()}
 const legend=$('#legend'),labels=[
   ['良睦路',91,2,13],['向往街',-18,2,141],['闲林港',-113,1,35],['联创街',-3,2,-138],['中央庭院',2,7,0],
   ['未来科技城会议中心',13,28,-248],['云碧路',-72,2,-40]
 ].map(([s,x,y,z])=>{const tag=document.createElement('span');tag.textContent=s;legend.append(tag);return {tag,p:new V(x,y,z)}})
 $('#tags').onclick=()=>{legend.hidden=!legend.hidden;selected($('#tags'),!legend.hidden)}
 $('#capture').onclick=()=>{
  draw(elapsed)
  canvas.toBlob(blob=>{if(!blob)return;const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='鼎创财富中心-'+(shot+1)+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)})
 }
 window.addEventListener('keydown',e=>{
   if(e.key.toLowerCase()==='r'&&ssr)$('#reflections').click()
   if(e.key.toLowerCase()==='g')switchGI(!volume.strength.value)
   if(e.key.toLowerCase()==='h')$('#hud').hidden=!$('#hud').hidden
   if(e.key==='Escape'&&!$('#details').hidden)$('#info').click()
   if(e.key>='1'&&e.key<='6')preset(Number(e.key)-1)
   if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();$('#play').click()}
 })
 $('#hud').hidden=opt.has('clean')
 if(opt.get('layer')==='terrain'){city.visible=forest.visible=buildings.visible=garden.visible=false;sh.needsUpdate=true}
 if(opt.get('layer')==='structure'){scene.overrideMaterial=new T.MeshLambertMaterial({color:0xe9e8da});forest.visible=false;sh.needsUpdate=true}
 let then=performance.now(),last=then,frames=0,elapsed=0,fps=0,frameNo=0
 const frozen=opt.has('freeze')
 const log=[]
 const special={
   pool:[[5.25,3.7,.1],[1,.6,-7.1],56],
   sunset:[[126,86,185],[-94,63,2],56]
 }
 const focus=name=>{
   if(!special[name])return
   const [p,t,f]=special[name]
   if(name==='sunset'&&!evening.value)light(true)
   if(name==='pool'&&(evening.value||overcast.value))light(false)
   setPose(p,t,f)
   if(!$('#details').hidden)$('#info').click()
 }
 $('#inspectPool').onclick=()=>focus('pool')
 $('#inspectSun').onclick=()=>focus('sunset')
 function switchGI(on){
   volume.strength.value=on?.72:0
   selected($('#indirect'),on)
   $('#indirect').textContent=on?'间接光已开':'间接光已关'
   basin.invalidate()
 }
 switchGI(!opt.has('nogi'))
 $('#indirect').onclick=()=>switchGI(!volume.strength.value)
 const ssrSwitch=$('#reflections')
 ssrSwitch.hidden=!ssr
 if(ssr){
   ssrSwitch.onclick=()=>{
     const on=!ssr.strength.value
     ssr.strength.value=on?1:0
     selected(ssrSwitch,on)
     ssrSwitch.textContent=on?'屏幕反射已开':'屏幕反射已关'
   }
 }


 const report=()=>({backend,useAO,reverse:renderer.reversedDepthBuffer,ssr:!!ssr?.strength.value,rays:!!shafts,volume:volume.stats,gi:volume.strength.value,basin:basin.stats(),pixelBudget,quality,seed,shot,spin,tween:!!tween,frames:frameNo,fps,city:stats,north,centre,parking,life,kit,grass,trees:{count:vegetation.count+gardens.count,triangles:vegetation.triangles+gardens.triangles},vehicles:traffic.vehicles,render:{...renderer.info.render},memory:{...renderer.info.memory},size:[canvas.width,canvas.height],samples:log.slice(),position:camera.position.toArray()})
 const setPose=(p,t,f)=>{orbit(false);mark(-1);tween=null;camera.position.fromArray(p);controls.target.fromArray(t);camera.fov=f;camera.updateProjectionMatrix();controls.update()}
 if(opt.has('focus'))focus(opt.get('focus'))
 window.dc={report,preset,setPose,light,orbit,gi:volume.strength,focus,
 async measure(n=100){
   // Include queue drain at both ends, so a backlogged device cannot pass
   // merely by accepting draw commands at the refresh rate.
   const queue=renderer.backend.device?.queue
   if(queue)await queue.onSubmittedWorkDone()
   const a=performance.now(),k=frameNo
   while(frameNo-k<n)await new Promise(resolve=>requestAnimationFrame(resolve))
   if(queue)await queue.onSubmittedWorkDone()
   const ms=performance.now()-a
   return {frames:frameNo-k,ms:Math.round(ms),fps:+((frameNo-k)*1000/ms).toFixed(1),queue:!!queue,size:[canvas.width,canvas.height]}
 },renderAt(p,t,f,seconds){
   setPose(p,t,f);animate(seconds)
   scene.fog.density=(overcast.value?.00106:evening.value?.00108:.00087)*Math.min(1,240/(camera.position.y+70))
   draw(seconds)
 }}
 function tick(now){
   const dt=Math.max(0,Math.min(.08,(now-then)*.001));then=now
   if(!frozen)elapsed+=dt
   if(tween)tween(now)
   if(spin&&!tween){
     const v=camera.position.clone().sub(controls.target)
     v.applyAxisAngle(new V(0,1,0),dt*.085)
     const radius=Math.hypot(v.x,v.z)
     const west=T.MathUtils.smoothstep(-v.x/radius,.07,.51)
     v.y=128+43*west
     const r=300.46*(1-.44*west)*Math.min(1.82,Math.max(1,1+.55*(1/camera.aspect-1)))
     camera.position.copy(controls.target).add(new V(v.x*r/radius,v.y,v.z*r/radius))

   }
   controls.update(dt)
   if(controls.target.y<0)controls.target.y=0
   if(camera.position.y<1.65){camera.position.y=1.65;camera.lookAt(controls.target)}
   animate(elapsed)
   scene.fog.density=(overcast.value?.00106:evening.value?.00108:.00087)*Math.min(1,240/(camera.position.y+70))
   draw(elapsed)
   $('#needle').style.transform='rotate('+(controls.getAzimuthalAngle()/rad+19.8)+'deg)'
   if(!legend.hidden){
     const used=[]
     for(const {tag,p} of labels){
       const a=p.clone().project(camera),x=(a.x+1)*innerWidth/2,y=(1-a.y)*innerHeight/2-18
       tag.hidden=a.z>1||a.z<0||x<52||x>innerWidth-52||y<100||y>innerHeight-98||used.some(([u,v])=>Math.abs(x-u)<104&&Math.abs(y-v)<42)
       if(!tag.hidden){tag.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-100%)';used.push([x,y])}
     }
   }
   frameNo++;frames++
   if(frameNo===2){
      $('#loader').hidden=true; document.body.dataset.ready=backend
      console.log('Ready',backend,Math.round(performance.now()-start)+'ms')
   }
   if(frameNo===6){frames=0;last=now}
   if(frameNo>6&&now-last>=1000){
     fps=Math.round(frames*1000/(now-last))
     $('#rate').textContent='·  '+fps+' FPS'
     $('#stats').textContent=backend+' · '+(hi?'高清':'流畅')+' · '+canvas.width+'×'+canvas.height+' · '+fps+' FPS · '+renderer.info.render.drawCalls+' 批次 · '+(renderer.info.render.triangles/1e4).toFixed(1)+' 万三角形'
     if(log.length>24)log.shift();log.push(fps)
     // Avoid reacting to a shader compile or a single delayed capture.
     if(hi&&!opt.has('fixed')&&log.length>=5&&log.slice(-4).every(v=>v>0&&v<33)&&
        document.visibilityState==='visible'&&canvas.width*canvas.height>1350000){
       pixelBudget=Math.max(1270000,Math.round(canvas.width*canvas.height*.77))
       setSize();log.length=0
     }
     last=now;frames=0
   }
   if(!opt.has('film')||frameNo<4)requestAnimationFrame(tick)
 }
 requestAnimationFrame(tick)
}
function fail(err){console.error(err);$('#progress').textContent='场景加载失败。请使用启用硬件加速的 Chrome 或 Edge 打开。'+String(err?.message||err).slice(0,140)}
window.addEventListener('error',e=>{if(!$('#loader').hidden)$('#progress').textContent=e.message})
main().catch(fail)
