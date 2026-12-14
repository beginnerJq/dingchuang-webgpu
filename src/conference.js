import * as T from 'three/webgpu'

// OSM plan + the south elevation visible from B1, 12F. The far side
// continues the same cladding, since no rear elevation was supplied.
export function buildConference(parent){
  const group=new T.Group();group.name='未来科技城国际会议中心'
  group.position.set(13.64,.17,-247.54);parent.add(group)
  const pi=Math.PI, tau=pi*2, sin=Math.sin,cos=Math.cos
  const polar=(a,r,h)=>[r*sin(a),h,r*cos(a)]
  const pts=[],rgb=[],idx=[]
  const quad=(a,b,c,d,color,lum=1)=>{
    const k=pts.length/3,t=new T.Color(color).multiplyScalar(lum)
    pts.push(...a,...b,...c,...d)
    for(let j=0;j<4;j++)rgb.push(t.r,t.g,t.b)
    idx.push(k,k+1,k+2,k,k+2,k+3)
  }
  const count=384,step=tau/count
  function band(a,b,r,h,s,k,color,lum=1){
    quad(polar(a,r,h),polar(b,r,h),polar(b,s,k),polar(a,s,k),color,lum)
  }
  function ring(r,h,s,k,color,tone){
    for(let j=0;j<count;j++)band(j*step,(j+1)*step,r,h,s,k,color,tone? tone(j):1)
  }
  const boxes=[]
  function box(x,y,z,w,h,d,tint,rotation=0){
    boxes.push([new T.Matrix4().makeRotationY(rotation).scale(new T.Vector3(w,h,d)).setPosition(x,y,z),tint])
  }
  const aluminium=0xe2ded1,edge=0xc3c0b6,trim=0x8a8984,dark=0x252829
  const angle=-.085
  // An outward-flared shell. The recessed entrance cuts an actual arch
  // in the lower skin and leads to a set of dark, glazed doors.
  const profile=[[33.18,0],[33.62,.43],[34,1.07],[38.05,5.62],[41.75,11.1]]
  const entrance=(a)=>Math.sqrt(Math.max(0,1-(a/.248)**2))*4.51
  const wallPoint=(a,j)=>{
    const [r,h]=profile[j], rise=entrance(a)*[1,.94,.68,0,0][j]
    return polar(a+angle,r+rise*.662,h+rise)
  }
  for(let i=-192;i<192;i++){
    const a=i*step,b=a+step,section=Math.floor((i+192)/4)
    for(let j=0;j<4;j++){
      if(j===0&&entrance(a)*entrance(b)>0)continue
      quad(wallPoint(a,j),wallPoint(b,j),wallPoint(b,j+1),wallPoint(a,j+1),
        [0xc8c5ba,0x918e87,0xd9d6cc,0xf1eee4][j],
        .951+.047*sin(section*53.896)+.023*cos(section*13.7))
    }
    if(entrance(a)+entrance(b)>0){
      const inner=a=>polar(a+angle,32.97,1.1+entrance(a)*.87)
      quad(wallPoint(a,1),wallPoint(b,1),inner(b),inner(a),0x464747)
      quad(inner(a),inner(b),polar(b+angle,32.97,0),polar(a+angle,32.97,0),0x212c30)
    }
    if(i%4===0)for(const [r,h,s,k] of [[34.5,1.12,37.71,5.12],[37.71,5.12,41.76,11.07]]){
      if(h<2&&entrance(a))continue
      band(a+angle,a+angle+.00087,r+.012,h,s+.012,k,trim)
    }
  }
  // Shadow gap between the lower rim and the metal coping of the roof.
  ring(41.74,11.07,42.33,11.16,edge)
  ring(42.33,11.16,42.33,11.26,aluminium)
  ring(42.33,11.26,41.66,11.31,edge,i=>i%4===0?.78:.99)
  ring(41.66,11.31,41.66,12.03,dark)
  ring(41.66,12.03,42.86,12.06,0x686966)
  ring(42.86,12.06,42.89,12.22,aluminium)
  ring(42.89,12.22,42.47,12.27,0xf7f1e5,i=>i%3===0?.87:1)
  for(let i=0;i<96;i++){
    const a=i*tau/96
    box(42.05*sin(a),11.68,42.05*cos(a),.069,.8,.15,edge,a)
  }
  // Closed roof. Each broad membrane sector has its own fine seams
  // and a slightly different patina, including the pale repaired strip.
  const roof=r=>22.06-9.79*(r/42.47)**1.12
  for(let k=0;k<24;k++){
    const a=k*tau/24+.047
    const fade=.95+.039*cos(k*36.3)
    for(let j=0;j<16;j++)for(let n=0;n<17;n++){
      const u=a+j*step+(j===0 ? .0015 : 0),v=a+(j+1)*step-(j===15 ? .0015 : 0), r=42.47*(1-n/17),s=42.47*(1-(n+1)/17)
      const patch=k===23&&((j<9&&[2,4,7,11,14].includes(n))||(j>7&&[3,7,8,12].includes(n)))
      const pale=(k===18||k===19)&&n<9
      const tint=pale?0xe9e2d3:patch?0xfff2da:n<2?0xf4e4cc:0xfbe2b5
      band(u,v,r,roof(r),s,roof(s),tint,fade*1.53*(.992+.016*sin(n*31.4+k*14.2)+.013*cos(j*1.65+k*3.9)))
    }
    for(let n=0;n<17;n++){
      const r=42.47*(1-n/17),s=42.47*(1-(n+1)/17)
      band(a-.0015,a+.0015,r,roof(r),s,roof(s),0xfff2d4,1.57)
    }
  }
  ring(.75,22.03,0,22.12,0xe1cfad)
  ring(40.88,.031,40.72,.031,0xe8e4d8)
  for(let i=0;i<3;i++)box(-1.5,.068+.137*i,34.2-i*.26,19.6-i*.54,.137,6.65-i*.75,[0xaaa296,0xbab2a4,0xd0c6b5][i],angle)
  box(-1.42,.419,34.27,6.4,.025,2.01,0x353637,angle)
  for(let j=-5;j<=5;j++){
    const a=angle+j*.041
    box(33.1*sin(a),1.86,33.1*cos(a),.086,2.94,.14,0x757570,a)
    if(j<5){
      const u=a+.0205
      box(33.065*sin(u),1.82,33.065*cos(u),1.245,2.88,.1,0x28363b,u)
      box(33.14*sin(u),2.61,33.14*cos(u),1.27,.055,.065,trim,u)
    }
  }
  for(const side of [-1,1]){
    box(-2.8+side*5.1,.9,33.7+side*.42,1.38,.95,1.33,0x3d3b34,angle)
    box(-2.8+side*5.1,1.51,33.7+side*.42,1.59,.8,1.5,0x344326,angle)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pts,3))
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.setIndex(idx);g.computeVertexNormals()
  const shell=new T.Mesh(g,new T.MeshStandardMaterial({side:T.DoubleSide,roughness:.77,metalness:.055,vertexColors:true}))
  const details=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.72}),boxes.length)
  boxes.forEach(([mat,c],i)=>{details.setMatrixAt(i,mat);details.setColorAt(i,new T.Color(c))})
  for(const obj of [shell,details]){obj.castShadow=obj.receiveShadow=true;group.add(obj)}
  return {triangles:idx.length/3+boxes.length*12,diameter:85.78,apex:22.29}
}
